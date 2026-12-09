import { useCallback, useEffect, useRef, useState } from 'react'
import { flushAnalytics, setAnalyticsUserEnabled, track } from '../analytics'
import { showNativeAlert } from '../iosAlert'
import { listenForSettingsLinks, settingsImportQuestion } from '../iosSettingsLink'
import { getStoredAnonymousAnalytics } from '../profileStorage'
import { missingSettingKeys, readTransferredSettings, storeTransferredSettings } from '../settingsTransfer'
import ConfirmDialog from './ConfirmDialog'

// The page loads again once the settings are in (each is read as the page
// loads), after the alert has gone and the event left.
const RELOAD_AFTER_MS = 300

// iOS app: settings the website's link brought (src/iosSettingsLink.js).
// Any page can open that link, so nothing is stored before the student
// says so, in the system's alert: « Importer vos réglages du site ? », with
// what would come over (only what isn't set in the app yet: a setting of
// the app's own is kept). Then the page loads again with them; the student
// signs in as usual (the session doesn't move).
//
// `held`: the question waits (the first launch's story is on,
// isSettingsLinkHeld). The page's own dialog only where the system's alert
// can't show.
export default function IosSettingsImport({ held = false }) {
  const [offer, setOffer] = useState(null)
  const [fallback, setFallback] = useState(false)
  // The offer the alert was asked for: once each (React runs an effect
  // twice in development).
  const asked = useRef(null)

  useEffect(() => listenForSettingsLinks((encoded) => {
    const settings = readTransferredSettings(encoded)
    if (settings) setOffer({ settings, keys: missingSettingKeys(settings) })
  }), [])

  const close = useCallback((answered) => {
    // A newer link's offer stays.
    setOffer((current) => (current === answered ? null : current))
    setFallback(false)
  }, [])

  const importSettings = useCallback((settings) => {
    const stored = storeTransferredSettings(settings)
    // The website's « Statistiques anonymes », if it came along, counts from
    // now on.
    setAnalyticsUserEnabled(getStoredAnonymousAnalytics())
    track('settings_imported', { has_settings: stored.length > 0 })
    flushAnalytics()
    setOffer(null)
    window.setTimeout(() => window.location.reload(), RELOAD_AFTER_MS)
  }, [])

  useEffect(() => {
    if (!offer || held || asked.current === offer) return
    asked.current = offer
    setFallback(false)
    void showNativeAlert(settingsImportQuestion(offer.keys)).then((result) => {
      if (!result.shown) {
        setFallback(true)
      } else if (result.id === 'import') {
        importSettings(offer.settings)
      } else {
        close(offer)
      }
    })
  }, [offer, held, importSettings, close])

  // Stable: the dialog's focus and Escape follow its handlers.
  const cancelFallback = useCallback(() => close(offer), [close, offer])

  if (!offer || held || !fallback) return null

  const question = settingsImportQuestion(offer.keys)
  const cancel = question.buttons.find((button) => button.style === 'cancel')
  const confirm = question.buttons.find((button) => button !== cancel)
  return (
    <ConfirmDialog
      open
      title={question.title}
      confirmLabel={confirm.label}
      cancelLabel={cancel ? cancel.label : null}
      onConfirm={() => (confirm.id === 'import' ? importSettings(offer.settings) : cancelFallback())}
      onCancel={cancelFallback}
    >
      {question.message}
    </ConfirmDialog>
  )
}
