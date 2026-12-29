import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mockProvider } from '../server/agents.js'
import { samples } from '../server/samples.js'
import { Store } from '../server/store.js'
import { Supervisor, WorkflowError } from '../server/supervisor.js'
import { actionSchema, requestSchema } from '../shared/schemas.js'

interface Snapshots {
  load(key: string): Promise<{ data: ArrayBuffer; etag?: string } | null>
  save(key: string, data: ArrayBuffer, etag?: string): Promise<boolean>
}

// Per-browser, unguessable session handles for a public, synthetic demonstration.
const sessionPattern = /(?:^|;\s*)__Host-caseflow=([0-9a-f-]{36})(?:;|$)/
const response = (data: unknown, status = 200, cookie?: string) =>
  Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      ...(cookie
        ? {
            'Set-Cookie':
              '__Host-caseflow=' +
              cookie +
              '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800',
          }
        : {}),
    },
  })

async function parseBody(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
    throw new WorkflowError(415, 'Send JSON.')
  const text = await request.text()
  if (Buffer.byteLength(text) > 4096) throw new WorkflowError(413, 'Request too large.')
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new WorkflowError(400, 'Invalid JSON.')
  }
}

export async function reviewRequest(request: Request, snapshots: Snapshots) {
  const { pathname } = new URL(request.url)
  const write = request.method === 'POST'
  if (!write && request.method !== 'GET') return response({ error: 'Method not allowed.' }, 405)
  if (!write && pathname === '/api/cases') return response(samples)
  const route = pathname.match(/^\/api\/runs(?:\/([0-9a-f-]{36})(\/decision)?)?$/)
  if (!route || Boolean(route[2]) !== (write && Boolean(route[1])))
    return response({ error: 'Endpoint not found.' }, 404)

  const id = route[1]
  const cookie = request.headers.get('cookie')?.match(sessionPattern)?.[1]
  const key = cookie ?? randomUUID()
  const dir = mkdtempSync(join(tmpdir(), 'caseflow-'))
  const path = join(dir, 'reviews.sqlite')
  try {
    const body = write ? await parseBody(request) : null
    const snapshot = cookie ? await snapshots.load(key) : null
    if (snapshot) writeFileSync(path, new Uint8Array(snapshot.data))
    const store = new Store(path)
    let result
    try {
      if (!write) {
        if (!id) return response(store.history())
        const run = store.get(id)
        if (!run) throw new WorkflowError(404, 'Review not found.')
        return response(run)
      }
      const supervisor = new Supervisor(store, mockProvider())
      if (id) {
        const action = actionSchema.safeParse(body)
        if (!action.success)
          throw new WorkflowError(400, 'Provide a decision and a reason of 5 to 300 characters.')
        result = supervisor.decide(id, action.data)
      } else {
        const input = requestSchema.safeParse(body)
        if (!input.success)
          throw new WorkflowError(400, 'A case ID and valid autonomy mode are required.')
        result = await supervisor.runToCompletion(input.data)
      }
    } finally {
      // Closing the last SQLite connection checkpoints WAL into the snapshot.
      store.db.close()
    }
    const data = new Uint8Array(readFileSync(path)).buffer
    if (!(await snapshots.save(key, data, snapshot?.etag)))
      throw new WorkflowError(409, 'Review history changed in another tab. Refresh and retry.')
    return response(result, id ? 200 : 201, key)
  } catch (error) {
    if (error instanceof WorkflowError) return response({ error: error.message }, error.status)
    console.error('Review storage failed', error instanceof Error ? error.name : 'Unknown error')
    return response({ error: 'Review storage unavailable. Check history before retrying.' }, 503)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
