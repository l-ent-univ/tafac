// The planning kept on the device, shown when the server can't be reached
// (components/OfflinePlanning). One entry, for the signed-in student;
// dropped at sign-out. See tests/offlinePlanning.test.js.
export const OFFLINE_PLANNING_KEY = 'l-ent:offline-planning'
export const OFFLINE_DAYS = 14
// Asked again after this long, so opening the app often costs ADE nothing.
export const OFFLINE_REFRESH_MS = 6 * 60 * 60 * 1000

export function readOfflinePlanning(storage = globalThis.localStorage) {
  try {
    const stored = JSON.parse(storage.getItem(OFFLINE_PLANNING_KEY) ?? 'null')
    return stored && Array.isArray(stored.events) ? stored : null
  } catch {
    return null
  }
}

export function writeOfflinePlanning(entry, storage = globalThis.localStorage) {
  try {
    storage.setItem(OFFLINE_PLANNING_KEY, JSON.stringify(entry))
  } catch {
    // Storage unavailable: nothing to show offline.
  }
}

export function clearOfflinePlanning(storage = globalThis.localStorage) {
  try {
    storage.removeItem(OFFLINE_PLANNING_KEY)
  } catch {
    // Storage unavailable
  }
}

export function isOfflinePlanningStale(entry, { user, scope, now = Date.now() }) {
  return !entry || entry.user !== user || entry.scope !== scope || now - entry.savedAt >= OFFLINE_REFRESH_MS
}

// The classes not yet over, by day: [{ day, events }], in order.
export function upcomingDays(events, now = Date.now()) {
  const days = new Map()
  for (const event of [...events].sort((a, b) => a.start - b.start)) {
    if (event.end <= now) continue
    days.set(event.day, [...(days.get(event.day) ?? []), event])
  }
  return [...days].map(([day, list]) => ({ day, events: list }))
}
