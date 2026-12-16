// The planning's subscription (« webcal »): the .ics file sent to tafac.fr
// under a secret token made here, which a calendar app reads back. The
// server keeps the file only (back/…/own/calendar_feed.rs): the calendar is
// as fresh as the last visit. See tests/calendarFeed.test.js.
import { isDesktopApp, isIosApp } from './desktopApp.js'
import { readDemoSession } from './demoSession.js'
import { startOfWeek, toDayKey } from './planningDates.js'
import { mergeEvents, toPlanningEvent } from './planningEvents.js'
import { buildIcsCalendar } from './planningIcs.js'

export const CALENDAR_FEED_KEY = 'l-ent:calendar-feed'
const REPUBLISH_MS = 12 * 60 * 60 * 1000
const FEED_DAYS = 60

// The website only: the apps' own gateway can't be reached by a calendar.
export function canSubscribeCalendar() {
  return !isDesktopApp() && !isIosApp() && !readDemoSession()
}

export function createFeedToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function feedUrl(token, location = globalThis.location) {
  return `webcal://${location.host}/__ent_auth/calendar/${token}.ics`
}

// This student's feed, or null.
export function readCalendarFeed(user, storage = globalThis.localStorage) {
  try {
    const feed = JSON.parse(storage.getItem(CALENDAR_FEED_KEY) ?? 'null')
    return feed?.user === user && typeof feed.token === 'string' ? feed : null
  } catch {
    return null
  }
}

export function isFeedStale(feed, now = Date.now()) {
  return Boolean(feed) && now - (feed.publishedAt ?? 0) >= REPUBLISH_MS
}

async function ask(method, body, signal) {
  const response = await fetch('/__ent_auth/calendar-feed', {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!response.ok) throw new Error(`calendar feed: ${response.status}`)
}

// Sends the next classes under this student's token (made the first time).
// An empty or partial answer of the planning leaves the file as it was.
export async function publishCalendarFeed({ selection, user, signal }) {
  const { fetchUpcomingEvents } = await import('./upcomingClasses.js')
  const { events, complete } = await fetchUpcomingEvents({ selection, signal, startDate: startOfWeek(toDayKey(Date.now())), lookaheadDays: FEED_DAYS })
  const classes = mergeEvents(events.map(toPlanningEvent))
  if (!complete || classes.length === 0) throw new Error('calendar feed: no class')
  const token = readCalendarFeed(user)?.token ?? createFeedToken()
  await ask('POST', { token, ics: buildIcsCalendar(classes, { now: Date.now() }) }, signal)
  const feed = { user, token, publishedAt: Date.now() }
  localStorage.setItem(CALENDAR_FEED_KEY, JSON.stringify(feed))
  return feed
}

export async function removeCalendarFeed(user) {
  const feed = readCalendarFeed(user)
  if (!feed) return
  await ask('DELETE', { token: feed.token })
  localStorage.removeItem(CALENDAR_FEED_KEY)
}
