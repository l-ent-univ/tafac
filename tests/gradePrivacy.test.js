import test from 'node:test'
import assert from 'node:assert/strict'
import { GRADE_PRIVACY_DEFAULTS, resolveGradeView, withShownPromo } from '../src/gradePrivacy.js'

const evaluation = { id: 1, grade: { kind: 'number', value: 14 }, promo: { min: 4, moy: 11.5, max: 19 } }

test('everything shows by default', () => {
  assert.deepEqual(resolveGradeView(GRADE_PRIVACY_DEFAULTS), {
    showAverage: true, promoAverage: true, minMax: true, ranks: true, histogram: true,
  })
})

test('the comparison off hides every part of it, whatever each says', () => {
  const view = resolveGradeView({ ...GRADE_PRIVACY_DEFAULTS, compare: false })
  assert.deepEqual(view, { showAverage: true, promoAverage: false, minMax: false, ranks: false, histogram: false })
})

test('each part hides on its own, the average apart', () => {
  const view = resolveGradeView({ ...GRADE_PRIVACY_DEFAULTS, hideAverage: true, ranks: false })
  assert.equal(view.showAverage, false)
  assert.equal(view.ranks, false)
  assert.equal(view.promoAverage, true)
  assert.equal(view.histogram, true)
})

test('a mail keeps only the promo figures shown', () => {
  const all = resolveGradeView(GRADE_PRIVACY_DEFAULTS)
  assert.equal(withShownPromo(evaluation, all), evaluation)
  const noMean = withShownPromo(evaluation, { ...all, promoAverage: false })
  assert.deepEqual(noMean.promo, { min: 4, moy: null, max: 19 })
  const noRange = withShownPromo(evaluation, { ...all, minMax: false })
  assert.deepEqual(noRange.promo, { min: null, moy: 11.5, max: null })
  assert.deepEqual(evaluation.promo, { min: 4, moy: 11.5, max: 19 })
})
