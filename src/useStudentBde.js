import { useCallback, useEffect, useMemo, useState } from 'react'
import universityConfig from '@university'
import { getStudentBde, setEventGoing } from './bdeApi'
import { readBdeEvents } from './bdeEvents'
import { changeKeptBdeEvent, keepBde, readKeptBde } from './bdeKept.js'
import { useBdeEnabled } from './useBdeEnabled'

// The student's BDE (/bde/association, src/bdeApi.js): their formation's,
// else their establishment's, else their university's, with its latest
// Instagram posts and its events (as the server sends them, read with
// src/bdeEvents.js): { association, posts, events }; { association: null }
// when the server said there's none; null while nothing is known yet. For
// « Accueil »'s card (WidgetBde), for whether « Vie étudiante » is offered
// (App.jsx, navItems.js), and for the BDE's events in the planning
// (PlanningPage): one answer for all three, so they always agree. The last
// answer is kept for the next visit (the card and the menu don't change
// under the student's eyes, the planning has its events at once), as that
// student's at that place and no one else's (src/bdeKept.js), and one
// request serves every caller asking at once.
//
// « J'y vais » (useBdeGoing) changes that answer in place, for every
// caller at once: the card, the page, the planning and an open sheet say
// the same.

const REFRESH_AFTER_MS = 15 * 60 * 1000
// The requests on their way, one per student and place.
const asked = new Map()

const keyOf = (who) => (who ? [who.university, who.user, who.establishment ?? '', who.formation ?? ''].join('|') : '')

// Whose answer is kept and read: the signed-in student (their university,
// their login) and their place, as the hook's callers say it while they
// render (useStudentBde: they all say the same). What has neither (the
// .ics export, « J'y vais ») reads the kept answer as theirs only. Null:
// no one signed in.
let owner = null

function ownedBy(who) {
  if (keyOf(who) === keyOf(owner)) return
  owner = who
  // Another student, or no one: every caller reads again, once this
  // render is over (a listener sets a state).
  queueMicrotask(() => tell())
}

// The kept answer when it is the signed-in student's, at their place.
const readOwned = () => readKeptBde(owner)

// The kept BDE and its events (src/bdeEvents.js's), for what reads them
// outside React (the planning's .ics export): the signed-in student's, at
// the place they have now, never what another student or another group
// left. Without a BDE of their own, the others' for the whole
// establishment still.
export function readKeptBdeEvents() {
  const kept = readOwned()
  return { association: kept?.association ?? null, events: readBdeEvents(kept?.events) }
}

// Every caller's: `{ ask: true }` asks the server again, else the kept
// answer is read again.
const listeners = new Set()
const tell = (message = {}) => {
  for (const listener of listeners) listener(message)
}

// Asked again by every caller (an event just added from the planning).
export function refreshStudentBde() {
  tell({ ask: true })
}

// Signed out, or another student signed in (App's forgetStudentMemory): a
// request on its way was the previous student's, no one waits for it. What
// each caller shows goes with its student (useStudentBde), and what was
// kept at the sign-out (src/bdeKept.js).
export function forgetStudentBde() {
  asked.clear()
  marked.clear()
}

// `who`'s kept answer with one event changed (`change(event)`), told to
// every caller.
function changeKeptEvent(who, id, change) {
  if (changeKeptBdeEvent(who, id, change)) tell()
}

// « J'y vais » while its answer is awaited, per event: { turn, settled }.
// `turn` counts the times it was said (markGoing): an answer to an earlier
// one is no longer the student's word. `settled`: what the server holds as
// far as is known, shown again should the latest be refused.
const marked = new Map()

// « J'y vais » said or taken back for the kept BDE's event `id`: shown at
// once, then as the server answers (back as it was on a refusal). Said
// again before the answer came (its card and its sheet at once): only the
// answer to the latest is shown, whichever comes back last. The place is
// the student's: the server checks the event is that BDE's.
// → the server's answer ({ ok, status, data }).
export async function markGoing(id, going) {
  const who = owner
  const before = readOwned()?.events.find((event) => event?.id === id)
  if (!before) return { ok: false, status: 0, data: null }
  const awaited = marked.get(id)
  const turn = (awaited?.turn ?? 0) + 1
  marked.set(id, { turn, settled: awaited ? awaited.settled : before.going ?? false })
  changeKeptEvent(who, id, () => ({ going }))
  const result = await setEventGoing(id, going, who.establishment, who.formation)
  const answered = result.ok && typeof result.data?.going === 'boolean'
  const latest = marked.get(id)
  // Said again since: the later word stands, this answer only says what
  // the server holds meanwhile. Signed out since (forgetStudentBde): no
  // one's.
  if (latest?.turn !== turn) {
    if (latest && answered) latest.settled = result.data.going
    return result
  }
  marked.delete(id)
  changeKeptEvent(who, id, () => ({ going: answered ? result.data.going : latest.settled }))
  return result
}

