import assert from 'node:assert/strict'
import test from 'node:test'
import { describeIosNotifications } from '../src/iosNotifications.js'

const ready = { available: true, secondFactor: false, permission: 'granted', refresh: 'available', grades: false, mail: false }

test('the switches move when the app can check in the background', () => {
  assert.deepEqual(describeIosNotifications(ready), { disabled: false, note: 'Vérifiées en arrière-plan, quand iOS le permet' })
  assert.equal(describeIosNotifications({ ...ready, permission: 'undetermined' }).disabled, false)
})

test('an account that signs in with a code is told it is incompatible', () => {
  const state = { ...ready, available: false, secondFactor: true }
  assert.deepEqual(describeIosNotifications(state), { disabled: true, note: 'Incompatible avec la double authentification' })
})

test('what the app or the system refuses keeps the switches still', () => {
  assert.deepEqual(describeIosNotifications(null), { disabled: true, note: null })
  assert.equal(describeIosNotifications({ ...ready, available: false }).disabled, true)
  assert.deepEqual(describeIosNotifications({ ...ready, permission: 'denied' }), { disabled: true, note: 'Notifications refusées dans les réglages de l’iPhone' })
  assert.deepEqual(describeIosNotifications(ready, { demo: true }), { disabled: true, note: 'Indisponible avec le compte de démonstration' })
  // Background refresh off: the choice is still the student's, said.
  assert.equal(describeIosNotifications({ ...ready, refresh: 'denied' }).disabled, false)
})

test('no helper line ends with a full stop', () => {
  const states = [ready, null, { ...ready, secondFactor: true, available: false }, { ...ready, available: false }, { ...ready, permission: 'denied' }, { ...ready, refresh: 'denied' }]
  for (const state of states) {
    const { note } = describeIosNotifications(state)
    if (note) assert.ok(!note.endsWith('.'), note)
  }
})
