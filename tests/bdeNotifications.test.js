import assert from 'node:assert/strict'
import test from 'node:test'
import { bdeEventReminders, bdeEventWhen, newBdeEventNotices, reminderTime } from '../src/bdeNotifications.js'
import { readBdeEvents } from '../src/bdeEvents.js'
import { setRegister } from '../src/register.js'

const at = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime()
const EVENTS = readBdeEvents([
  { id: 1, title: 'Afterwork', allDay: false, start: at(12, 10, 18, 30), end: at(12, 10, 21), place: 'Le Pixie', description: null, going: true, goingCount: 12 },
  { id: 2, title: 'Soirée', allDay: false, start: at(12, 11, 22), end: at(12, 12, 3), place: null, description: null, going: false, goingCount: 40 },
  { id: 3, title: 'Week-end ski', allDay: true, startDay: '2026-12-12', endDay: '2026-12-13', place: 'Saint-Lary', description: null, going: true, goingCount: 3 },
  { id: 4, title: 'Gala', allDay: false, start: at(12, 9, 19), end: at(12, 9, 23), place: null, description: null, going: true, goingCount: 80 },
])

test('a reminder an hour before each event the student goes to, a whole day’s in its morning', () => {
  const now = at(12, 9, 20)
  assert.deepEqual(bdeEventReminders(EVENTS, now), [
    { id: 'bde-reminder-1', at: at(12, 10, 17, 30), title: 'Afterwork', body: 'À 18:30 · Le Pixie' },
    { id: 'bde-reminder-3', at: at(12, 12, 8), title: 'Week-end ski', body: 'Aujourd’hui · Saint-Lary' },
  ])
  // Its hour past (the gala tonight), or not going (the soirée): none.
  assert.equal(reminderTime(EVENTS.find((event) => event.id === 4)), at(12, 9, 18))
  // Within the hour before: too late for it.
  assert.deepEqual(bdeEventReminders(EVENTS, at(12, 10, 17, 45)).map((reminder) => reminder.id), ['bde-reminder-3'])
  // The editor's events say nothing of the student: no reminder.
  assert.deepEqual(bdeEventReminders(readBdeEvents([{ id: 9, title: 'X', allDay: false, start: at(12, 20, 18), end: at(12, 20, 19), goingCount: 4 }]), now), [])
})

test('a new event is told once, and nothing when the notifications just started', () => {
  setRegister('tu')
  const now = at(12, 9, 20)
  // Nothing kept yet: what there is is taken as seen.
  assert.deepEqual(newBdeEventNotices(EVENTS, null, now), { notices: [], seen: [4, 1, 2, 3] })
  const { notices, seen } = newBdeEventNotices(EVENTS, [4, 1, 3], now)
  assert.deepEqual(notices, [{ id: 'bde-event-2', title: 'Nouvel événement de ton BDE', body: 'Soirée · ven. 11 déc., 22h00' }])
  assert.deepEqual(seen, [4, 1, 2, 3])
  assert.deepEqual(newBdeEventNotices(EVENTS, seen, now).notices, [])
  setRegister('vous')
  assert.equal(newBdeEventNotices(EVENTS, [], now).notices[0].title, 'Nouvel événement de votre BDE')
  assert.equal(bdeEventWhen(EVENTS.find((event) => event.id === 3)), 'sam. 12 déc.')
})