// An event's « J'y vais » (src/bdeEvents.js's `event`, read from the
// student's answer): { going, busy, toggle }, as the kept
// answer has it now (an open sheet follows a change made elsewhere). Null
// for an event that has none: the editor's, its preview's.
export function useBdeGoing(event) {
  const id = event?.id
  const known = typeof event?.going === 'boolean'
  const read = useCallback(() => {
    const found = readOwned()?.events.find((entry) => entry?.id === id)
    return found && typeof found.going === 'boolean' ? { going: found.going } : null
  }, [id])
  const [state, setState] = useState(read)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setState(read())
    const listener = () => setState(read())
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, [read])
  const toggle = useCallback(async () => {
    if (busy) return null
    setBusy(true)
    const result = await markGoing(id, !(state?.going ?? event?.going))
    setBusy(false)
    return result
  }, [busy, id, state, event])
  if (!known) return null
  return { going: state?.going ?? event.going, busy, toggle }
}

function ask(who) {
  const key = keyOf(who)
  if (!asked.has(key)) {
    const answer = getStudentBde(who.establishment, who.formation).finally(() => {
      if (asked.get(key) === answer) asked.delete(key)
    })
    asked.set(key, answer)
  }
  return asked.get(key)
}

// `formation`: the slug of the student's formation (src/formationSlug.js);
// null when none is picked. `user`: the signed-in student's login, whose
// answer it is (none, or `enabled: false`: signed out, nothing asked nor
// read). Nothing asked nor read either where the server has the bureaux
// des étudiants closed (src/bdeEnabled.js): no BDE, whatever was kept from
// when they were open.
export function useStudentBde(establishment = null, formation = null, { enabled = true, user = null } = {}) {
  const open = useBdeEnabled()
  const who = useMemo(
    () => (enabled && open && user && universityConfig.id ? { university: universityConfig.id, user, establishment: establishment ?? null, formation: formation ?? null } : null),
    [enabled, open, user, establishment, formation],
  )
  ownedBy(who)
  // What is known, with whose it is: another student's, or another
  // place's, is never shown as this one's.
  const [known, setKnown] = useState(() => ({ who, found: readKeptBde(who) }))

  useEffect(() => {
    if (!who) return undefined
    let current = true
    let askedAt = 0
    setKnown({ who, found: readKeptBde(who) })
    const run = () => {
      askedAt = Date.now()
      ask(who).then((result) => {
        // No answer (offline, the apps): what was kept stays.
        if (!current || !result.ok) return
        const association = result.data?.association ?? null
        // Without a BDE of their own, the events still: other BDEs' for the
        // whole establishment.
        const list = (key) => ((association || key === 'events') && Array.isArray(result.data?.[key]) ? result.data[key] : [])
        const next = { association, posts: list('posts'), events: list('events') }
        setKnown({ who, found: next })
        keepBde(who, next)
      })
    }
    run()
    // Back on the page after a while (the iOS app stays open for days):
    // asked again, so a BDE's new event shows.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - askedAt > REFRESH_AFTER_MS) run()
    }
    document.addEventListener('visibilitychange', onVisible)
    // Another caller's change (« J'y vais »), or asked again for all.
    const listener = ({ ask: again = false } = {}) => {
      if (again) run()
      else {
        const kept = readKeptBde(who)
        if (kept) setKnown({ who, found: kept })
      }
    }
    listeners.add(listener)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', onVisible)
      listeners.delete(listener)
    }
  }, [who])

  // Until the effect has read it: the kept answer of the student now
  // signed in (none once signed out).
  return known.who === who ? known.found : readKeptBde(who)
}
