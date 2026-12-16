import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import tafacMark from '../assets/tafac-mark.png'
import UniversityLockup from './UniversityLockup'
import ChangelogPill from './ChangelogPill'
import SidebarGradePocket from './SidebarGradePocket'
import { track } from '../analytics'
import { useChangelog } from '../changelogStore'
import UpdateNotice from './UpdateNotice'
import DesktopUpdateRow, { CompactDesktopUpdateButton } from './DesktopUpdateRow'
import SidebarNextClass from './SidebarNextClass'
import { SIDEBAR_NEXT_CLASS_ENABLED, useSidebarNextClassShown } from '../sidebarNextClassPref'
import Tooltip from './Tooltip'
import { MAC_PLATFORMS, macDownloadUrl, resolveMacDownloads, shouldOfferMacApp } from '../macAppDownload'
import { isNativeApp } from '../desktopApp'
import AppStoreQrModal from './AppStoreQrModal'
import AppsDownloadModal from './AppsDownloadModal'
import { trackAppPromo } from '../analytics'
import { useWindowsAppDownload } from '../useWindowsAppDownload'
import { buildNavItems, openNavItemLink } from '../navItems'
import {
  COMPACT_SIDEBAR_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  applySidebarWidth,
  clampSidebarWidth,
  getStoredSidebarWidth,
  persistSidebarWidth,
} from '../sidebarWidth'

// « Favoris » (the student's starred apps, portalled in by
// AvailableApplications, three at most): kept while students' feedback
// decides; false hides it.
const SHOW_SIDEBAR_FAVORITES = true

// The sidebar floats 12px (left-3) from the window edge.
const SIDEBAR_LEFT_PX = 12
const SIDEBAR_KEYBOARD_STEP_PX = 16
// How long folding or unfolding eases (the transition in overrides.css).
const SIDEBAR_SWITCH_MS = 340
// Hover held this long on the folded sidebar before it unfolds over the
// page (a pointer passing by leaves it folded).
const SIDEBAR_PEEK_DELAY_MS = 120
// And left this long before it folds back (a pointer grazing its edge).
const SIDEBAR_PEEK_CLOSE_DELAY_MS = 80

// Dragged left of this, halfway between the compact strip and the narrowest
// sidebar, the sidebar folds into its compact state; dragged back right of
// it, it unfolds at the pointer.
const COMPACT_SNAP_WIDTH = Math.round((COMPACT_SIDEBAR_WIDTH + MIN_SIDEBAR_WIDTH) / 2)

