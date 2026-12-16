import test from 'node:test'
import assert from 'node:assert/strict'
import {
  OFFLINE_REFRESH_MS,
  clearOfflinePlanning,
  isOfflinePlanningStale,
  readOfflinePlanning,
  upcomingDays,
  writeOfflinePlanning,
} from '../src/offlinePlanning.js'

const memory = () => {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) }
}

test('the planning is kept, read back and cleared', () => {
  const storage = memory()
  writeOfflinePlanning({ user: 'a', scope: '1', savedAt: 1, events: [] }, storage)
  assert.equal(readOfflinePlanning(storage).user, 'a')
  clearOfflinePlanning(storage)
  assert.equal(readOfflinePlanning(storage), null)
})

test('asked again for another student, another group or after a while', () => {
  const entry = { user: 'a', scope: '1', savedAt: 0, events: [] }
  assert.equal(isOfflinePlanningStale(entry, { user: 'a', scope: '1', now: 1 }), false)
  assert.equal(isOfflinePlanningStale(entry, { user: 'b', scope: '1', now: 1 }), true)
  assert.equal(isOfflinePlanningStale(entry, { user: 'a', scope: '2', now: 1 }), true)
  assert.equal(isOfflinePlanningStale(entry, { user: 'a', scope: '1', now: OFFLINE_REFRESH_MS }), true)
})

test('past classes are left out, the others grouped by day in order', () => {
  const event = (day, start) => ({ day, start, end: start + 1 })
  const days = upcomingDays([event('d2', 30), event('d1', 20), event('d1', 1)], 10)
  assert.deepEqual(days.map((d) => [d.day, d.events.length]), [['d1', 1], ['d2', 1]])
})
