import { isIosApp } from './desktopApp.js'
import { r } from './register.js'
import { settingsSummary } from './settingsTransfer.js'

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
// student says so (src/components/IosSettingsImport.jsx), in the system's
// alert (src/iosAlert.js), and never over the first launch's story.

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

// Whether the question waits: until the first session check says what the
// first launch shows (src/useIosOnboarding.js), and while its story is on.
// Once the story is over (or skipped) its end is stored (`started`), so the
// page loading again with the settings goes on past it, never through it
// again.
export function isSettingsLinkHeld({ checked, step }) {
  return !checked || step === 'story'
}

// The question, for the settings the app doesn't have yet (`keys`): the
// system's alert's title, line and buttons. Nothing left to bring: a note,
// one button.
export function settingsImportQuestion(keys) {
  if (keys.length === 0) {
    return { title: 'Rien à importer', message: 'L’app a déjà ces réglages', buttons: [{ id: 'ok', label: 'OK' }] }
  }
  return {
    title: r('Importer tes réglages du site ?', 'Importer vos réglages du site ?'),
    message: settingsSummary(keys),
    buttons: [
      { id: 'cancel', label: 'Annuler', style: 'cancel' },
      { id: 'import', label: 'Importer', preferred: true },
    ],
  }
}
