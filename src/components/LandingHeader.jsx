import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import { copy, copyText } from '../landingCopy'
import { scrollToSection } from '../landingMotion'
import { APP_STORE_URL } from '../appStore'
import { PRIVACY_POLICY_PATH } from '../privacyPolicy'
import AppleLogo from './AppleLogo'
import LogoBut1 from './LogoBut1'
import PapillonBadge from './PapillonBadge'
import SmoothSurface from './SmoothSurface'
import { trackAppPromo } from '../analytics'

const repoUrl = universityConfig.branding.about?.repoUrl
const LINK_CLASSES = 'inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 border-0 bg-transparent text-[15px] font-semibold text-text no-underline transition-[background-color,box-shadow] duration-150 hover:bg-card hover:shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-text)_9%,transparent),0_1px_2px_rgb(0_0_0/0.06)] dark:hover:bg-white/8 dark:hover:shadow-[0_0_0_1px_rgb(255_255_255/0.06)]'
const MENU_LINK_CLASSES = 'flex min-h-12 items-center gap-2 corners-[16px] px-4 text-[17px] font-semibold text-text no-underline transition-colors hover:bg-bg-subtle dark:hover:bg-white/10'
// The page shown, among the links: as a link is when hovered.
const CURRENT_LINK_CLASSES = 'bg-card shadow-[0_0_0_1px_color-mix(in_srgb,var(--color-text)_9%,transparent),0_1px_2px_rgb(0_0_0/0.06)] dark:bg-white/8 dark:shadow-[0_0_0_1px_rgb(255_255_255/0.06)]'
const CURRENT_MENU_LINK_CLASSES = 'bg-bg-subtle dark:bg-white/10'

// The links, in the bar on wide screens and in the menu otherwise: the
// landing's sections (`id`), and the privacy policy, a page of its own
// (`page`, src/privacyPolicy.js).
const LINKS = [
  { id: 'fonctionnalites', label: copyText(copy.header.features) },
  { page: 'privacy', href: PRIVACY_POLICY_PATH, label: copyText(copy.header.privacy) },
  { id: 'faq', label: copyText(copy.header.faq) },
]

// On the body (see below); in place when there's no document, for the
// landing page's build-time render (src/landingPrerender.jsx).
function portalToBody(element) {
  return typeof document === 'undefined' ? element : createPortal(element, document.body)
}

