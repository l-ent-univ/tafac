// What a notification says of the student's BDE's events, and when (docs/
// BDE.md, « Notifications »): a reminder about an hour before each event
// they said « J'y vais » to, and « Nouvel événement de ton BDE » for one a
// refresh brings that wasn't there before. Pure, see
// tests/bdeNotifications.test.js: worked out from the events as
// src/bdeEvents.js reads them, for whoever posts them (the iOS app, once
// it gets the BDE's events: not yet, see the doc).
import { formatTime, parseDayKey } from './planningDates.js'
import { r } from './register.js'

const HOUR_MS = 60 * 60 * 1000
// A reminder this long before a timed event.
export const REMINDER_LEAD_MS = HOUR_MS
// A whole day's: at this hour of its first day.
export const ALL_DAY_REMINDER_HOUR = 8

const SHORT_DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

// « jeu. 10 déc., 18h30 », « sam. 12 déc. » for a whole day: as the app's
// other notifications say when.
export function bdeEventWhen(event) {
  const day = SHORT_DAY.format(parseDayKey(event.startDay))
  return event.allDay ? day : `${day}, ${formatTime(event.start).replace(':', 'h')}`
}

// When an event's reminder is due: an hour before it, or its first day's
// morning for a whole day's.
export function reminderTime(event) {
  if (!event.allDay) return event.start - REMINDER_LEAD_MS
  const morning = parseDayKey(event.startDay)
  morning.setHours(ALL_DAY_REMINDER_HOUR, 0, 0, 0)
  return morning.getTime()
}

// The reminders to plan at `now`: one per event the student goes to whose
// reminder is still to come, soonest first. { id, at, title, body }: `id`
// stays the event's, so a plan made again replaces rather than adds;
// `body` says when and where (« À 18:30 · Le Pixie », « Aujourd’hui ·
// Saint-Lary »).
export function bdeEventReminders(events, now) {
  return events
    .filter((event) => event.going === true && reminderTime(event) > now)
    .map((event) => ({
      id: `bde-reminder-${event.id}`,
      at: reminderTime(event),
      title: event.title,
      body: [event.allDay ? 'Aujourd’hui' : `À ${formatTime(event.start)}`, event.place].filter(Boolean).join(' · '),
    }))
    .sort((left, right) => left.at - right.at)
}

// What a refresh brings: the events not over at `now` whose ids `seen`
// doesn't hold, told (« Nouvel événement de ton BDE », its title and when),
// and the ids to keep as seen from then on. `seen` null (nothing kept yet,
// the notifications just switched on): nothing is told, as for the app's
// other kinds, the events there are taken as seen.
export function newBdeEventNotices(events, seen, now) {
  const upcoming = events.filter((event) => event.end > now)
  const ids = upcoming.map((event) => event.id)
  if (!Array.isArray(seen)) return { notices: [], seen: ids }
  const known = new Set(seen)
  const notices = upcoming.filter((event) => !known.has(event.id)).map((event) => ({
    id: `bde-event-${event.id}`,
    title: r('Nouvel événement de ton BDE', 'Nouvel événement de votre BDE'),
    body: `${event.title} · ${bdeEventWhen(event)}`,
  }))
  return { notices, seen: ids }
}
