// The iPhone app on the App Store: index.html's banner names its id, and on
// an iPhone the landing's buttons download it (index.html marks the page
// data-device="iphone" before it paints; .iphone-only and .not-iphone in
// overrides.css show one or the other).
export const APP_STORE_URL = 'https://apps.apple.com/fr/app/tafac-ent-de-ta-fac/id6835580411'
// Apple's short form of it, for the QR code on other devices
// (src/appStoreQr.js): fewer modules, the store opens in the phone's own
// country.
export const APP_STORE_SHORT_URL = 'https://apps.apple.com/app/id6835580411'

// The website on an iPhone, as index.html marked it before the first paint
// (data-device="iphone"; never the iOS app itself, on its own scheme).
export function isIphoneBrowser() {
  try {
    return document.documentElement.dataset.device === 'iphone'
  } catch {
    return false
  }
}

// The web app on an iPhone's home screen (Safari's « Sur l'écran
// d'accueil »): it opens on the App Store's app (IphoneAppTakeover).
export function isIphoneHomeScreenApp() {
  try {
    return isIphoneBrowser() && (window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches)
  } catch {
    return false
  }
}