// Thin strip on the sidebar's right edge, folded or not: drag to resize (or
// to fold and unfold), double-click to go back to the default width, or use
// the arrow keys. Width and state only reach storage on release. Halfway
// down the line, in its colour, a button folds or unfolds the sidebar.
// `onCompactChange(compact, { persist })`: live while dragging, stored on
// release.
//
// Folding or unfolding from anywhere but under the pointer (the button, the
// keys, the settings) eases: .sidebar-switching lets --sidebar-width
// transition, and with it the panel, the page's left padding and this line,
// while the new content fades in (.sidebar-swap, see overrides.css).
function SidebarResizeHandle({ compact, onCompactChange, unfoldsInPlaceRef = null }) {
  const [width, setWidth] = useState(getStoredSidebarWidth)
  const [isDragging, setIsDragging] = useState(false)
  const widthRef = useRef(width)
  const compactRef = useRef(compact)
  const appliedCompactRef = useRef(compact)
  const switchTimerRef = useRef(null)

  useLayoutEffect(() => {
    widthRef.current = width
    compactRef.current = compact
    const root = document.documentElement
    if (appliedCompactRef.current !== compact) {
      appliedCompactRef.current = compact
      // Unfolded while peeking (a link clicked in the peek): already at its
      // width, it stays there instead of easing out from the strip.
      const inPlace = !compact && unfoldsInPlaceRef?.current
      if (!inPlace && !root.classList.contains('sidebar-resizing') && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        root.classList.add('sidebar-switching')
        window.clearTimeout(switchTimerRef.current)
        switchTimerRef.current = window.setTimeout(() => root.classList.remove('sidebar-switching'), SIDEBAR_SWITCH_MS)
      }
    }
    applySidebarWidth(compact ? COMPACT_SIDEBAR_WIDTH : width)
    // The unfolded width, folded or not: the full sidebar's content keeps it
    // while the panel grows or shrinks, so it's uncovered, not reflowed.
    document.documentElement.style.setProperty('--sidebar-full-width', `${width}px`)
  }, [compact, width, unfoldsInPlaceRef])

  useEffect(() => () => {
    window.clearTimeout(switchTimerRef.current)
    document.documentElement.classList.remove('sidebar-switching')
  }, [])

  const commitWidth = useCallback((nextWidth) => {
    const clamped = clampSidebarWidth(nextWidth)
    setWidth(clamped)
    persistSidebarWidth(clamped)
  }, [])

  const setCompact = (nextCompact, options) => {
    compactRef.current = nextCompact
    onCompactChange(nextCompact, options)
  }

  const handlePointerDown = (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    setIsDragging(true)
    document.documentElement.classList.add('sidebar-resizing')
  }

  const handlePointerMove = (event) => {
    if (!isDragging) return
    const pointerWidth = event.clientX - SIDEBAR_LEFT_PX
    const nextCompact = pointerWidth < COMPACT_SNAP_WIDTH
    if (nextCompact !== compactRef.current) setCompact(nextCompact)
    if (!nextCompact) setWidth(clampSidebarWidth(pointerWidth))
  }

  const endDragging = (event) => {
    if (!isDragging) return
    event.currentTarget.releasePointerCapture?.(event.pointerId)
    setIsDragging(false)
    document.documentElement.classList.remove('sidebar-resizing')
    setCompact(compactRef.current, { persist: true })
    if (!compactRef.current) commitWidth(widthRef.current)
  }

  const handleKeyDown = (event) => {
    // Folded: right unfolds. Unfolded at the narrowest: left folds.
    if (compact) {
      if (event.key === 'ArrowRight' || event.key === 'End') {
        event.preventDefault()
        setCompact(false, { persist: true })
      }
      return
    }
    if (event.key === 'ArrowLeft' && width <= MIN_SIDEBAR_WIDTH) {
      event.preventDefault()
      setCompact(true, { persist: true })
      return
    }
    const steps = {
      ArrowLeft: width - SIDEBAR_KEYBOARD_STEP_PX,
      ArrowRight: width + SIDEBAR_KEYBOARD_STEP_PX,
      Home: MIN_SIDEBAR_WIDTH,
      End: MAX_SIDEBAR_WIDTH,
    }
    if (!(event.key in steps)) return
    event.preventDefault()
    commitWidth(steps[event.key])
  }

  const resetWidth = () => {
    if (compact) setCompact(false, { persist: true })
    commitWidth(DEFAULT_SIDEBAR_WIDTH)
  }

  return (
    <div
      className="sidebar-handle group hidden 4xl:block fixed top-6 bottom-6 z-30 w-3 -translate-x-1/2"
      style={{ left: `calc(${SIDEBAR_LEFT_PX}px + var(--sidebar-width, ${DEFAULT_SIDEBAR_WIDTH}px))` }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Largeur de la barre latérale"
        aria-valuemin={COMPACT_SIDEBAR_WIDTH}
        aria-valuemax={MAX_SIDEBAR_WIDTH}
        aria-valuenow={compact ? COMPACT_SIDEBAR_WIDTH : width}
        aria-valuetext={compact ? 'Repliée' : `${width} pixels`}
        tabIndex={0}
        title="Glisser pour redimensionner, double-clic pour rétablir"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDragging}
        onPointerCancel={endDragging}
        onDoubleClick={resetWidth}
        onKeyDown={handleKeyDown}
        className="flex h-full w-full justify-center cursor-col-resize touch-none outline-none"
      >
        <span
          aria-hidden="true"
          className={`sidebar-handle-tint sidebar-handle-line h-full w-[3px] rounded-full transition-opacity duration-150 ${isDragging ? 'is-dragging opacity-100' : 'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100'}`}
        />
      </div>
      <button
        type="button"
        onClick={() => setCompact(!compact, { persist: true })}
        aria-label={compact ? 'Déplier la barre latérale' : 'Replier la barre latérale'}
        title={compact ? 'Déplier la barre latérale' : 'Replier la barre latérale'}
        className={`sidebar-handle-tint sidebar-handle-button absolute left-1/2 top-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-0 p-0 text-bg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text ${isDragging ? 'opacity-0 pointer-events-none' : 'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100'}`}
      >
        <Icon icon={compact ? 'ph:caret-right' : 'ph:caret-left'} className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

// Compact sidebar: what an icon stands for, in a bubble to its right.
function CompactTooltip(props) {
  return <Tooltip side="right" {...props} />
}

// The apps, on the website (the apps themselves show nothing). Folded,
// under the account; unfolded, at the foot's end. On a Mac: one button for
// both, the Mac's download icon that now and then shrinks into a phone and
// back (.apps-button, overrides.css), opening the apps' modal on the one it
// shows (AppsDownloadModal). Elsewhere: the phone alone, the iPhone app's
// QR code (AppStoreQrModal). The sidebar is a wide screen's: a phone never
// shows it.
function AppsButton({ compact = false }) {
  const [offersMac] = useState(shouldOfferMacApp)
  const [offersIphone] = useState(() => !isNativeApp())
  const [download, setDownload] = useState(() => ({
    platform: null,
    installers: Object.fromEntries(MAC_PLATFORMS.map((platform) => [platform, macDownloadUrl(platform)])),
  }))
  const [openTab, setOpenTab] = useState(null)
  const buttonRef = useRef(null)
  const close = useCallback(() => setOpenTab(null), [])

  useEffect(() => {
    if (!offersMac) return undefined
    let cancelled = false
    void resolveMacDownloads().then((resolved) => {
      if (!cancelled) setDownload(resolved)
    })
    return () => { cancelled = true }
  }, [offersMac])

  if (!offersIphone) return null

  // The tab of the icon shown: the phone's stretch of the loop (.apps-button).
  const handleClick = () => {
    const phone = buttonRef.current?.querySelector('.apps-button-phone')
    const tab = !offersMac || (phone && Number(getComputedStyle(phone).opacity) > 0.5) ? 'iphone' : 'mac'
    trackAppPromo('sidebar', 'opened', tab)
    setOpenTab(tab)
  }

  const title = offersMac ? 'Apps Tafac' : 'Tafac sur iPhone'
  const detail = offersMac ? 'Mac et iPhone' : 'Télécharger l’app'

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`glass-solid group relative inline-flex shrink-0 items-center justify-center size-8 rounded-full p-0 text-text cursor-pointer ${offersMac ? 'apps-button' : ''}`}
        aria-label={offersMac ? 'Télécharger les apps Tafac, Mac et iPhone' : 'Tafac sur iPhone'}
        aria-haspopup="dialog"
        onClick={handleClick}
      >
        {offersMac ? (
          <span className="apps-button-icons relative block size-4" aria-hidden="true">
            <Icon icon="ph:download-simple" className="apps-button-download absolute inset-0 size-4" />
            <Icon icon="ph:device-mobile" className="apps-button-phone absolute inset-0 size-4" />
          </span>
        ) : (
          <Icon icon="ph:device-mobile" className="w-4 h-4" aria-hidden="true" />
        )}
        {compact ? (
          <CompactTooltip title={title} detail={detail} />
        ) : (
          // Held to the button's end: the sidebar's edge is close.
          <Tooltip title={title} detail={detail} side="top-end" />
        )}
      </button>
      {openTab === 'iphone' && !offersMac ? <AppStoreQrModal open onClose={close} surface="sidebar" /> : null}
      {openTab && offersMac ? (
        <AppsDownloadModal open onClose={close} initialTab={openTab} installers={download.installers} initialPlatform={download.platform} />
      ) : null}
    </>
  )
}

