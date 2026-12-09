import { useEffect, useRef, useState } from 'react'
import { trackAppPromo, useAnalyticsAvailable } from '../analytics'
import appIcon from '../assets/ios-app-icon.webp'
import { APP_STORE_URL, isIphoneHomeScreenApp } from '../appStore'
import { IPHONE_FEATURES } from '../iphoneFeatures'
import { r } from '../register.js'
import { APP_NAME } from '../seo'
import { buildSettingsTransferUrl, IOS_APP_TRANSFER_TARGET, transferableSettings } from '../settingsTransfer'
import AppleLogo from './AppleLogo'
import { AppFeatures } from './MacAppPanel'
import SmoothSurface from './SmoothSurface'

// The web app on an iPhone's home screen opens on the App Store's app, the
// whole screen over Tafac: its icon, what it does, the download. A faint ×
// at the top right lets the student go on with the web app, for good on
// this device (DISMISSED_KEY). Safari's tab, the other phones and the apps
// never show it.
//
// Under the download, quieter, for a student who has the app already: a
// link to the app's own scheme carrying this web app's settings (its local
// storage is its own, the app can't read it). The app asks before taking
// them (IosSettingsImport). Only when there are settings to carry.

const DISMISSED_KEY = 'l-ent:iphone-app-takeover-dismissed'

function isDismissed() {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

export default function IphoneAppTakeover() {
  const [shown, setShown] = useState(() => isIphoneHomeScreenApp() && !isDismissed())
  const [leaving, setLeaving] = useState(false)
  // Built once, as the screen opens: nothing changes the settings under it.
  const [transferUrl] = useState(() => (
    shown && Object.keys(transferableSettings()).length > 0 ? buildSettingsTransferUrl(IOS_APP_TRANSFER_TARGET) : null
  ))
  // Seen, said once the statistics are known to be on (the session's first
  // answer): sent before, it would be dropped.
  const analyticsAvailable = useAnalyticsAvailable()
  const reportedShown = useRef(false)
  useEffect(() => {
    if (!shown || !analyticsAvailable || reportedShown.current) return
    reportedShown.current = true
    trackAppPromo('takeover', 'shown')
  }, [shown, analyticsAvailable])

  if (!shown) return null

  const dismiss = () => {
    trackAppPromo('takeover', 'dismissed')
    try {
      localStorage.setItem(DISMISSED_KEY, '1')
    } catch {
      // Private mode: closed for this launch only.
    }
    setLeaving(true)
    window.setTimeout(() => setShown(false), 220)
  }

  return (
    <div
      className={`iphone-app-takeover fixed inset-0 z-[200] flex flex-col overflow-y-auto overscroll-contain bg-bg font-body text-text ${leaving ? 'is-leaving' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="iphone-app-takeover-title"
    >
      {/* Faint on purpose: the download is the way on. */}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Continuer sur le site"
        className="absolute top-[calc(env(safe-area-inset-top,0px)+10px)] right-[max(10px,env(safe-area-inset-right))] inline-flex size-9 items-center justify-center rounded-full border-0 bg-transparent p-0 text-text-30 cursor-pointer"
      >
        <svg viewBox="0 0 14 14" className="size-[12px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M3 3l8 8M11 3l-8 8" />
        </svg>
      </button>

      <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col px-6 pt-[calc(env(safe-area-inset-top,0px)+64px)] pb-[calc(env(safe-area-inset-bottom,0px)+24px)]">
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <img
            src={appIcon}
            alt=""
            width="96"
            height="96"
            draggable="false"
            className="block size-24 corners-[22%] shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_8px_24px_-8px_rgb(0_0_0/0.28)]"
          />
          <h1 id="iphone-app-takeover-title" className="m-0 mt-7 max-w-[16ch] text-balance font-display text-[32px] font-bold leading-[1.05] tracking-[-0.01em]">
            {APP_NAME} a son app iPhone
          </h1>
          <p className="m-0 mt-3 max-w-[30ch] text-balance text-[16px] leading-[1.4] text-text-secondary">
            {r('Gratuite, sur l’App Store. Tu t’y connectes comme ici', 'Gratuite, sur l’App Store. Vous vous y connectez comme ici')}
          </p>
          <div className="mt-9 w-full text-left">
            <AppFeatures features={IPHONE_FEATURES} label="Dans l’app iPhone" />
          </div>
        </div>

        <a
          href={APP_STORE_URL}
          onClick={() => trackAppPromo('takeover', 'download', 'iphone')}
          className="lent-button lent-button--black relative mt-10 inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full px-6 font-body text-[18px] font-medium leading-[1.1] whitespace-nowrap no-underline"
        >
          <SmoothSurface />
          <AppleLogo className="-mt-[3px] size-[20px]" />
          Télécharger sur l’App Store
        </a>
        {transferUrl ? (
          <a
            href={transferUrl}
            onClick={() => trackAppPromo('takeover', 'transfer', 'iphone')}
            className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center rounded-full px-6 font-body text-[15px] font-medium leading-[1.2] text-text-secondary no-underline"
          >
            J’ai l’app : transférer mes réglages
          </a>
        ) : null}
      </div>
    </div>
  )
}
