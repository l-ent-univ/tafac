import assert from 'node:assert/strict'
import test from 'node:test'
import { BDE_ENABLED_KEY, forgetBdeEnabledForTests, isBdeEnabled, isClosed, leaveIfClosed, setBdeEnabled, watchBdeEnabled } from '../src/bdeEnabled.js'

// A browser's storage, for a page that starts.
function withStorage(kept = {}) {
  const items = new Map(Object.entries(kept))
  globalThis.localStorage = {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => { items.set(key, String(value)) },
    removeItem: (key) => { items.delete(key) },
  }
  forgetBdeEnabledForTests()
  return items
}

test('closed until a session check says the bureaux are open', () => {
  withStorage()
  assert.equal(isBdeEnabled(), false)
  setBdeEnabled(true)
  assert.equal(isBdeEnabled(), true)
  // Only `true` opens them: an answer that says nothing closes them.
  for (const said of [undefined, null, false, 'true', 1]) {
    setBdeEnabled(true)
    setBdeEnabled(said)
    assert.equal(isBdeEnabled(), false, String(said))
  }
})

test('the last answer is what the next page starts with', () => {
  const items = withStorage()
  setBdeEnabled(true)
  assert.equal(items.get(BDE_ENABLED_KEY), '1')
  forgetBdeEnabledForTests()
  assert.equal(isBdeEnabled(), true)
  setBdeEnabled(false)
  assert.equal(items.has(BDE_ENABLED_KEY), false)
  forgetBdeEnabledForTests()
  assert.equal(isBdeEnabled(), false)
})

test('what follows it is told at each change, and only then', () => {
  withStorage()
  let told = 0
  const stop = watchBdeEnabled(() => { told += 1 })
  setBdeEnabled(false)
  assert.equal(told, 0)
  setBdeEnabled(true)
  setBdeEnabled(true)
  assert.equal(told, 1)
  setBdeEnabled(false)
  assert.equal(told, 2)
  stop()
  setBdeEnabled(true)
  assert.equal(told, 2)
})

test('without a storage, known for the page only', () => {
  delete globalThis.localStorage
  forgetBdeEnabledForTests()
  assert.equal(isBdeEnabled(), false)
  setBdeEnabled(true)
  assert.equal(isBdeEnabled(), true)
})

test('a server without the bureaux sends its panel and invitations back to Tafac', () => {
  const closed = { ok: false, status: 404, data: { ok: false, disabled: true, feature: 'bde' } }
  assert.equal(isClosed(closed), true)
  // An invitation that no longer exists, a refusal, an answer: not that.
  for (const other of [{ ok: false, status: 404, data: { error: 'not_found' } }, { ok: false, status: 403, data: { error: 'forbidden' } }, { ok: true, status: 200, data: { disabled: true } }, { ok: false, status: 0, data: null }]) {
    assert.equal(isClosed(other), false)
  }
  const gone = []
  const win = { location: { replace: (to) => gone.push(to) } }
  assert.equal(leaveIfClosed(closed, win), true)
  assert.equal(leaveIfClosed({ ok: false, status: 401, data: null }, win), false)
  assert.deepEqual(gone, ['/'])
})
