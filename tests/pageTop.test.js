import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DOCUMENT, addPageRoot, addPageScroller, insideFirst, pageRoot, pageScrollers, partToTop, scrollTarget,
  scrolledBy, scrollsByItself, sheetScrollers, statusBarTapped, tabPressedAgain,
} from '../src/pageTop.js'

// An element as the page measures it: `inside`, the element it is in.
function part({ name, top = 0, overflow = 'auto', height = 500, content = 1500, width = 400, inside = null, hidden = false, shown = true, children = [] }) {
  const element = {
    name, scrollTop: top, clientHeight: height, scrollHeight: content, clientWidth: width, overflow, parent: inside,
    clientLeft: 1, clientTop: 2,
    closest: (selector) => (hidden && selector.includes('[hidden]') ? {} : null),
    getClientRects: () => (shown ? [{}] : []),
    getBoundingClientRect: () => ({ left: 10, top: 20, width: width + 2, height: height + 4 }),
    contains(other) {
      for (let at = other; at; at = at.parent) if (at === this) return true
      return false
    },
    querySelectorAll: () => children,
  }
  return element
}
const win = { scrollY: 0, getComputedStyle: (element) => ({ overflowY: element.overflow }) }
const scrolled = (entry) => scrolledBy(entry, win)

test('the last way back said is the one taken, and none once all are taken back', () => {
  assert.equal(pageRoot(), null)
  const list = () => {}
  const removeList = addPageRoot(list)
  const folders = () => {}
  const removeFolders = addPageRoot(folders)
  assert.equal(pageRoot().goBack, folders)
  removeFolders()
  assert.equal(pageRoot().goBack, list)
  removeList()
  removeList()
  assert.equal(pageRoot(), null)
})

test('the selected tab pressed again goes back first, then to the top, then does nothing', () => {
  const goBack = () => {}
  assert.deepEqual(tabPressedAgain({ root: { goBack }, parts: [DOCUMENT], scrolled: () => 300 }), { root: { goBack } })
  assert.deepEqual(tabPressedAgain({ root: null, parts: [DOCUMENT], scrolled: () => 300 }), { part: DOCUMENT })
  assert.equal(tabPressedAgain({ root: null, parts: [DOCUMENT], scrolled: () => 0 }), null)
})

test('what goes to its top is the first part away from it, the document last', () => {
  const reader = part({ name: 'reader', top: 0 })
  const column = part({ name: 'column', top: 240 })
  assert.equal(partToTop([reader, column, DOCUMENT], scrolled), column)
  reader.scrollTop = 80
  assert.equal(partToTop([reader, column, DOCUMENT], scrolled), reader)
  assert.equal(partToTop([DOCUMENT], () => 0), null)
  assert.equal(partToTop([DOCUMENT], (entry) => scrolledBy(entry, { scrollY: 12 })), DOCUMENT)
})

test('a part inside another goes before it, whatever order they were said in', () => {
  const column = part({ name: 'column' })
  const reader = part({ name: 'reader', inside: column })
  const side = part({ name: 'side' })
  assert.deepEqual(insideFirst([column, reader, side]).map((entry) => entry.name), ['reader', 'column', 'side'])
  assert.deepEqual(insideFirst([reader, column]).map((entry) => entry.name), ['reader', 'column'])
})

test('only what scrolls up and down by itself, on screen, is a part', () => {
  assert.equal(scrollsByItself(part({}), win), true)
  assert.equal(scrollsByItself(part({ overflow: 'scroll' }), win), true)
  // The phone's mail reader (display: contents), what is as tall as its
  // content, what is in a page kept hidden or off the layout.
  assert.equal(scrollsByItself(part({ overflow: 'visible' }), win), false)
  assert.equal(scrollsByItself(part({ content: 500 }), win), false)
  assert.equal(scrollsByItself(part({ hidden: true }), win), false)
  assert.equal(scrollsByItself(part({ shown: false }), win), false)
  assert.equal(scrollsByItself(null, win), false)
})

test('the page’s parts are those that scroll at the moment, then the document', () => {
  const column = part({ name: 'column' })
  const panel = part({ name: 'panel', inside: column })
  let narrow = false
  const removeColumn = addPageScroller(() => column)
  const removePanel = addPageScroller(() => (narrow ? null : panel))
  assert.deepEqual(pageScrollers(win).map((entry) => entry.name ?? entry), ['panel', 'column', DOCUMENT])
  narrow = true
  assert.deepEqual(pageScrollers(win).map((entry) => entry.name ?? entry), ['column', DOCUMENT])
  removeColumn()
  removePanel()
  assert.deepEqual(pageScrollers(win), [DOCUMENT])
})

test('the status bar takes a sheet’s content up, never the page under it', () => {
  const list = part({ name: 'list', height: 400 })
  const recipients = part({ name: 'recipients', height: 100, top: 30 })
  const sheet = part({ name: 'sheet', overflow: 'hidden', children: [recipients, list] })
  const parts = sheetScrollers(sheet, win)
  assert.deepEqual(parts.map((entry) => entry.name), ['list', 'recipients'])
  assert.equal(statusBarTapped({ sheetParts: parts, parts: [DOCUMENT], scrolled: (entry) => (entry === DOCUMENT ? 500 : entry.scrollTop) }), recipients)
  // The sheet's content at its top: nothing moves.
  recipients.scrollTop = 0
  assert.equal(statusBarTapped({ sheetParts: parts, parts: [DOCUMENT], scrolled: (entry) => (entry === DOCUMENT ? 500 : entry.scrollTop) }), null)
  // No sheet: the page's.
  assert.equal(statusBarTapped({ parts: [DOCUMENT], scrolled: () => 500 }), DOCUMENT)
})

test('the app is told the box a part scrolls in, inside its borders', () => {
  assert.deepEqual(scrollTarget(DOCUMENT), {})
  assert.deepEqual(scrollTarget(part({ height: 600, width: 380, content: 2000 })), { x: 11, y: 22, width: 380, height: 600, contentHeight: 2000 })
})
