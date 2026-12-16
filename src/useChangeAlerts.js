import { useEffect } from 'react'
import universityConfig from '@university'
import { classSnapshot, gradeAlerts, planningAlerts } from './changeAlerts'
import { getCurrentReleve } from './entApi'
import { buildGradesReport } from './gradesReport'
import { fetchUpcomingEvents } from './upcomingClasses'
import { WEB_NOTIFICATIONS_EVENT, canWebNotify, readWebNotifications, showWebNotification, writeWebNotifications } from './webNotifications'

const EVERY_MS = 30 * 60 * 1000
const LOOKAHEAD_DAYS = 14

// Signed in with notifications on: the planning and the grades looked at
// every half hour while Tafac is open, and what changed is told.
export function useChangeAlerts({ selection, user }) {
  useEffect(() => {
    if (!user) return undefined
    let lastLook = 0
    let looking = false
    let stopped = false

    async function look() {
      const state = readWebNotifications(user)
      if (looking || !state?.enabled || !canWebNotify() || Notification.permission !== 'granted') return
      if (Date.now() - lastLook < EVERY_MS) return
      looking = true
      lastLook = Date.now()
      const next = { ...state }
      const alerts = []
      // A service that fails keeps what was last seen of it.
      try {
        if (selection) {
          const { events, complete } = await fetchUpcomingEvents({ selection, lookaheadDays: LOOKAHEAD_DAYS })
          const classes = classSnapshot(events)
          if (complete && classes.length > 0) {
            alerts.push(...planningAlerts(state.classes, classes, { until: state.until }))
            next.classes = classes
            next.until = Math.max(...classes.map((event) => event.startMs)) + 1
          }
        }
      } catch {
        // Asked again next time.
      }
      try {
        const releve = universityConfig.features?.grades === true ? await getCurrentReleve() : null
        const report = releve ? buildGradesReport(releve) : null
        if (report?.status === 'ok') {
          const grades = gradeAlerts(report, state.grades)
          alerts.push(...grades.alerts)
          next.grades = grades.ids
        }
      } catch {
        // Asked again next time.
      }
      looking = false
      // Switched off or signed out meanwhile: nothing kept, nothing told.
      if (stopped || !readWebNotifications(user)?.enabled) return
      writeWebNotifications(next)
      for (const alert of alerts) await showWebNotification(alert).catch(() => {})
    }

    const now = () => { lastLook = 0; void look() }
    const back = () => { if (document.visibilityState === 'visible') void look() }
    void look()
    const timer = window.setInterval(() => void look(), 60_000)
    window.addEventListener(WEB_NOTIFICATIONS_EVENT, now)
    document.addEventListener('visibilitychange', back)
    return () => {
      stopped = true
      window.clearInterval(timer)
      window.removeEventListener(WEB_NOTIFICATIONS_EVENT, now)
      document.removeEventListener('visibilitychange', back)
    }
  }, [selection, user])
}
