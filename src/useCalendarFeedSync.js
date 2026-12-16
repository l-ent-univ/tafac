import { useEffect } from 'react'
import { canSubscribeCalendar, isFeedStale, publishCalendarFeed, readCalendarFeed } from './calendarFeed'

// Signed in with a subscription: its file sent again when it is old.
export function useCalendarFeedSync({ selection, user }) {
  useEffect(() => {
    if (!selection || !user || !canSubscribeCalendar() || !isFeedStale(readCalendarFeed(user))) return undefined
    const controller = new AbortController()
    publishCalendarFeed({ selection, user, signal: controller.signal }).catch(() => {})
    return () => controller.abort()
  }, [selection, user])
}
