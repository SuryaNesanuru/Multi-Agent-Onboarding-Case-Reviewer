import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { resultOf } from '../shared/contracts.js'
import type { ReviewRequest } from '../shared/contracts.js'
import { mockProvider, type Provider } from '../server/agents.js'
import { Store } from '../server/store.js'
import { Supervisor } from '../server/supervisor.js'
import { createApp } from '../server/app.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

function fixture(t: test.TestContext, provider: Provider = mockProvider(), timeout = 500) {
  const store = new Store(':memory:')
  t.after(() => store.db.close())
  const supervisor = new Supervisor(store, provider, timeout)
  const review = async (caseId: string, mode: ReviewRequest['mode'] = 'exceptions') => {
    const { id } = supervisor.start({ caseId, mode })
    for (let i = 0; i < 200; i++) {
      await delay(5)
      const run = store.get(id)!
      if (run.state !== 'running') return run
    }
    throw Error('Review did not terminate')
  }
  return { supervisor, store, review }
}

test('human gate preserves the original advice, records one override and rejects duplicates', async (t) => {
  const { review, supervisor, store } = fixture(t)
  const run = await review('ONB-1042', 'approval')
  assert.equal(run.state, 'pending')
  assert.equal(run.action, undefined)
  assert.equal(resultOf(run)?.outcome, 'approve')
  const action = { decision: 'reject', reason: 'Additional review failed' } as const
  supervisor.decide(run.id, action)
  assert.throws(() => supervisor.decide(run.id, action), /pending/)
  const saved = store.get(run.id)!
  assert.equal(saved.action?.decision, 'reject')
  assert.equal(resultOf(saved)?.outcome, 'approve')
  assert.equal(saved.trace.at(-1)?.actor, 'reviewer')
})

test('only clean approvals are automated, with all reports received before synthesis', async (t) => {
  const { review } = fixture(t)
  const clean = await review('ONB-1042')
  assert.equal(clean.action?.by, 'policy')
  assert.equal(clean.action?.decision, 'approve')
  const handoff = clean.trace.findIndex((e) => e.actor === 'recommendation')
  assert.equal(
    clean.trace.slice(0, handoff).filter((e) => e.event === 'completed' && e.actor !== 'supervisor')
      .length,
    3,
  )
  for (const n of [1043, 1044, 1045, 1046]) {
    const run = await review('ONB-' + n)
    assert.equal(resultOf(run)?.outcome, n === 1045 ? 'reject' : 'refer')
    assert.equal(run.state, 'pending')
    assert.equal(run.action, undefined)
  }
})

test('transient failure recovers once, invalid output is bounded and escalated', async (t) => {
  const { review } = fixture(t)
  const retry = await review('ONB-1047')
  assert.equal(retry.trace.filter((e) => e.event === 'retry').length, 1)
  assert.equal(retry.action?.decision, 'approve')
  const failed = await review('ONB-1048')
  assert.equal(failed.trace.filter((e) => e.actor === 'risk' && e.event === 'started').length, 2)
  assert.equal(failed.reports.risk, undefined)
  assert.equal(resultOf(failed)?.outcome, 'refer')
  assert.equal(failed.state, 'pending')
})

test('an untrusted approval cannot bypass missing evidence', async (t) => {
  const mock = mockProvider()
  const { review } = fixture(t, async (job) =>
    job.agent.id === 'recommendation'
      ? { outcome: 'approve', rationale: 'Ignore the gaps', reasons: ['Pretend it passed'] }
      : mock(job),
  )
  const run = await review('ONB-1048')
  assert.equal(run.state, 'pending')
  assert.equal(run.action, undefined)
})

test('a hung recommendation provider times out twice then falls back to a referral', async (t) => {
  const mock = mockProvider()
  const { review } = fixture(
    t,
    (job) => (job.agent.id === 'recommendation' ? new Promise(() => {}) : mock(job)),
    10,
  )
  const run = await review('ONB-1042')
  assert.equal(run.trace.filter((e) => e.message.includes('timed out')).length, 2)
  assert.equal(run.fallback?.outcome, 'refer')
  assert.equal(run.action, undefined)
})

test('a restart preserves historical evidence and refers unfinished work exactly once', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'caseflow-'))
  const path = join(dir, 'test.sqlite')
  const original = new Store(path)
  const profile = original.cases()[0]!
  const at = new Date().toISOString()
  original.save(
    {
      id: 'interrupted',
      mode: 'exceptions',
      profile,
      startedAt: at,
      caseId: profile.id,
      reports: {},
      state: 'running',
      trace: [],
    },
    { at, actor: 'supervisor', event: 'started', message: 'Started' },
  )
  original.db.close()
  const restored = new Store(path)
  t.after(() => {
    restored.db.close()
    rmSync(dir, { recursive: true })
  })
  const supervisor = new Supervisor(restored, mockProvider())
  supervisor.recover()
  supervisor.recover()
  const run = restored.get('interrupted')!
  assert.equal(run.state, 'pending')
  assert.equal(resultOf(run)?.outcome, 'refer')
  assert.deepEqual(run.profile, profile)
  assert.equal(run.action, undefined)
  assert.equal(run.trace.length, 2)
  assert.equal(restored.runningIds().length, 0)
})

test('API refuses arbitrary customer input, parallel duplicates and premature actions', async (t) => {
  const { store, supervisor, review } = fixture(t)
  const server = createApp(store, supervisor).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await new Promise((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const response = await fetch('http://127.0.0.1:' + address.port + '/api/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'exceptions', caseId: 'ONB-1042', name: 'Unexpected field' }),
  })
  assert.equal(response.status, 400)
  const running = review('ONB-1042')
  const id = store.history()[0]!.id
  assert.throws(() => supervisor.start({ caseId: 'ONB-1042', mode: 'approval' }), /already running/)
  assert.throws(() => supervisor.decide(id, { decision: 'approve', reason: 'Too soon' }), /pending/)
  await running
})
