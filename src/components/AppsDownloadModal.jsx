import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import { AppStoreQrPanel } from './AppStoreQrModal'
import CloseButton from './CloseButton'
import { MacAppPanel } from './MacAppPanel'

// The apps of Tafac, in one modal (the sidebar's apps button, on a Mac's
// website): « Mac », the disk image for this Mac's chip (MacAppPanel), and
// « iPhone », the App Store's QR code (AppStoreQrPanel). `initialTab`: the
// one the button showed when clicked. `installers`, `initialPlatform`: the
// Mac's (src/macAppDownload.js).

const TABS = [
  { id: 'mac', label: 'Mac', icon: 'ph:laptop' },
  { id: 'iphone', label: 'iPhone', icon: 'ph:device-mobile' },
]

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
        className="glass-solid glass--quiet modal-surface relative flex outline-none w-[min(560px,100%)] max-h-[calc(var(--app-h)-40px)] flex-col overflow-y-auto overflow-x-hidden corners-[32px] border font-body text-[var(--color-text)] animate-modal-card-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tab === 'mac' ? 'apps-modal-title-mac' : 'apps-modal-title-iphone'}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 px-7 pt-6 pb-5 max-sm:px-5">
          <AppTabs value={tab} onChange={setTab} />
          <CloseButton label="Fermer" onClick={onClose} />
        </div>

        {/* The open tab's panel, fading in as it changes (.apps-tab-panel). */}
        <div
          key={tab}
          id={`apps-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`apps-tab-${tab}`}
          className={`apps-tab-panel flex flex-col ${tab === 'iphone' ? 'items-center px-7 pt-3 pb-9 text-center max-sm:px-5' : ''}`}
        >
          {tab === 'mac' ? (
            <MacAppPanel installers={installers} initialPlatform={initialPlatform} onDone={onClose} />
          ) : (
            <AppStoreQrPanel titleId="apps-modal-title-iphone" bodyId="apps-modal-body-iphone" />
          )}
        </div>
      </section>
    </div>,
    document.body,
  )
}

export default AppsDownloadModal
