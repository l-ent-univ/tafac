// What the iOS app's « Prochains cours » widget is given (src/iosWidget.js,
// src-tauri/src/ios_widget.rs): the classes still to come of the window the
// page last asked the planning for, each with its course's colour, and the
// end of that window (past it the widget knows nothing). Pure (`now` and
// the colours handed out passed in), unit tested in tests/iosWidget.test.js.

import { accentColor, assignAccent } from './eventAccents.js'
import { addDays, parseDayKey, toDayKey } from './planningDates.js'

// The widget shows a day's classes at most; more than this is weeks ahead.
export const WIDGET_MOST_CLASSES = 48

function time(value) {
  if (value instanceof Date) return value.getTime()
  if (Number.isFinite(value)) return value
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function text(value) {
  const trimmed = String(value ?? '').trim().replace(/\s+/g, ' ')
  return trimmed || null
}

// `events` as the next-class cache keeps them (classOfCourse, or the
// sidebar card's decorated ones), `assigned` the courses' colours handed
// out so far (usePlanningWeeks' readAssigned), `lookaheadDays` the window
// asked from `loadedAt`'s day (when the events came, `now` unless they come
// from the cache). → { payload, assigned }: `assigned` with the courses
// first seen here, to keep (a course keeps its colour).
export function buildWidgetPayload(events, { assigned = {}, lookaheadDays, now = new Date(), loadedAt = now } = {}) {
  const nowMs = now.getTime()
  const loadedMs = Math.min(new Date(loadedAt).getTime() || nowMs, nowMs)
  const seen = new Set()
  const classes = []
  for (const event of Array.isArray(events) ? events : []) {
    const start = time(event?.startMs ?? event?.start)
    if (start === null) continue
    const endTime = time(event?.endMs ?? event?.end)
    const end = endTime !== null && endTime > start ? endTime : start
    if (end <= nowMs) continue
    const title = text(event?.title) ?? 'Cours'
    // The same slot comes back once per group.
    const key = `${start}|${end}|${title}`
    if (seen.has(key)) continue
    seen.add(key)
    classes.push({ start, end, title, room: text(event?.location) })
  }
  classes.sort((left, right) => left.start - right.start || left.end - right.end)

  let next = assigned
  const shown = classes.slice(0, WIDGET_MOST_CLASSES).map((item) => {
    const given = assignAccent(next, item.title)
    next = given.assigned
    return { ...item, accent: accentColor(given.index), accentDark: accentColor(given.index, true) }
  })
  const days = Math.max(1, Number(lookaheadDays) || 1)
  const windowEnd = parseDayKey(addDays(toDayKey(new Date(loadedMs)), days)).getTime()
  // Classes left out: the widget knows up to the first of them.
  const through = classes.length > shown.length ? Math.min(windowEnd, classes[shown.length].start) : windowEnd
  return { payload: { classes: shown, through, loadedAt: loadedMs }, assigned: next }
}
