import { createApp } from './app.js'
import { mockProvider } from './agents.js'
import { Store } from './store.js'
import { Supervisor } from './supervisor.js'

const port = Number(process.env.PORT ?? 3001)
const db = new Store(process.env.DB_PATH || './data/caseflow.sqlite')
const delay = Number(process.env.AGENT_DELAY_MS ?? 650)
const supervisor = new Supervisor(db, mockProvider(delay))
const app = createApp(db, supervisor)
app.listen(port, '127.0.0.1', () => {
  supervisor.recover()
  console.log('Caseflow listening at http://127.0.0.1:' + port)
})
