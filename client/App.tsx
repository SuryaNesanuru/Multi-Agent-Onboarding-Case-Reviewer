import { useEffect, useRef, useState } from 'react'

import {
  Check,
  ChevronDown,
  CircleHelp,
  FlaskConical,
  History as HistoryIcon,
  LayoutDashboard,
  LoaderCircle,
  Play,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react'

import { modes, roles } from '../shared/contracts'
import type {
  AgentId,
  OnboardingCase,
  ReviewAction,
  ReviewRequest,
  Run,
  Summary,
} from '../shared/contracts'
import { Guide, Modal } from './ui'
import { CaseFile } from './CaseFile'
import { History } from './History'
import { Findings, Results, Timeline, type Tab } from './Results'
import { Workflow } from './Workflow'

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const data = await response.json().catch(() => {
    throw Error('Cannot reach the review service.')
  })
  if (!response.ok) throw Error(data.error || 'Request failed.')
  return data
}

type Mode = ReviewRequest['mode']
function ModeSelect({
  mode,
  change,
  busy,
}: {
  mode: Mode
  change: (mode: Mode) => void
  busy: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [])
  return (
    <div
      className="mode"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        className="secondary"
        aria-expanded={open}
        title="Autonomy mode"
        onClick={() => setOpen(!open)}
        disabled={busy}
      >
        <SlidersHorizontal />
        {modes[mode]}
        <ChevronDown />
      </button>
      {open && (
        <div className="menu card">
          <h4>Autonomy mode</h4>
          {(['approval', 'exceptions'] as const).map((key) => (
            <button
              key={key}
              className={key === mode ? 'selected' : ''}
              onClick={() => {
                change(key)
                setOpen(false)
              }}
            >
              <div>
                <strong>{modes[key]}</strong>
                <p>
                  {key === 'approval'
                    ? 'A reviewer decides every case.'
                    : 'Only clean approvals are automatic.'}
                </p>
              </div>
              {key === mode && <Check />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function App() {
  const [route, setRoute] = useState(location.hash)
  const [cases, setCases] = useState<OnboardingCase[]>([])
  const [caseId, setCaseId] = useState('')
  const [mode, setMode] = useState<Mode>('approval')
  const [run, setRun] = useState<Run>()
  const [rows, setRows] = useState<Summary[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('recommendation')
  const [modal, setModal] = useState<
    'guide' | 'expand' | 'supervisor' | Exclude<AgentId, 'recommendation'>
  >()
  const [reload, setReload] = useState(0)
  const history = route === '#history'
  const runId = route.startsWith('#run/') ? route.slice(5) : ''
  const current = runId && run?.id === runId ? run : undefined
  const profile = current?.profile ?? cases.find((c) => c.id === caseId) ?? cases[0]
  const locked = busy || current?.state === 'running'

  useEffect(() => {
    function navigate() {
      setRoute(location.hash)
      setTab('recommendation')
      setModal(undefined)
      setError('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  useEffect(() => {
    let live = true
    api<OnboardingCase[]>('cases')
      .then((list) => {
        if (live) setCases(list)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
    return () => {
      live = false
    }
  }, [reload])
  useEffect(() => {
    let live = true
    let timer: number
    async function read() {
      try {
        if (history) {
          const data = await api<Summary[]>('runs')
          if (!live) return
          setRows(data)
          if (data.some((r) => r.state === 'running')) timer = window.setTimeout(read, 750)
        } else if (runId) {
          const data = await api<Run>('runs/' + encodeURIComponent(runId))
          if (!live) return
          setCaseId(data.caseId)
          setMode(data.mode)
          setRun(data)
          if (data.state === 'running') timer = window.setTimeout(read, 250)
        }
      } catch (e) {
        if (live) setError((e as Error).message)
      }
    }
    void read()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [history, runId, reload])

  function fresh() {
    setRun(undefined)
    setTab('recommendation')
    setError('')
    location.hash = 'review'
  }
  async function submit(action?: ReviewAction) {
    if (!profile || locked) return false
    setBusy(true)
    setError('')
    try {
      const saved = action
        ? await api<Run>('runs/' + current!.id + '/decision', action)
        : await api<Run>('runs', { caseId: profile.id, mode })
      setRun(saved)
      if (!action) location.hash = 'run/' + saved.id
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  function inspect(actor: AgentId | 'supervisor') {
    if (actor === 'recommendation') {
      setModal(undefined)
      setTab('recommendation')
      requestAnimationFrame(() =>
        document.querySelector('.results')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
      )
    } else setModal(actor)
  }

  return (
    <>
      <header className="top">
        <div className="wrap bar">
          <a href="#review" className="brand">
            <img src="/caseflow.svg" alt="" />
            Caseflow
          </a>
          <nav>
            <a href="#review" aria-current={!history ? 'page' : undefined}>
              <LayoutDashboard />
              Case review
            </a>
            <a href="#history" aria-current={history ? 'page' : undefined}>
              <HistoryIcon />
              Review history
            </a>
          </nav>
          <div className="tools">
            <span className="synthetic">
              <FlaskConical />
              Synthetic data
            </span>
            <button
              className="icon"
              aria-label="Review guide"
              title="Review guide"
              onClick={() => setModal('guide')}
            >
              <CircleHelp />
            </button>
            <span className="user" title="Demo reviewer">
              JD
            </span>
          </div>
        </div>
      </header>
      <main className="wrap">
        {error && (
          <div role="alert" className="error">
            {error}
            <button
              onClick={() => {
                setError('')
                setReload((x) => x + 1)
              }}
            >
              Refresh
            </button>
          </div>
        )}
        {history ? (
          <History rows={rows} />
        ) : !profile || (runId && !current) ? (
          <div className="empty">
            {error ? <a href="#review">Back to case review</a> : <LoaderCircle className="spinner" />}
          </div>
        ) : (
          <>
            <div className="page-head">
              <div>
                <h1>Case review</h1>
                <p>Review onboarding cases with specialized AI agents.</p>
              </div>
              <div className="buttons">
                <ModeSelect
                  busy={locked}
                  mode={mode}
                  change={(key) => {
                    if (mode !== key) {
                      setMode(key)
                      fresh()
                    }
                  }}
                />
                <button className="primary run" disabled={locked} onClick={() => submit()}>
                  {locked ? (
                    <LoaderCircle className="spinner" />
                  ) : current ? (
                    <RotateCw />
                  ) : (
                    <Play fill="currentColor" />
                  )}
                  {locked ? 'Reviewing…' : current ? 'Run again' : 'Run review'}
                </button>
              </div>
            </div>
            <div className="workspace">
              <CaseFile
                profile={profile}
                cases={cases}
                busy={locked}
                select={(id) => {
                  setCaseId(id)
                  fresh()
                }}
              />
              <div className="review">
                <Workflow run={current} inspect={inspect} expand={() => setModal('expand')} />
                <Results
                  key={current?.id}
                  run={current}
                  tab={tab}
                  switchTab={setTab}
                  decide={submit}
                  busy={busy}
                  error={error}
                />
              </div>
            </div>
          </>
        )}
      </main>
      {modal && (
        <Modal
          close={() => setModal(undefined)}
          title={
            modal === 'guide'
              ? 'Review guide'
              : modal === 'expand'
                ? 'Workflow overview'
                : roles[modal].name
          }
        >
          {modal === 'guide' ? (
            <Guide />
          ) : modal === 'expand' ? (
            <Workflow run={current} inspect={inspect} />
          ) : modal === 'supervisor' ? (
            <>
              <p>
                {roles[modal].goal} Each agent has two attempts with a five-second timeout per attempt.
              </p>
              {current && <Timeline trace={current.trace} />}
            </>
          ) : (
            <Findings run={current} actor={modal} />
          )}
        </Modal>
      )}
    </>
  )
}
