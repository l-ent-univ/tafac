import { useCallback, useEffect, useState } from 'react'
import { flushAnalytics, setAnalyticsUserEnabled, track } from '../analytics'
import { listenForSettingsLinks } from '../iosSettingsLink'
import { getStoredAnonymousAnalytics } from '../profileStorage'
import { r } from '../register.js'
import { missingSettingKeys, readTransferredSettings, settingsSummary, storeTransferredSettings } from '../settingsTransfer'
import ConfirmDialog from './ConfirmDialog'

// The page loads again once the settings are in (each is read as the page
// loads), after the card has gone and the event left.
const RELOAD_AFTER_MS = 300

// iOS app: settings the website's link brought (src/iosSettingsLink.js).
// Any page can open that link, so nothing is stored before the student
// says so: « Importer vos réglages du site ? », with what would come over
// (only what isn't set in the app yet: a setting of the app's own is kept).
// Then the page loads again with them; the student signs in as usual (the
// session doesn't move).
export default function IosSettingsImport() {
  const [offer, setOffer] = useState(null)

  useEffect(() => listenForSettingsLinks((encoded) => {
    const settings = readTransferredSettings(encoded)
    if (settings) setOffer({ settings, keys: missingSettingKeys(settings) })
  }), [])

  const close = useCallback(() => setOffer(null), [])

  if (!offer) return null

  if (offer.keys.length === 0) {
    return (
      <ConfirmDialog open title="Rien à importer" confirmLabel="OK" cancelLabel={null} onConfirm={close} onCancel={close}>
        L’app a déjà ces réglages
      </ConfirmDialog>
    )
  }

  const importSettings = () => {
    const stored = storeTransferredSettings(offer.settings)
    // The website's « Statistiques anonymes », if it came along, counts from
    // now on.
    setAnalyticsUserEnabled(getStoredAnonymousAnalytics())
    track('settings_imported', { has_settings: stored.length > 0 })
    flushAnalytics()
    setOffer(null)
    window.setTimeout(() => window.location.reload(), RELOAD_AFTER_MS)
  }

  return (
    <ConfirmDialog
      open
      title={r('Importer tes réglages du site ?', 'Importer vos réglages du site ?')}
      confirmLabel="Importer"
      onConfirm={importSettings}
      onCancel={close}
    >
      {settingsSummary(offer.keys)}
    </ConfirmDialog>
  )
}
