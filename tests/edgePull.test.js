import assert from 'node:assert/strict'
import test from 'node:test'
import { TRIGGER_STRETCH, pulledEdge, stretchFor } from '../src/edgePull.js'

test('the end pulled: outward at an end, mostly vertical', () => {
  const page = { dx: 0, scrollY: 0, maxScroll: 500 }
  assert.equal(pulledEdge({ ...page, dy: 20 }), 'top')
  assert.equal(pulledEdge({ ...page, dy: -20 }), null)
  assert.equal(pulledEdge({ ...page, dy: -20, scrollY: 500 }), 'bottom')
  assert.equal(pulledEdge({ ...page, dy: 20, scrollY: 200 }), null)
  assert.equal(pulledEdge({ ...page, dy: 20, dx: 40 }), null)
})

test('the page gives less and less, and can be pulled far enough to reload', () => {
  assert.equal(stretchFor(0), 0)
  assert.equal(stretchFor(-10), 0)
  assert.ok(stretchFor(100) < 100)
  assert.ok(stretchFor(10_000) < 150)
  assert.ok(stretchFor(200) > TRIGGER_STRETCH)
})
