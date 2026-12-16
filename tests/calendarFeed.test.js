import test from 'node:test'
import assert from 'node:assert/strict'
import { CALENDAR_FEED_KEY, createFeedToken, feedUrl, isFeedStale, readCalendarFeed } from '../src/calendarFeed.js'

test('a token is long, url safe and new each time', () => {
  const token = createFeedToken()
  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  assert.notEqual(token, createFeedToken())
  assert.equal(feedUrl('t', { host: 'tafac.fr' }), 'webcal://tafac.fr/__ent_auth/calendar/t.ics')
})

test('a feed is its own student’s, sent again after a while', () => {
  const storage = { getItem: (key) => (key === CALENDAR_FEED_KEY ? '{"user":"a","token":"t","publishedAt":0}' : null) }
  assert.equal(readCalendarFeed('a', storage).token, 't')
  assert.equal(readCalendarFeed('b', storage), null)
  assert.equal(isFeedStale(null), false)
  assert.equal(isFeedStale({ publishedAt: 0 }, 1), false)
  assert.equal(isFeedStale({ publishedAt: 0 }, 13 * 3600 * 1000), true)
})
