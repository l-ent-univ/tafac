// Tafac's privacy policy: a page of its own, public (signed in or out), at
// /confidentialite on tafac.fr (src/components/PrivacyPolicyPage.jsx). The
// App Store asks for its address, and for a way to it from inside the app:
// Réglages › Confidentialité and the privacy modal link to it. The apps load
// their page from their own address, so the link names tafac.fr: it opens in
// the browser there.

export const PRIVACY_POLICY_PATH = '/confidentialite'
export const PRIVACY_POLICY_URL = `https://tafac.fr${PRIVACY_POLICY_PATH}`

// The page's path, with or without a slash at the end.
export function isPrivacyPolicyPath(pathname) {
  return typeof pathname === 'string' && pathname.replace(/\/+$/, '') === PRIVACY_POLICY_PATH
}
