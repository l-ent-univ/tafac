// Réglages › Notes: what the grade screens show of the student's own average
// and of the promo. Kept on this device (not per account), read by each
// screen through useGradePrivacy, which re-renders on a change made in the
// settings, in this tab or another.
import { useSyncExternalStore } from 'react'

export const GRADE_PRIVACY_KEY = 'l-ent:grade-privacy'
const CHANGE_EVENT = 'l-ent:grade-privacy-change'

// Everything shown, as before the setting.
// hideAverage: the general average masked (tap to show), its curve hidden.
// compare: the promo comparison as a whole; under it, each part:
// promoAverage (the promo's averages and the gap to them), minMax (the
// promo's lowest and highest grades), ranks, histogram (the promo's grades).
export const GRADE_PRIVACY_DEFAULTS = Object.freeze({
  hideAverage: false,
  compare: true,
  promoAverage: true,
  minMax: true,
  ranks: true,
  histogram: true,
})

const COMPARE_PARTS = ['promoAverage', 'minMax', 'ranks', 'histogram']

function readStored() {
  try {
    const raw = JSON.parse(localStorage.getItem(GRADE_PRIVACY_KEY) ?? 'null')
    const value = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw
    if (!value || typeof value !== 'object') return GRADE_PRIVACY_DEFAULTS
    const prefs = { ...GRADE_PRIVACY_DEFAULTS }
    for (const key of Object.keys(GRADE_PRIVACY_DEFAULTS)) {
      if (typeof value[key] === 'boolean') prefs[key] = value[key]
    }
    return Object.freeze(prefs)
  } catch {
    return GRADE_PRIVACY_DEFAULTS
  }
}

// One object per stored state, so useSyncExternalStore sees no change
// between two reads of the same settings.
let cachedRaw
let cachedPrefs = GRADE_PRIVACY_DEFAULTS

export function getGradePrivacy() {
  let raw = null
  try {
    raw = localStorage.getItem(GRADE_PRIVACY_KEY)
  } catch {
    // Storage unavailable: the defaults.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cachedPrefs = readStored()
  }
  return cachedPrefs
}

export function setGradePrivacy(changes) {
  const next = { ...getGradePrivacy(), ...changes }
  try {
    localStorage.setItem(GRADE_PRIVACY_KEY, JSON.stringify({ user: null, value: next }))
  } catch {
    // Storage unavailable
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function subscribe(onChange) {
  const onStorage = (event) => {
    if (event.key === null || event.key === GRADE_PRIVACY_KEY) onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

// The settings as stored (for Réglages).
export function useGradePrivacySettings() {
  return useSyncExternalStore(subscribe, getGradePrivacy, () => GRADE_PRIVACY_DEFAULTS)
}

// What the screens may show: each part of the comparison only while the
// comparison as a whole is on.
export function resolveGradeView(prefs) {
  const view = { showAverage: !prefs.hideAverage }
  for (const part of COMPARE_PARTS) view[part] = prefs.compare && prefs[part]
  return view
}

let cachedViewFor = null
let cachedView = null

function getGradeView() {
  const prefs = getGradePrivacy()
  if (prefs !== cachedViewFor) {
    cachedViewFor = prefs
    cachedView = Object.freeze(resolveGradeView(prefs))
  }
  return cachedView
}

const DEFAULT_VIEW = Object.freeze(resolveGradeView(GRADE_PRIVACY_DEFAULTS))

// { showAverage, promoAverage, minMax, ranks, histogram }: what the grade
// screens show.
export function useGradeView() {
  return useSyncExternalStore(subscribe, getGradeView, () => DEFAULT_VIEW)
}

// An evaluation with only the promo figures the student keeps (min and max
// together, the mean apart): what a mail about it carries, its picture
// included. As it is when everything shows.
export function withShownPromo(evaluation, view = getGradeView()) {
  if (!evaluation?.promo || (view.minMax && view.promoAverage)) return evaluation
  return {
    ...evaluation,
    promo: {
      ...evaluation.promo,
      min: view.minMax ? evaluation.promo.min : null,
      moy: view.promoAverage ? evaluation.promo.moy : null,
      max: view.minMax ? evaluation.promo.max : null,
    },
  }
}
