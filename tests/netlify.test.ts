import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reviewRequest } from '../netlify/review-request.js'

test('Netlify restores SQLite after cold starts, isolates browsers and rejects conflicting saves', async () => {
  const data = new Map<string, { data: ArrayBuffer; etag: string }>()
  const snapshots = {
    async load(key: string) {
      return data.get(key) ?? null
    },
    async save(key: string, bytes: ArrayBuffer, etag?: string) {
      if (data.get(key)?.etag !== etag) return false
      data.set(key, { data: bytes, etag: String(Number(etag ?? '0') + 1) })
      return true
    },
  }
  const call = (path: string, cookie = '', body?: object) =>
    reviewRequest(
      new Request('https://demo.invalid/api/' + path, {
        headers: { cookie, 'Content-Type': 'application/json' },
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
      }),
      snapshots,
    )
  assert.equal((await (await call('cases')).json()).length, 7)
  const created = await call('runs', '', { caseId: 'ONB-1042', mode: 'approval' })
  assert.equal(created.status, 201)
  const run = await created.json()
  assert.equal(run.state, 'pending')
  const cookie = created.headers.get('set-cookie')!.split(';')[0]!
  assert.match(cookie, /^__Host-caseflow=/)
  const url = 'runs/' + run.id
  assert.equal((await call(url)).status, 404)
  assert.deepEqual(await (await call('runs')).json(), [])
  assert.deepEqual(await (await call(url, cookie)).json(), run)
  const decisions = await Promise.all(
    ['approve', 'reject'].map((decision) =>
      call(url + '/decision', cookie, { decision, reason: 'Synthetic decision' }),
    ),
  )
  assert.deepEqual(decisions.map((response) => response.status).sort(), [200, 409])
  const saved = await (await call(url, cookie)).json()
  assert.equal(saved.state, 'decided')
  assert.equal(saved.trace.filter((row: { actor: string }) => row.actor === 'reviewer').length, 1)
  const auto = await call('runs', cookie, { caseId: 'ONB-1042', mode: 'exceptions' })
  assert.equal((await auto.json()).action.by, 'policy')
  assert.equal((await (await call('runs', cookie)).json()).length, 2)
})
