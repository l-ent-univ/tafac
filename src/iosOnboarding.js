// iOS app: the first launch (docs/IOS-ONBOARDING.md). Before anyone is
// signed in, a story of what the app does, then the university, the
// sign-in, the group and the notifications, once. This is its logic, pure (the storage
// and the app's answers are passed in): which step shows, what a touch on
// the story does, what the notifications' step offers. The screens are
// src/components/IosOnboarding.jsx, the page's side src/useIosOnboarding.js.
// Tested in tests/iosOnboarding.test.js.

import { describeIosNotifications } from './iosNotifications.js'

// Where the first launch is: nothing while it hasn't started (the story is
// still to see), `started` once the story is over, `done` for good;
// `replay` when asked again from Réglages › À propos (« Revoir la présentation »):
// the story once more, then the steps a signed-in student has left.
export const ONBOARDING_KEY = 'l-ent:ios-onboarding'
export const ONBOARDING_STARTED = 'started'
export const ONBOARDING_DONE = 'done'
export const ONBOARDING_REPLAY = 'replay'
const STARTED = ONBOARDING_STARTED
const DONE = ONBOARDING_DONE
const REPLAY = ONBOARDING_REPLAY

export function readOnboarding(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(ONBOARDING_KEY)
    return value === STARTED || value === DONE || value === REPLAY ? value : null
  } catch {
    return null
  }
}

export function writeOnboarding(value, storage = globalThis.localStorage) {
  try {
    if (value) storage?.setItem(ONBOARDING_KEY, value)
    else storage?.removeItem(ONBOARDING_KEY)
  } catch {
    // Storage blocked: the first launch lasts for this page only.
  }
}

// The step to show, and what to store for it (`store`: as it is when
// nothing changes). The step is worked out from what the page knows rather
// than stored, so a reload (a university picked, a sign-in to another
// university) or a relaunch lands on the right one:
//   stored         what readOnboarding() gave
//   authenticated  somebody is signed in
//   hasUniversity  the page runs for a university (not the picker's neutral
//                  config)
//   hadChoice      a university was already picked when the page started,
//                  on a server with several: an install from before this
//   needsGroup     signed in, and no group for the planning yet: none kept
//                  on this device, none found for the student (yet: their
//                  profile may still be loading)
//   skipNotifications  nothing to offer on the notifications' step (the
//                  demo account, a university with none of the kinds)
//   preview        development's preview: the story shows whatever the
//                  page's state
export function resolveOnboardingStep({
  stored = null,
  authenticated = false,
  hasUniversity = false,
  hadChoice = false,
  needsGroup = false,
  skipNotifications = false,
  preview = false,
}) {
  if (stored === DONE) return { step: null, store: DONE }
  // Asked again: the story, whoever is signed in; then as after a first
  // story (leaving it stores `started`).
  if (stored === REPLAY) return { step: 'story', store: REPLAY }
  if (stored !== STARTED) {
    // Never shown. To someone who already uses the app, it never is.
    if (!preview && (authenticated || hadChoice)) return { step: null, store: DONE }
    return { step: 'story', store: null }
  }
  if (authenticated) {
    if (needsGroup) return { step: 'group', store: STARTED }
    return skipNotifications ? { step: null, store: DONE } : { step: 'notifications', store: STARTED }
  }
  return { step: hasUniversity ? 'signin' : 'university', store: STARTED }
}

// ── The story ──

// A page's time on screen.
export const STORY_PAGE_MS = 5000
// A press this long without moving is a hold (the story pauses), not a tap.
export const STORY_HOLD_MS = 200
// A drag starts this far down, when it goes more down than sideways.
const DRAG_START = 12
// Let go this far down, or this fast (pt/ms), the story is skipped.
const SKIP_DISTANCE = 110
const SKIP_VELOCITY = 0.6

// The half of the story a tap at `x` is on.
export function storyTapSide(x, width) {
  return x < width / 2 ? 'previous' : 'next'
}

// What a tap does on page `index` of `count`: the page to show, whether it
// starts over (the first page tapped back) and whether the story is over.
export function storyTap(index, side, count) {
  if (side === 'previous') {
    return index > 0 ? { index: index - 1, restart: false, over: false } : { index: 0, restart: true, over: false }
  }
  return index < count - 1 ? { index: index + 1, restart: false, over: false } : { index, restart: false, over: true }
}

// Whether a finger that moved by (dx, dy) since it came down is dragging
// the story down.
export function storyDragStarts(dx, dy) {
  return dy >= DRAG_START && dy > Math.abs(dx)
}

// Whether a drag let go `distance` down, after `elapsed` ms, skips the story.
export function storyDragSkips(distance, elapsed) {
  if (distance <= 0) return false
  return distance >= SKIP_DISTANCE || (distance >= DRAG_START * 2 && distance / Math.max(1, elapsed) >= SKIP_VELOCITY)
}

// ── The notifications' step ──

// The kinds, in the order Réglages › Notifications shows them.
export const NOTIFICATION_KIND_IDS = ['grades', 'absences', 'planning', 'moodle', 'mail']

// The kinds a university has, from what the page says of it
// ({ grades, absences, mail, moodle, planning }).
export function listNotificationKinds(has) {
  return NOTIFICATION_KIND_IDS.filter((kind) => Boolean(has?.[kind]))
}

// What the step shows for the app's `state` (null: no answer), once
// `asked` (before it: nothing to say yet):
//   disabled  the switches can't be moved
//   note      one line under them, or null
//   action    'enable' (« Tout activer », with « Plus tard ») or 'continue'
export function describeOnboardingNotifications(state, { kinds = NOTIFICATION_KIND_IDS, asked = true } = {}) {
  if (!asked) return { disabled: true, note: null, action: 'continue' }
  // No answer: the app can't be asked, as for a sign-in it can't check.
  const { disabled, note } = describeIosNotifications(state ?? { available: false })
  const anyOn = kinds.some((kind) => Boolean(state?.[kind]))
  return { disabled, note, action: disabled || anyOn ? 'continue' : 'enable' }
}

// Every kind of `kinds` switched on, as askIosNotifications takes it.
export function allNotificationsOn(kinds) {
  return Object.fromEntries(kinds.map((kind) => [kind, true]))
}

// ── Development's preview ──

// Outside the iOS app, a development build shows the first launch when
// asked to: `?onboarding` in the address (from the story), `?onboarding=steps`
// (past the story), `?onboarding=off`. What the address asks, or null.
export const ONBOARDING_PREVIEW_KEY = 'l-ent:debug-ios-onboarding'

export function readPreviewCommand(search) {
  const params = new URLSearchParams(search ?? '')
  if (!params.has('onboarding')) return null
  const value = params.get('onboarding')
  if (value === 'off') return 'off'
  return value === 'steps' ? 'steps' : 'story'
}
