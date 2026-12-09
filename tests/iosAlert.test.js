import assert from 'node:assert/strict'
import test from 'node:test'
import { NATIVE_ALERT_CLASS, showNativeAlert } from '../src/iosAlert.js'

function fakeDoc() {
  const classes = new Set()
  return { classes, body: { classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } } }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('the system\'s alert asks, and the button pressed comes back by its token', async () => {
  const win = new EventTarget()
  const doc = fakeDoc()
  const sent = []
  const fetchImpl = async (path, init) => {
    sent.push({ path, header: init.headers['X-Tafac-Ios'], body: JSON.parse(init.body) })
    return { ok: true, status: 204 }
  }
  const buttons = [{ id: 'cancel', label: 'Annuler', style: 'cancel' }, { id: 'import', label: 'Importer', preferred: true }]
  const result = showNativeAlert({ title: 'Importer vos réglages du site ?', message: 'Établissement', buttons }, { win, doc, fetchImpl })
  await settle()
  assert.equal(sent[0].path, '/__ios/alert')
  assert.equal(sent[0].header, '1')
  const { token, ...rest } = sent[0].body
  assert.deepEqual(rest, { title: 'Importer vos réglages du site ?', message: 'Établissement', buttons })
  // Moodle's view leaves the screen while it is up.
  assert.equal(doc.classes.has(NATIVE_ALERT_CLASS), true)

  // Another alert's answer isn't this one's.
  win.dispatchEvent(Object.assign(new Event('tafac:alert'), { detail: { token: 'alert-other', id: 'import' } }))
  win.dispatchEvent(Object.assign(new Event('tafac:alert'), { detail: { token, id: 'import' } }))
  assert.deepEqual(await result, { shown: true, id: 'import' })
  assert.equal(doc.classes.has(NATIVE_ALERT_CLASS), false)
})

test('where the system can\'t, the page is told to ask in its own way', async () => {
  const win = new EventTarget()
  const doc = fakeDoc()
  for (const fetchImpl of [async () => ({ ok: false, status: 501 }), async () => ({ ok: false, status: 404 }), async () => { throw new TypeError('Load failed') }]) {
    assert.deepEqual(await showNativeAlert({ title: 'x', buttons: [{ id: 'ok', label: 'OK' }] }, { win, doc, fetchImpl }), { shown: false })
  }
  assert.equal(doc.classes.size, 0)
})
