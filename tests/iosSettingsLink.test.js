import assert from 'node:assert/strict'
import test from 'node:test'
import { isSettingsLinkHeld, listenForSettingsLinks, SETTINGS_LINK_EVENT, settingsImportQuestion, takeSettingsLink } from '../src/iosSettingsLink.js'
import { ONBOARDING_DONE, ONBOARDING_STARTED, readOnboarding, resolveOnboardingStep, writeOnboarding } from '../src/iosOnboarding.js'
import { setRegister } from '../src/register.js'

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

function createStorage() {
  const map = new Map()
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) }
}

test('the question waits for the first launch\'s story, and the reload after it never shows the story again', () => {
  // Before the first session check: what the first launch shows isn't known.
  assert.equal(isSettingsLinkHeld({ checked: false, step: null }), true)

  // A first launch, as the app opened by the link finds it.
  const storage = createStorage()
  const first = resolveOnboardingStep({ stored: readOnboarding(storage) })
  assert.equal(first.step, 'story')
  assert.equal(isSettingsLinkHeld({ checked: true, step: first.step }), true)

  // The story over, or skipped with « Passer » (leaveStory): its end stored.
  writeOnboarding(ONBOARDING_STARTED, storage)
  const after = resolveOnboardingStep({ stored: readOnboarding(storage) })
  assert.equal(after.step, 'university')
  assert.equal(isSettingsLinkHeld({ checked: true, step: after.step }), false)

  // « Importer »: the page loads again, past the story.
  const reloaded = resolveOnboardingStep({ stored: readOnboarding(storage), hasUniversity: true })
  assert.notEqual(reloaded.step, 'story')

  // The other steps, or none, don't hold it.
  for (const step of ['university', 'signin', 'group', 'notifications', null]) {
    assert.equal(isSettingsLinkHeld({ checked: true, step }), false, String(step))
  }
  assert.equal(resolveOnboardingStep({ stored: ONBOARDING_DONE }).step, null)
})

test('the question, in the student\'s register, with what would come over', () => {
  setRegister('vous')
  assert.deepEqual(settingsImportQuestion(['l-ent:establishment', 'l-ent:local-pins']), {
    title: 'Importer vos réglages du site ?',
    message: 'Établissement et Favoris',
    buttons: [
      { id: 'cancel', label: 'Annuler', style: 'cancel' },
      { id: 'import', label: 'Importer', preferred: true },
    ],
  })
  setRegister('tu')
  assert.equal(settingsImportQuestion(['l-ent:weather-city']).title, 'Importer tes réglages du site ?')
  assert.equal(settingsImportQuestion(['l-ent:weather-city']).message, 'Quelques réglages')
  setRegister('vous')
  assert.deepEqual(settingsImportQuestion([]), { title: 'Rien à importer', message: 'L’app a déjà ces réglages', buttons: [{ id: 'ok', label: 'OK' }] })
})
