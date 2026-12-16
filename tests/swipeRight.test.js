import assert from 'node:assert/strict'
import test from 'node:test'
import { isSwipeRight } from '../src/swipeRight.js'

const from = { x: 100, y: 300, time: 0 }
const to = (x, y = 300, time = 200) => ({ x, y, time })

test('a swipe to the right: far enough, sideways, quick, clear of the edge', () => {
  assert.equal(isSwipeRight(from, to(200)), true)
  assert.equal(isSwipeRight(from, to(150)), false)
  assert.equal(isSwipeRight(from, to(0)), false)
  assert.equal(isSwipeRight(from, to(200, 380)), false)
  assert.equal(isSwipeRight(from, to(200, 300, 900)), false)
  assert.equal(isSwipeRight({ ...from, x: 10 }, to(200)), false)
})
