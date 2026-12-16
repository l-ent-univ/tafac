// What the mail page had open when it was left (the mail, its folder, the
// composer), for its return; and how to close it from outside the page (the
// « Mail » button pressed again). In memory only.

let kept = null
let closeOpen = null

export function keepOpenMail(state) {
  kept = state
}

// Once, and only for the sign-in that left it (`session`, appHistory's).
export function takeOpenMail(session) {
  const state = kept?.session === session ? kept : null
  kept = null
  return state
}

// The mail page, while mounted. → unregister.
export function registerCloseOpenMail(close) {
  closeOpen = close
  return () => {
    if (closeOpen === close) closeOpen = null
  }
}

// → whether something was open, and is being closed.
export const closeOpenMail = () => Boolean(closeOpen?.())
