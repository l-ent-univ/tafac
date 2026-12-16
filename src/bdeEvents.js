// A BDE's events (tafac-bde's events.rs) as the page shows them: on the
// BDE's « Vie étudiante » page, and in the planning of its students among
// their classes (PlanningPage), the very BDE « Accueil »'s card shows
// (src/useStudentBde.js). Also the editor's form (BdePageEditor), which
// turns what is typed into what the server keeps. Pure, see
// tests/bdeEvents.test.js.
//
// The server's: { id, title, allDay: false, start, end } (UTC milliseconds)
// or { id, title, allDay: true, startDay, endDay } (its first and last
// days), each with `place` and `description` or null; « J'y vais »: for
// the student `going` (whether they did), for the BDE's editor only
// `goingCount` (how many did) and `attendance` (their detail, readAttendance).
import { FIRST_HOUR } from './planningGrid.js'
import { addDays, dayText, daysBetween, formatTime, parseDayKey, toDayKey } from './planningDates.js'

// What the server keeps (tafac-bde events.rs).
export const MAX_EVENT_TITLE = 80
export const MAX_EVENT_PLACE = 80
export const MAX_EVENT_DESCRIPTION = 500
export const MAX_EVENT_DAYS = 14
export const MAX_EVENT_DAYS_AHEAD = 366
export const MAX_UPCOMING_EVENTS = 30

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

const text = (value) => {
  const trimmed = String(value ?? '').trim()
  return trimmed || null
}

const isDayKey = (value) => typeof value === 'string' && DAY_KEY.test(value) && toDayKey(parseDayKey(value)) === value

// An event of the server's as the page reads it: its times in this
// browser's clock (a whole day runs from its midnight to the next), its
// first and last days. Null for one it can't read.
function readFrom(raw) {
  if (!raw || !Number.isInteger(raw.id) || !text(raw.name)) return null
  return { id: raw.id, name: text(raw.name), logo: typeof raw.logo === 'string' ? raw.logo : null, themeColor: typeof raw.themeColor === 'string' ? raw.themeColor : null }
}

// The longest ticket link the server keeps (tafac-bde MAX_TICKET_URL_CHARS).
export const MAX_TICKET_URL = 300

// A ticket link as typed, as the server reads it: an https address of a
// named host (no address of numbers, no login in it), « https:// » added
// when left out. Null for anything else (http, javascript:, data:…).
export function readTicketUrl(given) {
  if (typeof given !== 'string') return null
  const text = given.trim()
  if (!text || /\s/.test(text)) return null
  let url
  try {
    url = new URL(text.includes('://') ? text : `https://${text}`)
  } catch {
    return null
  }
  const host = url.hostname
  const named = host.includes('.') && !host.startsWith('.') && !host.endsWith('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[')
  if (url.protocol !== 'https:' || !named || url.username || url.password) return null
  return url.href.length <= MAX_TICKET_URL ? url.href : null
}

// A ticket link's site, as said beside it: « helloasso.com ».
export const ticketSite = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function readBdeEvent(raw) {
  const id = Number(raw?.id)
  const title = text(raw?.title)
  if (!Number.isInteger(id) || !title) return null
  const common = {
    id,
    title,
    place: text(raw.place),
    description: text(raw.description),
    going: typeof raw.going === 'boolean' ? raw.going : null,
    goingCount: Number.isInteger(raw.goingCount) && raw.goingCount >= 0 ? raw.goingCount : null,
    attendance: readAttendance(raw.attendance),
    // For its BDE's whole establishment; and, for another BDE's such event
    // (in the student's answer), that BDE: { id, name, logo, themeColor }.
    wide: raw.wide === true,
    from: readFrom(raw.from),
    // For its BDE's team only (responsables, secretaries, members: their
    // planning), never its students.
    internal: raw.internal === true,
    // Where its tickets are sold (« Billetterie »): an https address only,
    // whatever was answered (it is opened as it is).
    ticketUrl: readTicketUrl(raw.ticketUrl),
  }
  if (raw.allDay) {
    if (!isDayKey(raw.startDay) || !isDayKey(raw.endDay) || raw.endDay < raw.startDay) return null
    return {
      ...common,
      allDay: true,
      startDay: raw.startDay,
      endDay: raw.endDay,
      start: parseDayKey(raw.startDay).getTime(),
      end: parseDayKey(addDays(raw.endDay, 1)).getTime(),
    }
  }
  const start = Number(raw.start)
  const end = Number(raw.end)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null
  return { ...common, allDay: false, start, end, startDay: toDayKey(start), endDay: toDayKey(end - 1) }
}

