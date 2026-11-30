import { useEffect, useRef } from 'react'
import { usePageShown } from './pageVisit'
import { addPageRoot, addPageScroller } from './pageTop'

// What the selected tab pressed again does on this page (src/pageTop.js):
// while `away` (the page isn't on its first screen), `goBack()` takes it
// there, before any scroll to the top. Only while its page is the one shown
// (a page left stays mounted in the iOS app).
export function usePageRoot(away, goBack) {
  const shown = usePageShown()
  const latest = useRef(goBack)
  useEffect(() => {
    latest.current = goBack
  })
  useEffect(() => {
    if (!shown || !away) return undefined
    return addPageRoot(() => latest.current())
  }, [shown, away])
}

// `ref`'s element scrolls by itself where the document doesn't (it is asked
// as the tab is pressed or the status bar tapped: what doesn't scroll then
// is passed over). Only while its page is the one shown.
export function usePageScroller(ref) {
  const shown = usePageShown()
  useEffect(() => {
    if (!shown) return undefined
    return addPageScroller(() => ref.current)
  }, [shown, ref])
}