// Whether the page has been scrolled down. Two thresholds, so a phone's
// bounce at the top doesn't flip it back and forth.
function useIsScrolled() {
  const [isScrolled, setScrolled] = useState(false)

  useEffect(() => {
    const update = () => setScrolled((current) => (current ? window.scrollY > 4 : window.scrollY > 24))
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return isScrolled
}

// The landing page's top bar: the logo (in beta, part of Papillon), links
// to what's below and to the privacy policy, the code, and a way to sign
// in. Below 1024 px, the links move to a menu behind a burger button.
// `page`: the page it tops, 'landing' or 'privacy' (the policy's own,
// src/components/PrivacyPolicyPage.jsx). Off the landing, its sections are
// links back to it (/#faq: LandingPage scrolls there), and the page shown
// is marked as the current one.
// Floating: fixed at the top of the window, on the body (the sections below
// would cover it). At first as wide as the page and as if part of it; once
// the page scrolls (or the menu opens), it narrows into a frosted pill, the
// Papillon line folded away (.landing-header in overrides.css). In its
// place on the page, a spacer as tall as it.
function LandingHeader({ onLogin, page = 'landing' }) {
  const headerRef = useRef(null)
  const barRef = useRef(null)
  const foldRef = useRef(null)
  const [barHeight, setBarHeight] = useState(0)
  const [isMenuOpen, setMenuOpen] = useState(false)
  const isScrolled = useIsScrolled()
  const isFloating = isScrolled || isMenuOpen

  // The spacer keeps the bar's height at the top, not the pill's (without
  // the Papillon line): measured only while the bar is unfolded and still,
  // never mid-fold, so the page doesn't move as it folds and unfolds.
  useEffect(() => {
    const bar = barRef.current
    const fold = foldRef.current
    if (!bar || !fold) return undefined
    const measure = () => {
      if (headerRef.current?.hasAttribute('data-floating') || fold.getAnimations().length > 0) return
      setBarHeight(bar.offsetHeight)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    fold.addEventListener('transitionend', measure)
    return () => {
      observer.disconnect()
      fold.removeEventListener('transitionend', measure)
    }
  }, [])

  // The menu closes on Escape, on a tap outside the header, and once the
  // window is wide enough for the links in the bar.
  useEffect(() => {
    if (!isMenuOpen) return undefined
    const close = () => setMenuOpen(false)
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') close()
    }
    const handlePointerDown = (event) => {
      if (!headerRef.current?.contains(event.target)) close()
    }
    const wideQuery = window.matchMedia('(min-width: 1024px)')
    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown)
    wideQuery.addEventListener('change', close)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown)
      wideQuery.removeEventListener('change', close)
    }
  }, [isMenuOpen])

  const onLanding = page === 'landing'
  const goToSection = (event, id) => {
    setMenuOpen(false)
    // Off the landing, the link loads it at that section.
    if (onLanding) scrollToSection(event, id)
  }
  // One link's address, what a press does, and whether it is the page shown.
  const linkProps = (link, classes, currentClasses) => {
    const current = Boolean(link.page) && link.page === page
    return {
      href: link.page ? link.href : `${onLanding ? '' : '/'}#${link.id}`,
      className: current ? `${classes} ${currentClasses}` : classes,
      'aria-current': current ? 'page' : undefined,
      onClick: link.page ? () => setMenuOpen(false) : (event) => goToSection(event, link.id),
    }
  }

  return (
    <>
      <div aria-hidden="true" className="mb-2 h-[74px] max-md:h-[64px]" style={{ height: barHeight || undefined }} />
      {portalToBody(
        <header
          ref={headerRef}
          data-floating={isFloating || undefined}
          className="landing-header pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center px-2 pt-3 max-md:px-1.5 max-md:pt-2"
        >
          <div ref={barRef} className="landing-header-bar pointer-events-auto relative flex items-center justify-between gap-4 rounded-full border px-4 py-2 max-md:gap-2 max-md:pl-3 max-md:pr-2">
            {/* The logo, « Bêta » quiet beside it (a word at its top, not a
                pill), and under them, smaller and greyed until hovered, the
                family it belongs to (branding.papillon; its logo white in dark
                mode): one thing to read first. */}
            <div className="flex min-w-0 flex-1 flex-col items-start">
              <div className="flex items-start gap-1.5">
                {onLanding ? (
                  <LogoBut1 className="h-9 max-md:h-8" wordmarkClassName="landing-header-wordmark" />
                ) : (
                  // Off the landing, the logo leads back to it.
                  <a href="/" aria-label="Accueil de Tafac" className="inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
                    <LogoBut1 className="h-9 max-md:h-8" wordmarkClassName="landing-header-wordmark" />
                  </a>
                )}
                <span className="font-body text-[11px] font-semibold uppercase leading-none tracking-[0.08em] text-text-muted">Bêta</span>
              </div>
              <div ref={foldRef} className="landing-header-papillon-fold">
                <div className="min-h-0 overflow-hidden">
                  <PapillonBadge
                    className="landing-header-papillon group mt-1 text-text-muted hover:text-text"
                    logoClassName="landing-header-papillon-logo h-3! opacity-60 transition-opacity group-hover:opacity-100 dark:[filter:brightness(0)_invert(1)]"
                  />
                </div>
              </div>
            </div>
            <nav aria-label="Liens" className="landing-header-nav flex items-center gap-1 rounded-full border p-1 max-4xl:hidden">
              {LINKS.map((link) => (
                <a key={link.label} {...linkProps(link, LINK_CLASSES, CURRENT_LINK_CLASSES)}>
                  {link.label}
                </a>
              ))}
              {repoUrl ? (
                <a href={repoUrl} target="_blank" rel="noopener noreferrer" className={LINK_CLASSES}>
                  <Icon icon="ph:github-logo" className="size-4" aria-hidden="true" />
                  {copyText(copy.header.code)}
                </a>
              ) : null}
            </nav>
            <div className="flex flex-1 items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onLogin}
                className="not-iphone lent-button min-h-10 whitespace-nowrap rounded-full px-5 text-[15px] font-medium cursor-pointer max-md:px-4"
              >
                <SmoothSurface />
                {copyText(copy.header.login)}
              </button>
              {/* On an iPhone, the App Store's app instead (src/appStore.js). */}
              <a
                href={APP_STORE_URL}
                onClick={() => trackAppPromo('landing_header', 'download', 'iphone')}
                className="iphone-only lent-button lent-button--black inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[15px] font-medium no-underline"
              >
                <SmoothSurface />
                <AppleLogo className="-mt-[2px] size-[17px]" />
                {copyText(copy.header.download)}
              </a>
              <button
                type="button"
                aria-label={isMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
                aria-expanded={isMenuOpen}
                aria-controls="landing-menu"
                onClick={() => setMenuOpen((current) => !current)}
                className="landing-header-burger hidden size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-text transition-colors hover:bg-white/60 dark:hover:bg-white/10 max-4xl:inline-flex"
              >
                <Icon icon={isMenuOpen ? 'ph:x' : 'ph:list'} className="size-6" aria-hidden="true" />
              </button>
            </div>

            {/* The menu, under the pill: the links, then the code. */}
            <nav
              id="landing-menu"
              aria-label="Menu"
              data-open={isMenuOpen || undefined}
              inert={!isMenuOpen}
              className="landing-header-menu absolute inset-x-0 top-full mt-2 flex flex-col gap-1 corners-[28px] border p-2 4xl:hidden"
            >
              {LINKS.map((link) => (
                <a key={link.label} {...linkProps(link, MENU_LINK_CLASSES, CURRENT_MENU_LINK_CLASSES)}>
                  {link.label}
                </a>
              ))}
              {repoUrl ? (
                <a href={repoUrl} target="_blank" rel="noopener noreferrer" className={MENU_LINK_CLASSES} onClick={() => setMenuOpen(false)}>
                  <Icon icon="ph:github-logo" className="size-5" aria-hidden="true" />
                  {copyText(copy.header.code)}
                </a>
              ) : null}
            </nav>
          </div>
        </header>,
      )}
    </>
  )
}

export default LandingHeader
