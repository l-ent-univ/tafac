// Anonymous audience measurement — client side (see docs/ANALYTICS.md).
//
// PostHog, cookieless and EU-hosted, behind the "Statistiques anonymes"
// switch in Mon compte. The browser never talks to it: events are batched
// here and posted to our own server (/__ent_auth/analytics), which validates
// them against server/analyticsSchema.js and forwards them. Only when the
// server has a PostHog key. No third-party script runs in the page.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { usePageVisit } from './pageVisit'
import { ENT_AUTH_PREFIX } from './entApi'
import { getStoredAnonymousAnalytics } from './profileStorage'
import { toFormationSlug } from './formationSlug'
import { createNavigationReporter } from './planningAnalytics'
import { isDesktopApp, isIosApp } from './desktopApp'
import { getDesktopUpdate, subscribeDesktopUpdate } from './desktopUpdate'
import { readDemoSession } from './demoSession'

const ANALYTICS_ENDPOINT = `${ENT_AUTH_PREFIX}/analytics`
const FLUSH_DELAY_MS = 2000
const MAX_BATCH_SIZE = 20

let serverEnabled = false
let userEnabled = getStoredAnonymousAnalytics()
let establishment = null
let formation = null
let queue = []
let flushTimer = 0
const listeners = new Set()

function isActive() {
  return serverEnabled && userEnabled
}

function dropQueue() {
  queue = []
  window.clearTimeout(flushTimer)
  flushTimer = 0
}

// Server switch, from the `analyticsEnabled` flag of /__ent_auth/session.
export function setAnalyticsAvailable(enabled) {
  const next = Boolean(enabled)
  if (next === serverEnabled) return
  serverEnabled = next
  if (!next) dropQueue()
  listeners.forEach((listener) => listener())
}

// User switch ("Statistiques anonymes"). Turning it off drops anything queued.
export function setAnalyticsUserEnabled(enabled) {
  userEnabled = Boolean(enabled)
  if (!userEnabled) dropQueue()
}

export function setAnalyticsEstablishment(establishmentId) {
  establishment = typeof establishmentId === 'string' && establishmentId ? establishmentId : null
}

export function setAnalyticsFormation(formationLabel) {
  formation = toFormationSlug(formationLabel) || null
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function isPostHogAvailable() {
  return serverEnabled
}

// True when the anonymous measurement is active (drives the About copy, the
// Mon compte switch and the privacy modal).
export function useAnalyticsAvailable() {
  return useSyncExternalStore(subscribe, () => serverEnabled, () => false)
}

// Whether « Confidentialité » and « Statistiques anonymes » show: where the
// measurement is active, and in development builds too (Vite's dev server,
// a local desktop build: 0.0.0), which have no key, so the section can be
// seen and worked on. Nothing is sent there all the same (no key).
function isDevelopmentBuild() {
  return Boolean(import.meta.env?.DEV) || getDesktopUpdate()?.current === '0.0.0'
}

function subscribeShown(listener) {
  const stopAnalytics = subscribe(listener)
  const stopDesktop = subscribeDesktopUpdate(listener)
  return () => {
    stopAnalytics()
    stopDesktop()
  }
}

export function useAnalyticsShown() {
  return useSyncExternalStore(subscribeShown, () => serverEnabled || isDevelopmentBuild(), () => false)
}

function getDevice() {
  const width = window.innerWidth || document.documentElement.clientWidth || 0
  if (width < 768) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}

function getBrowser() {
  const ua = navigator.userAgent || ''
  if (/firefox|fxios/i.test(ua)) return 'firefox'
  if (/chrome|chromium|crios|edg\//i.test(ua)) return 'chromium'
  if (/safari/i.test(ua)) return 'safari'
  return 'other'
}

function isStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  } catch {
    return false
  }
}

// Where Tafac runs: the desktop app or the iOS app (src-tauri), the
// installed PWA, or a browser tab.
function getClient() {
  if (isIosApp()) return 'ios'
  if (isDesktopApp()) return 'desktop'
  return isStandalone() ? 'pwa' : 'web'
}

