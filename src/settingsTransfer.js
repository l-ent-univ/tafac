// Brings settings over from another address of Tafac's, where local storage
// is separate. Two ways, the same link: settings in the fragment
// (`#import=…`), which browsers never send to a server.
//
// - From the old l'ent address: it links to `https://tafac.fr/#import=…`,
//   stored as the page loads (settingsTransferBoot.js). Anyone can write
//   such a link, so it is only followed when the page was reached from the
//   old address (isOldAddress).
// - From the website to the iOS app: the iPhone's home-screen web app links
//   to the app's own scheme (IOS_APP_TRANSFER_TARGET), which the app hands
//   to its page (src/iosSettingsLink.js). Any page can open that link too,
//   so nothing is stored before the student says so: the page asks first
//   (IosSettingsImport), listing what would come over.
//
// Either way only known settings keys are taken, each only in the shape its
// reader expects (TRANSFER_RULES), and a key already set here is kept.

export const TRANSFER_PREFIX = '#import='
const MAX_PAYLOAD_LENGTH = 100_000
const MAX_VALUE_LENGTH = 20_000

// The old site's domain (lent.tomthings.fr): the address the browser says
// the visit came from (document.referrer), which a page elsewhere can't set.
const OLD_ADDRESS_DOMAIN = 'tomthings.fr'

export function isOldAddress(referrer) {
  try {
    const { protocol, hostname } = new URL(String(referrer ?? ''))
    return protocol === 'https:' && (hostname === OLD_ADDRESS_DOMAIN || hostname.endsWith(`.${OLD_ADDRESS_DOMAIN}`))
  } catch {
    return false
  }
}

function currentReferrer() {
  return typeof document === 'undefined' ? '' : document.referrer
}

// A development build takes the link from anywhere (the old site run locally).
function isTrustedArrival(referrer) {
  return isOldAddress(referrer) || import.meta.env?.DEV === true
}

// Whether this page load is the arrival from the old address, settings or not.
export function isSettingsTransferArrival({ location = window.location, referrer = currentReferrer() } = {}) {
  return location.hash.startsWith(TRANSFER_PREFIX) && isTrustedArrival(referrer)
}

function parseJson(value) {
  try {
    return { parsed: JSON.parse(value) }
  } catch {
    return null
  }
}

// eslint-disable-next-line no-control-regex
const isPlainText = (value) => value.length <= 200 && !/[\u0000-\u001f\u007f]/.test(value)
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

// Strings, numbers, booleans and null, in lists and objects a few levels deep:
// what the app's own settings are made of.
function isSettingData(value, depth = 0) {
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value === 'string') return value.length <= 500
  if (depth >= 4) return false
  if (Array.isArray(value)) return value.length <= 200 && value.every((item) => isSettingData(item, depth + 1))
  return isPlainObject(value)
    && Object.keys(value).length <= 50
    && Object.values(value).every((item) => isSettingData(item, depth + 1))
}

// A setting of src/profileStorage.js: { user, value } or, from older
// versions, the bare value (text included, which isn't JSON).
function isProfileSetting(value) {
  const json = parseJson(value)
  if (!json) return isPlainText(value)
  return json.parsed !== null && isSettingData(json.parsed)
}

// A list of application keys.
function isKeyList(value) {
  const list = parseJson(value)?.parsed
  return Array.isArray(list) && list.length <= 500 && list.every((key) => typeof key === 'string' && key.length <= 200)
}

