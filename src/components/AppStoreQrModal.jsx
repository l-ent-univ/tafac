import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import appIcon from '../assets/ios-app-icon.webp'
import { APP_STORE_URL } from '../appStore'
import { APP_STORE_QR_ROWS } from '../appStoreQr'
import { r } from '../register.js'
import { APP_NAME } from '../seo'
import AppleLogo from './AppleLogo'
import CloseButton from './CloseButton'
import SmoothSurface from './SmoothSurface'
import { trackAppPromo } from '../analytics'

// « Tafac sur iPhone »: on a computer (or any device but a phone), the
// landing's second button and the sidebar's phone show the App Store's QR
// code, to scan with the iPhone's camera, and the store's page for the one
// who'd rather open it here. `surface`: where it was opened, for the
// statistics (trackAppPromo). Opens and closes as the app’s modals do (AppsDownloadModal).

const SIZE = APP_STORE_QR_ROWS.length
// The three corners' finder squares (7 modules), drawn as rounded squares
// instead of their modules.
const FINDERS = [[0, 0], [SIZE - 7, 0], [0, SIZE - 7]]
// The middle left blank for the app's icon: 9 modules square, within what
// error correction H restores.
const ICON_MODULES = 9
const ICON_START = (SIZE - ICON_MODULES) / 2

function inFinder(x, y) {
  return FINDERS.some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7)
}

function inIcon(x, y) {
  return x >= ICON_START && x < ICON_START + ICON_MODULES && y >= ICON_START && y < ICON_START + ICON_MODULES
}

// Every other dark module, a softly rounded square (round dots read less
// surely): one path, built once.
const DOTS = APP_STORE_QR_ROWS.flatMap((row, y) => [...row].flatMap((cell, x) => (
  cell === '1' && !inFinder(x, y) && !inIcon(x, y)
    ? [`M${x + 0.34} ${y + 0.04}h.32a.3 .3 0 0 1 .3 .3v.32a.3 .3 0 0 1 -.3 .3h-.32a.3 .3 0 0 1 -.3 -.3v-.32a.3 .3 0 0 1 .3 -.3z`]
    : []
))).join('')

// The code, dark on white in both themes (cameras read it best so), its
// finders as rounded squares and the app's icon in its middle.
export function AppStoreQr({ className = '' }) {
  // An image keeps its own size between its edges: placed and sized here.
  const iconStart = `${((ICON_START + 0.5) / SIZE) * 100}%`
  const iconSize = `${((ICON_MODULES - 1) / SIZE) * 100}%`
  return (
    <span className={`relative block aspect-square ${className}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block size-full" role="img" aria-label="QR code vers Tafac sur l’App Store">
        <path d={DOTS} fill="#14110f" />
        {FINDERS.map(([fx, fy]) => (
          <g key={`${fx}-${fy}`} fill="#14110f">
            <path
              fillRule="evenodd"
              d={`M${fx + 2} ${fy}h3a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-3a2 2 0 0 1 -2 -2v-3a2 2 0 0 1 2 -2z M${fx + 2.2} ${fy + 1}h2.6a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1 -1.2 1.2h-2.6a1.2 1.2 0 0 1 -1.2 -1.2v-2.6a1.2 1.2 0 0 1 1.2 -1.2z`}
            />
            <rect x={fx + 2} y={fy + 2} width="3" height="3" rx="0.9" />
          </g>
        ))}
      </svg>
      <img
        src={appIcon}
        alt=""
        draggable="false"
        className="absolute corners-[22%] object-cover shadow-[0_0_0_1px_rgb(0_0_0/0.08),0_1px_3px_rgb(0_0_0/0.12)]"
        style={{ left: iconStart, top: iconStart, width: iconSize, height: iconSize }}
      />
    </span>
  )
}

// The code, what to do with it and the store's page: the landing's modal
// below, and the iPhone tab of the apps' modal (AppsDownloadModal).
export function AppStoreQrPanel({ titleId, bodyId, surface }) {
  return (
    <>
      {/* The code on its white tile, in an engraved well. */}
      <span className="engraved block corners-[30px] p-2.5">
        <span className="block corners-[22px] bg-white p-4 shadow-[0_1px_2px_rgb(0_0_0/0.08),0_4px_14px_-4px_rgb(0_0_0/0.14)]">
          <AppStoreQr className="w-[200px]" />
        </span>
      </span>

      <h2 id={titleId} className="m-0 mt-7 font-display text-[26px] font-bold leading-[1.1] tracking-[-0.01em]">
        {APP_NAME} sur iPhone
      </h2>
      <p id={bodyId} className="m-0 mt-2 max-w-[30ch] text-balance text-[15px] leading-[1.4] text-text-secondary">
        {r('Scanne le code avec l’appareil photo de ton iPhone', 'Scannez le code avec l’appareil photo de votre iPhone')}
      </p>

      <a
        href={APP_STORE_URL}
        onClick={() => trackAppPromo(surface, 'download', 'iphone')}
        target="_blank"
        rel="noopener noreferrer"
        className="lent-button lent-button--black relative mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 font-body text-[16px] font-medium leading-[1.1] whitespace-nowrap no-underline"
      >
        <SmoothSurface />
        <AppleLogo className="-mt-[2px] size-[18px]" />
        Ouvrir l’App Store
      </a>
    </>
  )
}

function AppStoreQrModal({ open, onClose, surface }) {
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
        className="apps-modal glass-solid glass--quiet modal-surface relative flex outline-none w-[min(400px,100%)] max-h-[calc(var(--app-h)-40px)] flex-col items-center overflow-y-auto overflow-x-hidden corners-[32px] border px-8 pt-10 pb-8 text-center font-body text-[var(--color-text)] animate-modal-card-in max-sm:px-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-store-qr-title"
        aria-describedby="app-store-qr-body"
        onClick={(event) => event.stopPropagation()}
      >
        <CloseButton className="absolute top-4 right-4 z-10" label="Fermer" onClick={onClose} />

        <AppStoreQrPanel titleId="app-store-qr-title" bodyId="app-store-qr-body" surface={surface} />
      </section>
    </div>,
    document.body,
  )
}

export default AppStoreQrModal
