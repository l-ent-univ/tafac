// What the website's notifications say: classes moved or cancelled, and
// grades that appeared, between two looks. Pure, see
// tests/changeAlerts.test.js. (The iOS app has its own, checked in the
// background: src/iosNotifications.js.)
import { listGradedEvaluationIds } from './gradesSubjects.js'

// More changes than this are told as one.
const MAX_ALERTS = 4

const when = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })

// What is kept of a class to compare it next time.
export function classSnapshot(events) {
  return events.filter((event) => event.uid).map(({ uid, title, startMs, location }) => ({ uid, title, startMs, location: location ?? '' }))
}

// `previous`, `next`: snapshots; `until`: the end of what `previous` looked
// at. An empty `next` says nothing: a planning answering nothing isn't every
// class cancelled.
export function planningAlerts(previous, next, { now = Date.now(), until = Infinity } = {}) {
  if (!previous || next.length === 0) return []
  const byUid = new Map(next.map((event) => [event.uid, event]))
  const alerts = []
  for (const before of previous) {
    if (before.startMs <= now || before.startMs >= until) continue
    const after = byUid.get(before.uid)
    if (!after) {
      alerts.push({ tag: `class-${before.uid}`, title: `Cours annulé : ${before.title}`, body: when.format(before.startMs) })
    } else if (after.startMs !== before.startMs) {
      alerts.push({ tag: `class-${before.uid}`, title: `Cours déplacé : ${after.title}`, body: `${when.format(before.startMs)} → ${when.format(after.startMs)}` })
    } else if (after.location !== before.location) {
      alerts.push({ tag: `class-${before.uid}`, title: `Changement de salle : ${after.title}`, body: `${when.format(after.startMs)} · ${after.location || 'salle non précisée'}` })
    }
  }
  return alerts.length > MAX_ALERTS
    ? [{ tag: 'planning', title: 'Emploi du temps modifié', body: `${alerts.length} cours ont changé` }]
    : alerts
}

// `seen`: the ids graded at the last look, null before the first one. Never
// a grade's value, in the alert nor in what is kept.
export function gradeAlerts(report, seen) {
  const ids = listGradedEvaluationIds(report)
  const known = new Set(seen ?? [])
  const alerts = []
  if (seen) {
    for (const module of [...(report?.resources ?? []), ...(report?.saes ?? [])]) {
      if (listGradedEvaluationIds({ resources: [module] }).some((id) => !known.has(id))) {
        alerts.push({ tag: `grade-${module.code}`, title: `Nouvelle note en ${module.code}`, body: module.title ?? '' })
      }
    }
  }
  // Every id ever seen: an evaluation gone for a while isn't new again.
  return { ids: [...new Set([...known, ...ids])], alerts }
}
