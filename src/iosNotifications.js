// iOS app: Réglages › Notifications, a notification for a new grade or a new
// mail, checked in the background by the app (src-tauri/src/
// ios_notifications.rs). The app keeps the choices, for the student signed
// in, and says what it can do; the page only shows it and passes a choice on,
// through the app's own route:
//
//   POST /__ios/notifications  {} or { grades?, mail? }
//   → { available, secondFactor, permission, refresh, grades, mail }
//
// Switched on, the app asks the system's permission first (its sheet).

import { isIosApp } from './desktopApp.js'

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }

export function hasIosNotifications() {
  return isIosApp()
}

// The app's state, after `choice` when there is one; null when the app
// didn't answer.
export async function askIosNotifications(choice = {}) {
  try {
    const response = await fetch('/__ios/notifications', { method: 'POST', headers: HEADERS, body: JSON.stringify(choice) })
    if (!response.ok) return null
    const state = await response.json()
    return state && typeof state === 'object' ? state : null
  } catch {
    return null
  }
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
  return { disabled: false, note: 'Vérifiées en arrière-plan, quand iOS le permet' }
}
