import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import { APP_STORE_URL } from '../appStore'
import { r } from '../register.js'
import AppleLogo from './AppleLogo'
import { AppStoreQr } from './AppStoreQrModal'
import CloseButton from './CloseButton'
import { AppFeatures, MacAppPanel } from './MacAppPanel'
import SmoothSurface from './SmoothSurface'

// The apps of Tafac, in one modal (the sidebar's apps button, on a Mac's
// website): « Mac », the disk image for this Mac's chip (MacAppPanel), and
// « iPhone », the App Store's QR code (AppStoreQrPanel). `initialTab`: the
// one the button showed when clicked. `installers`, `initialPlatform`: the
// Mac's (src/macAppDownload.js).

const TABS = [
  { id: 'mac', label: 'Mac', icon: 'ph:laptop' },
  { id: 'iphone', label: 'iPhone', icon: 'ph:device-mobile' },
]

// What only the iPhone app does (docs/IOS.md), as the Mac's features.
const IPHONE_FEATURES = [
  {
    icon: 'ph:bell',
    color: '#ff3b30',
    title: 'Notifications',
    detail: () => 'Nouvelle note, absence, mail ou devoir Moodle',
  },
  {
    icon: 'ph:squares-four',
    color: '#1a73e8',
    title: 'Widget',
    detail: () => r('Tes prochains cours sur l’écran d’accueil', 'Vos prochains cours sur l’écran d’accueil'),
  },
  {
    icon: 'ph:key',
    color: '#34a853',
    title: 'Toujours connecté',
    detail: () => r('Reconnecté tout seul quand ta session expire', 'Reconnecté tout seul quand votre session expire'),
  },
  {
    icon: 'ph:hand-tap',
    color: '#8e44d6',
    title: 'Raccourcis',
    detail: () => 'Planning, Messagerie ou Mes notes, d’un appui long sur l’icône',
  },
]

