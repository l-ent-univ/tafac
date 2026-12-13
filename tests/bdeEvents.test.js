import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bdeEventCopyText,
  bdeEventSchedule,
  bdeEventTile,
  bdePlanningEvents,
  eventFormOf,
  eventRequestOf,
  isForStudents,
  moveEventStart,
  newEventForm,
  readBdeEvent,
  readBdeEvents,
  upcomingBdeEvents,
  withBdeEvents,
  ticketSite,
} from '../src/bdeEvents.js'
import { layoutDayBlocks } from '../src/planningGrid.js'
import { listWeekDays, toPlanningEvent } from '../src/planningEvents.js'

const at = (month, day, hour, minute = 0) => new Date(2026, month - 1, day, hour, minute).getTime()
const BDE = { id: 7, name: 'BDE MMI', logo: '/__ent_auth/bde/associations/7/logo?v=1', bio: 'ignored' }
const timed = (id, title, start, end, extra = {}) => ({ id, title, allDay: false, start, end, place: null, description: null, ...extra })
const days = (id, title, startDay, endDay) => ({ id, title, allDay: true, startDay, endDay, place: null, description: null })

test('the server’s events are read, and those it can’t be are left out', () => {
  const evening = readBdeEvent(timed(1, ' Soirée ', at(12, 11, 21), at(12, 12, 2), { place: ' Le Pixie ', description: '' }))
  assert.deepEqual(evening, { id: 1, title: 'Soirée', place: 'Le Pixie', description: null, going: null, goingCount: null, attendance: null, wide: false, from: null, internal: false, ticketUrl: null, allDay: false, start: at(12, 11, 21), end: at(12, 12, 2), startDay: '2026-12-11', endDay: '2026-12-12' })
  const wei = readBdeEvent(days(2, 'WEI', '2026-12-12', '2026-12-14'))
  assert.deepEqual([wei.start, wei.end, wei.startDay, wei.endDay], [at(12, 12, 0), at(12, 15, 0), '2026-12-12', '2026-12-14'])
  // Ending at midnight: its last day is the one before.
  assert.equal(readBdeEvent(timed(3, 'Afterwork', at(12, 11, 18), at(12, 12, 0))).endDay, '2026-12-11')
  for (const raw of [timed(4, '', 0, 1), timed(5, 'X', 10, 5), days(6, 'X', '2026-12-14', '2026-12-12'), days(7, 'X', '2026-02-30', '2026-02-30'), { title: 'Sans id' }, null]) {
    assert.equal(readBdeEvent(raw), null, JSON.stringify(raw))
  }
  assert.deepEqual(readBdeEvents([timed(2, 'B', at(12, 12, 9), at(12, 12, 10)), 'nonsense', timed(1, 'A', at(12, 11, 9), at(12, 11, 10))]).map((event) => event.title), ['A', 'B'])
  assert.deepEqual(readBdeEvents(undefined), [])
})

test('an event over leaves those to come', () => {
  const events = readBdeEvents([timed(1, 'Hier', at(12, 10, 18), at(12, 10, 20)), timed(2, 'En cours', at(12, 11, 9), at(12, 11, 12)), timed(3, 'Demain', at(12, 12, 9), at(12, 12, 10))])
  assert.deepEqual(upcomingBdeEvents(events, at(12, 11, 10)).map((event) => event.title), ['En cours', 'Demain'])
})

