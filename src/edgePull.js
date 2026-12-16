// Pulling past an end of the page (src/components/PullLoader.jsx): which end
// a drag pulls, and how far the page gives.

const MAX_STRETCH = 150
export const TRIGGER_STRETCH = 64

// Further is harder, never past MAX_STRETCH.
export const stretchFor = (distance) => (distance > 0 ? MAX_STRETCH * (1 - 1 / (distance / MAX_STRETCH + 1)) : 0)

// The end pulled by a finger moved by (`dx`, `dy`) from a page at `scrollY`
// of `maxScroll`: 'top', 'bottom', or null (a plain scroll, a sideways swipe).
export function pulledEdge({ dx, dy, scrollY, maxScroll }) {
  if (Math.abs(dy) <= Math.abs(dx)) return null
  if (dy > 0 && scrollY <= 0) return 'top'
  if (dy < 0 && scrollY >= maxScroll - 1) return 'bottom'
  return null
}
