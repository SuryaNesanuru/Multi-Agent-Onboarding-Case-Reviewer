import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { OnboardingCase, Run, Summary, Trace } from '../shared/contracts.js'
import { samples } from './samples.js'

export class Store {
  readonly db: DatabaseSync
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec(readFileSync('server/schema.sql', 'utf8'))
    const seed = this.db.prepare(
      'INSERT INTO cases (id,profile) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET profile=excluded.profile',
    )
    for (const profile of samples) seed.run(profile.id, JSON.stringify(profile))
  }
  cases(): OnboardingCase[] {
    return this.db
      .prepare('SELECT profile FROM cases ORDER BY id')
      .all()
      .map((row) => JSON.parse(String(row.profile)))
  }
  runningIds(caseId?: string): string[] {
    return this.db
      .prepare("SELECT id FROM runs WHERE state='running' AND (? IS NULL OR case_id=?)")
      .all(caseId ?? null, caseId ?? null)
      .map((row) => String(row.id))
  }
  history(): Summary[] {
    return this.db
      .prepare(
        `
      SELECT r.id, case_id AS caseId, mode, started_at AS startedAt, state,
        json_extract(profile,'$.name') AS name,
        coalesce(json_extract(reports,'$.recommendation.outcome'),json_extract(fallback,'$.outcome')) AS outcome,
        a.actor, a.at, a.decision, a.reason
      FROM runs r LEFT JOIN actions a ON r.id = a.run_id ORDER BY r.rowid DESC
    `,
      )
      .all()
      .map(
        ({ actor, at, decision, reason, outcome, ...fields }) =>
          ({
            ...fields,
            outcome: outcome ?? undefined,
            action: actor ? { by: actor, at, decision, reason } : undefined,
          }) as Summary,
      )
  }
  get(id: string): Run | undefined {
    const row = this.db.prepare('SELECT * FROM runs WHERE id=?').get(id)
    if (!row) return
    const action = this.db
      .prepare('SELECT actor AS "by", at, decision, reason FROM actions WHERE run_id=?')
      .get(id)
    const trace = this.db
      .prepare('SELECT at,actor,event,message,attempt FROM trace WHERE run_id=? ORDER BY seq')
      .all(id)
    return {
      id,
      caseId: String(row.case_id),
      mode: row.mode as Run['mode'],
      startedAt: String(row.started_at),
      profile: JSON.parse(String(row.profile)),
      reports: JSON.parse(String(row.reports)),
      fallback: row.fallback ? JSON.parse(String(row.fallback)) : undefined,
      state: row.state as Run['state'],
      action: action as Run['action'],
      trace: trace.map((t) => ({ ...t, attempt: t.attempt ?? undefined }) as Trace),
    }
  }

  // The state snapshot, action and corresponding event become visible together.
  save(run: Run, event: Trace) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db
        .prepare(
          `
        INSERT INTO runs (id, case_id, profile, mode, started_at, state, reports, fallback)
        VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET state=excluded.state, reports=excluded.reports, fallback=excluded.fallback
      `,
        )
        .run(
          run.id,
          run.caseId,
          JSON.stringify(run.profile),
          run.mode,
          run.startedAt,
          run.state,
          JSON.stringify(run.reports),
          run.fallback ? JSON.stringify(run.fallback) : null,
        )
      if (run.action) {
        const { by, at, decision, reason } = run.action
        this.db
          .prepare('INSERT INTO actions (run_id,at,actor,decision,reason) VALUES (?,?,?,?,?)')
          .run(run.id, at, by, decision, reason)
      }
      this.db
        .prepare('INSERT INTO trace (run_id,at,actor,event,message,attempt) VALUES (?,?,?,?,?,?)')
        .run(run.id, event.at, event.actor, event.event, event.message, event.attempt ?? null)
      this.db.exec('COMMIT')
      run.trace.push(event)
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}
