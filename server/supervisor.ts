import { randomUUID } from 'node:crypto'
import { ZodError } from 'zod'
import { resultOf } from '../shared/contracts.js'
import type {
  Actor,
  AgentId,
  Evidence,
  Reports,
  ReviewAction,
  ReviewRequest,
  Run,
  Trace,
} from '../shared/contracts.js'
import { referral, team, validate } from './agents.js'
import type { Assignment, Provider } from './agents.js'
import type { Store } from './store.js'
import { automaticAction } from './policy.js'

const now = () => new Date().toISOString()
const maxAttempts = 2
export class WorkflowError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export class Supervisor {
  constructor(
    private store: Store,
    private provider: Provider,
    private timeoutMs = 5000,
  ) {}

  private record(run: Run, actor: Actor, event: Trace['event'], message: string, attempt?: number) {
    this.store.save(run, { at: now(), actor, event, message, attempt })
  }

  // Single-process worker. Never assume an interrupted review succeeded.
  recover() {
    for (const id of this.store.runningIds()) this.interrupted(id)
  }
  private interrupted(id: string) {
    const run = this.store.get(id)
    if (!run || run.state !== 'running') return
    run.state = 'pending'
    run.fallback = referral('Review interrupted. Human review required.', ['Workflow did not finish.'])
    delete run.reports.recommendation
    this.record(run, 'supervisor', 'failed', run.fallback.rationale)
  }

  start(request: ReviewRequest) {
    return this.launch(request).run
  }

  // Functions must finish the workflow before the request context is released.
  async runToCompletion(request: ReviewRequest) {
    const { run, done } = this.launch(request)
    await done
    return this.store.get(run.id)!
  }

  private launch({ caseId, mode }: ReviewRequest) {
    const profile = this.store.cases().find((item) => item.id === caseId)
    if (!profile) throw new WorkflowError(404, 'Select an available synthetic case.')
    if (this.store.runningIds(caseId).length)
      throw new WorkflowError(409, 'This case is already running. Open it from review history.')
    const run: Run = {
      id: randomUUID(),
      profile,
      caseId,
      mode,
      state: 'running',
      startedAt: now(),
      reports: {},
      trace: [],
    }
    this.record(
      run,
      'supervisor',
      'started',
      'Case snapshot saved. Dispatching three independent checks.',
    )
    const done = this.execute(run).catch((error) => {
      console.error('Workflow interrupted', error)
      this.interrupted(run.id)
    })
    return { run, done }
  }

  private async dispatch<K extends AgentId>(
    run: Run,
    agent: Assignment<K>['agent'],
    input: Assignment<K>['input'],
  ): Promise<Reports[K] | null> {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      this.record(run, agent.id, 'started', agent.goal, attempt)
      const controller = new AbortController()
      let timer: NodeJS.Timeout | undefined
      let report: Reports[K]
      try {
        const deadline = new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            controller.abort()
            reject(new Error('Timed out'))
          }, this.timeoutMs)
        })
        const raw = await Promise.race([
          deadline,
          this.provider({
            agent,
            input: structuredClone(input),
            attempt,
            simulation: run.profile.simulation,
            signal: controller.signal,
          }),
        ])
        report = validate(agent.id, raw)
      } catch (error) {
        const cause = controller.signal.aborted
          ? 'Response timed out'
          : error instanceof ZodError
            ? 'Invalid or incomplete output'
            : 'Provider unavailable'
        const retry = attempt < maxAttempts
        this.record(
          run,
          agent.id,
          retry ? 'retry' : 'failed',
          cause + (retry ? '. Retrying.' : '. Attempts exhausted.'),
          attempt,
        )
        continue
      } finally {
        clearTimeout(timer)
      }
      run.reports[agent.id] = report
      const detail = Array.isArray(report)
        ? report.filter((check) => check.status === 'pass').length + ' of 3 checks passed.'
        : report.rationale
      this.record(run, agent.id, 'completed', detail, attempt)
      return report
    }
    return null
  }

  private async execute(run: Run) {
    const { documents, employer, name, birthDate, address, risk } = run.profile
    const [docReport, identityReport, riskReport] = await Promise.all([
      this.dispatch(run, team.documents, { documents, employer }),
      this.dispatch(run, team.identity, {
        name,
        birthDate,
        address,
        passport: documents.passport,
        utilityBill: documents.utilityBill,
      }),
      this.dispatch(run, team.risk, risk),
    ])
    const evidence: Evidence = { documents: docReport, identity: identityReport, risk: riskReport }
    this.record(
      run,
      'supervisor',
      'completed',
      'Checks finished. Forwarding validated evidence and any gaps.',
    )
    const advice = await this.dispatch(run, team.recommendation, evidence)
    if (!advice)
      run.fallback = referral('Recommendation unavailable.', [
        'Agent failed after two attempts. Review the specialist evidence.',
      ])
    const action = automaticAction(run.mode, evidence, advice)
    if (action) {
      this.finalize(run, 'policy', action)
    } else {
      run.state = 'pending'
      this.record(
        run,
        'policy',
        'pending',
        run.mode === 'approval'
          ? 'Human approval required by the selected mode.'
          : 'Exception detected. A human decision is required.',
      )
    }
  }

  decide(id: string, action: ReviewAction) {
    const run = this.store.get(id)
    if (!run) throw new WorkflowError(404, 'Review not found.')
    if (run.state !== 'pending' || !resultOf(run))
      throw new WorkflowError(409, 'Only pending reviews can be decided.')
    this.finalize(run, 'reviewer', action)
    return run
  }
  private finalize(run: Run, by: 'reviewer' | 'policy', action: ReviewAction) {
    run.state = 'decided'
    run.action = { ...action, at: now(), by }
    this.record(
      run,
      by,
      'decided',
      (action.decision === 'approve' ? 'Approved. ' : 'Rejected. ') + action.reason,
    )
  }
}
