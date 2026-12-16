import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import appsIcon from '../assets/home-icons/apps.png'
import calendarIcon from '../assets/home-icons/calendar.png'
import gradesIcon from '../assets/home-icons/grades.png'
import homeworkIcon from '../assets/home-icons/homework.png'
import mailIcon from '../assets/home-icons/mail.png'
import menuIcon from '../assets/home-icons/menu.png'
import papillonMark from '../assets/landing/papillon-mark.svg'
import { useAnalyticsShown } from '../analytics'
import { getPapillonUrl, readPapillonDebugOverride } from '../papillon'
import { CARD_CLASSES, MUTED_FILL_CLASSES, PRESSABLE_ROW_CLASSES } from '../settingsStyles'
import useRepoContributors, { readRepoSlug } from '../useRepoContributors'
import BetaTag from './BetaTag'
import betaTagSound from '../assets/sounds/beta-tag.mp3'
import PrivacyModal from './PrivacyModal'
import SettingsGroup, { RowText } from './SettingsGroup'
import CloseButton from './CloseButton'
import { r } from '../register.js'
import { useDesktopUpdate } from '../desktopUpdate'
import { isIosApp } from '../desktopApp'
import { iosAboutDisclaimer } from '../iosSignInNote'

/* global __BUILD_HASH__, __APP_VERSION__ */

const about = universityConfig.branding.about ?? {}
// The iOS app keeps the identifiers in the Keychain: the disclaimer says so
// there, in place of « jamais stockés » (src/iosSignInNote.js).
const IS_IOS_APP = isIosApp()
const disclaimer = IS_IOS_APP ? iosAboutDisclaimer(about.disclaimer) : about.disclaimer
const papillonUrl = getPapillonUrl(universityConfig.branding, readPapillonDebugOverride())

// The Bêta tag's voice line (À propos): one player, made on the first click.
let betaTagAudio = null
function playBetaTagSound() {
  betaTagAudio ??= new Audio(betaTagSound)
  betaTagAudio.currentTime = 0
  betaTagAudio.play().catch(() => {})
}

const BUILD_LABEL = import.meta.env.DEV ? 'dev' : `build ${typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev'}`
// The release's version the page was built for (vite.config.js), null in a
// local build.
const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : null

// The corner's tag: the version, then the build. The desktop app says its
// own version; the iOS app shows the version alone, as the App Store does.
function buildTag(desktopVersion) {
  const version = desktopVersion ?? APP_VERSION
  if (!version) return BUILD_LABEL
  return IS_IOS_APP ? version : `${version} · ${BUILD_LABEL}`
}

// The row of icons above the name, as « Accueil »'s greeting shows it: each
// tilted its own way, coming into focus one after the other.
const HERO_ICONS = [
  { src: appsIcon, rotate: -9 },
  { src: calendarIcon, rotate: 7 },
  { src: gradesIcon, rotate: -4 },
  { src: homeworkIcon, rotate: 10 },
  { src: mailIcon, rotate: -7 },
  { src: menuIcon, rotate: 6 },
]

const ARROW = <Icon icon="ph:arrow-up-right" className="h-4 w-4 shrink-0 text-text-50" aria-hidden="true" />

// The top: « Accueil »'s tinted band, its icons, the name with « Bêta »
// (not in the iOS app), the one-line intro, and the build in the corner.
function AboutHero() {
  const { appName } = universityConfig.branding
  // Desktop app: its own version (src/desktopUpdate.js).
  const desktopVersion = useDesktopUpdate()?.current
  return (
    <div className="relative flex flex-col gap-[10px] overflow-hidden modal-inner-corners engraved px-[18px] pb-[18px] pt-[16px]">
      {/* The icons, the build at the row's end: under them when the row
          is too narrow for both, never over them. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {HERO_ICONS.map(({ src, rotate }, index) => (
            <span key={src} className="home-icon-deal relative shrink-0" style={{ '--i': index, '--r': `${rotate}deg`, transform: 'rotate(var(--r))' }}>
              <img src={src} alt="" width="30" height="30" draggable="false" className="block size-[30px] select-none" />
            </span>
          ))}
        </div>
        <span className="glass-solid shrink-0 rounded-full px-[8px] py-[3px] font-mono text-[11px] leading-[1.3] text-text-50">
          {buildTag(desktopVersion)}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <h4 className="m-0 font-body text-[24px] font-bold leading-[1.1] tracking-[-0.02em]">{appName}</h4>
        {/* A click on « Bêta » plays a voice line, from its start each time.
            None in the iOS app (an App Store app isn't a beta). */}
        {IS_IOS_APP ? null : (
          <button
            type="button"
            onClick={playBetaTagSound}
            aria-label="Bêta, écouter"
            className="inline-flex cursor-pointer rounded-full border-0 bg-transparent p-0 transition-transform duration-100 ease-out active:scale-[0.92] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
          >
            <BetaTag />
          </button>
        )}
      </div>
      {about.intro ? (
        <p className="m-0 max-w-[46ch] font-body text-[15px] font-medium leading-[1.4] text-text-secondary">
          {appName} {about.intro}
        </p>
      ) : null}
    </div>
  )
}

