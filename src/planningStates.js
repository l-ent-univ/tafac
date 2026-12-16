// The planning's states, as its pages and notes tell them (PlanningNote,
// usePlanningWeeks). Pure, see tests/planningStates.test.js.
import { startOfWeek } from './planningDates.js'

// A week that failed is asked again no sooner than 30 seconds later, but
// at once when the student asks (the note's "Réessayer").
export const RETRY_AFTER_MS = 30 * 1000

// Whether a week is to be asked of the planning now, from what is known of
// it (`entry`: none yet, or { status, events, failedAt }). `force`: again
// even when it answered (a refresh); `retry`: a failed one without waiting.
export function shouldAskWeek(entry, { force = false, retry = false, now = Date.now() } = {}) {
  if (!entry) return true
  if (entry.status === 'loading') return false
  if (entry.status === 'loaded') return force
  if (entry.status === 'unavailable') return force || retry || now - entry.failedAt >= RETRY_AFTER_MS
  return true
}

// A page's days' states as one (its single note when it has no class at
// all): any day not set up, still on its way or failed says so first.
export function pageStatus(statuses) {
  for (const status of ['unconfigured', 'loading', 'unavailable', 'no-timetable']) {
    if (statuses.includes(status)) return status
  }
  return 'loaded'
}

// A page's entries may hold the student's BDE's events among the classes
// (`kind: 'bde'`, src/bdeEvents.js). Its states count the classes only: a
// planning that failed, or is still on its way, says so (and offers
// "Réessayer") even the week of a BDE's event.
export const isClass = (entry) => entry?.kind !== 'bde'

// The one note of a page without any class (PlanningDayPage, and a week of
// the list: PlanningListView), from its days' entries (`perDay`) and their
// states: null with a class on it; else its state (pageStatus), but
// « Aucun cours » ('loaded') only for a page with nothing at all: where a
// BDE's event stands, the days say it themselves (dayNoteKind).
export function pageNoteKind(perDay, statuses) {
  if (perDay.some((entries) => entries.some(isClass))) return null
  const status = pageStatus(statuses)
  return status === 'loaded' && perDay.some((entries) => entries.length > 0) ? null : status
}

// A day's own note, on a page that has no note of its own: its state when
// it has no class, but « Aucun cours » ('loaded') only for a day with
// nothing at all (a BDE's event stands there otherwise). Null: no note.
export function dayNoteKind(entries, status) {
  if (entries.some(isClass)) return null
  return status === 'loaded' && entries.length > 0 ? null : status
}

// The Mondays of a page's failed weeks, in order (one each), for its
// "Réessayer".
export function failedWeeks(days, statusOn) {
  return [...new Set(days.filter((day) => statusOn(day) === 'unavailable').map(startOfWeek))]
}