// The desktop app's version (x.y.z, src/desktopUpdate.js), once it said;
// not a local 0.0.0 build's.
function getAppVersion() {
  const version = getDesktopUpdate()?.current
  return typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version) && version !== '0.0.0' ? version : null
}

// Coarse context only. `university` is added by the server, and `demo`
// (false: a session is never the demo's, see track below).
function getContext() {
  const lang = String(navigator.language || '').slice(0, 2).toLowerCase()
  const appVersion = getAppVersion()

  return {
    device: getDevice(),
    browser: getBrowser(),
    standalone: isStandalone(),
    client: getClient(),
    ...(appVersion ? { app_version: appVersion } : null),
    ...(/^[a-z]{2}$/.test(lang) ? { lang } : null),
    ...(establishment ? { establishment } : null),
    ...(formation ? { formation } : null),
  }
}

export function flushAnalytics() {
  window.clearTimeout(flushTimer)
  flushTimer = 0

  if (queue.length === 0) return
  if (!isActive()) {
    dropQueue()
    return
  }

  const context = getContext()
  const events = queue.splice(0, MAX_BATCH_SIZE).map(({ event, properties }) => ({
    event,
    properties: { ...context, ...properties },
  }))
  const body = JSON.stringify({ events })

  try {
    if (navigator.sendBeacon?.(ANALYTICS_ENDPOINT, body)) {
      if (queue.length > 0) flushAnalytics()
      return
    }
  } catch {
    // Fall back to fetch below.
  }

  fetch(ANALYTICS_ENDPOINT, {
    method: 'POST',
    body,
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
  }).catch(() => {})

  if (queue.length > 0) flushAnalytics()
}

// Nothing is measured in the demo: its sign-in is the page's own
// (src/demoSession.js), so the server couldn't tell its events from a
// visitor's who isn't signed in. Only the sign-in itself is counted
// (login_result, which says `demo`).
const SENT_IN_DEMO = new Set(['login_result'])

export function track(event, properties = {}) {
  if (!isActive()) return
  if (!SENT_IN_DEMO.has(event) && readDemoSession()) return

  queue.push({ event, properties })
  if (queue.length >= MAX_BATCH_SIZE) {
    flushAnalytics()
  } else if (!flushTimer) {
    flushTimer = window.setTimeout(flushAnalytics, FLUSH_DELAY_MS)
  }
}

// The apps, offered on the site (app_promo, the gateway's schema.rs):
// `surface` where, `action` what ('shown', 'opened': the QR code or the
// apps' modal, 'download', 'dismissed'), `app` 'iphone' or 'mac'.
export function trackAppPromo(surface, action, app = null) {
  track('app_promo', app ? { surface, action, app } : { surface, action })
}

export function getDurationBucket(durationMs) {
  if (durationMs < 500) return '<500ms'
  if (durationMs < 1000) return '<1s'
  if (durationMs < 3000) return '<3s'
  if (durationMs < 10000) return '<10s'
  return '10s+'
}

// Widgets already reported for the current dashboard view: a widget that
// remounts (e.g. the layout changes when another widget is hidden) is not
// reported twice.
const reportedWidgets = new Set()

// Called once per dashboard mount (WidgetContainer).
export function trackDashboardView({ greetingShown = false } = {}) {
  reportedWidgets.clear()
  track('dashboard_viewed')
  if (greetingShown) {
    // Nothing to load: the greeting card is ready immediately.
    reportedWidgets.add('greeting')
    track('widget_loaded', { widget: 'greeting', status: 'ok', duration_bucket: '<500ms' })
  }
}

// « Accueil » shown again where it was kept mounted (the iOS app,
// src/keptPages.js): a view like another, of cards that load nothing, so
// none is reported again.
export function trackDashboardReturn() {
  track('dashboard_viewed')
}

