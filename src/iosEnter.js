import { isIosApp } from './desktopApp'

// iOS app: as it opens, Tafac's splash (the launch screen,
// src-tauri/gen/apple/LaunchScreen.storyboard) stays over the page until
// the page's first view is drawn (« Accueil », or the sign-in), then fades
// out over it (src-tauri/src/ios_chrome.rs). The page says so once:
//
//   POST /__ios/chrome  { ready: true }: 204

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }
// Said whatever happens by then: a page that never gets to its first view
// (an error the boundary shows) isn't left under the splash. The app lifts
// it by itself later still, should the page never say anything.
const SAID_AFTER_MS = 3000

let said = false

function sayReady() {
  if (said) return
  said = true
  void fetch('/__ios/chrome', { method: 'POST', headers: HEADERS, body: JSON.stringify({ ready: true }) }).catch(() => {})
}

// As the page starts.
export function holdIosPage() {
  if (!isIosApp()) return
  setTimeout(sayReady, SAID_AFTER_MS)
}

// The page's first view is rendered: said once it is drawn (the frame
// after), so that the splash fades onto it rather than onto nothing.
export function showIosPage() {
  if (!isIosApp()) return
  requestAnimationFrame(() => setTimeout(sayReady))
}