test('in the planning, an event is an entry a day, the night after an evening left to it', () => {
  const events = readBdeEvents([
    timed(1, 'Soirée', at(12, 11, 21), at(12, 12, 2)),
    timed(2, 'Voyage', at(12, 12, 14), at(12, 14, 18)),
    days(3, 'WEI', '2026-12-12', '2026-12-13'),
  ])
  const entries = bdePlanningEvents(events, BDE)
  assert.deepEqual(entries.map((entry) => [entry.id, entry.day, entry.allDay]), [
    ['bde:1:2026-12-11', '2026-12-11', false],
    ['bde:3:2026-12-12', '2026-12-12', true],
    ['bde:3:2026-12-13', '2026-12-13', true],
    ['bde:2:2026-12-12', '2026-12-12', false],
    ['bde:2:2026-12-13', '2026-12-13', false],
    ['bde:2:2026-12-14', '2026-12-14', false],
  ])
  // Each day's part of it; the event and its BDE (name and logo) kept.
  assert.deepEqual([entries[0].start, entries[0].end], [at(12, 11, 21), at(12, 12, 0)])
  assert.deepEqual([entries[4].start, entries[4].end], [at(12, 13, 0), at(12, 14, 0)])
  assert.deepEqual([entries[5].start, entries[5].end], [at(12, 14, 0), at(12, 14, 18)])
  assert.deepEqual([entries[1].start, entries[1].end], [at(12, 12, 0), at(12, 13, 0)])
  assert.deepEqual(entries[0].association, { id: 7, name: 'BDE MMI', logo: BDE.logo, themeColor: null })
  assert.equal(entries[0].event.end, at(12, 12, 2))
  assert.equal(entries[0].kind, 'bde')
  // No BDE: nothing.
  assert.deepEqual(bdePlanningEvents(events, null), [])
})

test('the classes and the BDE’s entries are one list in order, the classes’ days unchanged', () => {
  const classes = [toPlanningEvent({ id: 'a', title: 'Anglais', startMs: at(12, 11, 8), endMs: at(12, 11, 10) }), toPlanningEvent({ id: 'b', title: 'Dev', startMs: at(12, 11, 14), endMs: at(12, 11, 16) })]
  assert.equal(withBdeEvents(classes, []), classes)
  const entries = bdePlanningEvents(readBdeEvents([timed(1, 'Midi BDE', at(12, 11, 12), at(12, 11, 13))]), BDE)
  const merged = withBdeEvents(classes, entries)
  assert.deepEqual(merged.map((event) => event.title), ['Anglais', 'Midi BDE', 'Dev'])
  // Listed among the classes of their day.
  assert.deepEqual(listWeekDays(merged, '2026-12-07')[0].events.map((event) => event.title), ['Anglais', 'Midi BDE', 'Dev'])
})

test('on the grid, a BDE’s evening past the last hour stays, at the edge; a class there doesn’t', () => {
  const late = bdePlanningEvents(readBdeEvents([timed(1, 'Soirée', at(12, 11, 23), at(12, 12, 3))]), BDE)
  const lesson = toPlanningEvent({ id: 'x', title: 'Cours du soir', startMs: at(12, 11, 22, 30), endMs: at(12, 11, 23, 30) })
  const blocks = layoutDayBlocks([...late, lesson], { dayKey: '2026-12-11', dayIndex: 0, dayCount: 1, width: 400 })
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].event.kind, 'bde')
  // Pinned to 21:15–22:00: 45 minutes of the grid's 58px an hour.
  assert.equal(blocks[0].height, Math.round(0.75 * 58))
  // Cut short by the last hour (21:45–23:00): kept readable, from 21:15.
  const cut = bdePlanningEvents(readBdeEvents([timed(2, 'Quiz', at(12, 11, 21, 45), at(12, 11, 23))]), BDE)
  const [block] = layoutDayBlocks(cut, { dayKey: '2026-12-11', dayIndex: 0, dayCount: 1, width: 400 })
  assert.equal(block.height, Math.round(0.75 * 58))
})

