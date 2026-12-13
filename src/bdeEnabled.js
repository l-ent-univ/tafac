// Whether the bureaux des étudiants are open on the server the page talks
// to (docs/BDE.md, « The switch »).
//
// tafac.fr's server carries them behind a setting (BDE_ENABLED): closed,
// its routes answer nothing and its session check says nothing of them;
// open, the check says `bdeEnabled: true` (src/entApi.js: getAuthSession,
// which tells this file). The apps' own server has no such data and never
// says it. Closed, the page shows nothing of them: no card on « Accueil »,
// no « Vie étudiante », none of their events in the planning, no
// « Administration », nothing in the privacy policy (each reads this file,
// in React through src/useBdeEnabled.js).
//
// The last answer is kept (localStorage), so a page that starts shows at
// once what it showed last, before the check is answered. Closed until a
// check says otherwise.
//
// Pure, for tests/bdeEnabled.test.js.

export const BDE_ENABLED_KEY = 'l-ent:bde-enabled'

const listeners = new Set()
// Undefined until read from what was kept.
let enabled

function storage() {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function readKept() {
  try {
    return storage()?.getItem(BDE_ENABLED_KEY) === '1'
  } catch {
    return false
  }
}

export function isBdeEnabled() {
  if (enabled === undefined) enabled = readKept()
  return enabled
}

// What a session check said: `true` only opens them.
export function setBdeEnabled(value) {
  const next = value === true
  if (next === isBdeEnabled()) return
  enabled = next
  try {
    if (next) storage()?.setItem(BDE_ENABLED_KEY, '1')
    else storage()?.removeItem(BDE_ENABLED_KEY)
  } catch {
    // No storage: known for this page only.
  }
  for (const listener of listeners) listener()
}

// `listener()` at each change. → stops.
export function watchBdeEnabled(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// A call's answer (src/bdeApi.js: { ok, status, data }) where the server
// has no bureaux des étudiants (closed on tafac.fr: BDE_ENABLED; the
// apps): 404 { disabled: true }, to anyone. The
// panel and an invitation's page, reached by their address, then leave for
// Tafac's own page as from an address that doesn't exist (leaveIfClosed).
export const isClosed = (result) => result?.status === 404 && result.data?.disabled === true

// → whether the page is leaving.
export function leaveIfClosed(result, win = window) {
  if (!isClosed(result)) return false
  win.location.replace('/')
  return true
}

// The tests': read again from what is kept.
export function forgetBdeEnabledForTests() {
  enabled = undefined
}