const COLOR = /^(?:#[0-9a-f]{3,8}|hsla?\([\d.,%\s]{1,40}\))$/i

// Colours by course or resource code.
function isColorMap(value) {
  const colors = parseJson(value)?.parsed
  return isPlainObject(colors)
    && Object.keys(colors).length <= 1000
    && Object.values(colors).every((color) => typeof color === 'string' && COLOR.test(color))
}

// Settings only: caches rebuild themselves, the session cookie can't move,
// and the custom background and profile photo are whole images, too big
// for a link. Each with the shape its reader takes, anything else is left
// out: a list where a reader expects a list, never `null` or an object.
const TRANSFER_RULES = {
  'l-ent:establishment': isProfileSetting,
  'l-ent:student-tp': isProfileSetting,
  'l-ent:ade-lookahead-days': isProfileSetting,
  'l-ent:greeting-hidden': isProfileSetting,
  'l-ent:hidden-widgets': isProfileSetting,
  'l-ent:show-app-descriptions': isProfileSetting,
  'l-ent:planning-weekend': isProfileSetting,
  'l-ent:show-university-logo': isProfileSetting,
  'l-ent:logo-source': isProfileSetting,
  'l-ent:anonymous-analytics': isProfileSetting,
  'l-ent:grade-privacy': isProfileSetting,
  'l-ent:favorites-order': isKeyList,
  'l-ent:local-pins': isKeyList,
  'l-ent:local-favorites': isKeyList,
  'l-ent:weather-city': isPlainText,
  'l-ent:grade-colors': isColorMap,
  'l-ent:class-colors': isColorMap,
}

export const TRANSFERABLE_KEYS = Object.keys(TRANSFER_RULES)

// What a transferred setting looks like to a student. Several keys share a
// label (favourites and pins are both "Favoris"). The others (the weather
// city, the planning's weekend, the logo) still move over, they just aren't
// listed.
const SETTING_LABELS = {
  'l-ent:establishment': 'Établissement',
  'l-ent:student-tp': 'Groupe',
  'l-ent:ade-lookahead-days': 'Planning',
  'l-ent:greeting-hidden': 'Widgets',
  'l-ent:hidden-widgets': 'Widgets',
  'l-ent:show-app-descriptions': 'Applications',
  'l-ent:anonymous-analytics': 'Confidentialité',
  'l-ent:grade-privacy': 'Notes',
  'l-ent:favorites-order': 'Favoris',
  'l-ent:local-pins': 'Favoris',
  'l-ent:local-favorites': 'Favoris',
  'l-ent:grade-colors': 'Couleurs',
  'l-ent:class-colors': 'Couleurs',
}

// The labels of `keys`, each once, in their order.
export function settingLabels(keys) {
  return [...new Set(keys.map((key) => SETTING_LABELS[key]).filter(Boolean))]
}

// One line for `keys`: « Établissement, Favoris et Couleurs », « et
// d'autres réglages » after them for keys without a label; only those:
// « Quelques réglages ». Empty for none.
export function settingsSummary(keys) {
  const labels = settingLabels(keys)
  const unlisted = keys.some((key) => !SETTING_LABELS[key])
  if (labels.length === 0) return unlisted ? 'Quelques réglages' : ''
  const items = unlisted ? [...labels, 'd’autres réglages'] : labels
  return items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`
}

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(encoded) {
  const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
}

// The settings of `storage` a link would carry, by key.
export function transferableSettings(storage = localStorage) {
  const settings = {}
  for (const key of TRANSFERABLE_KEYS) {
    try {
      const value = storage.getItem(key)
      if (typeof value === 'string' && value.length <= MAX_VALUE_LENGTH) settings[key] = value
    } catch {
      // Storage unavailable
    }
  }
  return settings
}

// Link to `targetOrigin` carrying this browser's settings.
export function buildSettingsTransferUrl(targetOrigin, storage = localStorage) {
  const settings = transferableSettings(storage)
  return `${targetOrigin.replace(/\/$/, '')}/${TRANSFER_PREFIX}${toBase64Url(JSON.stringify(settings))}`
}

// The iOS app, opened by its own scheme (src-tauri/gen/apple/project.yml,
// CFBundleURLTypes). Not `tafac:`, the scheme its page is served on: a link
// to it would be the page's own address, and the bundle id's form is the
// app's alone.
export const IOS_APP_SCHEME = 'fr.tafac.ios'
export const IOS_APP_TRANSFER_TARGET = `${IOS_APP_SCHEME}://import`

// What a link's fragment carries (`encoded`, after TRANSFER_PREFIX): the
// settings it may bring, by key, each checked against its rule. Null for a
// link that isn't one.
export function readTransferredSettings(encoded) {
  if (typeof encoded !== 'string' || !encoded || encoded.length > MAX_PAYLOAD_LENGTH) return null
  let carried
  try {
    carried = JSON.parse(fromBase64Url(encoded))
  } catch {
    return null
  }
  if (!isPlainObject(carried)) return null

  const settings = {}
  for (const [key, isValid] of Object.entries(TRANSFER_RULES)) {
    const value = carried[key]
    if (typeof value !== 'string' || !value || value.length > MAX_VALUE_LENGTH || !isValid(value)) continue
    settings[key] = value
  }
  return settings
}

// The keys of `settings` that would be stored here: those not set yet.
export function missingSettingKeys(settings, storage = localStorage) {
  return Object.keys(settings).filter((key) => {
    try {
      return storage.getItem(key) === null
    } catch {
      return false
    }
  })
}

// Stores `settings` (from readTransferredSettings) where nothing is set yet.
// Returns the keys stored.
export function storeTransferredSettings(settings, storage = localStorage) {
  const stored = []
  for (const key of TRANSFERABLE_KEYS) {
    const value = settings?.[key]
    if (typeof value !== 'string') continue
    try {
      if (storage.getItem(key) !== null) continue
      storage.setItem(key, value)
      stored.push(key)
    } catch {
      // Storage unavailable
    }
  }
  return stored
}

// Stores the settings carried by an `#import=` link from the old address,
// then removes it from the address bar. Called by settingsTransferBoot.js
// before the app loads.
// Returns how many settings were stored.
export function importTransferredSettings({
  location = window.location,
  history = window.history,
  storage = localStorage,
  referrer = currentReferrer(),
} = {}) {
  if (!location.hash.startsWith(TRANSFER_PREFIX)) return 0
  const trusted = isTrustedArrival(referrer)

  // Read before replaceState: the real `location` drops its hash right away.
  const encoded = location.hash.slice(TRANSFER_PREFIX.length)
  try {
    history.replaceState(history.state, '', `${location.pathname}${location.search}`)
  } catch {
    // Leaving the fragment in place is harmless
  }

  // The fragment is gone from the address bar either way; a link from
  // anywhere else brings nothing.
  if (!trusted) return 0
  const settings = readTransferredSettings(encoded)
  return settings ? storeTransferredSettings(settings, storage).length : 0
}
