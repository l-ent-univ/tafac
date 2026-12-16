import assert from 'node:assert/strict'
import test from 'node:test'
import { RETRY_AFTER_MS, dayNoteKind, failedWeeks, isClass, pageNoteKind, pageStatus, shouldAskWeek } from '../src/planningStates.js'

test('a week is asked once, again only when refreshed, retried or 30s after failing', () => {
  const now = 1_000_000
  assert.equal(shouldAskWeek(undefined, { now }), true)
  // On its way: never twice, even forced.
  assert.equal(shouldAskWeek({ status: 'loading' }, { now, force: true, retry: true }), false)
  // Answered: only a refresh asks again; a retry leaves it be.
  const loaded = { status: 'loaded', events: [] }
  assert.equal(shouldAskWeek(loaded, { now }), false)
  assert.equal(shouldAskWeek(loaded, { now, retry: true }), false)
  assert.equal(shouldAskWeek(loaded, { now, force: true }), true)
  // Failed: on its own after 30s, at once on a retry.
  const failed = { status: 'unavailable', failedAt: now - 1000 }
  assert.equal(shouldAskWeek(failed, { now }), false)
  assert.equal(shouldAskWeek(failed, { now, retry: true }), true)
  assert.equal(shouldAskWeek(failed, { now, force: true }), true)
  assert.equal(shouldAskWeek({ status: 'unavailable', failedAt: now - RETRY_AFTER_MS }, { now }), true)
})

test('a page without classes says first what is not set up, on its way, or failed', () => {
  assert.equal(pageStatus(['loaded', 'loaded']), 'loaded')
  assert.equal(pageStatus(['loaded', 'unavailable']), 'unavailable')
  assert.equal(pageStatus(['unavailable', 'loading']), 'loading')
  assert.equal(pageStatus(['loading', 'unconfigured']), 'unconfigured')
})

test('a page retries each of its failed weeks once', () => {
  const statuses = { '2026-10-18': 'loaded', '2026-10-19': 'unavailable', '2026-10-20': 'unavailable', '2026-10-26': 'unavailable' }
  const statusOn = (day) => statuses[day]
  assert.deepEqual(failedWeeks(['2026-10-18', '2026-10-19', '2026-10-20', '2026-10-26'], statusOn), ['2026-10-19', '2026-10-26'])
  assert.deepEqual(failedWeeks(['2026-10-18'], statusOn), [])
})

test('a planning service without any timetable for the account is a page state of its own', () => {
  assert.equal(pageStatus(['no-timetable', 'no-timetable']), 'no-timetable')
  assert.equal(pageStatus(['no-timetable', 'loading']), 'loading')
  assert.equal(pageStatus(['no-timetable', 'unavailable']), 'unavailable')
})

test('a BDE’s event isn’t a class: a planning that failed or is on its way still says so', () => {
  const lesson = { id: 'a', title: 'Anglais' }
  const party = { id: 'bde:1:2026-12-11', kind: 'bde', title: 'Soirée' }
  assert.deepEqual([lesson, party, null].map(isClass), [true, false, true])
  // A page with a class: no note of its own, whatever its days' states.
  assert.equal(pageNoteKind([[lesson], [party], []], ['loaded', 'loaded', 'loaded']), null)
  assert.equal(pageNoteKind([[lesson], []], ['loaded', 'unavailable']), null)
  // Without any class, a BDE's event doesn't hide the error (and its
  // "Réessayer"), the loading, a group to choose, or no timetable at all.
  for (const status of ['unavailable', 'loading', 'unconfigured', 'no-timetable']) {
    assert.equal(pageNoteKind([[party], []], [status, status]), status, status)
    assert.equal(pageNoteKind([[], []], [status, status]), status, status)
  }
  assert.equal(pageNoteKind([[party], []], ['loaded', 'unavailable']), 'unavailable')
  // The planning answered: « Aucun cours » only on a page with nothing at
  // all; a BDE's event stands where it would be.
  assert.equal(pageNoteKind([[], []], ['loaded', 'loaded']), 'loaded')
  assert.equal(pageNoteKind([[party], []], ['loaded', 'loaded']), null)
  // The list's week: its entries as one.
  assert.equal(pageNoteKind([[party, party]], ['unavailable']), 'unavailable')
  assert.equal(pageNoteKind([[]], ['loaded']), 'loaded')
})

test('a day says its own state beside days with classes, a BDE’s event or not', () => {
  const lesson = { id: 'a', title: 'Anglais' }
  const party = { id: 'bde:1:2026-12-11', kind: 'bde', title: 'Soirée' }
  for (const status of ['loaded', 'loading', 'unavailable']) assert.equal(dayNoteKind([lesson, party], status), null, status)
  assert.equal(dayNoteKind([], 'loaded'), 'loaded')
  assert.equal(dayNoteKind([], 'unavailable'), 'unavailable')
  // Only a BDE's event that day: its planning's failure or loading is
  // said, « Aucun cours » isn't.
  assert.equal(dayNoteKind([party], 'unavailable'), 'unavailable')
  assert.equal(dayNoteKind([party], 'loading'), 'loading')
  assert.equal(dayNoteKind([party], 'loaded'), null)
})
