import test from 'node:test'
import assert from 'node:assert/strict'
import { gradeAlerts, planningAlerts } from '../src/changeAlerts.js'

const at = (uid, startMs, location = 'B1') => ({ uid, title: uid, startMs, location })

test('a class moved, cancelled or in another room is told', () => {
  const before = [at('moved', 100), at('gone', 200), at('room', 300), at('same', 400), at('past', 1)]
  const after = [at('moved', 150), at('room', 300, 'B2'), at('same', 400)]
  const titles = planningAlerts(before, after, { now: 10 }).map((alert) => alert.title)
  assert.deepEqual(titles, ['Cours déplacé : moved', 'Cours annulé : gone', 'Changement de salle : room'])
})

test('nothing on the first look, on an empty answer or past what was looked at', () => {
  assert.deepEqual(planningAlerts(undefined, [at('a', 100)], { now: 0 }), [])
  assert.deepEqual(planningAlerts([at('a', 100)], [], { now: 0 }), [])
  assert.deepEqual(planningAlerts([at('a', 100)], [at('b', 100)], { now: 0, until: 50 }), [])
})

test('many changes are told as one', () => {
  const before = ['a', 'b', 'c', 'd', 'e'].map((uid) => at(uid, 100))
  assert.equal(planningAlerts(before, [at('z', 100)], { now: 0 }).length, 1)
})

test('a grade that appears is told once, never on the first look, never its value', () => {
  const report = { resources: [{ code: 'R1', title: 'Droit', evaluations: [{ id: 1, grade: { kind: 'number', value: 12 } }] }] }
  assert.deepEqual(gradeAlerts(report, undefined), { ids: ['1'], alerts: [] })
  assert.deepEqual(gradeAlerts(report, ['1']).alerts, [])
  assert.deepEqual(gradeAlerts(report, []).alerts, [{ tag: 'grade-R1', title: 'Nouvelle note en R1', body: 'Droit' }])
})
