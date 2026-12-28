import { useState } from 'react'
import { ArrowRight, ChevronRight, Search } from 'lucide-react'
import type { Summary } from '../shared/contracts'
import { modes } from '../shared/contracts'
import { Badge, outcomes } from './ui'

export function History({ rows }: { rows: Summary[] }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const results = rows.filter(
    (row) =>
      (filter === 'all' || row.state === filter) &&
      (row.caseId + ' ' + row.name).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Review history</h1>
          <p>Reopen a review to inspect the evidence or record a pending decision.</p>
        </div>
        <a className="primary" href="#review">
          New review <ArrowRight />
        </a>
      </div>
      <section className="card history">
        <div className="filters">
          <label className="secondary">
            <Search />
            <input
              placeholder="Search by case ID or name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            className="secondary"
            aria-label="Filter by status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="pending">Awaiting decision</option>
            <option value="running">Running</option>
            <option value="decided">Decided</option>
          </select>
        </div>
        {results.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Started</th>
                  <th>Autonomy mode</th>
                  <th>Recommendation</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {results.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => {
                      location.hash = 'run/' + row.id
                    }}
                  >
                    <td>
                      <a href={'#run/' + row.id}>{row.name}</a>
                      <p>{row.caseId}</p>
                    </td>
                    <td>{new Date(row.startedAt).toLocaleString('en-GB')}</td>
                    <td>{modes[row.mode]}</td>
                    <td>{row.outcome ? outcomes[row.outcome] : '—'}</td>
                    <td>
                      <Badge run={row} />
                    </td>
                    <td>
                      <ChevronRight />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            {rows.length ? 'No matching reviews.' : 'Run your first review to see it here.'}
          </div>
        )}
      </section>
    </>
  )
}
