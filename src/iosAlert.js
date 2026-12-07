// iOS app: a question the page asks in the app's words is the system's
// alert (UIAlertController, src-tauri/plugins/menu), through the app's own
// route (src-tauri/src/ios_chrome.rs):
//
//   POST /__ios/alert  { token, title, message?, buttons: [{ id, label,
//                      style?: "cancel" | "destructive", preferred? }] }:
//                      204, or 501 where the system can't
//
// The button pressed comes back as a `tafac:alert` event on window, its
// detail { token, id }, id null when another alert took its place. While
// one is up, the body has NATIVE_ALERT_CLASS: what the page shows natively
// over itself (Moodle's view, src/desktopMoodle.js) leaves the screen under
// it, as under the page's own dialogs.

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }
const ALERT_EVENT = 'tafac:alert'
export const NATIVE_ALERT_CLASS = 'native-alert-open'
let count = 0
// Alerts asked and not answered yet: one replacing another overlaps it.
let open = 0

// `result`: { shown: false } when the system couldn't (the page asks in its
// own way), else { shown: true, id } with the button pressed.
export async function showNativeAlert({ title, message = null, buttons }, { win = window, doc = document, fetchImpl = fetch } = {}) {
  const token = `alert-${(count += 1)}`
  let stopListening = () => {}
  const pressed = new Promise((resolve) => {
    const hear = (event) => {
      if (event.detail?.token !== token) return
      stopListening()
      resolve(event.detail.id ?? null)
    }
    stopListening = () => win.removeEventListener(ALERT_EVENT, hear)
    win.addEventListener(ALERT_EVENT, hear)
  })

  let response = null
  try {
    response = await fetchImpl('/__ios/alert', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ token, title, ...(message ? { message } : null), buttons }),
    })
  } catch {
    response = null
  }
  if (!response?.ok) {
    stopListening()
    return { shown: false }
  }

  open += 1
  doc.body?.classList.add(NATIVE_ALERT_CLASS)
  try {
    return { shown: true, id: await pressed }
  } finally {
    open -= 1
    if (open === 0) doc.body?.classList.remove(NATIVE_ALERT_CLASS)
  }
}
