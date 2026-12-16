import assert from 'node:assert/strict'
import test from 'node:test'
import { markFrame } from '../src/iosFrameMark.js'

function page(content, media = null) {
  const meta = { content, media }
  const doc = { querySelectorAll: () => [meta] }
  const win = { matchMedia: () => ({ matches: true }) }
  return { meta, doc, win }
}

test('a mark changes the theme colour by its two last bits only', () => {
  const { meta, doc, win } = page('#fcfbf8')
  const base = 0xfcfbf8 & 0xfcfcfc
  const seen = new Set()
  for (let index = 0; index < 70; index += 1) {
    const mark = markFrame(doc, win)
    assert.equal(mark, meta.content)
    assert.equal(parseInt(mark.slice(1), 16) & 0xfcfcfc, base)
    seen.add(mark)
  }
  // Two marks in a row are never the same colour.
  const first = markFrame(doc, win)
  assert.notEqual(markFrame(doc, win), first)
  assert.ok(seen.size > 32)
})

test('a colour that is not #rrggbb is not marked', () => {
  const { meta, doc, win } = page('rgb(0, 0, 0)')
  assert.equal(markFrame(doc, win), null)
  assert.equal(meta.content, 'rgb(0, 0, 0)')
})
