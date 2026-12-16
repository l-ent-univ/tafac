import { useEffect } from 'react'
import { OFFLINE_DAYS, isOfflinePlanningStale, readOfflinePlanning, writeOfflinePlanning } from './offlinePlanning'
import { startOfWeek, toDayKey } from './planningDates'
import { mergeEvents, toPlanningEvent } from './planningEvents'
import { buildResourceIdsFromSelection, fetchUpcomingEvents } from './upcomingClasses'

// Signed in: the next two weeks kept on the device for an offline opening.
export function useOfflinePlanningSync({ selection, user }) {
  useEffect(() => {
    if (!selection || !user) return undefined
    const scope = buildResourceIdsFromSelection(selection).join('|')
    if (!isOfflinePlanningStale(readOfflinePlanning(), { user, scope })) return undefined
    const controller = new AbortController()
    fetchUpcomingEvents({ selection, signal: controller.signal, startDate: startOfWeek(toDayKey(Date.now())), lookaheadDays: OFFLINE_DAYS })
      .then(({ events, complete }) => {
        // A partial or empty answer doesn't replace what was kept.
        const classes = mergeEvents(events.map(toPlanningEvent))
        if (controller.signal.aborted || !complete || classes.length === 0) return
        writeOfflinePlanning({ user, scope, savedAt: Date.now(), events: classes })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [selection, user])
}
