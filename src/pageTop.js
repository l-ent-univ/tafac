import { isInHiddenPage } from './keptPages.js'

// The page's top, as iOS gives it to every list: the selected tab pressed
// again goes back to that tab's first screen (the mail's list, from a mail
// open), and from there to its top; the status bar tapped takes what is
// shown to its top. The iOS app's side, its events and its scrolling:
// src/iosPageTop.js.
//
// What the page shown says of itself (src/usePageTop.js), while it is
// shown (a page left stays mounted in the iOS app):
// - a way back to its first screen, while it is elsewhere (`addPageRoot`);
// - the parts of it that scroll by themselves, where the document doesn't
//   (`addPageScroller`: the column on a wide screen, the mail's reader
//   beside the list).
// A sheet or a dialog open over the page says nothing: what scrolls in it
// is found as the status bar is tapped (`sheetScrollers`).

// The document, among the parts that scroll.
export const DOCUMENT = 'document'

const roots = []
const scrollers = []

function removing(list, entry) {
  list.push(entry)
  return () => {
    const index = list.indexOf(entry)
    if (index >= 0) list.splice(index, 1)
  }
}

// `goBack()`: to the page's first screen. → takes it back (the page is on
// its first screen again, or hidden).
export function addPageRoot(goBack) {
  return removing(roots, { goBack })
}

// `element()`: a part of the page that scrolls by itself (null while there
// is none). → takes it back.
export function addPageScroller(element) {
  return removing(scrollers, { element })
}

// The way back of the page shown, the last said (null: on its first screen).
export function pageRoot() {
  return roots.at(-1) ?? null
}

// The parts the page said, which scroll at the moment, then the document.
export function pageScrollers(win = globalThis.window) {
  const elements = scrollers.map((entry) => entry.element()).filter((element) => element && scrollsByItself(element, win))
  return [...insideFirst(elements), DOCUMENT]
}

// A part inside another goes first: the mail's reader before the column
// that holds it.
export function insideFirst(elements) {
  return [...elements].sort((first, second) => {
    if (first !== second && first.contains?.(second)) return 1
    if (first !== second && second.contains?.(first)) return -1
    return 0
  })
}

// Whether `element` scrolls by itself, up and down: its CSS says so, its
// content is taller than it, and it is on screen.
export function scrollsByItself(element, win = globalThis.window) {
  if (!element || isInHiddenPage(element) || !element.getClientRects?.().length) return false
  const overflow = win?.getComputedStyle?.(element).overflowY
  return ['auto', 'scroll', 'overlay'].includes(overflow) && element.scrollHeight > element.clientHeight + 1
}

// The sheet or dialog open on top of everything, if any: the last of them,
// as each is put at the end of <body>.
export function topSheet(doc = globalThis.document) {
  const open = [...doc.querySelectorAll('[aria-modal="true"], dialog[open]')]
    .filter((sheet) => !isInHiddenPage(sheet) && sheet.getClientRects().length)
  return open.at(-1) ?? null
}

// What scrolls in `sheet` (itself or within), the largest first.
export function sheetScrollers(sheet, win = globalThis.window) {
  const area = (element) => element.clientWidth * element.clientHeight
  return [sheet, ...sheet.querySelectorAll('*')]
    .filter((element) => scrollsByItself(element, win))
    .sort((first, second) => area(second) - area(first))
}

// How far `part` is from its top (the document: the window's scroll).
export function scrolledBy(part, win = globalThis.window) {
  return part === DOCUMENT ? win?.scrollY ?? 0 : part.scrollTop
}

// What the app is told of `part` (src/iosPageTop.js): the box it scrolls
// in, in the web view's points (inside its borders, as WebKit's scroll
// view for it), and its content's height; nothing for the document.
export function scrollTarget(part) {
  if (part === DOCUMENT) return {}
  const box = part.getBoundingClientRect()
  return {
    x: box.left + part.clientLeft,
    y: box.top + part.clientTop,
    width: part.clientWidth,
    height: part.clientHeight,
    contentHeight: part.scrollHeight,
  }
}

// The part to take to its top among `parts`, in their order: the first not
// at its top. None: everything is at its top already.
export function partToTop(parts, scrolled) {
  return parts.find((part) => scrolled(part) > 0) ?? null
}

// The selected tab pressed again: back to the page's first screen if it is
// elsewhere, else the part to take to its top (null: none, it's there).
// → { root } | { part } | null
export function tabPressedAgain({ root = pageRoot(), parts, scrolled }) {
  if (root) return { root }
  const part = partToTop(parts, scrolled)
  return part ? { part } : null
}

// The status bar tapped: what scrolls in the sheet on top (never the page
// under it), else the page's. → the part, or null.
export function statusBarTapped({ sheetParts = null, parts, scrolled }) {
  return partToTop(sheetParts ?? parts, scrolled)
}
