import { isIosApp } from './desktopApp'
import { DOCUMENT, pageScrollers, scrollTarget, scrolledBy, sheetScrollers, statusBarTapped, tabPressedAgain, topSheet } from './pageTop'

// iOS app: the page's top (src/pageTop.js) as UIKit gives it.
// - The status bar tapped comes as a `tafac:status-bar` event on window
//   (src-tauri/plugins/scrolltop: WebKit would take the document only, and
//   nothing that scrolls by itself, a sheet's content, the column on a wide
//   screen).
// - The selected tab pressed again comes from the system's tab bar
//   (`tafac:tab-again`, src/iosTabBar.js) to `pressTabAgain`.
// The page picks what goes to its top and the app moves it, as UIKit moves
// a list to its top, through the app's own route (src-tauri/src/ios_chrome.rs):
// each part of the page that scrolls by itself is a scroll view of
// WebKit's in the app, found by its box. Where the app finds none, the page
// scrolls it itself.

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }
const STATUS_BAR_EVENT = 'tafac:status-bar'

function scrollItself(part, win) {
  const to = { top: 0, behavior: 'smooth' }
  if (part === DOCUMENT) win.scrollTo(to)
  else part.scrollTo(to)
}

export function scrollToTop(part, win = window) {
  return fetch('/__ios/top', { method: 'POST', headers: HEADERS, body: JSON.stringify(scrollTarget(part)) })
    .then((response) => {
      if (!response.ok) scrollItself(part, win)
    })
    .catch(() => scrollItself(part, win))
}

const scrolled = (part) => scrolledBy(part, window)

// The selected tab pressed again (the system's tab bar).
export function pressTabAgain() {
  const next = tabPressedAgain({ parts: pageScrollers(window), scrolled })
  if (next?.root) next.root.goBack()
  else if (next?.part) void scrollToTop(next.part)
}

export function enableIosPageTop(win = window, doc = document) {
  if (!isIosApp()) return
  win.addEventListener(STATUS_BAR_EVENT, () => {
    const sheet = topSheet(doc)
    const part = statusBarTapped({ sheetParts: sheet ? sheetScrollers(sheet, win) : null, parts: pageScrollers(win), scrolled })
    if (part) void scrollToTop(part, win)
  })
}
