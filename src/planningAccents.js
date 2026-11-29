// The courses' accents (eventAccents), in the order they are first seen,
// kept in this browser so a course keeps its colour: the planning's blocks
// (usePlanningWeeks' useEventAccents), the assiduity card, and the iOS
// app's widget (src/iosWidget.js) read and extend the same map.
const ACCENTS_KEY = 'l-ent:planning-accents'

export function readAssigned() {
  try {
    const stored = JSON.parse(localStorage.getItem(ACCENTS_KEY) ?? '{}')
    return stored && typeof stored === 'object' ? stored : {}
  } catch {
    return {}
  }
}

export function keepAssigned(assigned) {
  try {
    localStorage.setItem(ACCENTS_KEY, JSON.stringify(assigned))
  } catch {
    // Storage unavailable: the colours last for the visit.
  }
}
