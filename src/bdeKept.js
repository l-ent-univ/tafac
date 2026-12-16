// The student's BDE as the server last answered it (src/useStudentBde.js),
// kept in this browser for their next visit, so « Accueil »'s card and the
// menu don't change under their eyes: { university, user, establishment,
// formation, association, posts, events }.
//
// It is one student's, at one place: it holds their « J'y vais ». So it is
// read back only for the same university, the same login and the same
// establishment and formation (a device two students share, a group
// changed, two universities on one address), and dropped at each sign-in
// and sign-out (src/entApi.js, App.jsx). One kept before the university
// and the login were written in it is no one's: asked again.
//
// A cache, declared as one in src/universityStorage.js. Pure (the storage
// passed in), see tests/bdeKept.test.js.

export const BDE_KEPT_KEY = 'l-ent:bde-association'

// `who`: { university, user, establishment, formation }, the signed-in
// student and their place (the last two null when there's none).
const known = (who) => Boolean(who?.university && who.user)

const isTheirs = (kept, who) => kept.university === who.university
  && kept.user === who.user
  && (kept.establishment ?? null) === (who.establishment ?? null)
  && (kept.formation ?? null) === (who.formation ?? null)

// The answer kept for `who`: { association, posts, events }; null when
// there's none, or it is someone else's or another place's.
export function readKeptBde(who, storage = globalThis.localStorage) {
  if (!known(who)) return null
  try {
    const kept = JSON.parse(storage?.getItem(BDE_KEPT_KEY) ?? 'null')
    if (!kept || typeof kept !== 'object' || !isTheirs(kept, who)) return null
    return { association: kept.association ?? null, posts: Array.isArray(kept.posts) ? kept.posts : [], events: Array.isArray(kept.events) ? kept.events : [] }
  } catch {
    return null
  }
}

// `found` ({ association, posts, events }) kept as `who`'s.
export function keepBde(who, found, storage = globalThis.localStorage) {
  if (!known(who)) return
  try {
    storage?.setItem(BDE_KEPT_KEY, JSON.stringify({
      university: who.university,
      user: who.user,
      establishment: who.establishment ?? null,
      formation: who.formation ?? null,
      association: found?.association ?? null,
      posts: found?.posts ?? [],
      events: found?.events ?? [],
    }))
  } catch {
    // Storage full or blocked: asked again next time.
  }
}

// `who`'s kept answer with its event `id` changed (`change(event)`: the
// fields to set). False when it isn't kept, or isn't theirs.
export function changeKeptBdeEvent(who, id, change, storage = globalThis.localStorage) {
  const kept = readKeptBde(who, storage)
  if (!kept?.events.some((event) => event?.id === id)) return false
  keepBde(who, { ...kept, events: kept.events.map((event) => (event?.id === id ? { ...event, ...change(event) } : event)) }, storage)
  return true
}

// Signed in or out: what was kept goes (another student may be next).
export function clearKeptBde(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(BDE_KEPT_KEY)
  } catch {
    // Storage blocked: what it holds is read as its owner's only.
  }
}
