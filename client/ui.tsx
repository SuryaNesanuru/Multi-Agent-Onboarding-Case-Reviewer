import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import {
  Bot,
  Check,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock3,
  FileCheck2,
  Gavel,
  LoaderCircle,
  ScanFace,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  UserRound,
  X,
} from 'lucide-react'
import { roles } from '../shared/contracts'
import type { Actor, AgentId, Recommendation, Run, Summary } from '../shared/contracts'

export const icons = {
  supervisor: Bot,
  documents: FileCheck2,
  identity: ScanFace,
  risk: ShieldAlert,
  recommendation: Sparkles,
  policy: Gavel,
  reviewer: UserRound,
}
export const names = {
  supervisor: 'Supervisor',
  documents: 'Document agent',
  identity: 'Identity agent',
  risk: 'Risk agent',
  recommendation: 'Recommendation',
}
export const outcomes: Record<Recommendation['outcome'], string> = {
  approve: 'Approve',
  reject: 'Reject',
  refer: 'Refer for manual review',
}
export function Tile({ actor }: { actor: Actor }) {
  const Icon = icons[actor]
  return (
    <span className={'tile ' + actor}>
      <Icon />
    </span>
  )
}

export function stateFor(run?: Run | Summary) {
  if (!run) return { label: 'Ready to run', tone: 'neutral' }
  if (run.state === 'running') return { label: 'Running', tone: 'blue' }
  if (!run.action) return { label: 'Awaiting decision', tone: 'amber' }
  return run.action.decision === 'approve'
    ? { label: 'Approved', tone: 'green' }
    : { label: 'Rejected', tone: 'red' }
}
export function Badge({ run }: { run?: Run | Summary }) {
  const { label, tone } = stateFor(run)
  return (
    <span className={'badge ' + tone} role="status">
      <i />
      {label}
    </span>
  )
}
export const stepStates = {
  waiting: { label: 'Waiting', icon: CircleDashed },
  started: { label: 'Running', icon: LoaderCircle },
  retry: { label: 'Retrying', icon: LoaderCircle },
  completed: { label: 'Complete', icon: CircleCheck },
  failed: { label: 'Failed', icon: CircleX },
  flagged: { label: 'Flagged', icon: TriangleAlert },
  pending: { label: 'Pending', icon: Clock3 },
  decided: { label: 'Decided', icon: Check },
}
export function stepFor(actor: AgentId | 'supervisor', run?: Run): keyof typeof stepStates {
  const last = run?.trace.findLast((e) => e.actor === actor)
  if (actor !== 'supervisor' && actor !== 'recommendation') {
    if (run?.reports[actor]?.some((check) => check.status !== 'pass')) return 'flagged'
  }
  if (run && run.state !== 'running' && (!last || last.event === 'started')) return 'failed'
  return last?.event ?? 'waiting'
}
export function Step({ actor, run }: { actor: AgentId | 'supervisor'; run?: Run }) {
  const state = stepFor(actor, run)
  const { icon: Icon, label } = stepStates[state]
  return (
    <span className={'step ' + state}>
      <Icon />
      {label}
    </span>
  )
}

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-labelledby="modal-title"
      onClick={(event) => {
        if (event.target === ref.current) close()
      }}
    >
      <div className="modal-content">
        <header className="card-head">
          <h2 id="modal-title">{title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  )
}

export function Guide() {
  return (
    <div className="guide">
      <p>
        Choose a case using its ONB number, set the autonomy mode, then select{' '}
        <strong>Run review</strong>. Open any workflow node for details.
      </p>
      {(['supervisor', 'documents', 'identity', 'risk', 'recommendation'] as const).map((actor) => (
        <div key={actor} className="line">
          <Tile actor={actor} />
          <div>
            <strong>{roles[actor].name}</strong>
            <p>{roles[actor].goal}</p>
          </div>
        </div>
      ))}
      <p>
        <strong>Human approval required</strong> pauses every run. <strong>Review on exception</strong>{' '}
        only finalizes clean approvals automatically. All other outcomes wait for a reviewer.
      </p>
      <p>
        Seven synthetic applications use deterministic mock agents. Each run is a separate simulation.
        Decisions are saved locally and never open an account. Use synthetic reasons only.
      </p>
    </div>
  )
}