// Reports `widget_loaded` once per dashboard view, when `outcome` first
// becomes { status: 'ok' | 'empty' | 'error', errorKind? }. Pass null while
// loading (or when there is nothing to report). Background refreshes are
// never reported.
export function useWidgetLoadReport(widget, outcome) {
  const startedAtRef = useRef(null)
  const status = outcome?.status ?? null
  const errorKind = outcome?.errorKind ?? null

  useEffect(() => {
    if (startedAtRef.current === null) startedAtRef.current = performance.now()
    if (!status || reportedWidgets.has(widget)) return

    reportedWidgets.add(widget)
    track('widget_loaded', {
      widget,
      status,
      duration_bucket: getDurationBucket(performance.now() - startedAtRef.current),
      ...(status === 'error' ? { error_kind: errorKind ?? 'other' } : null),
    })
  }, [widget, status, errorKind])
}

// « Mes notes », once per arrival on the page (GradesPage's mount; refs
// survive StrictMode's second effect run): page_viewed with how the student
// got there (`source`, see src/gradesAnalytics.js), then grades_loaded when
// `outcome` (describeGradesLoad) first settles for the semester it opens on.
// Later semester switches and background refreshes are never reported.
// Where the page is kept mounted (the iOS app, src/pageVisit.js), each
// showing of it is an arrival (`visit`): page_viewed again, with its
// source; nothing loads then, so grades_loaded is the mount's alone. The
// same for the three pages below.
export function useGradesPageReport(source, outcome) {
  const visit = usePageVisit()
  const startedAtRef = useRef(null)
  const reportedRef = useRef({ view: 0, load: false })
  const status = outcome?.status ?? null
  const errorKind = outcome?.errorKind ?? null

  useEffect(() => {
    if (startedAtRef.current === null) startedAtRef.current = performance.now()
    const reported = reportedRef.current
    if (reported.view !== visit) {
      reported.view = visit
      track('page_viewed', { page: 'grades', source })
    }
    if (!status || reported.load) return

    reported.load = true
    track('grades_loaded', {
      status,
      duration_bucket: getDurationBucket(performance.now() - startedAtRef.current),
      ...(status === 'error' ? { error_kind: errorKind ?? 'other' } : null),
    })
  }, [source, status, errorKind, visit])
}

// One thing done on « Mes notes » (grades_action): `action` and, for a
// grade's detail sheet, where it was opened `from`.
export function trackGradesAction(action, { from = null } = {}) {
  track('grades_action', { action, ...(from ? { from } : null) })
}

// The Planning page, once per arrival (PlanningPage's mount; refs survive
// StrictMode's second effect run): page_viewed with how the student got
// there (`source`) and the view it opens in (`view`, see
// src/planningAnalytics.js), then planning_loaded when `outcome`
// (describePlanningLoad) first settles for the week it opens on. Later
// weeks, retries and background refreshes are never reported.
export function usePlanningPageReport(source, view, outcome) {
  const visit = usePageVisit()
  const startedAtRef = useRef(null)
  const reportedRef = useRef({ view: 0, load: false })
  const status = outcome?.status ?? null
  const errorKind = outcome?.errorKind ?? null

  useEffect(() => {
    if (startedAtRef.current === null) startedAtRef.current = performance.now()
    const reported = reportedRef.current
    if (reported.view !== visit) {
      reported.view = visit
      track('page_viewed', { page: 'planning', source, ...(view ? { view } : null) })
    }
    if (!status || reported.load) return

    reported.load = true
    track('planning_loaded', {
      status,
      duration_bucket: getDurationBucket(performance.now() - startedAtRef.current),
      ...(status === 'unavailable' ? { error_kind: errorKind ?? 'other' } : null),
    })
  }, [source, view, status, errorKind, visit])
}

// One thing done on the Planning page (planning_action): `action` and its
// own properties (`view`, `from`, `result`, see server/analyticsSchema.js).
export function trackPlanningAction(action, properties = {}) {
  track('planning_action', { action, ...properties })
}