test('when an event is, in words', () => {
  const [evening, voyage, wei, day] = readBdeEvents([
    timed(1, 'Soirée', at(12, 10, 21), at(12, 11, 2)),
    timed(2, 'Voyage', at(12, 12, 14), at(12, 14, 18)),
    days(3, 'WEI', '2026-12-18', '2026-12-20'),
    days(4, 'Journée ski', '2026-12-22', '2026-12-22'),
  ])
  assert.deepEqual(bdeEventSchedule(evening), { time: '21:00 – 02:00', days: 'Jeudi 10 décembre', oneDay: true, until: null })
  assert.deepEqual(bdeEventSchedule(voyage), { time: '14:00 – 18:00', days: 'Du samedi 12 décembre au lundi 14 décembre', oneDay: false, until: 'Jusqu’au lundi 14 décembre' })
  assert.deepEqual(bdeEventSchedule(wei), { time: 'Toute la journée', days: 'Du vendredi 18 décembre au dimanche 20 décembre', oneDay: false, until: 'Jusqu’au dimanche 20 décembre' })
  assert.deepEqual(bdeEventSchedule(day), { time: 'Toute la journée', days: 'Mardi 22 décembre', oneDay: true, until: null })
  assert.deepEqual(bdeEventTile(evening), { weekday: 'jeu.', day: '10', month: 'déc.' })
  const placed = readBdeEvent(timed(5, 'Soirée', at(12, 10, 21), at(12, 10, 23), { place: 'Le Pixie', description: 'Entrée libre' }))
  assert.equal(bdeEventCopyText(placed, 'BDE MMI'), 'Soirée\nJeudi 10 décembre · 21:00 – 23:00\nLe Pixie · BDE MMI\nEntrée libre')
})

test('the editor’s form sends what the server keeps, and says what it would refuse', () => {
  const now = at(12, 9, 10)
  const form = newEventForm(now)
  assert.deepEqual(form, { title: '', allDay: false, startDay: '2026-12-10', startTime: '18:00', endDay: '2026-12-10', endTime: '20:00', place: '', description: '', ticketUrl: '', wide: false, internal: false })
  assert.deepEqual(eventRequestOf(form, now), { problem: 'Un titre est nécessaire' })
  const filled = { ...form, title: '  Soirée   de Noël ', place: '  ', description: ' Venez déguisés \n' }
  assert.deepEqual(eventRequestOf(filled, now), { body: { title: 'Soirée de Noël', allDay: false, start: at(12, 10, 18), end: at(12, 10, 20), place: null, description: 'Venez déguisés', ticketUrl: null, wide: false, internal: false } })
  assert.equal(eventRequestOf({ ...filled, wide: true }, now).body.wide, true)
  // A ticket link: https only, « https:// » added, read again as the server does.
  assert.equal(eventRequestOf({ ...filled, ticketUrl: ' helloasso.com/gala ' }, now).body.ticketUrl, 'https://helloasso.com/gala')
  for (const refused of ['http://helloasso.com/gala', 'javascript:alert(1)', 'https://user:pw@a.fr', 'https://127.0.0.1/x', 'https://localhost', 'hello asso.com']) {
    assert.deepEqual(eventRequestOf({ ...filled, ticketUrl: refused }, now), { problem: 'Lien de billetterie invalide (https)' }, refused)
  }
  // Answered: only an https address is kept, whatever came.
  assert.equal(readBdeEvent({ id: 1, title: 'x', allDay: false, start: 1, end: 2, ticketUrl: 'javascript:alert(1)' }).ticketUrl, null)
  assert.equal(readBdeEvent({ id: 1, title: 'x', allDay: false, start: 1, end: 2, ticketUrl: 'https://www.weezevent.com/gala' }).ticketUrl, 'https://www.weezevent.com/gala')
  assert.equal(ticketSite('https://www.weezevent.com/gala'), 'weezevent.com')
  // Internal: for the BDE's managers only, never for the whole establishment too.
  assert.deepEqual(eventRequestOf({ ...filled, wide: true, internal: true }, now).body, { title: 'Soirée de Noël', allDay: false, start: at(12, 10, 18), end: at(12, 10, 20), place: null, description: 'Venez déguisés', ticketUrl: null, wide: false, internal: true })
  assert.deepEqual(eventRequestOf({ ...filled, endTime: '17:00' }, now), { problem: 'La fin doit être après le début' })
  assert.deepEqual(eventRequestOf({ ...filled, endTime: '' }, now), { problem: 'Date ou heure incomplète' })
  assert.deepEqual(eventRequestOf({ ...filled, startDay: '2026-12-01', endDay: '2026-12-01' }, now), { problem: 'Cette date est déjà passée' })
  assert.deepEqual(eventRequestOf({ ...filled, endDay: '2026-12-25' }, now), { problem: '14 jours au plus' })
  assert.deepEqual(eventRequestOf({ ...filled, startDay: '2028-01-10', endDay: '2028-01-10' }, now), { problem: 'Un an à l’avance au plus' })
  // Whole days: the days themselves, the last one included.
  assert.deepEqual(eventRequestOf({ ...filled, allDay: true, endDay: '2026-12-11' }, now).body, { title: 'Soirée de Noël', allDay: true, startDay: '2026-12-10', endDay: '2026-12-11', place: null, description: 'Venez déguisés', ticketUrl: null, wide: false, internal: false })
  assert.equal(eventRequestOf({ ...filled, allDay: true, endDay: '2026-12-23' }, now).body.endDay, '2026-12-23')
  assert.deepEqual(eventRequestOf({ ...filled, allDay: true, endDay: '2026-12-24' }, now), { problem: '14 jours au plus' })
})

