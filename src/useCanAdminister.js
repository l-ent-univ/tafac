import { useEffect, useState } from 'react'
import { getBdeMe } from './bdeApi'
import { isDesktopApp, isIosApp } from './desktopApp'

// What the signed-in person may do in Tafac's panel (/bde/me, src/bdeApi.js):
// { admin, manages: [BDE id] }, null while it isn't known (or nothing). The
// website only: the apps don't open the panel (main.jsx), nor reach its
// data. Asked once for every caller at a time. `enabled: false`: not asked.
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
      return result.ok ? { admin: Boolean(result.data?.admin), manages: Array.isArray(result.data?.manages) ? result.data.manages : [] } : null
    })
    asking = mine
  }
  return asking
}

export function useBdeRights(enabled = true) {
  // Asked again for each sign-in, and what the one before was answered
  // never shown as this one's.
  const asked = currentSignIn()
  const [known, setKnown] = useState({ asked, rights: null })
  useEffect(() => {
    if (!enabled || isDesktopApp() || isIosApp()) return undefined
    let current = true
    askRights().then((rights) => {
      if (current && asked === currentSignIn()) setKnown({ asked, rights })
    })
    return () => {
      current = false
    }
  }, [enabled, asked])
  return known.asked === asked ? known.rights : null
}

// An admin of the panel or a BDE's manager: « Administration » top right
// of « Vie étudiante » (StudentLifePage). Asked once the student has a BDE
// (`enabled`).
export function useCanAdminister(enabled = true) {
  const rights = useBdeRights(enabled)
  return Boolean(rights?.admin || rights?.manages.length)
}

// Whether the person may add events to `association` (an admin, or its
// manager): the planning's « Nouvel événement » on a right click.
export function useCanEditBde(association) {
  const rights = useBdeRights(Boolean(association))
  return Boolean(association && rights && (rights.admin || rights.manages.includes(association.id)))
}
