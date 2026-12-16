import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_KEPT_THEMES, THEME_STORAGE_PREFIX, dominantColor, isThemeColor, staleThemeKeys } from '../src/bdeThemeColor.js'

// Pixels (RGBA) of `count` times each colour.
const pixels = (...colours) => Uint8ClampedArray.from(colours.flatMap(([rgba, count]) => Array.from({ length: count }, () => rgba).flat()))

test('dominantColor finds the colour a logo wears, at an accent’s strength', () => {
  // Mostly red on white, a few blue pixels.
  const color = dominantColor(pixels([[255, 255, 255, 255], 600], [[200, 30, 40, 255], 300], [[30, 60, 220, 255], 20]))
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16))
  assert.ok(r > 150 && g < 90 && b < 90, color)
})

test('dominantColor has none for a logo without colour', () => {
  assert.equal(dominantColor(pixels([[0, 0, 0, 255], 500], [[255, 255, 255, 255], 500], [[128, 128, 128, 255], 500])), null)
  // Transparent pixels don't count.
  assert.equal(dominantColor(pixels([[200, 30, 40, 0], 900])), null)
})

test('isThemeColor takes #rrggbb only', () => {
  assert.equal(isThemeColor('#E8508f'), true)
  for (const wrong of ['e8508f', '#e8508', 'red', null, 12]) assert.equal(isThemeColor(wrong), false)
})

test('a logo’s kept colours don’t pile up: its earlier addresses go, and only the newest logos stay', () => {
  const key = (id, version) => `${THEME_STORAGE_PREFIX}/__ent_auth/bde/associations/${id}/logo?v=${version}`
  // The same BDE changed (its address's ?v=): its earlier colours go; the
  // others, and what isn't a theme, stay.
  assert.deepEqual(staleThemeKeys([key(7, 100), key(7, 200), key(8, 50), 'l-ent:theme', null, key(7, 300)], key(7, 300)), [key(7, 100), key(7, 200)])
  assert.deepEqual(staleThemeKeys([key(7, 300)], key(7, 300)), [])
  assert.deepEqual(staleThemeKeys([], key(7, 300)), [])
  // More logos than are kept: the ones that changed longest ago go.
  const many = Array.from({ length: 30 }, (_, index) => key(index + 1, 1000 + index))
  const stale = staleThemeKeys([...many, key(99, 5000)], key(99, 5000))
  assert.equal(stale.length, 30 - (MAX_KEPT_THEMES - 1))
  assert.deepEqual(stale, many.slice(0, stale.length).reverse())
  // At most as many as asked.
  assert.deepEqual(staleThemeKeys([key(1, 1), key(2, 2), key(3, 3)], key(3, 3), 2), [key(1, 1)])
})