test('a start moved takes the end along, and an event opens in its form as it is', () => {
  const form = { ...newEventForm(at(12, 9, 10)), title: 'Soirée' }
  assert.deepEqual(moveEventStart(form, { startTime: '21:30' }), { ...form, startTime: '21:30', endDay: '2026-12-10', endTime: '23:30' })
  // Past midnight: the next day.
  assert.deepEqual(moveEventStart(form, { startTime: '23:00' }), { ...form, startTime: '23:00', endDay: '2026-12-11', endTime: '01:00' })
  assert.deepEqual(moveEventStart(form, { startDay: '2026-12-15' }), { ...form, startDay: '2026-12-15', endDay: '2026-12-15' })
  const wei = { ...form, allDay: true, endDay: '2026-12-12' }
  assert.deepEqual(moveEventStart(wei, { startDay: '2026-12-17' }), { ...wei, startDay: '2026-12-17', endDay: '2026-12-19' })

  const evening = readBdeEvent(timed(1, 'Soirée', at(12, 10, 21), at(12, 11, 2), { place: 'Le Pixie' }))
  assert.deepEqual(eventFormOf(evening), { title: 'Soirée', allDay: false, startDay: '2026-12-10', startTime: '21:00', endDay: '2026-12-11', endTime: '02:00', place: 'Le Pixie', description: '', ticketUrl: '', wide: false, internal: false })
  const weekend = readBdeEvent(days(2, 'WEI', '2026-12-18', '2026-12-20'))
  assert.deepEqual(eventFormOf(weekend), { title: 'WEI', allDay: true, startDay: '2026-12-18', startTime: '18:00', endDay: '2026-12-20', endTime: '20:00', place: '', description: '', ticketUrl: '', wide: false, internal: false })
})

test('the next event is the first not over, one under way included', async () => {
  const { nextBdeEvent } = await import('../src/bdeEvents.js')
  const events = readBdeEvents([timed(1, 'Midi', at(12, 9, 12), at(12, 9, 14)), timed(2, 'Soir', at(12, 9, 20), at(12, 9, 23))])
  assert.equal(nextBdeEvent(events, at(12, 9, 13)).title, 'Midi')
  assert.equal(nextBdeEvent(events, at(12, 9, 15)).title, 'Soir')
  assert.equal(nextBdeEvent(events, at(12, 9, 23)), null)
  assert.equal(nextBdeEvent([], at(12, 9, 13)), null)
})

