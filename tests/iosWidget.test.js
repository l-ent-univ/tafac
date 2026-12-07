import assert from 'node:assert/strict'
import test from 'node:test'
import { ACCENTS, accentColor } from '../src/eventAccents.js'
import { WIDGET_MOST_CLASSES, buildWidgetPayload } from '../src/iosWidgetPayload.js'

// Days of December 2026 (the 1st is a Tuesday), local time.
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute)
const event = (day, startHour, endHour, title = 'R5.02 Anglais', location = 'B12 - Langues') => ({
  start: at(day, startHour).toISOString(),
  end: at(day, endHour).toISOString(),
  title,
  location,
})

test('the classes to come, sorted, past ones and group duplicates left out', () => {
  const events = [
    event(1, 14, 16, 'Projet', 'B04'),
    event(1, 8, 10, 'Maths'),
    event(1, 10, 12, 'Anglais'),
    event(1, 10, 12, 'Anglais'),
    event(2, 9, 11, 'Droit', ''),
  ]
  const { payload } = buildWidgetPayload(events, { lookaheadDays: 21, now: at(1, 10, 30) })
  assert.deepEqual(payload.classes.map(({ title, room }) => [title, room]), [
    ['Anglais', 'B12 - Langues'],
    ['Projet', 'B04'],
    ['Droit', null],
  ])
  assert.equal(payload.classes[0].start, at(1, 10).getTime())
  assert.equal(payload.classes[0].end, at(1, 12).getTime())
  assert.equal(payload.loadedAt, at(1, 10, 30).getTime())
})

test('the window ends at midnight after its last day', () => {
  const { payload } = buildWidgetPayload([], { lookaheadDays: 21, now: at(1, 10, 30) })
  assert.deepEqual(payload.classes, [])
  assert.equal(payload.through, at(22, 0).getTime())
})

test('classes from the cache: the window and the time are those of their loading', () => {
  const events = [event(1, 8, 10, 'Maths'), event(3, 9, 11, 'Droit')]
  const { payload } = buildWidgetPayload(events, { lookaheadDays: 21, now: at(2, 9), loadedAt: at(1, 7) })
  assert.deepEqual(payload.classes.map(({ title }) => title), ['Droit'])
  assert.equal(payload.loadedAt, at(1, 7).getTime())
  assert.equal(payload.through, at(22, 0).getTime())
})

test('a loading said to come later than now is now', () => {
  const { payload } = buildWidgetPayload([], { lookaheadDays: 1, now: at(1, 10), loadedAt: at(5, 10) })
  assert.equal(payload.loadedAt, at(1, 10).getTime())
  assert.equal(payload.through, at(2, 0).getTime())
})

test('each course keeps the colour handed out, new ones get the next', () => {
  const assigned = { 'r5.02 anglais': 3 }
  const events = [event(1, 8, 10, 'R5.02  Anglais'), event(1, 10, 12, 'Maths'), event(2, 8, 10, 'maths')]
  const result = buildWidgetPayload(events, { assigned, lookaheadDays: 7, now: at(1, 7) })
  assert.deepEqual(result.payload.classes.map((item) => item.accent), [ACCENTS[3], ACCENTS[1], ACCENTS[1]])
  assert.deepEqual(result.assigned, { 'r5.02 anglais': 3, maths: 1 })
  assert.equal(assigned.maths, undefined)
})

test('the first accent has its dark theme step', () => {
  const { payload } = buildWidgetPayload([event(1, 8, 10)], { lookaheadDays: 7, now: at(1, 7) })
  assert.equal(payload.classes[0].accent, accentColor(0))
  assert.equal(payload.classes[0].accentDark, accentColor(0, true))
})

test('more classes than the widget takes: it knows up to the first left out', () => {
  const events = []
  for (let index = 0; index < WIDGET_MOST_CLASSES + 5; index += 1) events.push(event(1 + Math.floor(index / 4), 8 + (index % 4) * 2, 9 + (index % 4) * 2, `Cours ${index}`))
  const { payload } = buildWidgetPayload(events, { lookaheadDays: 21, now: at(1, 7) })
  assert.equal(payload.classes.length, WIDGET_MOST_CLASSES)
  assert.equal(payload.through, Date.parse(events[WIDGET_MOST_CLASSES].start))
})

test('the sidebar card\'s events (Dates, ms) and untitled ones', () => {
  const { payload } = buildWidgetPayload([
    { startMs: at(1, 8).getTime(), endMs: at(1, 9).getTime(), title: '  ' },
    { start: at(1, 10), end: at(1, 9), title: 'Sans fin' },
    { start: 'n’importe', title: 'Rien' },
  ], { lookaheadDays: 1, now: at(1, 7) })
  assert.deepEqual(payload.classes.map(({ title, end, start }) => [title, end - start]), [['Cours', 3600000], ['Sans fin', 0]])
})