// A row that opens a link, its arrow on the right.
function LinkRow({ href, icon, media = null, label, description, external = true }) {
  return (
    <a
      href={href}
      className={`${PRESSABLE_ROW_CLASSES} no-underline`}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : null)}
    >
      <RowText icon={icon} media={media} label={label} description={description} />
      {ARROW}
    </a>
  )
}

// « Tes données »: the disclaimer (who we are, what happens to the
// identifiers) and the anonymous audience, which opens Confidentialité.
function AboutData({ onPrivacyClick }) {
  const isAnalyticsAvailable = useAnalyticsShown()
  const [isPrivacyOpen, setPrivacyOpen] = useState(false)
  if (!disclaimer && !isAnalyticsAvailable) return null
  return (
    <SettingsGroup title={r('Tes données', 'Vos données')}>
      {disclaimer ? (
        <div className="flex gap-[10px] px-4 py-[13px]">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${MUTED_FILL_CLASSES}`} aria-hidden="true">
            <Icon icon="ph:shield-check" className="h-[17px] w-[17px] text-[var(--color-text)]" />
          </span>
          <div className="flex flex-col gap-[6px] self-center">
            <p className="m-0 font-body text-[14px] font-medium leading-[1.45] text-text-secondary">{disclaimer}</p>
            {/* The university's names and logos the app shows are theirs. */}
            <p className="m-0 font-body text-[13px] font-medium leading-[1.4] text-text-50">Les noms et logos des universités et de leurs services appartiennent à leurs propriétaires</p>
          </div>
        </div>
      ) : null}
      {isAnalyticsAvailable ? (
        <button
          type="button"
          className={PRESSABLE_ROW_CLASSES}
          onClick={() => (typeof onPrivacyClick === 'function' ? onPrivacyClick() : setPrivacyOpen(true))}
        >
          <RowText icon="ph:chart-line" label="Statistiques anonymes" description="Sans cookie, dans l’UE, sans note ni mail" />
          <Icon icon="ph:caret-right" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
        </button>
      ) : null}
      <PrivacyModal open={isPrivacyOpen} onClose={() => setPrivacyOpen(false)} />
    </SettingsGroup>
  )
}

function Avatar({ login, size }) {
  return (
    <img
      src={`https://github.com/${login}.png?size=${size * 2}`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className={`shrink-0 rounded-full object-cover ${MUTED_FILL_CLASSES}`}
      style={{ width: size, height: size }}
    />
  )
}

// A team member's accent (TAFAC_TEAM's `accent`): their role tag's colour.
const TEAM_ACCENTS = {
  blue: '#2f7cf6',
  red: '#ef4444',
}

// A member of « Équipe » (TAFAC_TEAM): a plain card with the avatar, the
// name, the GitHub login and the role as a tag in their accent. Opens their
// GitHub.
function TeamCard({ member }) {
  const accent = TEAM_ACCENTS[member.accent] ?? null
  return (
    <a
      href={`https://github.com/${member.login}`}
      target="_blank"
      rel="noopener noreferrer"
      style={accent ? { '--accent': accent } : undefined}
      className={`${CARD_CLASSES} group relative flex flex-col items-start gap-[10px] p-[14px] no-underline text-[var(--color-text)] transition-[box-shadow,transform] duration-150 hover:shadow-[0_3px_10px_rgba(0,0,0,0.08)] active:scale-[0.98] motion-reduce:transition-none`}
    >
      <Avatar login={member.login} size={40} />
      <span className="flex min-w-0 max-w-full flex-col gap-[3px]">
        <span className="truncate font-body text-[16px] font-semibold leading-[1.2] tracking-[-0.3px]">{member.name}</span>
        <span className="truncate font-body text-[13px] font-medium leading-[1.2] text-text-60">@{member.login}</span>
      </span>
      {member.role ? (
        <span className={`inline-flex max-w-full items-center gap-[5px] rounded-full py-[4px] pl-[7px] pr-[9px] font-body text-[12px] font-semibold leading-[1.2] ${accent
          ? 'bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] text-[color-mix(in_srgb,var(--accent)_75%,black)] dark:bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] dark:text-[color-mix(in_srgb,var(--accent)_55%,white)]'
          : `${MUTED_FILL_CLASSES} text-[var(--color-text)]`}`}
        >
          {member.roleIcon ? <Icon icon={member.roleIcon} className="size-[13px] shrink-0" aria-hidden="true" /> : null}
          <span className="truncate">{member.role}</span>
        </span>
      ) : null}
      <span className="absolute right-[12px] top-[12px] opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">{ARROW}</span>
    </a>
  )
}

// « Équipe » as cards side by side (the university's list), then
// « Contributeurs » as chips: everyone who committed to the repo on GitHub
// but the team, so a new contributor shows up by themselves. Each opens
// the person's GitHub; each part hides when empty.
function AboutPeople() {
  const team = about.team ?? []
  const { contributors, loading } = useRepoContributors(about.repoUrl, team.map((member) => member.login))
  return (
    <>
      {team.length ? (
        <div className="flex flex-col gap-[7px]">
          <h4 className="m-0 px-1 font-body text-[13px] font-semibold leading-none text-text-60">Équipe</h4>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2">
            {team.map((member) => <TeamCard key={member.login} member={member} />)}
          </div>
        </div>
      ) : null}
      {contributors.length || loading ? (
        <div className="flex flex-col gap-[7px]">
          <h4 className="m-0 px-1 font-body text-[13px] font-semibold leading-none text-text-60">Contributeurs</h4>
          <div className="flex flex-wrap gap-2" aria-busy={loading || undefined}>
            {/* The very first time, while GitHub answers: two chips' room. */}
            {loading ? [96, 120].map((width) => (
              <span key={width} className={`h-[36px] rounded-full ${MUTED_FILL_CLASSES} animate-pulse motion-reduce:animate-none`} style={{ width }} aria-hidden="true" />
            )) : null}
            {contributors.map((contributor) => (
              <a
                key={contributor.login}
                href={`https://github.com/${contributor.login}`}
                target="_blank"
                rel="noopener noreferrer"
                title={`${contributor.contributions} contribution${contributor.contributions > 1 ? 's' : ''}`}
                className="glass-solid flex items-center gap-2 rounded-full border py-[5px] pl-[5px] pr-3 font-body text-[14px] font-medium text-[var(--color-text)] no-underline transition-colors duration-[120ms] dark:"
              >
                <Avatar login={contributor.login} size={24} />
                {contributor.login}
              </a>
            ))}
          </div>
          <p className="m-0 px-1 font-body text-[13px] font-medium leading-[1.4] text-text-50">Merci à tous ceux qui ont contribué au code</p>
        </div>
      ) : null}
    </>
  )
}

// « Accéder à la démo »: a full-width pill in solid glass. Under the links
// when there are two columns (the left one is the shorter), at the very end
// in one.
function DemoButton({ label, onClick, className = '' }) {
  return (
    <button
      type="button"
      className={`glass-solid min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border px-5 font-body text-[15px] font-semibold leading-[1.1] text-[var(--color-text)] ${className}`}
      onClick={onClick}
    >
      <Icon icon="ph:play-circle" className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      {label}
    </button>
  )
}

// À propos, in Réglages and in its own modal (login page, footer). `leading`:
// rows on top of the links' card (Réglages' « Nouveautés » and, in the iOS
// app, « Revoir la présentation »).
// `onPrivacyClick`: Réglages jumps to its Confidentialité section instead
// of opening the privacy modal on top.
// `updates`: the desktop app's « Mises à jour » (DesktopUpdateSettings),
// right under the hero. `onLicensesClick`: Réglages' « Licences open
// source » (LicensesPage), under the source code.
// `advanced`: Réglages' « Paramètres avancés », under the people.
export function AboutPage({ updates = null, leading = null, advanced = null, onPrivacyClick = null, onLicensesClick = null, demoLinkLabel = '', onDemoLinkClick = null }) {
  const shouldShowDemoLink = typeof onDemoLinkClick === 'function' && demoLinkLabel.trim()
  const repoSlug = readRepoSlug(about.repoUrl)
  const hasLinks = Boolean(leading || about.repoUrl || papillonUrl || about.contactEmail || onLicensesClick)
  // Two columns when its own width allows (the modal beyond a phone): the
  // intro and links, then the data and the people. One column otherwise (a
  // phone, Réglages' panel), in the same order.
  return (
    <div className="@container">
    <div className="grid grid-cols-1 items-start gap-[18px] @2xl:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-[18px]">
      <AboutHero />
      {updates}
      {hasLinks ? (
        <SettingsGroup>
          {leading}
          {about.contactEmail ? (
            <LinkRow href={`mailto:${about.contactEmail}`} external={false} icon="ph:envelope-simple" label="Contacter l’équipe" description={about.contactEmail} />
          ) : null}
          {about.repoUrl ? (
            <LinkRow href={about.repoUrl} icon="ph:github-logo" label="Code source" description={repoSlug ? `${repoSlug} sur GitHub · AGPL-3.0` : 'Sur GitHub · AGPL-3.0'} />
          ) : null}
          {typeof onLicensesClick === 'function' ? (
            <button type="button" className={PRESSABLE_ROW_CLASSES} onClick={onLicensesClick}>
              <RowText icon="ph:scroll" label="Licences open source" description="Polices, icônes, photos et bibliothèques" />
              <Icon icon="ph:caret-right" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
            </button>
          ) : null}
          {/* Who makes it (branding.papillon). */}
          {papillonUrl ? (
            <LinkRow
              href={papillonUrl}
              media={(
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${MUTED_FILL_CLASSES}`} aria-hidden="true">
                  {/* Papillon's butterfly in the text colour, as the other rows' icons. */}
                  <span
                    className="size-[18px] bg-[var(--color-text)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]"
                    style={{ maskImage: `url("${papillonMark}")`, WebkitMaskImage: `url("${papillonMark}")` }}
                  />
                </span>
              )}
              label="Papillon"
              description={`${universityConfig.branding.appName} fait partie de Papillon et est développé par la même équipe`}
            />
          ) : null}
        </SettingsGroup>
      ) : null}
      {shouldShowDemoLink ? <DemoButton label={demoLinkLabel} onClick={onDemoLinkClick} className="hidden @2xl:inline-flex" /> : null}
    </div>
    <div className="flex min-w-0 flex-col gap-[18px]">
      <AboutData onPrivacyClick={onPrivacyClick} />
      <AboutPeople />
      {advanced}
      {about.authorLine ? (
        <p className="m-0 px-1 font-body text-[13px] font-medium text-text-50">
          {about.authorUrl ? (
            <a href={about.authorUrl} className="text-text-50 underline underline-offset-2" target="_blank" rel="noopener noreferrer">{about.authorLine}</a>
          ) : about.authorLine}
        </p>
      ) : null}
      {shouldShowDemoLink ? <DemoButton label={demoLinkLabel} onClick={onDemoLinkClick} className="inline-flex @2xl:hidden" /> : null}
    </div>
    </div>
    </div>
  )
}

function AboutModal({
  open,
  onClose,
  demoLinkLabel = '',
  onDemoLinkClick = null,
}) {
  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="weather-modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-backdrop p-5 animate-modal-backdrop-in max-sm:p-[14px]"
      onClick={onClose}
      role="presentation"
    >
      <section
        className="glass-solid glass--quiet modal-surface w-[min(440px,100%)] sm:w-[min(880px,100%)] max-h-[calc(var(--app-h)-40px)] overflow-y-auto overscroll-contain modal-corners [--modal-inset:21px] [--modal-inner-radius:20px] border text-[var(--color-text)] animate-modal-card-in max-sm:max-h-[calc(var(--app-h)-28px)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-col gap-[15px] p-[21px]">
          <div className="flex items-center justify-between">
            <h2 id="about-modal-title" className="m-0 text-[22px] font-bold leading-[1.1]">
              À propos
            </h2>
            <CloseButton onClick={onClose} />
          </div>

          <AboutPage demoLinkLabel={demoLinkLabel} onDemoLinkClick={onDemoLinkClick} />
        </div>
      </section>
    </div>
  )
}

export default AboutModal