// Steps through the planning's days or weeks (day_changed, week_changed),
// one event per burst of steps (src/planningAnalytics.js): `via` says how
// ('arrow', 'keyboard', 'swipe', 'strip', 'pill'). Flushed when the page
// goes (flushPlanningNavigation) and when the tab is hidden.
const planningNavigation = createNavigationReporter(trackPlanningAction)

export function trackPlanningNavigation(action, via) {
  planningNavigation.report(action, via)
}

export function flushPlanningNavigation() {
  planningNavigation.flush()
}

// « Assiduité », once per arrival (AssiduityPage's mount; refs survive
// StrictMode's second effect run): page_viewed with how the student got
// there (`source`, see src/assiduityAnalytics.js), then assiduity_loaded
// when `outcome` (describeAssiduityLoad) first settles for the semester it
// opens on. Semester switches and background refreshes are never reported.
export function useAssiduityPageReport(source, outcome) {
  const visit = usePageVisit()
  const startedAtRef = useRef(null)
  const reportedRef = useRef({ view: 0, load: false })
  const status = outcome?.status ?? null
  const errorKind = outcome?.errorKind ?? null

  useEffect(() => {
    if (startedAtRef.current === null) startedAtRef.current = performance.now()
    const reported = reportedRef.current
    if (reported.view !== visit) {
      reported.view = visit
      track('page_viewed', { page: 'assiduity', source })
    }
    if (!status || reported.load) return

    reported.load = true
    track('assiduity_loaded', {
      status,
      duration_bucket: getDurationBucket(performance.now() - startedAtRef.current),
      ...(status === 'error' ? { error_kind: errorKind ?? 'other' } : null),
    })
  }, [source, status, errorKind, visit])
}

// One thing done on « Assiduité » (assiduity_action): `action` and, for
// « Justifier » opened, where `from` ('row', 'countdown', 'menu', 'home').
export function trackAssiduityAction(action, { from = null } = {}) {
  track('assiduity_action', { action, ...(from ? { from } : null) })
}

// A step of « Justifier »'s walkthrough (justify_step), never its reason:
// `proof` with proof_chosen and composed, `reached` with closed.
export function trackJustifyStep(step, properties = {}) {
  track('justify_step', { step, ...properties })
}

// The Messagerie, once per arrival (MailPage's mount; refs survive
// StrictMode's second effect run): page_viewed with how the student got
// there (`source`, see src/mailAnalytics.js), then mail_loaded when `outcome`
// (describeMailLoad) first settles for the folder it opens on. Other folders,
// pages of older mails and background refreshes are never reported.
export function useMailPageReport(source, outcome) {
  const visit = usePageVisit()
  const startedAtRef = useRef(null)
  const reportedRef = useRef({ view: 0, load: false })
  const status = outcome?.status ?? null
  const errorKind = outcome?.errorKind ?? null

  useEffect(() => {
    if (startedAtRef.current === null) startedAtRef.current = performance.now()
    const reported = reportedRef.current
    if (reported.view !== visit) {
      reported.view = visit
      track('page_viewed', { page: 'mail', source })
    }
    if (!status || reported.load) return

    reported.load = true
    track('mail_loaded', {
      status,
      duration_bucket: getDurationBucket(performance.now() - startedAtRef.current),
      ...(status === 'error' ? { error_kind: errorKind ?? 'other' } : null),
    })
  }, [source, status, errorKind, visit])
}

// One thing done in the Messagerie (mail_action): `action` and its own
// properties (`from`, `via`, `kind`, `result`… see server/analyticsSchema.js).
// Properties left null or undefined are not sent.
export function trackMailAction(action, properties = {}) {
  const kept = Object.fromEntries(Object.entries(properties).filter(([, value]) => value !== null && value !== undefined))
  track('mail_action', { action, ...kept })
}

// Application ids (portal fname or local service id) as a short slug.
export function toAppSlug(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

if (typeof window !== 'undefined') {
  // A planning burst still open goes in the last batch.
  const flushOnLeave = () => {
    planningNavigation.flush()
    flushAnalytics()
  }
  window.addEventListener('pagehide', flushOnLeave)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnLeave()
  })
}