export function readBdeEvents(list) {
  return (Array.isArray(list) ? list : []).map(readBdeEvent).filter(Boolean).sort((left, right) => left.start - right.start || left.end - right.end)
}

// What the BDE shows its students (« Vie étudiante », « Accueil »'s
// card): its own events, none internal to it.
export const isForStudents = (event) => !event.from && !event.internal

// Those not over at `now`, in order (« Vie étudiante », the editor).
export function upcomingBdeEvents(events, now) {
  return events.filter((event) => event.end > now)
}

// The next one: the first not over at `now` (one under way included), or
// null (« Accueil »'s card).
export function nextBdeEvent(events, now) {
  return upcomingBdeEvents(events, now)[0] ?? null
}

// « J'y vais » as the BDE reads it (the server's attendance.rs): how many
// go, the formations they come from (FEWEST or more each; the rest
// together as `others`, or only said to be few), the days they said it
// (UTC days since 1970, quiet days added to the next). Null when not given
// or not as expected.
export const FEWEST_SHOWN = 3
const isCount = (value) => Number.isInteger(value) && value >= 0

export function readAttendance(raw) {
  if (!raw || !isCount(raw.total) || !Array.isArray(raw.formations) || !Array.isArray(raw.days)) return null
  const formations = raw.formations.filter((entry) => typeof entry?.formation === 'string' && isCount(entry.count)).map(({ formation, count }) => ({ formation, count }))
  const days = raw.days.filter((entry) => Number.isInteger(entry?.day) && isCount(entry.count)).map(({ day, count }) => ({ day, count }))
  return { total: raw.total, formations, others: isCount(raw.others) ? raw.others : 0, othersFew: raw.othersFew === true, days }
}

// A formation's slug as read (« but-mmi » → « BUT MMI »).
export function formationName(slug) {
  return String(slug ?? '').split('-').filter(Boolean).map((part) => (part.length <= 4 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1))).join(' ')
}

const SHORT_DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// A day of the server's (UTC days since 1970), short (« 9 déc. »).
export function attendanceDayText(day) {
  return SHORT_DAY.format(new Date(day * 24 * 60 * 60 * 1000))
}

// An event's numbers as its BDE reads them (its full-screen view,
// admin/BdeEventDetail.jsx), from `attendance` and the BDE's other events
// (`events`, its editor's list): the sign-ups day after day (each of the
// server's days, the running total), the busiest day, each formation's
// share, and where the event stands among the BDE's events to come (its
// rank by how many go, the others' average, the gap to it). Pure.
export function attendanceStats(event, events = []) {
  const total = event.goingCount ?? event.attendance?.total ?? 0
  const detail = event.attendance
  let running = 0
  const curve = (detail?.days ?? []).map(({ day, count }) => {
    running += count
    return { day, count, total: running }
  })
  const busiest = curve.reduce((best, point) => (!best || point.count > best.count ? point : best), null)
  const formations = detail ? [
    ...detail.formations.map((entry) => ({ label: formationName(entry.formation), count: entry.count })),
    ...(detail.others ? [{ label: 'Autres formations', count: detail.others, others: true }] : []),
  ].map((entry) => ({ ...entry, share: total ? entry.count / total : 0 })) : []
  const ranked = [event, ...events.filter((other) => other.id !== event.id && other.goingCount != null && !other.internal)]
    .map((entry) => ({ id: entry.id, title: entry.title, startDay: entry.startDay, count: entry.id === event.id ? total : entry.goingCount, current: entry.id === event.id }))
    .sort((left, right) => right.count - left.count || (left.startDay ?? '').localeCompare(right.startDay ?? ''))
  const others = ranked.filter((entry) => !entry.current)
  const average = others.length ? others.reduce((sum, entry) => sum + entry.count, 0) / others.length : null
  return {
    total,
    detailed: total >= FEWEST_SHOWN,
    curve,
    busiest: curve.length > 1 ? busiest : null,
    formations,
    othersFew: Boolean(detail?.othersFew),
    ranked,
    rank: ranked.findIndex((entry) => entry.current) + 1,
    average,
    gap: average == null ? null : total - average,
  }
}

