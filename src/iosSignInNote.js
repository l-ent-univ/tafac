// What the iOS app says about the password. The site and the desktop app say
// it is never kept (`loginPasswordNote` and `about.disclaimer` of each
// university's shared.js). The iOS app does keep it: a release build saves
// the login and password in the iPhone's Keychain to sign in again when the
// university's session ends, and forgets them on the student's own sign-out,
// a refusal or another account (src-tauri/src/signin.rs). Pure: no React, no
// @university, so its test can load it.

import { r } from './register.js'

// Under the sign-in form (LoginPage, the first launch's sign-in), in place of
// the university's `loginPasswordNote`. Built at render time (r()).
export function iosPasswordNote() {
  return r(
    "Ton mot de passe ne va qu'à ton université et reste dans le trousseau de l'iPhone pour te reconnecter, jusqu'à ce que tu te déconnectes",
    "Votre mot de passe ne va qu'à votre université et reste dans le trousseau de l'iPhone pour vous reconnecter, jusqu'à ce que vous vous déconnectiez",
  )
}

// Impersonal, as the disclaimer it completes.
const IOS_CREDENTIALS_SENTENCE =
  "Les identifiants ne sont envoyés qu'à l'université. L'appli les garde dans le trousseau de l'iPhone pour se reconnecter seule et les efface à la déconnexion."

// À propos › « Vos données »: the university's disclaimer without its
// sentence on the identifiers (« … ne sont jamais stockés. »), then what the
// iOS app really does with them.
export function iosAboutDisclaimer(disclaimer) {
  if (!disclaimer) return disclaimer
  const sentences = disclaimer.match(/[^.!?]+[.!?]*\s*/g) ?? [disclaimer]
  const kept = sentences.filter((sentence) => !/identifiants|mot de passe/i.test(sentence)).join('').trim()
  return kept ? `${kept} ${IOS_CREDENTIALS_SENTENCE}` : IOS_CREDENTIALS_SENTENCE
}