test('how many go, as the BDE reads it, and its detail', async () => {
  const { participantsText, readAttendance, formationName, attendanceDayText } = await import('../src/bdeEvents.js')
  assert.deepEqual([0, 1, 42, null].map(participantsText), ['0 participant', '1 participant', '42 participants', '0 participant'])
  const read = readBdeEvent(timed(1, 'Soirée', at(12, 11, 21), at(12, 11, 23), { going: true, goingCount: 5 }))
  assert.deepEqual([read.going, read.goingCount, read.attendance], [true, 5, null])
  const odd = readBdeEvent(timed(1, 'Soirée', at(12, 11, 21), at(12, 11, 23), { going: 'yes', goingCount: -1 }))
  assert.deepEqual([odd.going, odd.goingCount], [null, null])
  const detail = readAttendance({ total: 9, formations: [{ formation: 'but-mmi', count: 6 }, { formation: 2 }], others: 3, othersFew: false, days: [{ day: 20000, count: 9 }] })
  assert.deepEqual(detail, { total: 9, formations: [{ formation: 'but-mmi', count: 6 }], others: 3, othersFew: false, days: [{ day: 20000, count: 9 }] })
  assert.equal(readAttendance({ total: 'x' }), null)
  assert.equal(formationName('but-mmi'), 'BUT MMI')
  assert.equal(formationName('licence-pro-design'), 'Licence PRO Design')
  assert.equal(attendanceDayText(0), '1 janv.')
})

test('a new event from the planning starts at the half hour clicked, two hours long', async () => {
  const { eventFormAt } = await import('../src/bdeEvents.js')
  const { halfHourAt, yForHour, FIRST_HOUR, LAST_HOUR } = await import('../src/planningGrid.js')
  assert.deepEqual(eventFormAt('2026-12-10', 14.5), { title: '', allDay: false, startDay: '2026-12-10', startTime: '14:30', endDay: '2026-12-10', endTime: '16:30', place: '', description: '', ticketUrl: '', wide: false, internal: false })
  const late = eventFormAt('2026-12-10', 23)
  assert.deepEqual([late.endDay, late.endTime], ['2026-12-11', '01:00'])
  assert.equal(eventRequestOf({ ...eventFormAt('2026-12-10', 14.5), title: 'Jeux' }, at(12, 9, 12)).body.start, at(12, 10, 14, 30))
  // The grid's y back to its half hour, within the grid's hours.
  assert.equal(halfHourAt(yForHour(14) + 20), 14)
  assert.equal(halfHourAt(yForHour(14.5) + 1), 14.5)
  assert.equal(halfHourAt(-50), FIRST_HOUR)
  assert.equal(halfHourAt(yForHour(LAST_HOUR) + 100), LAST_HOUR - 0.5)
})

test('an event’s numbers for its BDE: the running total, shares and its rank', async () => {
  const { attendanceStats } = await import('../src/bdeEvents.js')
  const event = { id: 1, title: 'Afterwork', startDay: '2026-12-10', goingCount: 12, attendance: { total: 12, formations: [{ formation: 'but-mmi', count: 9 }], others: 3, othersFew: false, days: [{ day: 10, count: 5 }, { day: 12, count: 3 }, { day: 13, count: 4 }] } }
  const others = [{ id: 2, title: 'Gala', startDay: '2026-12-17', goingCount: 30 }, { id: 3, title: 'Crêpes', startDay: '2027-01-07', goingCount: 4 }, { id: 4, title: 'Sans', startDay: '2027-01-08', goingCount: null }]
  const stats = attendanceStats(event, others)
  assert.deepEqual(stats.curve.map((point) => point.total), [5, 8, 12])
  assert.equal(stats.busiest.day, 10)
  assert.deepEqual(stats.formations.map((entry) => [entry.label, entry.share]), [['BUT MMI', 0.75], ['Autres formations', 0.25]])
  assert.deepEqual([stats.rank, stats.ranked.length, stats.average, stats.gap, stats.detailed], [2, 3, 17, -5, true])
  const alone = attendanceStats({ id: 9, title: 'Seul', goingCount: 2, attendance: { total: 2, formations: [], others: 0, othersFew: false, days: [] } })
  assert.deepEqual([alone.detailed, alone.busiest, alone.average, alone.rank], [false, null, null, 1])
})

