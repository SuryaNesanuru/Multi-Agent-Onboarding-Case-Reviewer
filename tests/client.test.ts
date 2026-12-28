import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { createElement } from 'react'
import { mockProvider } from '../server/agents.js'
import { createApp } from '../server/app.js'
import { Store } from '../server/store.js'
import { Supervisor } from '../server/supervisor.js'

test('React → HTTP → SQLite: approve, reopen history, switch mode and inspect a referral', async (t) => {
  const db = new Store(':memory:')
  const server = createApp(db, new Supervisor(db, mockProvider())).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port
  const dom = new JSDOM('<!doctype html><body></body>', { url })
  const { window } = dom
  window.scrollTo = () => {}
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  const nativeFetch = globalThis.fetch
  Object.assign(globalThis, {
    window,
    document: window.document,
    location: window.location,
    HTMLElement: window.HTMLElement,
    Node: window.Node,
    fetch: (path: string, options?: RequestInit) => nativeFetch(new URL(path, url), options),
  })
  // React DOM detects its environment on import.
  const { render, cleanup, screen, configure } = await import('@testing-library/react')
  configure({ asyncUtilTimeout: 5000 })
  const { userEvent } = await import('@testing-library/user-event')
  const { App } = await import('../client/App')
  t.after(() => {
    cleanup()
    window.close()
    server.close()
    db.db.close()
    globalThis.fetch = nativeFetch
  })
  const user = userEvent.setup({ document: window.document })
  const click = async (name: string | RegExp) => user.click(await screen.findByRole('button', { name }))
  render(createElement(App))
  await screen.findByText('Olivia Bennett')
  await click('Run review')
  await screen.findByText('Human decision required')
  await click('Approve')
  await user.type(await screen.findByRole('textbox'), 'Synthetic evidence verified')
  await click('Confirm approval')
  await screen.findByText('Approved by reviewer')
  await user.click(screen.getByRole('link', { name: 'Review history' }))
  await user.click(await screen.findByRole('link', { name: 'Olivia Bennett' }))
  await screen.findByText('Synthetic evidence verified')
  await click('Human approval required')
  await click(/Review on exception/)
  await click(/Select case/)
  await click(/Address mismatch/)
  await click('Run review')
  await screen.findByText('Refer for manual review')
  await click('Agent findings')
  await user.click(screen.getByText('Identity consistency'))
  await screen.findByText(/differs from document/)
  await click('Execution trace')
  await screen.findByText(/Exception detected/)
  assert.deepEqual(
    db.history().map((row) => row.state),
    ['pending', 'decided'],
  )
})
