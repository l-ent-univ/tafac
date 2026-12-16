import assert from 'node:assert/strict'
import test from 'node:test'
import { getStoredTpSelection, persistTpSelection } from '../src/profileStorage.js'

test('the courses added beside the group are kept once each, at most 12', () => {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  }
  const added = Array.from({ length: 20 }, (_, index) => ({ resourceId: String(100 + index), label: 'C' }))
  persistTpSelection({ resourceId: '1', label: 'TP', extraResources: [added[0], added[0], { resourceId: '', label: 'vide' }, ...added] }, 'jdoe')

  const ids = getStoredTpSelection('jdoe').extraResources.map((entry) => entry.resourceId)
  assert.deepEqual(ids, added.slice(0, 12).map((entry) => entry.resourceId))
})
