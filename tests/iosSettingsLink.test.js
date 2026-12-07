import assert from 'node:assert/strict'
import test from 'node:test'
import { listenForSettingsLinks, SETTINGS_LINK_EVENT, takeSettingsLink } from '../src/iosSettingsLink.js'

// The app's route: the link kept, given once.
function appRoute(links = []) {
  const asked = []
  const fetchImpl = async (path, init) => {
    asked.push({ path, method: init.method, header: init.headers['X-Tafac-Ios'] })
    const settings = links.shift()
    if (settings === undefined) return { status: 204, json: async () => { throw new Error('no body') } }
    return { status: 200, json: async () => ({ settings }) }
  }
  return { fetchImpl, asked }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('the page takes the link once, through the app\'s own route', async () => {
  const route = appRoute(['eyJhIjoiYiJ9'])
  assert.equal(await takeSettingsLink(route.fetchImpl), 'eyJhIjoiYiJ9')
  assert.equal(await takeSettingsLink(route.fetchImpl), null)
  assert.deepEqual(route.asked[0], { path: '/__ios/settingslink', method: 'POST', header: '1' })

  // Whatever else the route says is no link.
  for (const answer of [{ status: 200, json: async () => ({ settings: 3 }) }, { status: 200, json: async () => ({}) }, { status: 404, json: async () => ({ settings: 'x' }) }]) {
    assert.equal(await takeSettingsLink(async () => answer), null)
  }
  assert.equal(await takeSettingsLink(async () => { throw new TypeError('Load failed') }), null)
})

test('the link that opened the app, then each one opened while it runs', async () => {
  const target = new EventTarget()
  const kept = ['first']
  const route = appRoute(kept)
  const links = []
  const stop = listenForSettingsLinks((encoded) => links.push(encoded), { target, active: true, fetchImpl: route.fetchImpl })
  // Asked as the page starts.
  await settle()
  assert.deepEqual(links, ['first'])

  // A link opened while the app runs: the app tells the page, which asks.
  kept.push('second')
  target.dispatchEvent(new Event(SETTINGS_LINK_EVENT))
  await settle()
  assert.deepEqual(links, ['first', 'second'])

  // Told with nothing kept (the link already taken): nothing.
  target.dispatchEvent(new Event(SETTINGS_LINK_EVENT))
  await settle()
  assert.deepEqual(links, ['first', 'second'])

  stop()
  kept.push('third')
  target.dispatchEvent(new Event(SETTINGS_LINK_EVENT))
  await settle()
  assert.deepEqual(links, ['first', 'second'])
  assert.equal(route.asked.length, 3)
})

test('nothing is asked outside the iOS app', async () => {
  const target = new EventTarget()
  const route = appRoute(['x'])
  const links = []
  listenForSettingsLinks((encoded) => links.push(encoded), { target, active: false, fetchImpl: route.fetchImpl })()
  target.dispatchEvent(new Event(SETTINGS_LINK_EVENT))
  await settle()
  assert.deepEqual(route.asked, [])
  assert.deepEqual(links, [])
})
