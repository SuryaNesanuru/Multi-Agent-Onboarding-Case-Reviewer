import { useState } from 'react'
import {
  Activity,
  ArrowRight,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  CircleX,
  GitBranch,
  ListChecks,
  LoaderCircle,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import type { ReviewAction, Run, Specialist, Trace } from '../shared/contracts'
import { resultOf, roles } from '../shared/contracts'
import { Modal, outcomes, Step, Tile } from './ui'

const tabs = [
  ['recommendation', 'Recommendation', Sparkles],
  ['findings', 'Agent findings', ListChecks],
  ['trace', 'Execution trace', Activity],
] as const
export type Tab = (typeof tabs)[number][0]

export function Findings({ actor, run }: { actor: Specialist; run?: Run }) {
  const data = run?.reports[actor]
  return (
    <div className="checks">
      <p>{roles[actor].goal}</p>
      {data ? (
        data.map(({ label, status, detail }) => {
          const Icon = { pass: CircleCheck, flag: TriangleAlert, block: CircleX, unknown: CircleHelp }[
            status
          ]
          return (
            <div className={'line ' + status} key={label}>
              <Icon />
              <div>
                <strong>{label}</strong>
                <p>{detail}</p>
              </div>
            </div>
          )
        })
      ) : (
        <p>
          {run && run.state !== 'running'
            ? 'No valid report received. Review the execution trace.'
            : 'Waiting for results.'}
        </p>
      )}
    </div>
  )
}

export function Timeline({ trace }: { trace: Trace[] }) {
  return (
    <ol className="timeline">
      {trace.map((row, index) => (
        <li key={index} className={row.event}>
          <time>{new Date(row.at).toLocaleTimeString('en-GB')}</time>
          <div>
            <strong>{roles[row.actor].name}</strong>{' '}
            <small>
              {row.event}
              {row.attempt && ' · attempt ' + row.attempt}
            </small>
            <p>{row.message}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

function Empty({
  children,
  title,
  loading = false,
}: {
  children: string
  title: string
  loading?: boolean
}) {
  return (
    <div className="empty">
      {loading ? (
        <LoaderCircle className="spinner" />
      ) : (
        <svg className="paper" width="100" height="76" viewBox="0 0 100 76" fill="none" aria-hidden>
          <circle cx="50" cy="38" r="35" fill="#eef3ff" />
          <g strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <rect
              x="23"
              y="18"
              width="37"
              height="47"
              rx="5"
              transform="rotate(-12 23 18)"
              stroke="#a4bcff"
              fill="#dce8ff"
            />
            <rect x="36" y="10" width="39" height="51" rx="5" fill="white" stroke="#7099ff" />
            <path d="M45 23h19m-19 8h14m-14 8h10m-10 8h13" stroke="#98b7ff" strokeWidth="2.6" />
            <path
              d="M71 34q1 12 13 13-12 1-13 13-1-12-13-13 12-1 13-13Z"
              fill="#4779ff"
              stroke="#4779ff"
            />
            <path d="M86 25v8m-4-4h8M14 42v6m-3-3h6M25 6v6m-3-3h6" stroke="#87a7fc" />
          </g>
        </svg>
      )}
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}

export function Results({
  run,
  tab,
  switchTab,
  decide,
  busy,
  error,
}: {
  run?: Run
  tab: Tab
  switchTab: (tab: Tab) => void
  decide: (action: ReviewAction) => Promise<boolean>
  busy: boolean
  error: string
}) {
  const [decision, setDecision] = useState<ReviewAction['decision']>()
  const [reason, setReason] = useState('')
  const recommendation = run && resultOf(run)
  return (
    <section className="card results">
      <div className="tabs">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            className={key === tab ? 'selected' : ''}
            aria-pressed={key === tab}
            onClick={() => switchTab(key)}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      {tab === 'findings' && (
        <div className="findings">
          {(['documents', 'identity', 'risk'] as const).map((actor) => (
            <details key={actor}>
              <summary>
                <Tile actor={actor} />
                {roles[actor].name}
                <Step run={run} actor={actor} />
                <ChevronDown />
              </summary>
              <Findings run={run} actor={actor} />
            </details>
          ))}
        </div>
      )}
      {tab === 'trace' &&
        (run ? (
          <Timeline trace={run.trace} />
        ) : (
          <Empty title="No events yet">Start a review to follow each handoff and retry.</Empty>
        ))}
      {tab === 'recommendation' &&
        (!run ? (
          <Empty title="No recommendation yet">
            Run a review to see the recommendation and its rationale.
          </Empty>
        ) : !recommendation || run.state === 'running' ? (
          <Empty loading title="Review in progress">
            Follow the agents in the execution trace.
          </Empty>
        ) : (
          <div className={'advice ' + recommendation.outcome}>
            <h3>
              {recommendation.outcome === 'approve' ? (
                <CircleCheck />
              ) : recommendation.outcome === 'reject' ? (
                <CircleX />
              ) : (
                <TriangleAlert />
              )}
              {outcomes[recommendation.outcome]}
            </h3>
            <p>{recommendation.rationale}</p>
            <ul>
              {recommendation.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            {run.action ? (
              <div className="record">
                <GitBranch />
                <div>
                  <strong>
                    {run.action.decision === 'approve' ? 'Approved' : 'Rejected'} by{' '}
                    {run.action.by === 'policy' ? 'policy' : 'reviewer'}
                  </strong>
                  <p>{run.action.reason}</p>
                </div>
              </div>
            ) : (
              <div className="gate">
                <strong>Human decision required</strong>
                <button className="secondary danger" onClick={() => setDecision('reject')}>
                  Reject
                </button>
                <button className="primary" onClick={() => setDecision('approve')}>
                  Approve <ArrowRight />
                </button>
              </div>
            )}
          </div>
        ))}
      {decision && run?.state === 'pending' && (
        <Modal
          title={outcomes[decision] + ' ' + run.caseId + '?'}
          close={() => {
            if (!busy) setDecision(undefined)
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (await decide({ decision, reason })) setDecision(undefined)
            }}
          >
            <p>
              This records a final simulated decision for {run.profile.name}. The original recommendation
              stays in the audit trail.
            </p>
            <label>
              Decision reason
              <textarea
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                minLength={5}
                maxLength={300}
                placeholder="Use synthetic details only (5–300 characters)"
                required
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="buttons">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setDecision(undefined)}
              >
                Cancel
              </button>
              <button
                className={'primary ' + (decision === 'reject' ? 'reject-btn' : '')}
                disabled={busy || reason.trim().length < 5}
              >
                Confirm {decision === 'approve' ? 'approval' : 'rejection'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  )
}
