// The apps: the session changed behind the page.
//
// In the iOS and desktop apps the student stays signed in for as long as
// the app holds their login (src-tauri/src/signin.rs): the university's
// session, which ends on its own, is made again by the app. When it
// couldn't be made at once (no network, the university down), the page's
// questions were answered « not now », and the app tells the page once the
// session is there: a `tafac:session-changed` event on window. The same
// event says the opposite, when the university refused the kept login
// meanwhile: the page then asks, and is answered that it is signed out.
//
// So the page asks again, whichever it is:
//
//   signed out (the login form, shown because the app had no last session
//   to answer with)      its session check, which now finds the student
//                        signed in
//   signed in            what it shows (src/pullRefresh.js), and its
//                        account, whose answer says so if the session is
//                        over after all (src/sessionSignal.js)
//
// Pure, for tests/sessionChanged.test.js.

export const SESSION_CHANGED_EVENT = 'tafac:session-changed'

// `isSignedIn()`: what the page shows now. `checkSession()`: the page's
// session check. `askAccount()`, `refreshShown()`: asked again while
// signed in. → stops listening.
export function watchSessionChanged({ isSignedIn, checkSession, askAccount, refreshShown }, win = window) {
  const changed = () => {
    if (!isSignedIn()) {
      void Promise.resolve().then(checkSession).catch(() => {})
      return
    }
    void Promise.resolve().then(askAccount).catch(() => {})
    void Promise.resolve().then(refreshShown).catch(() => {})
  }
  win.addEventListener(SESSION_CHANGED_EVENT, changed)
  return () => win.removeEventListener(SESSION_CHANGED_EVENT, changed)
}
