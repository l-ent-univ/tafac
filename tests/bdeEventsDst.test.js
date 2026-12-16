import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'

// The editor's form over a clock change, in the students' time zone
// whatever the machine's: set before the module is loaded (its dates are
// the browser's own).
process.env.TZ = 'Europe/Paris'
const { eventRequestOf, moveEventStart, newEventForm } = await import('../src/bdeEvents.js')

test('whole days moved keep their number of days over a clock change', () => {
  // 27 to 29 March 2027: the 28th, the clocks go forward, has 23 hours.
  const weekend = { ...newEventForm(new Date(2027, 2, 1, 10).getTime()), title: 'WEI', allDay: true, startDay: '2027-03-27', endDay: '2027-03-29' }
  assert.deepEqual(moveEventStart(weekend, { startDay: '2027-04-03' }), { ...weekend, startDay: '2027-04-03', endDay: '2027-04-05' })
  // And back over it; over the autumn's 25-hour day too.
  const later = { ...weekend, startDay: '2027-04-03', endDay: '2027-04-05' }
  assert.deepEqual(moveEventStart(later, { startDay: '2027-03-27' }), weekend)
  const autumn = { ...weekend, startDay: '2027-10-30', endDay: '2027-11-01' }
  assert.deepEqual(moveEventStart(autumn, { startDay: '2027-11-06' }), { ...autumn, startDay: '2027-11-06', endDay: '2027-11-08' })
  assert.deepEqual(moveEventStart({ ...autumn, startDay: '2027-11-06', endDay: '2027-11-08' }, { startDay: '2027-10-30' }), autumn)
  // One day stays one day.
  const day = { ...weekend, startDay: '2027-03-28', endDay: '2027-03-28' }
  assert.deepEqual(moveEventStart(day, { startDay: '2027-03-29' }), { ...day, startDay: '2027-03-29', endDay: '2027-03-29' })
  // What is sent says the same days.
  assert.deepEqual(eventRequestOf(moveEventStart(weekend, { startDay: '2027-04-03' }), new Date(2027, 2, 1).getTime()).body, { title: 'WEI', allDay: true, startDay: '2027-04-03', endDay: '2027-04-05', place: null, description: null, ticketUrl: null, wide: false, internal: false })
})

test('hours moved over a clock change last as long', () => {
  // An evening into the night the clocks go forward: 22:00 to 03:00 is
  // four hours long that night, and stays so the week after.
  const evening = { ...newEventForm(new Date(2027, 2, 1, 10).getTime()), title: 'Soirée', startDay: '2027-03-27', startTime: '22:00', endDay: '2027-03-28', endTime: '03:00' }
  assert.deepEqual(moveEventStart(evening, { startDay: '2027-04-03' }), { ...evening, startDay: '2027-04-03', endDay: '2027-04-04', endTime: '02:00' })
  // A date half typed: the end stays where it is.
  assert.deepEqual(moveEventStart({ ...evening, allDay: true, endDay: '2027-03-28' }, { startDay: '' }), { ...evening, allDay: true, startDay: '', endDay: '2027-03-28' })
})
