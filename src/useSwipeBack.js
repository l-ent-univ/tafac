import { useEffect, useRef } from 'react'
import { isIosApp } from './desktopApp'
import { usePageShown } from './pageVisit'
import { addSwipeBack } from './swipeBack'

// This view can be left by a swipe from the screen's left edge, while
// `enabled` and its page is the one shown (a page left stays mounted in
// the iOS app): `{ reveal, back, stay }`, src/swipeBack.js. Only the iOS
// app has the swipe; elsewhere nothing is added.
export function useSwipeBack(enabled, steps) {
  const shown = usePageShown()
  const latest = useRef(steps)
  useEffect(() => {
    latest.current = steps
  })
  const active = enabled && shown && isIosApp()
  useEffect(() => {
    if (!active) return undefined
    return addSwipeBack({
      reveal: () => latest.current.reveal(),
      back: () => latest.current.back(),
      stay: () => latest.current.stay(),
    })
  }, [active])
}
