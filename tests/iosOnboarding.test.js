import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ONBOARDING_DONE,
  ONBOARDING_KEY,
  ONBOARDING_REPLAY,
  ONBOARDING_STARTED,
  allNotificationsOn,
  describeOnboardingNotifications,
  listNotificationKinds,
  readOnboarding,
  readPreviewCommand,
  resolveOnboardingStep,
  storyDragSkips,
  storyDragStarts,
  storyTap,
  storyTapSide,
  writeOnboarding,
} from '../src/iosOnboarding.js'

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  }
}

test('the first launch is kept under its own key', () => {
  assert.ok(ONBOARDING_KEY.startsWith('l-ent:'))
  const storage = memoryStorage()
  assert.equal(readOnboarding(storage), null)
  writeOnboarding(ONBOARDING_STARTED, storage)
  assert.equal(readOnboarding(storage), ONBOARDING_STARTED)
  writeOnboarding(ONBOARDING_DONE, storage)
  assert.equal(readOnboarding(storage), ONBOARDING_DONE)
  writeOnboarding(null, storage)
  assert.equal(readOnboarding(storage), null)
})

test('a value it never wrote, or a storage that throws, reads as nothing', () => {
  assert.equal(readOnboarding(memoryStorage({ [ONBOARDING_KEY]: 'signin' })), null)
  const broken = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() {} }
  assert.equal(readOnboarding(broken), null)
  assert.doesNotThrow(() => writeOnboarding(ONBOARDING_DONE, broken))
})

test('a first launch starts on the story', () => {
  assert.deepEqual(resolveOnboardingStep({ stored: null }), { step: 'story', store: null })
})

test('an install from before it never sees it', () => {
  assert.deepEqual(resolveOnboardingStep({ stored: null, authenticated: true, hasUniversity: true }), { step: null, store: ONBOARDING_DONE })
  assert.deepEqual(resolveOnboardingStep({ stored: null, hadChoice: true, hasUniversity: true }), { step: null, store: ONBOARDING_DONE })
})

test('past the story: the university, then the sign-in once the page runs for one', () => {
  assert.deepEqual(resolveOnboardingStep({ stored: ONBOARDING_STARTED }), { step: 'university', store: ONBOARDING_STARTED })
  // The reload after a university is picked: hadChoice is then true too.
  assert.deepEqual(resolveOnboardingStep({ stored: ONBOARDING_STARTED, hasUniversity: true, hadChoice: true }), { step: 'signin', store: ONBOARDING_STARTED })
})

test('signed in during the first launch: the notifications, also after a reload', () => {
  assert.deepEqual(
    resolveOnboardingStep({ stored: ONBOARDING_STARTED, authenticated: true, hasUniversity: true }),
    { step: 'notifications', store: ONBOARDING_STARTED },
  )
})

test('the session lost on the notifications goes back to the sign-in', () => {
  assert.equal(resolveOnboardingStep({ stored: ONBOARDING_STARTED, authenticated: false, hasUniversity: true }).step, 'signin')
})

test('signed in without a group: the group first, then the notifications once one is kept', () => {
  const signedIn = { stored: ONBOARDING_STARTED, authenticated: true, hasUniversity: true }
  assert.deepEqual(resolveOnboardingStep({ ...signedIn, needsGroup: true }), { step: 'group', store: ONBOARDING_STARTED })
  assert.equal(resolveOnboardingStep({ ...signedIn, needsGroup: false }).step, 'notifications')
  // The demo account, nothing to offer after it: the group still comes first.
  assert.equal(resolveOnboardingStep({ ...signedIn, needsGroup: true, skipNotifications: true }).step, 'group')
  assert.deepEqual(resolveOnboardingStep({ ...signedIn, skipNotifications: true }), { step: null, store: ONBOARDING_DONE })
})

test('no group asked before the sign-in, nor of an install from before', () => {
  assert.equal(resolveOnboardingStep({ stored: ONBOARDING_STARTED, hasUniversity: true, needsGroup: true }).step, 'signin')
  assert.deepEqual(resolveOnboardingStep({ stored: null, authenticated: true, hasUniversity: true, needsGroup: true }), { step: null, store: ONBOARDING_DONE })
  assert.deepEqual(resolveOnboardingStep({ stored: ONBOARDING_DONE, authenticated: true, needsGroup: true }), { step: null, store: ONBOARDING_DONE })
})

test('nothing to offer on the notifications ends the first launch', () => {
  assert.deepEqual(
    resolveOnboardingStep({ stored: ONBOARDING_STARTED, authenticated: true, hasUniversity: true, skipNotifications: true }),
    { step: null, store: ONBOARDING_DONE },
  )
})

test('once done it never shows again', () => {
  for (const authenticated of [true, false]) {
    assert.deepEqual(resolveOnboardingStep({ stored: ONBOARDING_DONE, authenticated, preview: true }), { step: null, store: ONBOARDING_DONE })
  }
})

test('the preview shows the story to someone signed in', () => {
  assert.equal(resolveOnboardingStep({ stored: null, authenticated: true, hadChoice: true, preview: true }).step, 'story')
})

