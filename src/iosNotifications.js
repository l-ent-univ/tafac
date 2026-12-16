// iOS app: Réglages › Notifications, a notification for a new grade, a new
// absence, a new mail, new Moodle work or a change in the timetable,
// checked in the background by the app (src-tauri/src/
// ios_notifications.rs). The app keeps the choices, for the student signed
// in, and says what it can do; the page only shows it and passes a choice on,
// through the app's own route:
//
//   POST /__ios/notifications  {} or { grades?, absences?, mail?, moodle?, planning?, bde? }
//   → { available, secondFactor, permission, refresh, grades, absences, mail, moodle, planning, bde? }
//
// `bde` (the BDE's events: a new one, a reminder before one the student
// goes to): only from an app that has them, which the answer says by
// carrying it; none yet (docs/BDE.md, « Notifications »).
//
// And the student's groups, which the timetable is looked at for, as the
// planning asks for them: { planningResources: [id] }. And { openSettings:
// true }: the app's page in the iPhone's Réglages opens (« Ouvrir les
// Réglages », where the system refused).
//
// Switched on, the app asks the system's permission first (its sheet).

import { isIosApp } from './desktopApp.js'

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }

// Development, outside the iOS app: the section shows too, the app played
// here (its state in memory, as if all were allowed), to try its look and
// its switches. Another state from the console, merged over it, e.g.
// localStorage['l-ent:debug-notifications'] = '{"secondFactor":true,"available":false}'.
const SIMULATED_KEY = 'l-ent:debug-notifications'
let simulatedChoice = { grades: true, absences: false, mail: false, moodle: false, planning: false, bde: false }

export function isSimulatedNotifications() {
  return import.meta.env?.DEV === true && !isIosApp()
}

function simulatedState() {
  let forced = {}
  try {
    forced = JSON.parse(globalThis.localStorage?.getItem(SIMULATED_KEY) ?? '{}') ?? {}
  } catch {
    // Unreadable: as if all were allowed.
  }
  return { available: true, secondFactor: false, permission: 'granted', refresh: 'available', ...simulatedChoice, ...forced }
}

export function hasIosNotifications() {
  return isIosApp() || isSimulatedNotifications()
}

// The app's state, after `choice` when there is one; null when the app
// didn't answer.
export async function askIosNotifications(choice = {}) {
  if (isSimulatedNotifications()) {
    const state = simulatedState()
    if (state.available && state.permission !== 'denied') {
      for (const kind of ['grades', 'absences', 'mail', 'moodle', 'planning', 'bde']) {
        if (typeof choice[kind] === 'boolean') simulatedChoice = { ...simulatedChoice, [kind]: choice[kind] }
      }
    }
    return simulatedState()
  }
  try {
    const response = await fetch('/__ios/notifications', { method: 'POST', headers: HEADERS, body: JSON.stringify(choice) })
    if (!response.ok) return null
    const state = await response.json()
    return state && typeof state === 'object' ? state : null
  } catch {
    return null
  }
}

// The student's groups (src/upcomingClasses.js: planningResources), told
// once each: the app looks at their timetable for its changes.
let toldGroups = null
export function tellIosPlanningGroups(resources) {
  if (!isIosApp()) return
  const told = JSON.stringify(resources)
  if (told === toldGroups) return
  toldGroups = told
  void askIosNotifications({ planningResources: resources })
}

// The app's page in the iPhone's Réglages, where its notifications and its
// background refresh are switched back on. Nothing in the simulation.
export function openIosSettings() {
  if (isSimulatedNotifications()) return
  void askIosNotifications({ openSettings: true })
}

// Whether « Ouvrir les Réglages » goes with what describeIosNotifications
// says: what the student switched off in the iPhone's Réglages (the
// notifications, the background refresh), not what the app can't do.
export function offersIosSettings(state, { demo = false } = {}) {
  if (demo || !state || state.secondFactor || !state.available) return false
  return state.permission === 'denied' || Boolean(state.refresh && state.refresh !== 'available')
}

// What Réglages › Notifications shows for the app's `state` (null: not
// known yet). `demo`: the demo account, which the app never checks.
//   disabled  the switches can't be moved
//   note      one line under them, or null
export function describeIosNotifications(state, { demo = false } = {}) {
  if (demo) return { disabled: true, note: 'Indisponible avec le compte de démonstration' }
  if (!state) return { disabled: true, note: null }
  if (state.secondFactor) return { disabled: true, note: 'Incompatible avec la double authentification' }
  if (!state.available) return { disabled: true, note: 'Indisponible pour cette connexion' }
  if (state.permission === 'denied') return { disabled: true, note: 'Notifications refusées dans les réglages de l’iPhone' }
  if (state.refresh && state.refresh !== 'available') {
    return { disabled: false, note: 'Actualisation en arrière-plan désactivée dans les réglages de l’iPhone' }
  }
  // All allowed: nothing to say.
  return { disabled: false, note: null }
}