// The sign-ups' curve (attendanceStats's `curve`) as its chart draws it
// (admin/BdeEventDetail.jsx), each point as shares of the chart's box:
// `across` (0 its first day, 1 its last), `up` (its running total over
// the last one's), `column` (that day's own count over the busiest
// day's). Always numbers: with no one yet, or a single day, there's
// nothing to divide by, and the share is 0.
export function signUpsChart(curve) {
  const first = curve[0]?.day ?? 0
  const span = (curve.at(-1)?.day ?? first) - first
  const most = curve.at(-1)?.total ?? 0
  const busiest = Math.max(0, ...curve.map((point) => point.count))
  return curve.map((point) => ({
    ...point,
    across: span > 0 ? (point.day - first) / span : 0,
    up: most > 0 ? point.total / most : 0,
    column: busiest > 0 ? point.count / busiest : 0,
  }))
}

// An event as the server answers it once changed (a PUT's: how many go,
// not their detail), with the numbers the editor had of it (`before`, its
// entry in the editor's list): saving an event doesn't lose them.
export function withKeptStats(saved, before) {
  if (!before) return saved
  return { ...saved, goingCount: saved.goingCount ?? before.goingCount, attendance: saved.attendance ?? before.attendance }
}

// « J'y vais »: how many go, as the BDE's editor says it (« 42
// participants »). The students never see it.
export function participantsText(count) {
  const shown = Number.isInteger(count) && count > 0 ? count : 0
  return `${shown} participant${shown > 1 ? 's' : ''}`
}

// ── In the planning ─────────────────────────────────────────────────────────

// The BDE's events as the planning's entries, one a day it spans (its
// day's part of it: a whole day, or its hours that day), marked
// `kind: 'bde'` with the event itself and its BDE (`association`: its id,
// name, logo and theme colour; another BDE's, `from`, for one for the
// whole establishment) for the block and the sheet. The night after an evening
// (its hours before the grid's first, FIRST_HOUR) isn't a day of its own:
// the evening's block says when it ends.
export function bdePlanningEvents(events, association) {
  const own = association ? { id: association.id, name: association.name, logo: association.logo ?? null, themeColor: association.themeColor ?? null } : null
  const entries = []
  for (const event of events) {
    // Another BDE's for the whole establishment: under its own name (a
    // student without a BDE of their own gets those only).
    const bde = event.from ?? own
    if (!bde) continue
    const span = Math.min(daysBetween(event.startDay, event.endDay), MAX_EVENT_DAYS)
    for (let index = 0; index <= span; index += 1) {
      const day = addDays(event.startDay, index)
      const dayStart = parseDayKey(day).getTime()
      const dayEnd = parseDayKey(addDays(day, 1)).getTime()
      const start = event.allDay ? dayStart : Math.max(event.start, dayStart)
      const end = event.allDay ? dayEnd : Math.min(event.end, dayEnd)
      if (index > 0 && !event.allDay && end <= dayStart + FIRST_HOUR * HOUR_MS) continue
      entries.push({
        id: `bde:${event.id}:${day}`,
        kind: 'bde',
        title: event.title,
        start,
        end,
        day,
        allDay: event.allDay,
        location: event.place,
        teacher: null,
        group: null,
        event,
        association: bde,
      })
    }
  }
  return entries
}

