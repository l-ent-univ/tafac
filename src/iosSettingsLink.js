import { isIosApp } from './desktopApp.js'

// iOS app: settings brought from the website by a link to the app's own
// scheme (`fr.tafac.ios://import/#import=…`, opened by the iPhone's
// home-screen web app, src/components/IphoneAppTakeover.jsx). The app keeps
// the link and tells the page by a `tafac:settings-link` event; the page
// takes it through the app's own route (src-tauri/src/ios_settings_link.rs):
//
//   POST /__ios/settingslink: 200 { settings } (what follows `#import=`),
//                             or 204 for none
//
// It also asks as it starts: the link that opened the app came before the
// page could hear of it. What the link brings is only stored once the
// student says so (src/components/IosSettingsImport.jsx).

export const SETTINGS_LINK_EVENT = 'tafac:settings-link'
const PATH = '/__ios/settingslink'
const HEADERS = { 'X-Tafac-Ios': '1' }

// The link's settings, as it carries them (src/settingsTransfer.js reads
// them), once; null for none.
export async function takeSettingsLink(fetchImpl = fetch) {
  try {
    const response = await fetchImpl(PATH, { method: 'POST', headers: HEADERS })
    if (response.status !== 200) return null
    const { settings } = await response.json()
    return typeof settings === 'string' && settings ? settings : null
  } catch {
    return null
  }
}

// `onLink(encoded)` for the link that opened the app, then for each one
// opened while it runs. Returns what stops listening. Nothing outside the
// iOS app.
export function listenForSettingsLinks(onLink, { target = typeof window === 'undefined' ? null : window, active = isIosApp(), fetchImpl = fetch } = {}) {
  if (!active || !target) return () => {}
  const ask = async () => {
    const encoded = await takeSettingsLink(fetchImpl)
    if (encoded) onLink(encoded)
  }
  target.addEventListener(SETTINGS_LINK_EVENT, ask)
  void ask()
  return () => target.removeEventListener(SETTINGS_LINK_EVENT, ask)
}