// « Tafac sur iPhone », built as the Mac's panel: the QR code where the
// Mac's picture is, what it does, and the App Store's page.
function IphoneAppPanel() {
  return (
    <>
      <span className="engraved mx-7 flex shrink-0 items-center justify-center corners-[22px] py-5 max-sm:mx-5">
        <span className="block corners-[20px] bg-white p-3.5 shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_14px_-4px_rgb(0_0_0/0.14)]">
          <AppStoreQr className="w-[168px]" />
        </span>
      </span>

      <div className="flex flex-col gap-5 px-7 pt-6 pb-2 max-sm:px-5">
        <div className="flex flex-col gap-1.5">
          <h2 id="apps-modal-title-iphone" className="m-0 font-display text-[28px] font-bold leading-[1.1] tracking-[-0.01em]">
            Tafac sur iPhone
          </h2>
          <p className="m-0 text-[15px] leading-[1.4] text-text-secondary">
            {r('Scanne le code avec l’appareil photo de ton iPhone', 'Scannez le code avec l’appareil photo de votre iPhone')}
          </p>
        </div>

        <AppFeatures features={IPHONE_FEATURES} label="Seulement dans l’app iPhone" />
      </div>

      <div className="mt-auto flex items-center justify-end gap-2.5 px-7 pt-5 pb-7 max-sm:px-5 max-sm:flex-col max-sm:items-stretch">
        <a
          href={APP_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="lent-button lent-button--black relative inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 font-body text-[15px] font-semibold leading-[1.1] whitespace-nowrap no-underline"
        >
          <SmoothSurface />
          <AppleLogo className="-mt-[2px] size-[17px]" />
          Ouvrir l’App Store
        </a>
      </div>
    </>
  )
}

// The app's sliding curve (the chip chooser's, the segmented control's).
const GLIDE_CURVE = '380ms cubic-bezier(0.32, 0.72, 0, 1)'

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

// The two tabs, in the chip chooser's materials: an engraved well and, over
// the open tab, a card of solid glass gliding to it. The arrow keys move.
function AppTabs({ value, onChange }) {
  const index = Math.max(0, TABS.findIndex((tab) => tab.id === value))
  const tabRefs = useRef([])
  const handleKeyDown = (event) => {
    const next = { ArrowRight: 1, ArrowLeft: 0, Home: 0, End: 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onChange(TABS[next].id)
    tabRefs.current[next]?.focus()
  }
  return (
    <div role="tablist" aria-label="Apps Tafac" className="engraved relative grid w-[min(280px,100%)] grid-cols-2 gap-1 rounded-full p-[4px]" onKeyDown={handleKeyDown}>
      <span
        className="glass-solid absolute top-[4px] bottom-[4px] left-[4px] w-[calc(50%-6px)] rounded-full"
        style={{
          transform: index ? 'translateX(calc(100% + 4px))' : 'translateX(0)',
          transition: prefersReducedMotion() ? 'none' : `transform ${GLIDE_CURVE}, background-color 150ms ease`,
        }}
        aria-hidden="true"
      />
      {TABS.map((tab, tabIndex) => {
        const active = tabIndex === index
        return (
          <button
            key={tab.id}
            ref={(element) => { tabRefs.current[tabIndex] = element }}
            id={`apps-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`apps-panel-${tab.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`relative flex min-h-9 items-center justify-center gap-1.5 rounded-full border-0 bg-transparent px-3 font-body text-[14px] font-semibold cursor-pointer transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${active ? 'text-text' : 'text-text-muted hover:text-text'}`}
          >
            <Icon icon={tab.icon} className="size-[17px]" aria-hidden="true" />
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

function AppsDownloadModal({ open, onClose, initialTab = 'mac', installers, initialPlatform = null }) {
  // Mounted at each opening (the sidebar's button): on the tab it showed.
  const [tab, setTab] = useState(initialTab)
  const dialogRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    // Into the dialog, not onto a button: no focus ring before a key is pressed.
    dialogRef.current?.focus({ preventScroll: true })
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div
      className="weather-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-5 animate-modal-backdrop-in max-sm:p-[14px]"
      onClick={onClose}
      role="presentation"
    >
      <section
        ref={dialogRef}
        tabIndex={-1}
        className="apps-modal glass-solid glass--quiet modal-surface relative flex outline-none w-[min(560px,100%)] max-h-[calc(var(--app-h)-40px)] flex-col overflow-y-auto overflow-x-hidden corners-[32px] border font-body text-[var(--color-text)] animate-modal-card-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tab === 'mac' ? 'apps-modal-title-mac' : 'apps-modal-title-iphone'}
        onClick={(event) => event.stopPropagation()}
      >
        {/* The tabs in the middle, the close button at the end. */}
        <div className="shrink-0 px-7 pt-6 pb-5 max-sm:px-5">
          <div className="relative flex items-center justify-center">
            <AppTabs value={tab} onChange={setTab} />
            <CloseButton className="absolute right-0" label="Fermer" onClick={onClose} />
          </div>
        </div>

        {/* Both panels in one cell, the closed one hidden (and inert): the
            modal keeps the taller one's size whichever is open. The open
            one fades in (.apps-tab-panel); the Mac's keeps its chip. */}
        <div className="grid">
          {[
            { id: 'mac', content: <MacAppPanel installers={installers} initialPlatform={initialPlatform} onDone={onClose} /> },
            { id: 'iphone', content: <IphoneAppPanel /> },
          ].map((panel) => {
            const active = panel.id === tab
            return (
              <div
                key={panel.id}
                id={`apps-panel-${panel.id}`}
                role="tabpanel"
                aria-labelledby={`apps-tab-${panel.id}`}
                aria-hidden={!active || undefined}
                inert={!active || undefined}
                className={`col-start-1 row-start-1 flex flex-col ${active ? 'apps-tab-panel' : 'invisible'}`}
              >
                {panel.content}
              </div>
            )
          })}
        </div>
      </section>
    </div>,
    document.body,
  )
}

export default AppsDownloadModal
