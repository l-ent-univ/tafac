import assert from 'node:assert/strict'
import test from 'node:test'
import { SESSION_CHANGED_EVENT, watchSessionChanged } from '../src/sessionChanged.js'

// A page: what it shows, and what it asked.
function page({ signedIn }) {
  const win = new EventTarget()
  const asked = []
  const stop = watchSessionChanged({
    isSignedIn: () => signedIn,
    checkSession: () => { asked.push('session') },
    askAccount: () => { asked.push('account') },
    refreshShown: () => { asked.push('shown') },
  }, win)
  const tell = async () => {
    win.dispatchEvent(new Event(SESSION_CHANGED_EVENT))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  return { asked, stop, tell }
}

test('on its login form, the page checks its session again', async () => {
  const { asked, tell } = page({ signedIn: false })
  await tell()
  assert.deepEqual(asked, ['session'])
})

test('signed in, the page asks again for its account and what it shows', async () => {
  const { asked, tell } = page({ signedIn: true })
  await tell()
  assert.deepEqual(asked.sort(), ['account', 'shown'])
})

test('a question that fails holds nothing, and the page stops listening when asked', async () => {
  const win = new EventTarget()
  let shown = 0
  const stop = watchSessionChanged({
    isSignedIn: () => true,
    checkSession: () => {},
    askAccount: () => Promise.reject(new Error('not now')),
    refreshShown: () => { shown += 1 },
  }, win)
  win.dispatchEvent(new Event(SESSION_CHANGED_EVENT))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(shown, 1)
  stop()
  win.dispatchEvent(new Event(SESSION_CHANGED_EVENT))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(shown, 1)
})
