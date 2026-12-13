import { JOIN_PATH_PATTERN } from './bdeApi'

// An invitation link opened signed out (JoinTeamPage): its address kept
// for the tab's time (sessionStorage), so the sign-in comes back to it
// (App, once signed in). Only a link's own address is ever kept or
// followed: never another place.

const KEY = 'l-ent:bde-join'

export function rememberJoinLink(path) {
  if (!JOIN_PATH_PATTERN.test(path)) return
  try {
    window.sessionStorage.setItem(KEY, path)
  } catch {
    // Private browsing without storage: the student opens the link again.
  }
}

// The link to go back to, once: taken away as it is read.
export function takeJoinLink() {
  try {
    const path = window.sessionStorage.getItem(KEY)
    window.sessionStorage.removeItem(KEY)
    return path && JOIN_PATH_PATTERN.test(path) ? path : null
  } catch {
    return null
  }
}
