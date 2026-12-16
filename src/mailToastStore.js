// The mail notice (« Mail supprimé · Annuler », « Envoi… »), kept at the
// module's level rather than in the mail page: it stays, with its « Annuler »,
// whatever page the student goes to (src/components/MailToast.jsx shows it).

// How long a notice stays.
export const TOAST_MS = 6000

let toast = null
let timer = null
let lastKey = 0
const listeners = new Set()

function set(next) {
  toast = next
  for (const listener of listeners) listener()
}

export const getMailToast = () => toast
export function subscribeMailToast(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function hideMailToast() {
  clearTimeout(timer)
  set(null)
}

// `text` null: the notice leaves. `duration`, `steady`: an « Annuler » of its
// own time (a send's), `busy` one that stays until the next (« Envoi… »),
// `opensMail` one whose « Annuler » leads to the mail page.
export function showMailToast(text, { onUndo = null, duration = null, steady = false, busy = false, opensMail = false } = {}) {
  clearTimeout(timer)
  if (text === null) return set(null)
  lastKey += 1
  set({ key: lastKey, text, onUndo, duration, steady, opensMail })
  // With « Annuler », its ring's end closes it (expireMailToast).
  if (!onUndo && !busy) timer = setTimeout(hideMailToast, TOAST_MS)
}

// A steady one (a send's) is replaced by its own timer.
export function expireMailToast(key) {
  if (toast?.key === key && !toast.steady) hideMailToast()
}