// Website on Windows only, once a release has a Windows build: the same
// round as the Mac's, straight to the installer (no processor to choose).
function WindowsAppDownloadButton({ compact = false }) {
  const url = useWindowsAppDownload()
  if (!url) return null
  return (
    <a
      href={url}
      className="glass-solid group relative inline-flex shrink-0 items-center justify-center size-8 rounded-full p-0 text-text cursor-pointer no-underline"
      aria-label="Télécharger Tafac pour Windows"
    >
      <Icon icon="ph:download-simple" className="w-4 h-4" aria-hidden="true" />
      {compact ? (
        <CompactTooltip title="Tafac pour Windows" detail="Télécharger l’app" />
      ) : (
        <Tooltip title="Télécharger Tafac pour Windows" side="top-end" />
      )}
    </a>
  )
}

// The compact sidebar's « Nouvelle version »: the rocket alone.
function CompactUpdateButton({ onUpdateClick }) {
  const [isApplying, setIsApplying] = useState(false)

  const handleClick = async () => {
    if (isApplying) return
    setIsApplying(true)
    try {
      await onUpdateClick?.()
    } catch (error) {
      console.error('Failed to apply update', error)
      setIsApplying(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isApplying}
      aria-label="Nouvelle version, mettre à jour"
      className="glass-solid group relative inline-flex items-center justify-center size-10 rounded-full border text-text cursor-pointer transition-[background-color] duration-150 hover:bg-brand-subtle disabled:opacity-50 disabled:cursor-wait"
    >
      <Icon icon="ph:rocket" className="size-4" aria-hidden="true" />
      <span className="changelog-new-dot absolute top-[6px] right-[6px] size-[7px] rounded-full" aria-hidden="true" />
      <CompactTooltip title={isApplying ? 'Mise à jour…' : 'Nouvelle version'} detail={isApplying ? null : 'Mettre à jour'} />
    </button>
  )
}

function Sidebar({
  authenticated,
  checking,
  userName,
  userSubtitle,
  profilePhotoSrc,
  onAccountClick,
  favoritesSlotRef = null,
  hasPendingUpdate = false,
  onUpdateClick,
  showChangelogPill = false,
  establishment = null,
  showUniversityLogo = true,
  logoSource = 'establishment',
  gradesSupported = true,
  demoAccount = false,
  // « Vie étudiante »: the student's formation has a BDE (App.jsx).
  studentLife = false,
  activePage = 'home',
  onNavigatePage,
  onOpenLatestGrade = null,
  // « Prochain cours » (SidebarNextClass): the student's group and the
  // day's opening in the Planning; null without a planning.
  nextClassSelection = null,
  sessionUser = null,
  onOpenPlanningDay = null,
  // Compact: the icons alone (App keeps it, the settings toggle it too).
  compact = false,
  // Folded for the page (a mail open beside the list), not by hand: hovering
  // unfolds it over the page, without moving it.
  canPeek = false,
  onCompactChange,
}) {
  // The unfolded sidebar over the folded one (.sidebar-peek): always there
  // while it can peek, so its transitions turn around mid-way.
  const [isPeekOpen, setIsPeekOpen] = useState(false)
  // « Prochain cours »: off from its menu or Réglages (sidebarNextClassPref).
  const nextClassShown = useSidebarNextClassShown()
  const peekTimerRef = useRef(null)
  if (!canPeek && isPeekOpen) setIsPeekOpen(false)
  useEffect(() => () => window.clearTimeout(peekTimerRef.current), [])
  // Open at the last commit: read by the handle's layout effect (a child's,
  // run before this one's) as the sidebar unfolds.
  const peekWasOpenRef = useRef(false)
  useLayoutEffect(() => {
    peekWasOpenRef.current = isPeekOpen
  })

  // Which way the pending timer goes (true: unfolding), so a pointer moving
  // over the folded sidebar doesn't restart it on every move.
  const peekPendingRef = useRef(null)
  const schedulePeek = (open, delay) => {
    window.clearTimeout(peekTimerRef.current)
    peekPendingRef.current = open
    peekTimerRef.current = window.setTimeout(() => {
      peekPendingRef.current = null
      setIsPeekOpen(open)
    }, delay)
  }
  const handlePeekEnter = (event) => {
    if (canPeek && event.pointerType === 'mouse') schedulePeek(true, isPeekOpen ? 0 : SIDEBAR_PEEK_DELAY_MS)
  }
  const handlePeekLeave = () => schedulePeek(false, SIDEBAR_PEEK_CLOSE_DELAY_MS)
  // On the folded sidebar: it unfolds from its navigation, not from its foot
  // (account, the Mac app's download). The unfolded panel lays its foot out
  // on one row: the button aimed at would move from under the pointer (the
  // account down by 42px, the download to the right, the account in its
  // place). There the folded buttons are used as they are.
  const handleFoldedPointer = (event) => {
    if (!canPeek || event.pointerType !== 'mouse' || isPeekOpen) return
    if (event.target.closest?.('[data-sidebar-foot]')) {
      if (peekPendingRef.current === true) {
        window.clearTimeout(peekTimerRef.current)
        peekPendingRef.current = null
      }
      return
    }
    if (peekPendingRef.current !== true) schedulePeek(true, SIDEBAR_PEEK_DELAY_MS)
  }

  const navItems = buildNavItems(establishment, { gradesSupported, demo: demoAccount, studentLife })
  const { unseenIds } = useChangelog()

  const handleNavigate = useCallback((item) => {
    if (typeof document === 'undefined') {
      return
    }

    if (item.disabled) {
      return
    }

    if (item.href) {
      openNavItemLink(item, 'sidebar')
      return
    }

    if (item.page) {
      // Anonymous analytics: the item's « Nouveau » marker was showing
      // (`launch`: its page, 'grades' or 'planning').
      if (item.announcedBy && unseenIds.includes(item.announcedBy)) track('launch_card', { action: 'tab_marker', launch: item.page })
      onNavigatePage?.(item.page, 'nav')
    }
  }, [onNavigatePage, unseenIds])

  // The logo: back to « Accueil » in place, no reload. ⌘-click, a middle
  // click or Shift still open "/" as a link does.
  const handleLogoClick = useCallback((event) => {
    if (!onNavigatePage || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onNavigatePage('home', 'logo')
  }, [onNavigatePage])

  const initials = (userName || '?').trim().charAt(0).toUpperCase()

  // Same handle folded or not: kept mounted across the switch, so a drag
  // carries on through it.
  // Hidden while the sidebar peeks: it sits under the unfolded panel.
  const resizeHandle = (
    <div hidden={isPeekOpen}>
      <SidebarResizeHandle compact={compact} onCompactChange={onCompactChange} unfoldsInPlaceRef={peekWasOpenRef} />
    </div>
  )

  // The unfolded sidebar's content: its own panel, or peeking over the
  // folded one.
  const fullContent = (
    <>
      {/* At the unfolded width even while the panel eases, so unfolding
          uncovers the content instead of reflowing it. */}
      <div className="flex flex-col gap-6 w-full min-w-[calc(var(--sidebar-full-width,280px)-40px)] sidebar-swap">
        <a
          href="/"
          onClick={handleLogoClick}
          className="inline-flex items-center no-underline"
          aria-label="Retour"
        >
          <UniversityLockup variant="sidebar" establishment={establishment} showLogo={showUniversityLogo} logoSource={logoSource} />
        </a>

        <nav className="flex flex-col w-full" aria-label="Sections">
          {navItems.map((item) => {
            // Every page item's id is its page's.
            const isActive = activePage === item.id
            const isNew = Boolean(item.announcedBy) && unseenIds.includes(item.announcedBy)
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item)}
                aria-disabled={item.disabled ? 'true' : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative inline-flex items-center gap-2 w-full h-10 px-3 rounded-full border text-left text-text text-base font-body font-medium leading-6 whitespace-nowrap transition-[background-color,box-shadow,border-color] duration-150 ease-in-out ${
                  isActive
                    ? 'glass-solid'
                    : item.disabled
                      ? 'bg-transparent border-transparent cursor-not-allowed opacity-55 grayscale'
                      : 'bg-transparent border-transparent hover:bg-brand-subtle'
                }`}
              >
                {/* Selected: the icon filled (its -fill twin, navItems'
                    iconActive) and the label semibold. */}
                <Icon
                  icon={isActive ? item.iconActive ?? item.icon : item.icon}
                  className="w-[17px] h-[17px] shrink-0"
                  aria-hidden="true"
                />
                {/* Cut short with an ellipsis when it can't fit (a larger
                    text size, a narrow sidebar), whole in its tooltip (a
                    disabled one has its own). */}
                {/* Its weight eases from medium to semibold: Collab Sans has
                    no variable axis, so the two weights are stacked in one
                    cell (sized to the wider, semibold: selecting one doesn't
                    shift it) and cross-fade. Read once (the medium is
                    hidden from screen readers). */}
                <span className="grid min-w-0" title={item.disabled ? undefined : item.label}>
                  <span className={`col-start-1 row-start-1 min-w-0 truncate font-medium transition-opacity duration-200 ease-out motion-reduce:transition-none ${isActive ? 'opacity-0' : 'opacity-100'}`} aria-hidden="true">{item.label}</span>
                  <span className={`col-start-1 row-start-1 min-w-0 truncate font-semibold transition-opacity duration-200 ease-out motion-reduce:transition-none ${isActive ? 'opacity-100' : 'opacity-0'}`}>{item.label}</span>
                </span>
                {/* Just launched (its « Nouveautés » entry unseen): gone once
                    the page is visited or its dashboard card closed. */}
                {isNew ? (
                  <>
                    <span className="nav-new-badge ml-auto inline-flex h-5 shrink-0 items-center gap-[5px] rounded-full px-2 font-body text-[11px] font-semibold leading-none" aria-hidden="true">
                      <span className="changelog-new-dot nav-new-pulse h-[6px] w-[6px] rounded-full" />
                      Nouveau
                    </span>
                    <span className="sr-only">, nouveau</span>
                  </>
                ) : null}
                {/* No in-app page yet: this one opens the service's own site. */}
                {item.href && !item.disabled ? (
                  <Icon
                    icon="ph:arrow-up-right"
                    className="ml-auto mr-[-2px] w-3 h-3 shrink-0 text-text-muted"
                    aria-label="Ouvre un autre site"
                  />
                ) : null}
                {item.disabled ? (
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-1/2 top-full z-30 mt-2 flex flex-col gap-[2px] w-max max-w-[260px] -translate-x-1/2 -translate-y-1 scale-95 whitespace-normal text-center corners-[14px] tooltip-bubble bg-black px-3 py-[6px] text-[12px] font-medium leading-tight text-white opacity-0 transition-[opacity,transform] duration-180 ease-out invisible group-hover:visible group-hover:translate-y-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:visible group-focus-visible:translate-y-0 group-focus-visible:scale-100 group-focus-visible:opacity-100 dark:bg-white dark:text-black"
                  >
                    <span className="block font-semibold">{item.disabledTitle}</span>
                    {item.disabledDetail ? (
                      <span className="block text-[11px] text-white/70 dark:text-black/60">{item.disabledDetail}</span>
                    ) : null}
                  </span>
                ) : null}
              </button>
            )
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-3 w-full min-w-[calc(var(--sidebar-full-width,280px)-40px)] sidebar-swap">
        {/* With « Mes notes »: the latest grade, opening there on it. */}
        {onOpenLatestGrade ? (
          <div className="flex w-full empty:hidden">
            <SidebarGradePocket onOpen={onOpenLatestGrade} />
          </div>
        ) : null}
        {/* No slot, no portal: the favourites aren't rendered at all. */}
        {SHOW_SIDEBAR_FAVORITES ? <div ref={favoritesSlotRef} className="sidebar-favorites-slot empty:hidden w-full" /> : null}
        {/* In their place, the next class (not on « Accueil », which has
            its own card; only with room for it). */}
        {SIDEBAR_NEXT_CLASS_ENABLED && authenticated && nextClassSelection && activePage !== 'home' && nextClassShown ? (
          <SidebarNextClass selection={nextClassSelection} sessionUser={sessionUser} onOpenPlanningDay={onOpenPlanningDay} />
        ) : null}
        {hasPendingUpdate ? <UpdateNotice onUpdateClick={onUpdateClick} /> : null}
        {showChangelogPill ? <ChangelogPill className="flex" /> : null}
        {/* Desktop app: an update is ready (nothing elsewhere). */}
        <DesktopUpdateRow />
        {authenticated ? (
          <div aria-hidden="true" className="h-px w-full bg-border/70" />
        ) : null}
        {authenticated ? (
          <div className="flex items-center justify-between w-full h-10 gap-1">
          {/* Its hover a rounded fill, as the nav items', reaching 4px past
              the photo (the negative margin keeps the photo in place). */}
          <button
            type="button"
            onClick={onAccountClick}
            disabled={checking}
            className="flex items-center gap-2 min-w-0 flex-1 -m-1 p-1 pr-3 rounded-full bg-transparent border-0 text-left cursor-pointer transition-colors duration-150 ease-in-out hover:bg-brand-subtle disabled:opacity-40 disabled:cursor-wait disabled:hover:bg-transparent"
            aria-label="Mon compte"
          >
            <span className="glass-solid inline-flex shrink-0 size-9 rounded-full overflow-hidden items-center justify-center">
              {profilePhotoSrc ? (
                <img
                  src={profilePhotoSrc}
                  alt=""
                  className="block w-full h-full object-cover"
                />
              ) : (
                <span className="text-sm font-semibold text-text-muted font-body">
                  {initials}
                </span>
              )}
            </span>
            <span className="flex flex-col min-w-0 gap-0">
              <span className="block text-base leading-[1.15] text-text font-body tracking-[-0.01em] truncate">
                {userName || 'Mon compte'}
              </span>
              {userSubtitle ? (
                <span className="block text-[13px] leading-[1.15] text-text-muted font-body font-medium truncate">
                  {userSubtitle}
                </span>
              ) : null}
            </span>
          </button>
            {/* Réglages, as the account button opens them. */}
            <button
              type="button"
              onClick={onAccountClick}
              disabled={checking}
              className="group relative inline-flex shrink-0 items-center justify-center size-8 rounded-full bg-transparent border-0 text-text-muted cursor-pointer disabled:opacity-40 disabled:cursor-wait"
              aria-label="Réglages"
            >
              <Icon icon="ph:gear-six" className="w-4 h-4 transition-opacity duration-120 ease-in-out group-hover:opacity-70" aria-hidden="true" />
              <Tooltip title="Réglages" side="top" />
            </button>
            <AppsButton />
            <WindowsAppDownloadButton />
          </div>
        ) : null}
      </div>
    </>
  )

  if (compact) {
    return (
      <>
        <aside
          className="sidebar-panel sidebar-panel--compact hidden 4xl:flex flex-col items-start justify-between px-4 py-5 w-[var(--sidebar-width,72px)] fixed top-3 left-3 bottom-3 z-30 card-corners border overflow-visible"
          aria-label="Navigation principale"
          data-tauri-drag-region=""
          onPointerEnter={handleFoldedPointer}
          onPointerMove={handleFoldedPointer}
          onPointerLeave={handlePeekLeave}
        >
          {/* A 40px column at a fixed left: the icons stay put while the
              width eases. */}
          <div className="flex flex-col items-center gap-6 w-10 sidebar-swap">
            <a href="/" onClick={handleLogoClick} className="inline-flex items-center justify-center h-10 no-underline" aria-label={`Retour, ${universityConfig.branding.appName}`}>
              <img src={tafacMark} alt="" className="block h-10 w-auto" />
            </a>
  
            <nav className="flex flex-col items-center gap-1 w-full" aria-label="Sections">
              {navItems.map((item) => {
                const isActive = activePage === item.id
                const isNew = Boolean(item.announcedBy) && unseenIds.includes(item.announcedBy)
                const label = [
                  item.label,
                  item.disabled ? item.disabledTitle : null,
                  isNew ? 'nouveau' : null,
                  item.href && !item.disabled ? 'ouvre un autre site' : null,
                ].filter(Boolean).join(', ')
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item)}
                    aria-label={label}
                    aria-disabled={item.disabled ? 'true' : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group relative inline-flex items-center justify-center size-10 shrink-0 rounded-full border text-text transition-[background-color,box-shadow,border-color] duration-150 ease-in-out ${
                      isActive
                        ? 'glass-solid'
                        : item.disabled
                          ? 'bg-transparent border-transparent cursor-not-allowed'
                          : 'bg-transparent border-transparent hover:bg-brand-subtle'
                    }`}
                  >
                    <Icon
                      icon={isActive ? item.iconActive ?? item.icon : item.icon}
                      className={`w-[18px] h-[18px] shrink-0 ${item.disabled ? 'opacity-55 grayscale' : ''}`}
                      aria-hidden="true"
                    />
                    {isNew ? (
                      <span className="changelog-new-dot nav-new-pulse absolute top-[7px] right-[7px] h-[7px] w-[7px] rounded-full" aria-hidden="true" />
                    ) : null}
                    <CompactTooltip
                      title={item.disabled ? item.disabledTitle : item.label}
                      detail={item.disabled ? item.disabledDetail : isNew ? 'Nouveau' : null}
                    />
                  </button>
                )
              })}
            </nav>
          </div>
  
          <div className="flex flex-col items-center gap-3 w-10 sidebar-swap" data-sidebar-foot="">
            {hasPendingUpdate ? <CompactUpdateButton onUpdateClick={onUpdateClick} /> : null}
            <CompactDesktopUpdateButton />
            {authenticated ? (
              <>
                <div aria-hidden="true" className="h-px w-full bg-border/70" />
                <button
                  type="button"
                  onClick={onAccountClick}
                  disabled={checking}
                  className="glass-solid group relative inline-flex shrink-0 size-9 rounded-full p-0 items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-wait"
                  aria-label={userName ? `Mon compte, ${userName}` : 'Mon compte'}
                >
                  <span className="inline-flex size-full rounded-full overflow-hidden items-center justify-center">
                    {profilePhotoSrc ? (
                      <img src={profilePhotoSrc} alt="" className="block w-full h-full object-cover" />
                    ) : (
                      <span className="text-sm font-semibold text-text-muted font-body">{initials}</span>
                    )}
                  </span>
                  <CompactTooltip title={userName || 'Mon compte'} detail={userSubtitle} />
                </button>
                <AppsButton compact />
                <WindowsAppDownloadButton compact />
              </>
            ) : null}
          </div>
        </aside>
        {canPeek ? (
          <aside
            className={`sidebar-panel sidebar-peek hidden 4xl:flex flex-col justify-between p-5 fixed top-3 left-3 bottom-3 z-40 card-corners border overflow-y-auto overflow-x-hidden ${isPeekOpen ? 'is-open' : ''}`}
            aria-label="Navigation principale"
            data-tauri-drag-region=""
            inert={!isPeekOpen}
            onPointerEnter={handlePeekEnter}
            onPointerLeave={handlePeekLeave}
          >
            {fullContent}
          </aside>
        ) : null}
        {resizeHandle}
      </>
    )
  }

  return (
    <>
      <aside
        className="sidebar-panel hidden 4xl:flex flex-col justify-between p-5 w-[var(--sidebar-width,280px)] fixed top-3 left-3 bottom-3 z-30 card-corners border overflow-y-auto overflow-x-hidden"
        aria-label="Navigation principale"
        data-tauri-drag-region=""
      >
        {fullContent}
      </aside>
      {null}
      {resizeHandle}
    </>
  )
}

export default Sidebar
