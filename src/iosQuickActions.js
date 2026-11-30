import { useEffect } from 'react'
import { isIosApp } from './desktopApp'
import { quickActionItems } from './iosQuickActionItems'

// iOS app: the quick actions of the app's icon on the home screen (a long
// press on it) open a tab directly: « Planning », « Messagerie », « Mes
// notes ». The page says which, from the tabs it shows this student, through
// the app's own route (src-tauri/src/ios_chrome.rs):
//
//   POST /__ios/quickactions  { items: [{ id, label }] }: 204
//
// None while nobody is signed in: the tab bar is gone, and so are they (the
// app also starts without any, until the page says them). An action picked
// comes back as a press on that tab of the system's bar (src/iosTabBar.js).

const HEADERS = { 'X-Tafac-Ios': '1', 'Content-Type': 'application/json' }

let sent = null

function post(items) {
  const body = JSON.stringify({ items })
  if (body === sent) return
  sent = body
  void fetch('/__ios/quickactions', { method: 'POST', headers: HEADERS, body }).catch(() => {})
}

// `items`: the tab bar's items, while the tab bar is there.
export function useIosQuickActions(items) {
  const active = isIosApp()
  const key = active ? JSON.stringify(quickActionItems(items)) : ''

  useEffect(() => {
    if (!active) return undefined
    post(JSON.parse(key))
    return undefined
  }, [active, key])

  useEffect(() => {
    if (!active) return undefined
    return () => post([])
  }, [active])
}