test('another BDE’s event for the whole establishment is under its own name, even without a BDE', () => {
  const other = { id: 3, name: 'BDE IUT', logo: null, themeColor: '#3cb53a' }
  const events = readBdeEvents([timed(5, 'Gala', at(12, 17, 19), at(12, 17, 23), { wide: true, from: other }), timed(6, 'Afterwork', at(12, 10, 18), at(12, 10, 20))])
  assert.deepEqual([events[1].wide, events[1].from], [true, other])
  const entries = bdePlanningEvents(events, BDE)
  assert.deepEqual(entries.map((entry) => entry.association.name), ['BDE MMI', 'BDE IUT'])
  // Without a BDE of their own: the other's only.
  assert.deepEqual(bdePlanningEvents(events, null).map((entry) => entry.event.id), [5])
})

test('an internal event is in its managers’ planning, not on the BDE’s page nor its card', () => {
  const other = { id: 3, name: 'BDE IUT', logo: null, themeColor: null }
  const events = readBdeEvents([
    timed(5, 'Réunion', at(12, 10, 12), at(12, 10, 13), { internal: true }),
    timed(6, 'Réunion IUT', at(12, 10, 14), at(12, 10, 15), { internal: true, from: other }),
    timed(7, 'Afterwork', at(12, 10, 18), at(12, 10, 20)),
  ])
  assert.deepEqual(events.map((event) => event.internal), [true, true, false])
  assert.deepEqual(bdePlanningEvents(events, BDE).map((entry) => entry.association.name), ['BDE MMI', 'BDE IUT', 'BDE MMI'])
  assert.deepEqual(events.filter(isForStudents).map((event) => event.id), [7])
  assert.equal(eventFormOf(events[0]).internal, true)
})

test('the sign-ups’ chart has a place for every point, with no one yet or a single day too', async () => {
  const { signUpsChart } = await import('../src/bdeEvents.js')
  const finite = (points) => points.every((point) => [point.across, point.up, point.column].every(Number.isFinite))
  assert.deepEqual(signUpsChart([{ day: 10, count: 3, total: 3 }, { day: 12, count: 6, total: 9 }, { day: 14, count: 3, total: 12 }]).map(({ across, up, column }) => [across, up, column]), [[0, 0.25, 0.5], [0.5, 0.75, 1], [1, 1, 0.5]])
  // One day: nothing to spread it over.
  assert.deepEqual(signUpsChart([{ day: 10, count: 4, total: 4 }]), [{ day: 10, count: 4, total: 4, across: 0, up: 1, column: 1 }])
  // No one, on days the server still names: zeros, never NaN.
  const none = signUpsChart([{ day: 10, count: 0, total: 0 }, { day: 11, count: 0, total: 0 }])
  assert.ok(finite(none))
  assert.deepEqual(none.map(({ up, column }) => [up, column]), [[0, 0], [0, 0]])
  assert.deepEqual(signUpsChart([]), [])
})

test('an event changed keeps the numbers the editor had of it', async () => {
  const { withKeptStats } = await import('../src/bdeEvents.js')
  const attendance = { total: 12, formations: [{ formation: 'but-mmi', count: 12 }], others: 0, othersFew: false, days: [{ day: 20_800, count: 12 }] }
  const before = timed(1, 'Soirée', at(12, 11, 21), at(12, 12, 2), { goingCount: 12, attendance })
  // The server's answer to the change: how many go, not their detail.
  const saved = timed(1, 'Soirée de Noël', at(12, 12, 21), at(12, 13, 2), { goingCount: 13 })
  const kept = withKeptStats(saved, before)
  assert.deepEqual([kept.title, kept.goingCount, kept.attendance], ['Soirée de Noël', 13, attendance])
  assert.deepEqual(readBdeEvent(kept).attendance, attendance)
  // No count in the answer: the one it had. A new event: as answered.
  assert.equal(withKeptStats(timed(1, 'X', 1, 2), before).goingCount, 12)
  assert.equal(withKeptStats(saved, null), saved)
  assert.equal(withKeptStats(saved, undefined), saved)
})
