import { isIosApp } from './desktopApp'
import { markFrame } from './iosFrameMark'
import { createSwipeSteps, watchSwipeBack } from './swipeBack'

// iOS app: a swipe from the screen's left edge leaves the view shown for
// the one it was opened from, following the finger, as in every iOS app
// (src-tauri/plugins/swipeback, through the app's own route:
// src-tauri/src/ios_chrome.rs). The page says whether the view shown has
// a way back (src/swipeBack.js): the swipe is there only then, so never on
// a tab's own page.
//
// The app draws the motion (a picture of the view sliding off, the view
// it came from under it, a little behind, in the shade), the page what is
// shown. Each step comes as a `tafac:swipe-back` event on window,
// { phase: 'began' | 'ended' | 'cancelled' }; the page answers once what
// it now shows is drawn, with that frame's mark (src/iosFrameMark.js), so
// the app uncovers it no sooner.

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }
const SWIPE_EVENT = 'tafac:swipe-back'

function post(body) {
  return fetch('/__ios/swipeback', { method: 'POST', headers: HEADERS, body: JSON.stringify(body) }).catch(() => {})
}

// What the view's change asked of React is drawn by the next frame once
// its scheduled work has run (a task after this one): the mark goes on
// that frame.
function drawnSoon(doc, win) {
  return new Promise((resolve) => {
    win.setTimeout(() => resolve(markFrame(doc, win)), 0)
  })
}

export function enableIosSwipeBack(doc = document, win = window) {
  if (!isIosApp()) return
  let enabled = null
  watchSwipeBack((hasAny) => {
    if (hasAny === enabled) return
    enabled = hasAny
    void post({ enabled })
  })
  const step = createSwipeSteps({ tell: (body) => void post(body), drawn: () => drawnSoon(doc, win) })
  win.addEventListener(SWIPE_EVENT, (event) => step(event.detail))
}
