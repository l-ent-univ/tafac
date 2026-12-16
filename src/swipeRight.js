// A finger sliding left to right across `target` (the mail reader, or its
// body's frame): quick, mostly sideways, clear of the screen's edge (the
// system's own back gesture), and not scrolling something sideways.

// Fired by the mail's frame, which its own touches don't leave.
export const SWIPE_CLOSE_EVENT = 'mail-swipe-close'

const MIN_DISTANCE = 80
const MAX_DURATION_MS = 600
const EDGE = 24

export function isSwipeRight(start, end) {
  const dx = end.x - start.x
  return start.x > EDGE && dx >= MIN_DISTANCE && dx > 2 * Math.abs(end.y - start.y) && end.time - start.time <= MAX_DURATION_MS
}

function scrolledSideways(node) {
  for (; node?.nodeType === 1; node = node.parentElement) {
    if (node.scrollLeft > 0) return true
  }
  return false
}

// → stops.
export function watchSwipeRight(target, onSwipe) {
  let start = null
  const point = (touch, time) => ({ x: touch.clientX, y: touch.clientY, time })
  const down = (event) => {
    const field = event.target?.closest?.('input, textarea, [contenteditable="true"]')
    start = event.touches.length === 1 && !field && !scrolledSideways(event.target) ? point(event.touches[0], event.timeStamp) : null
  }
  const up = (event) => {
    if (start && isSwipeRight(start, point(event.changedTouches[0], event.timeStamp))) onSwipe()
    start = null
  }
  const cancel = () => {
    start = null
  }
  target.addEventListener('touchstart', down, { passive: true })
  target.addEventListener('touchend', up, { passive: true })
  target.addEventListener('touchcancel', cancel, { passive: true })
  return () => {
    target.removeEventListener('touchstart', down)
    target.removeEventListener('touchend', up)
    target.removeEventListener('touchcancel', cancel)
  }
}
