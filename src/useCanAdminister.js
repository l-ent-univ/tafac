import { useEffect, useState } from 'react'
import { getBdeMe } from './bdeApi'
import { isDesktopApp, isIosApp } from './desktopApp'
import { useBdeEnabled } from './useBdeEnabled'

// What the signed-in person may do in Tafac's panel (/bde/me, src/bdeApi.js):
// { admin, manages, secretaryOf, memberOf: [BDE id] } (a BDE's responsable:
// its page and events; secretary: its events; member: nothing in the
// panel), null while it isn't known (or nothing). The
// website only: the apps don't open the panel (main.jsx), nor reach its
// data. Asked once for every caller at a time. `enabled: false`: not asked.
// Nor where the server has the bureaux des étudiants closed
// (src/bdeEnabled.js): no rights.
let asking = null
// Which sign-in what is known is of: one more each time a student signs
// out or another signs in (forgetBdeRights). Logging out doesn't reload
// the page: the next student must never be shown the last one's rights.
let signIn = 0
const currentSignIn = () => signIn

// App's forgetStudentMemory: what was asked is no longer anyone's.
export function forgetBdeRights() {
  asking = null
  signIn += 1
}

function askRights() {
  if (!asking) {
    const mine = getBdeMe().then((result) => {
      // A refusal is asked again by the next caller.
      if (!result.ok && asking === mine) asking = null
      const ids = (key) => (Array.isArray(result.data?.[key]) ? result.data[key] : [])
      return result.ok ? { admin: Boolean(result.data?.admin), manages: ids('manages'), secretaryOf: ids('secretaryOf'), memberOf: ids('memberOf') } : null
    })
    asking = mine
  }
  return asking
}

export function useBdeRights(enabled = true) {
  // Asked again for each sign-in, and what the one before was answered
  // never shown as this one's.
  const asked = currentSignIn()
  const open = useBdeEnabled()
  const [known, setKnown] = useState({ asked, rights: null })
  useEffect(() => {
    if (!enabled || !open || isDesktopApp() || isIosApp()) return undefined
    let current = true
    askRights().then((rights) => {
      if (current && asked === currentSignIn()) setKnown({ asked, rights })
    })
    return () => {
      current = false
    }
  }, [enabled, open, asked])
  return open && known.asked === asked ? known.rights : null
}

// Whether `rights` open the panel: an admin, a BDE's responsable or
// secretary (a member has nothing there).
export const inPanel = (rights) => Boolean(rights && (rights.admin || rights.manages.length || rights.secretaryOf.length))

// An admin of the panel or a BDE's responsable or secretary:
// « Administration » top right of « Vie étudiante » (StudentLifePage).
// Asked once the student has a BDE (`enabled`).
export function useCanAdminister(enabled = true) {
  return inPanel(useBdeRights(enabled))
}

// Whether the person may add events to `association` (an admin, its
// responsable or its secretary): the planning's « Nouvel événement » on a
// right click.
export function useCanEditBde(association) {
  const rights = useBdeRights(Boolean(association))
  const id = association?.id
  return Boolean(association && rights && (rights.admin || rights.manages.includes(id) || rights.secretaryOf.includes(id)))
}
