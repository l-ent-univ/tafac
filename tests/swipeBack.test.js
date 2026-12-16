import assert from 'node:assert/strict'
import test from 'node:test'
import { addSwipeBack, createSwipeSteps, currentSwipeBack, watchSwipeBack } from '../src/swipeBack.js'

function recorder(name, calls) {
  return {
    reveal: () => calls.push(`${name}:reveal`),
    back: () => calls.push(`${name}:back`),
    stay: () => calls.push(`${name}:stay`),
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

test('a swipe is there only while a view has a way back', () => {
  const seen = []
  const stop = watchSwipeBack((hasAny) => seen.push(hasAny))
  const calls = []
  const removeMail = addSwipeBack(recorder('mail', calls))
  removeMail()
  // Taken back twice: nothing more happens.
  removeMail()
  stop()
  assert.deepEqual(seen, [false, true, false])
  assert.equal(currentSwipeBack(), null)
})

test('the view opened last is the one a swipe leaves', () => {
  const calls = []
  const mail = recorder('mail', calls)
  const ue = recorder('ue', calls)
  const removeMail = addSwipeBack(mail)
  const removeUe = addSwipeBack(ue)
  assert.equal(currentSwipeBack(), ue)
  removeUe()
  assert.equal(currentSwipeBack(), mail)
  removeMail()
})

test('a swipe let go of past the middle: shown, then the step back', async () => {
  const calls = []
  const told = []
  const remove = addSwipeBack(recorder('mail', calls))
  const step = createSwipeSteps({ tell: (body) => told.push(body), drawn: async () => '#fcfbf9' })
  step({ phase: 'began' })
  await settle()
  step({ phase: 'ended' })
  remove()
  assert.deepEqual(calls, ['mail:reveal', 'mail:back'])
  // The app uncovers the page once the frame with that mark is drawn.
  assert.deepEqual(told, [{ ready: '#fcfbf9', phase: 'began' }])
})

test('a swipe let go of early: the view comes back, and the app is told once it is drawn', async () => {
  const calls = []
  const told = []
  const remove = addSwipeBack(recorder('mail', calls))
  let mark = 0
  const step = createSwipeSteps({ tell: (body) => told.push(body), drawn: async () => `#00000${(mark += 1)}` })
  step({ phase: 'began' })
  step({ phase: 'cancelled' })
  await settle()
  remove()
  assert.deepEqual(calls, ['mail:reveal', 'mail:stay'])
  assert.deepEqual(told, [{ ready: '#000001', phase: 'began' }, { ready: '#000002', phase: 'cancelled' }])
})

test('a frame without a mark is still answered', async () => {
  const told = []
  const remove = addSwipeBack(recorder('mail', []))
  const step = createSwipeSteps({ tell: (body) => told.push(body), drawn: async () => null })
  step({ phase: 'began' })
  await settle()
  remove()
  assert.deepEqual(told, [{ ready: '', phase: 'began' }])
})

test('no view to leave any more: refused, and nothing is asked of a page', () => {
  const told = []
  const step = createSwipeSteps({ tell: (body) => told.push(body), drawn: async () => '' })
  step({ phase: 'began' })
  step({ phase: 'ended' })
  assert.deepEqual(told, [{ refused: true }])
})

test('steps out of order or for another swipe are left alone', async () => {
  const calls = []
  const remove = addSwipeBack(recorder('mail', calls))
  const step = createSwipeSteps({ tell: () => {}, drawn: async () => '' })
  // An end with no start, a start during a swipe, an unknown step.
  step({ phase: 'ended' })
  step({ phase: 'began' })
  step({ phase: 'began' })
  step({ phase: 'moved' })
  step({})
  step({ phase: 'cancelled' })
  step({ phase: 'cancelled' })
  await settle()
  remove()
  assert.deepEqual(calls, ['mail:reveal', 'mail:stay'])
})

test('the view a swipe started on is the one it ends, even if another opened meanwhile', () => {
  const calls = []
  const removeMail = addSwipeBack(recorder('mail', calls))
  const step = createSwipeSteps({ tell: () => {}, drawn: async () => '' })
  step({ phase: 'began' })
  const removeUe = addSwipeBack(recorder('ue', calls))
  step({ phase: 'ended' })
  removeUe()
  removeMail()
  assert.deepEqual(calls, ['mail:reveal', 'mail:back'])
})
