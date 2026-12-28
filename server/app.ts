import express from 'express'
import { actionSchema, requestSchema } from '../shared/schemas.js'
import { Supervisor, WorkflowError } from './supervisor.js'
import type { Store } from './store.js'

export function createApp(store: Store, supervisor: Supervisor) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '4kb' }))
  app.get('/api/cases', (_req, res) => res.json(store.cases()))
  app.get('/api/runs', (_req, res) => res.json(store.history()))
  app.get('/api/runs/:id', (req, res) => {
    const run = store.get(req.params.id)
    if (!run) throw new WorkflowError(404, 'Review not found.')
    res.json(run)
  })
  app.post('/api/runs', (req, res) => {
    const input = requestSchema.safeParse(req.body)
    if (!input.success) throw new WorkflowError(400, 'A case ID and valid autonomy mode are required.')
    res.status(202).json(supervisor.start(input.data))
  })
  app.post('/api/runs/:id/decision', (req, res) => {
    const input = actionSchema.safeParse(req.body)
    if (!input.success)
      throw new WorkflowError(400, 'Provide a decision and a reason of 5 to 300 characters.')
    res.json(supervisor.decide(req.params.id, input.data))
  })
  app.use('/api', () => {
    throw new WorkflowError(404, 'Endpoint not found.')
  })
  app.use(express.static('dist/web'))
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof WorkflowError) res.status(error.status).json({ error: error.message })
    else if (error.status === 400 || error.status === 413)
      res.status(error.status).json({ error: 'Invalid JSON or body too large.' })
    else {
      console.error(error)
      res.status(500).json({ error: 'Cannot complete request. Check review history before retrying.' })
    }
  }
  app.use(errors)
  return app
}
