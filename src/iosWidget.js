import { isIosApp } from './desktopApp'
import { buildWidgetPayload } from './iosWidgetPayload'
import { keepAssigned, readAssigned } from './planningAccents'

// iOS app: the home screen's « Prochains cours » widget is given the
// classes each time the page has fresh ones (persistNextClassCache, in
// src/upcomingClasses.js), and forgets them on sign-out. The app keeps
// them where the widget reads them and asks it to redraw
// (src-tauri/src/ios_widget.rs). Nothing anywhere else.

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }

function post(body) {
  void fetch('/__ios/widget', { method: 'POST', headers: HEADERS, body: JSON.stringify(body) }).catch(() => {})
}

// `lookaheadDays`: the window the events were asked for, from the day of
// `loadedAt` (when they came, now unless from the cache).
export function giveWidgetClasses(events, lookaheadDays, loadedAt = new Date()) {
  if (!isIosApp()) return
  const assigned = readAssigned()
  const { payload, assigned: next } = buildWidgetPayload(events, { assigned, lookaheadDays, loadedAt })
  // The colours handed out here are the planning's from now on.
  if (next !== assigned) keepAssigned(next)
  post(payload)
}

export function forgetWidgetClasses() {
  if (!isIosApp()) return
  post({ clear: true })
}