// The classes and the BDE's entries together, in order.
export function withBdeEvents(classes, entries) {
  if (!entries.length) return classes
  return [...classes, ...entries].sort((left, right) => left.start - right.start || left.end - right.end)
}

export const isBdeEntry = (entry) => entry?.kind === 'bde'

// ── In words ────────────────────────────────────────────────────────────────

const lower = (value) => value.charAt(0).toLocaleLowerCase('fr-FR') + value.slice(1)

// Whether an event's hours fit in one day: it ends that day, or in the
// night after it (before the grid's first hour).
function withinOneDay(event) {
  if (event.startDay === event.endDay) return true
  return daysBetween(event.startDay, event.endDay) === 1 && event.end <= parseDayKey(event.endDay).getTime() + FIRST_HOUR * HOUR_MS
}

// When it is, in words (its sheet's rows, its card's): `time` « 21:00 –
// 02:00 » or « Toute la journée », `days` « Jeudi 11 décembre » or « Du
// vendredi 12 décembre au dimanche 14 décembre »; `oneDay` whether it
// keeps to one (an evening ending in the night after does); `until`, for
// one that doesn't, its last day: « Jusqu’au dimanche 14 décembre ».
export function bdeEventSchedule(event) {
  const time = event.allDay ? 'Toute la journée' : `${formatTime(event.start)} – ${formatTime(event.end)}`
  const oneDay = event.allDay ? event.startDay === event.endDay : withinOneDay(event)
  const days = oneDay ? dayText(event.startDay) : `Du ${lower(dayText(event.startDay))} au ${lower(dayText(event.endDay))}`
  return { time, days, oneDay, until: oneDay ? null : `Jusqu’au ${lower(dayText(event.endDay))}` }
}

// The event as text (its menu's « Copier »), as a class's is.
export function bdeEventCopyText(event, bdeName) {
  const { time, days } = bdeEventSchedule(event)
  return [event.title, `${days} · ${time}`, [event.place, bdeName].filter(Boolean).join(' · '), event.description].filter(Boolean).join('\n')
}

// ── The editor's form ───────────────────────────────────────────────────────

const pad = (value) => String(value).padStart(2, '0')
const timeOf = (ms) => {
  const date = new Date(ms)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// "YYYY-MM-DD" and "HH:MM" as a time of this browser's clock; NaN when
// either isn't one.
function momentOf(day, time) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(time ?? ''))
  if (!isDayKey(day) || !match || Number(match[1]) > 23 || Number(match[2]) > 59) return Number.NaN
  const date = parseDayKey(day)
  date.setHours(Number(match[1]), Number(match[2]), 0, 0)
  return date.getTime()
}

// A new event's form: tomorrow, from 18:00 to 20:00.
export function newEventForm(now) {
  const day = addDays(toDayKey(now), 1)
  return { title: '', allDay: false, startDay: day, startTime: '18:00', endDay: day, endTime: '20:00', place: '', description: '', ticketUrl: '', wide: false, internal: false }
}

// A new event's form at `day` from `hour` (a half hour: 14.5 is 14:30),
// two hours long, maybe into the next day (the planning's right click on
// its grid).
export function eventFormAt(day, hour) {
  const start = parseDayKey(day)
  start.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0)
  const end = start.getTime() + 2 * HOUR_MS
  return { title: '', allDay: false, startDay: day, startTime: timeOf(start.getTime()), endDay: toDayKey(end), endTime: timeOf(end), place: '', description: '', ticketUrl: '', wide: false, internal: false }
}

