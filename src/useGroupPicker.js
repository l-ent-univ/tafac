import { useState } from 'react'

// The group's choice on a first screen (GroupSetupPage on the web, the iOS
// first launch's group step): the TP picked, for the TD it was picked
// under, before « Continuer » keeps it. Another TD starts over; until one is
// picked, the TP read from ScoDoc (`detectedTp`) when the TD holds it.
// The year and the TD are the page's own (App.jsx loads what is under them).
export function useGroupPicker({ selectedTd = null, tpOptions = [], detectedTp = null, loadingStep = null }) {
  const [draft, setDraft] = useState({ tdId: null, tpId: '' })
  const tdId = selectedTd?.resourceId ?? null
  const detectedTpId = detectedTp && tpOptions.some((option) => option.resourceId === detectedTp.resourceId)
    ? detectedTp.resourceId
    : ''
  const draftTpId = draft.tdId === tdId ? draft.tpId : detectedTpId
  return {
    draftTpId,
    draftTp: tpOptions.find((option) => option.resourceId === draftTpId) ?? null,
    chooseTp: (resourceId) => setDraft({ tdId, tpId: resourceId }),
    busy: loadingStep !== null,
  }
}
