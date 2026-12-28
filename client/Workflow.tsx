import { Maximize2, Workflow as WorkflowIcon } from 'lucide-react'
import type { AgentId, Run } from '../shared/contracts'
import { Badge, names, stepFor, Step, Tile } from './ui'

type Node = AgentId | 'supervisor'
interface Props {
  run?: Run
  inspect: (actor: Node) => void
  expand?: () => void
}

function Wires({ reverse, active }: { reverse?: boolean; active: boolean }) {
  return (
    <svg
      aria-hidden
      className={'wires' + (reverse ? ' reverse' : '') + (active ? ' active' : '')}
      viewBox="0 0 100 300"
      preserveAspectRatio="none"
    >
      <path d="M0 150H100 M10 150 Q50 150 50 123 V77 Q50 50 88 50 H100 M10 150 Q50 150 50 177 V223 Q50 250 88 250 H100" />
    </svg>
  )
}
export function Workflow({ run, inspect, expand }: Props) {
  function node(actor: Node) {
    const side = actor === 'supervisor' || actor === 'recommendation'
    const state = stepFor(actor, run)
    return (
      <button
        className={'node ' + actor + (side ? ' side ' : ' ') + state}
        key={actor}
        onClick={() => inspect(actor)}
      >
        <Tile actor={actor} />
        <span>
          <strong>{names[actor]}</strong>
          {side && !run ? (
            <small>{actor === 'supervisor' ? 'Orchestrator' : 'Final output'}</small>
          ) : run ? (
            <Step actor={actor} run={run} />
          ) : (
            <small>
              {
                {
                  documents: 'Completeness',
                  identity: 'Consistency',
                  risk: 'Risk indicators',
                  supervisor: '',
                  recommendation: '',
                }[actor]
              }
            </small>
          )}
        </span>
      </button>
    )
  }
  return (
    <section className="card workflow">
      <div className="card-head">
        <h2>
          <WorkflowIcon /> Agent workflow
        </h2>
        <div className="line">
          <Badge run={run} />
          {expand && (
            <button className="icon" onClick={expand} aria-label="Expand workflow">
              <Maximize2 />
            </button>
          )}
        </div>
      </div>
      <div className="graph">
        <div className="diagram">
          {node('supervisor')}
          <Wires
            active={run?.state === 'running' && !run.trace.some((e) => e.actor === 'recommendation')}
          />
          <div className="specialists">
            {node('documents')}
            {node('identity')}
            {node('risk')}
          </div>
          <Wires
            reverse
            active={run?.state === 'running' && run.trace.some((e) => e.actor === 'recommendation')}
          />
          {node('recommendation')}
        </div>
      </div>
    </section>
  )
}
