// The website's notifications, while Tafac is open (no server keeps an eye
// on the student's account): the choice and the last look are kept in this
// browser, for the student signed in.
import { isDesktopApp, isIosApp } from './desktopApp.js'
import { readDemoSession } from './demoSession.js'

export const WEB_NOTIFICATIONS_KEY = 'l-ent:web-notifications'
export const WEB_NOTIFICATIONS_EVENT = 'tafac:web-notifications'

export function canWebNotify() {
  return 'Notification' in globalThis && !isDesktopApp() && !isIosApp() && !readDemoSession()
}

// { user, enabled, classes, until, grades }, or null when this student has
// none.
export function readWebNotifications(user) {
  try {
    const stored = JSON.parse(localStorage.getItem(WEB_NOTIFICATIONS_KEY) ?? 'null')
    return stored?.user === user ? stored : null
  } catch {
    return null
  }
}

export function writeWebNotifications(state) {
  try {
    localStorage.setItem(WEB_NOTIFICATIONS_KEY, JSON.stringify(state))
  } catch {
    // Storage unavailable: nothing to compare with, nothing told.
  }
}

// On: asks the browser's permission first. → whether they are on.
export async function setWebNotifications(user, enabled) {
  const on = enabled && await Notification.requestPermission() === 'granted'
  // Off then on again starts over: nothing old is told.
  writeWebNotifications({ user, enabled: on })
  window.dispatchEvent(new Event(WEB_NOTIFICATIONS_EVENT))
  return on
}

export async function showWebNotification({ title, body, tag }) {
  const options = { body, tag, icon: '/icon.png' }
  // Android's browsers only notify through the service worker.
  const registration = await navigator.serviceWorker?.getRegistration()
  if (registration) await registration.showNotification(title, options)
  else new Notification(title, options)
}
