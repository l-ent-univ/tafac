import assert from 'node:assert/strict'
import test from 'node:test'
import { BDE_KEPT_KEY, changeKeptBdeEvent, clearKeptBde, keepBde, readKeptBde } from '../src/bdeKept.js'
import { UNIVERSITY_CACHE_KEYS, switchUniversityStorage } from '../src/universityStorage.js'

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries))
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  }
}

const ALICE = { university: 'univ-rennes', user: 'alice', establishment: 'iutlan', formation: 'but-mmi' }
const FOUND = { association: { id: 7, name: 'BDE MMI' }, posts: [{ shortcode: 'a' }], events: [{ id: 1, title: 'Soirée', going: true }, { id: 2, title: 'Gala', going: false }] }

test('the kept BDE is read back for the same student at the same place only', () => {
  const storage = memoryStorage()
  assert.equal(readKeptBde(ALICE, storage), null)
  keepBde(ALICE, FOUND, storage)
  assert.deepEqual(readKeptBde(ALICE, storage), FOUND)
  // Another student on the same device, another university on the same
  // address, a group changed: not theirs (it holds Alice's « J'y vais »).
  for (const other of [
    { ...ALICE, user: 'bob' },
    { ...ALICE, university: 'univ-rennes-2' },
    { ...ALICE, establishment: 'esir' },
    { ...ALICE, establishment: null },
    { ...ALICE, formation: 'but-info' },
    { ...ALICE, formation: null },
  ]) {
    assert.equal(readKeptBde(other, storage), null, JSON.stringify(other))
  }
  // No one signed in, or no university: nothing read, nothing kept.
  for (const nobody of [null, { ...ALICE, user: null }, { ...ALICE, university: '' }]) {
    assert.equal(readKeptBde(nobody, storage), null)
    keepBde(nobody, { association: null, posts: [], events: [] }, storage)
  }
  assert.deepEqual(readKeptBde(ALICE, storage), FOUND)
})

test('a place without establishment or formation is its own', () => {
  const storage = memoryStorage()
  const whole = { university: 'univ-rennes-2', user: 'carol', establishment: null, formation: null }
  keepBde(whole, { association: null, posts: [], events: [] }, storage)
  assert.deepEqual(readKeptBde({ university: 'univ-rennes-2', user: 'carol' }, storage), { association: null, posts: [], events: [] })
  assert.equal(readKeptBde({ ...whole, establishment: 'rennes2' }, storage), null)
})

test('an answer kept before it said whose it is, or one that can’t be read, is no one’s', () => {
  const old = JSON.stringify({ establishment: 'iutlan', formation: 'but-mmi', ...FOUND })
  assert.equal(readKeptBde(ALICE, memoryStorage({ [BDE_KEPT_KEY]: old })), null)
  for (const broken of ['{', 'null', '"text"', '[]']) assert.equal(readKeptBde(ALICE, memoryStorage({ [BDE_KEPT_KEY]: broken })), null, broken)
  // Its lists, when they aren't: empty.
  const odd = JSON.stringify({ ...ALICE, association: { id: 7 }, posts: 'x', events: null })
  assert.deepEqual(readKeptBde(ALICE, memoryStorage({ [BDE_KEPT_KEY]: odd })), { association: { id: 7 }, posts: [], events: [] })
  // A storage that refuses: nothing kept, nothing thrown.
  const refusing = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('blocked') } }
  keepBde(ALICE, FOUND, refusing)
  assert.equal(readKeptBde(ALICE, refusing), null)
  clearKeptBde(refusing)
})

test('« J’y vais » changes the student’s own kept event, never another’s', () => {
  const storage = memoryStorage()
  keepBde(ALICE, FOUND, storage)
  assert.equal(changeKeptBdeEvent(ALICE, 2, () => ({ going: true }), storage), true)
  assert.deepEqual(readKeptBde(ALICE, storage).events.map((event) => event.going), [true, true])
  assert.equal(readKeptBde(ALICE, storage).events[1].title, 'Gala')
  // An event it doesn't hold; someone else's answer.
  assert.equal(changeKeptBdeEvent(ALICE, 99, () => ({ going: true }), storage), false)
  assert.equal(changeKeptBdeEvent({ ...ALICE, user: 'bob' }, 1, () => ({ going: false }), storage), false)
  assert.deepEqual(readKeptBde(ALICE, storage).events.map((event) => event.going), [true, true])
})

test('the kept BDE goes at a sign-in or a sign-out, and with the university’s other caches', () => {
  const storage = memoryStorage()
  keepBde(ALICE, FOUND, storage)
  clearKeptBde(storage)
  assert.equal(storage.getItem(BDE_KEPT_KEY), null)
  // Another university booted on the same address: dropped as a cache is.
  assert.ok(UNIVERSITY_CACHE_KEYS.includes(BDE_KEPT_KEY))
  keepBde(ALICE, FOUND, storage)
  storage.setItem('l-ent:storage-university', 'univ-rennes')
  assert.equal(switchUniversityStorage('univ-rennes-2', { storage }), true)
  assert.equal(storage.getItem(BDE_KEPT_KEY), null)
})