test('asked again from Mon compte: the story, signed in or not, then the steps left', () => {
  for (const authenticated of [true, false]) {
    assert.deepEqual(resolveOnboardingStep({ stored: ONBOARDING_REPLAY, authenticated, hasUniversity: true, hadChoice: true }), { step: 'story', store: ONBOARDING_REPLAY })
  }
  // The story left (stored `started`): what a signed-in student has left.
  assert.equal(resolveOnboardingStep({ stored: ONBOARDING_STARTED, authenticated: true, hasUniversity: true }).step, 'notifications')
})

test('the replay is read back from storage', () => {
  const storage = new Map()
  const store = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) }
  writeOnboarding(ONBOARDING_REPLAY, store)
  assert.equal(readOnboarding(store), ONBOARDING_REPLAY)
})

test('a tap on the left half goes back, on the right half forward', () => {
  assert.equal(storyTapSide(10, 390), 'previous')
  assert.equal(storyTapSide(194, 390), 'previous')
  assert.equal(storyTapSide(195, 390), 'next')
  assert.equal(storyTapSide(380, 390), 'next')
})

test('the first page tapped back starts over, the last tapped forward ends the story', () => {
  assert.deepEqual(storyTap(2, 'next', 6), { index: 3, restart: false, over: false })
  assert.deepEqual(storyTap(2, 'previous', 6), { index: 1, restart: false, over: false })
  assert.deepEqual(storyTap(0, 'previous', 6), { index: 0, restart: true, over: false })
  assert.deepEqual(storyTap(5, 'next', 6), { index: 5, restart: false, over: true })
})

test('a drag is a move down, more down than sideways', () => {
  assert.equal(storyDragStarts(0, 11), false)
  assert.equal(storyDragStarts(2, 14), true)
  assert.equal(storyDragStarts(30, 14), false)
  assert.equal(storyDragStarts(0, -40), false)
})

test('let go far enough or fast enough, the story is skipped', () => {
  assert.equal(storyDragSkips(120, 900), true)
  assert.equal(storyDragSkips(60, 900), false)
  // A flick: short but fast.
  assert.equal(storyDragSkips(60, 80), true)
  // Too short to be meant, however fast.
  assert.equal(storyDragSkips(14, 5), false)
  assert.equal(storyDragSkips(-80, 50), false)
})

const ready = { available: true, secondFactor: false, permission: 'undetermined', refresh: 'available', grades: false, absences: false, mail: false, moodle: false, planning: false }

test('the kinds a university has, in the settings’ order', () => {
  assert.deepEqual(listNotificationKinds({ mail: true, grades: true, planning: true, moodle: false, absences: false, demo: false }), ['grades', 'planning', 'mail'])
  assert.deepEqual(listNotificationKinds(null), [])
  assert.deepEqual(allNotificationsOn(['grades', 'mail']), { grades: true, mail: true })
})

test('nothing on yet: everything can be switched on at once', () => {
  assert.deepEqual(describeOnboardingNotifications(ready), { disabled: false, note: null, action: 'enable' })
})

test('one on: the step only waits to be left', () => {
  assert.equal(describeOnboardingNotifications({ ...ready, permission: 'granted', mail: true }).action, 'continue')
  // A kind the university doesn't have doesn't count.
  assert.equal(describeOnboardingNotifications({ ...ready, mail: true }, { kinds: ['grades'] }).action, 'enable')
})

test('what can’t be switched on is said, and the step goes on', () => {
  assert.deepEqual(
    describeOnboardingNotifications({ ...ready, available: false, secondFactor: true }),
    { disabled: true, note: 'Incompatible avec la double authentification', action: 'continue' },
  )
  assert.deepEqual(
    describeOnboardingNotifications({ ...ready, permission: 'denied' }),
    { disabled: true, note: 'Notifications refusées dans les réglages de l’iPhone', action: 'continue' },
  )
  // The app didn't answer.
  assert.deepEqual(describeOnboardingNotifications(null), { disabled: true, note: 'Indisponible pour cette connexion', action: 'continue' })
  // Not asked yet: nothing is said before the answer.
  assert.deepEqual(describeOnboardingNotifications(null, { asked: false }), { disabled: true, note: null, action: 'continue' })
})

test('background refresh off is said, the choice stays the student’s', () => {
  const described = describeOnboardingNotifications({ ...ready, refresh: 'denied' })
  assert.equal(described.disabled, false)
  assert.equal(described.action, 'enable')
  assert.ok(described.note && !described.note.endsWith('.'))
})

test('the preview’s address', () => {
  assert.equal(readPreviewCommand(''), null)
  assert.equal(readPreviewCommand('?page=1'), null)
  assert.equal(readPreviewCommand('?onboarding'), 'story')
  assert.equal(readPreviewCommand('?onboarding=1'), 'story')
  assert.equal(readPreviewCommand('?onboarding=steps'), 'steps')
  assert.equal(readPreviewCommand('?a=b&onboarding=off'), 'off')
})