// An event's form, to change it.
export function eventFormOf(event) {
  return {
    title: event.title,
    allDay: event.allDay,
    startDay: event.startDay,
    startTime: event.allDay ? '18:00' : timeOf(event.start),
    endDay: event.allDay ? event.endDay : toDayKey(event.end),
    endTime: event.allDay ? '20:00' : timeOf(event.end),
    place: event.place ?? '',
    description: event.description ?? '',
    ticketUrl: event.ticketUrl ?? '',
    wide: Boolean(event.wide),
    internal: Boolean(event.internal),
  }
}

// The form with its start moved (`changes`: startDay, startTime): its end
// moved as much, so it lasts as long. Whole days are moved by days, never
// by hours: the day the clocks change is 23 or 25 hours long.
export function moveEventStart(form, changes) {
  const next = { ...form, ...changes }
  if (form.allDay && next.allDay) {
    if (!isDayKey(form.startDay) || !isDayKey(next.startDay) || !isDayKey(form.endDay) || form.endDay < form.startDay) return next
    return { ...next, endDay: addDays(form.endDay, daysBetween(form.startDay, next.startDay)) }
  }
  const before = momentOf(form.startDay, form.startTime)
  const after = momentOf(next.startDay, next.startTime)
  const end = momentOf(form.endDay, form.endTime)
  if (!Number.isFinite(before) || !Number.isFinite(after) || !Number.isFinite(end) || end < before) return next
  const moved = end + (after - before)
  return { ...next, endDay: toDayKey(moved), endTime: timeOf(moved) }
}

// What the form sends: { body } for the server, or { problem } in words
// when it can't be kept (the same rules as the server's).
export function eventRequestOf(form, now) {
  const title = String(form.title ?? '').replace(/\s+/g, ' ').trim()
  if (!title) return { problem: 'Un titre est nécessaire' }
  const place = String(form.place ?? '').replace(/\s+/g, ' ').trim() || null
  const description = String(form.description ?? '').trim() || null
  const typedTicket = String(form.ticketUrl ?? '').trim()
  const ticketUrl = typedTicket ? readTicketUrl(typedTicket) : null
  if (typedTicket && !ticketUrl) return { problem: 'Lien de billetterie invalide (https)' }
  let start
  let end
  if (form.allDay) {
    if (!isDayKey(form.startDay) || !isDayKey(form.endDay)) return { problem: 'Date incomplète' }
    start = parseDayKey(form.startDay).getTime()
    end = parseDayKey(addDays(form.endDay, 1)).getTime()
  } else {
    start = momentOf(form.startDay, form.startTime)
    end = momentOf(form.endDay, form.endTime)
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { problem: 'Date ou heure incomplète' }
  }
  if (end <= start) return { problem: 'La fin doit être après le début' }
  const days = form.allDay ? daysBetween(form.startDay, form.endDay) + 1 : (end - start) / DAY_MS
  if (days > MAX_EVENT_DAYS) return { problem: `${MAX_EVENT_DAYS} jours au plus` }
  if (end <= now) return { problem: 'Cette date est déjà passée' }
  if (start > now + MAX_EVENT_DAYS_AHEAD * DAY_MS) return { problem: 'Un an à l’avance au plus' }
  const dates = form.allDay ? { allDay: true, startDay: form.startDay, endDay: form.endDay } : { allDay: false, start, end }
  // Internal: for its team only, never for the whole establishment.
  const internal = Boolean(form.internal)
  return { body: { title, ...dates, place, description, ticketUrl, wide: !internal && Boolean(form.wide), internal } }
}

// Its first day as a card's tile says it: « jeu. », « 11 », « déc. ».
const TILE_WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const TILE_MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'short' })
export function bdeEventTile(event) {
  const date = parseDayKey(event.startDay)
  return { weekday: TILE_WEEKDAY.format(date), day: String(date.getDate()), month: TILE_MONTH.format(date) }
}
