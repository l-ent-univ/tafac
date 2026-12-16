import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import { openChangelog, useChangelog } from '../changelogStore'
import { getPillIds } from '../changelogState'
import { downloadSchoolCertificate, getCachedSchoolCertificateStatus, getSchoolCertificateStatus } from '../entApi'
import { usePlanningExport } from '../usePlanningExport'
import { AboutPage } from './AboutModal'
import DesktopUpdateSettings from './DesktopUpdateSettings'
import NotificationsSettings from './NotificationsSettings'
import GradeSettings from './GradeSettings'
import { usePhoneViewport } from '../usePhoneViewport'
import SettingsGroup, { RowText, SwitchRow } from './SettingsGroup'
import { CARD_CLASSES, MUTED_FILL_CLASSES, PRESSABLE_ROW_CLASSES, ROW_CLASSES } from '../settingsStyles'
import { PrivacyContent } from './PrivacyModal'
import PlanningSelect from './PlanningSelect'
import { buildSelectOptions } from '../planningSelectOptions'
import LoadingDots from './LoadingDots'
import CloseButton from './CloseButton'
import SmoothSurface from './SmoothSurface'
import Switch from './Switch'
import MailSignatureSettings from './MailSignatureSettings'
import LicensesPage from './LicensesPage'
import McpSettings from './McpSettings'
import { readAdvancedSettings, writeAdvancedSettings } from '../mcpSetup'
import HomeLayoutSetting from './HomeLayoutSetting'
import PlanningExtraCourses from './PlanningExtraCourses'
import SegmentedControl from './SegmentedControl'
import { r } from '../register.js'
import { PALETTES } from '../theme'
import PalettePicker from './PalettePicker'
import WallpaperSwitchGlow from './WallpaperSwitchGlow'
import { SIDEBAR_NEXT_CLASS_ENABLED, setSidebarNextClassShown, useSidebarNextClassShown } from '../sidebarNextClassPref'
import { useSwipeBack } from '../useSwipeBack'

// Also the debug menu's toggles (src/components/debug/).
export { Switch }

function AccountModalLoadingDots({ label }) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-[10px] text-center text-[13px] font-medium leading-none text-text-60"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <LoadingDots label={null} />
      <span className="font-body">{label}</span>
    </div>
  )
}

const SETTING_BUTTON_CLASSES = `inline-flex h-9 items-center justify-center gap-[6px] rounded-full border-0 ${MUTED_FILL_CLASSES} px-3 font-body text-[14px] font-medium text-[var(--color-text)] transition-colors duration-[120ms] ease-in-out hover:bg-[#edebe5] cursor-pointer disabled:cursor-wait disabled:opacity-60 dark:hover:bg-[var(--color-bg-subtle)]`

// « Prochain cours » in the sidebar (SidebarNextClass), on or off: the same
// choice as its right-click « Masquer ».
function SidebarNextClassRow() {
  const shown = useSidebarNextClassShown()
  return (
    <SwitchRow
      icon="ph:calendar-blank"
      label="Prochain cours"
      description="Dans la barre latérale, quand elle a la place"
      checked={shown}
      onChange={setSidebarNextClassShown}
    />
  )
}

// A setting row with the app's dropdown on the right (the menu opens under
// the pill, aligned on its right edge).
// The address under the name, copied in a tap: the icon turns to a check
// for a moment, and the screen reader hears it.
function CopyableEmail({ email }) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef(null)
  useEffect(() => () => window.clearTimeout(timeoutRef.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email)
    } catch {
      return
    }
    setCopied(true)
    window.clearTimeout(timeoutRef.current)
    timeoutRef.current = window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="group -mx-1 flex min-w-0 max-w-full cursor-pointer items-center gap-[6px] corners-[6px] border-0 bg-transparent px-1 py-0 text-left font-body text-[14px] font-medium leading-[1.3] text-text-60 transition-colors hover:text-text"
      aria-label={copied ? 'Adresse copiée' : `Copier l’adresse ${email}`}
      title={copied ? 'Copiée' : 'Copier l’adresse'}
    >
      <span className="truncate">{email}</span>
      <Icon
        icon={copied ? 'ph:check' : 'ph:copy'}
        className={`size-[14px] shrink-0 transition-opacity ${copied ? 'text-brand opacity-100' : 'opacity-60 group-hover:opacity-100'}`}
        aria-hidden="true"
      />
      <span className="sr-only" aria-live="polite">{copied ? 'Copiée' : ''}</span>
    </button>
  )
}

// A personal timetable (planning.personal, TEMPO) has no group to choose.
const HAS_GROUP_CHOICE = universityConfig.planning?.personal !== true

// « Documents »: the certificat de scolarité, only once the server confirmed
// one exists (it asks MonDossierWeb, see server/schoolCertificate.js).
function SchoolCertificateGroup() {
  const [status, setStatus] = useState(getCachedSchoolCertificateStatus)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let isCancelled = false
    void getSchoolCertificateStatus().then((nextStatus) => {
      if (!isCancelled) setStatus(nextStatus)
    })
    return () => {
      isCancelled = true
    }
  }, [])

  if (!status?.available) {
    return null
  }

  const handleDownload = async () => {
    setBusy(true)
    setError('')
    try {
      await downloadSchoolCertificate()
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : String(downloadError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-[7px]">
      <SettingsGroup title="Documents">
        <button
          type="button"
          className={`${ROW_CLASSES} w-full border-0 bg-transparent text-left cursor-pointer transition-colors duration-[120ms] hover:bg-[#f8f7f3] disabled:cursor-wait dark:hover:bg-[var(--color-bg-subtle)]`}
          onClick={() => void handleDownload()}
          disabled={busy}
        >
          <RowText
            icon="ph:file-pdf"
            label="Certificat de scolarité"
            description={busy ? 'Téléchargement…' : status.schoolYear ? `Année ${status.schoolYear} · PDF` : 'PDF'}
          />
          {busy
            ? <LoadingDots label={null} className="w-4 shrink-0 text-text-60" />
            : <Icon icon="ph:download-simple" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />}
        </button>
      </SettingsGroup>
      {error ? (
        <p className="m-0 px-1 font-body text-[13px] font-semibold leading-[1.2] text-[#b91c1c] dark:text-[var(--color-error)]" role="alert">{error}</p>
      ) : null}
    </div>
  )
}

// The planning's .ics export (usePlanningExport), as the certificate's
// download: the row is the button, dots while it's asked, and why when
// there's nothing to export or it fails. None without a group.
const EXPORT_DESCRIPTIONS = {
  idle: 'Fichier .ics · Google Agenda, Calendrier, Outlook',
  loading: 'Préparation…',
  empty: 'Aucun cours à exporter',
  error: 'Export indisponible pour le moment',
}

function PlanningExportGroup({ selection }) {
  const { state, run } = usePlanningExport(selection, { from: 'settings' })
  if (!selection) return null
  const busy = state === 'loading'
  return (
    <SettingsGroup title="Agenda" footer="Contient les cours des 60 prochains jours">
      <button
        type="button"
        className={`${ROW_CLASSES} w-full border-0 bg-transparent text-left cursor-pointer transition-colors duration-[120ms] hover:bg-[#f8f7f3] disabled:cursor-wait dark:hover:bg-[var(--color-bg-subtle)]`}
        onClick={() => void run()}
        disabled={busy}
        aria-busy={busy || undefined}
      >
        <RowText icon="ph:calendar-plus" label="Exporter vers un agenda" description={EXPORT_DESCRIPTIONS[state] ?? EXPORT_DESCRIPTIONS.idle} />
        {busy
          ? <LoadingDots label={null} className="w-4 shrink-0 text-text-60" />
          : <Icon icon="ph:download-simple" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />}
      </button>
    </SettingsGroup>
  )
}

// « Nouveautés » (À propos): the whole changelog, pill or not. The list
// opens above Réglages and closes back to it. Its dot follows the pill's.
// « Nouveautés », the first row of À propos' links.
function ChangelogRow() {
  const { entries, unseenIds: allUnseenIds } = useChangelog()
  const unseenIds = getPillIds(entries, allUnseenIds)

  if (entries.length === 0) {
    return null
  }

  return (
    <button
      type="button"
      className={PRESSABLE_ROW_CLASSES}
      onClick={openChangelog}
    >
      <RowText icon="ph:sparkle" label="Nouveautés" description="Ce qui a changé récemment" />
      <span className="flex shrink-0 items-center gap-2">
        {unseenIds.length > 0 ? (
          <>
            <span className="changelog-new-dot h-[7px] w-[7px] rounded-full" aria-hidden="true" />
            <span className="sr-only">{`${unseenIds.length} à découvrir`}</span>
          </>
        ) : null}
        <Icon icon="ph:caret-right" className="h-4 w-4 text-text-60" aria-hidden="true" />
      </span>
    </button>
  )
}

const THEME_CHOICES = [
  { id: 'auto', label: 'Automatique', icon: 'ph:monitor' },
  { id: 'light', label: 'Clair', icon: 'ph:sun' },
  { id: 'dark', label: 'Sombre', icon: 'ph:moon' },
]

// Three ways, in the app's segmented control: follow the device, or force
// light or dark.
function ThemeSetting({ value, onChange }) {
  return (
    <div className="flex flex-col gap-[7px]">
      <h4 className="m-0 px-1 font-body text-[13px] font-semibold leading-none text-text-60">Thème</h4>
      <SegmentedControl
        options={THEME_CHOICES.map((choice) => ({ value: choice.id, label: choice.label, icon: choice.icon }))}
        value={value}
        onChange={onChange}
        label="Thème"
      />
    </div>
  )
}

// Couleurs, the colour palettes (src/theme.js, tokens.css): PalettePicker's
// row of swatches in a card, the pick's intensity on a dial that opens
// under it.
function PaletteSetting({ value, onChange }) {
  return (
    <div className="flex flex-col gap-[7px]">
      <h4 className="m-0 px-1 font-body text-[13px] font-semibold leading-none text-text-60">Couleurs</h4>
      <div className={CARD_CLASSES}>
        <PalettePicker value={value} onChange={onChange} />
      </div>
    </div>
  )
}

// « Descriptions des applications » (Apparence), hidden for now: a student
// who switched it on keeps the descriptions.
const SHOW_APP_DESCRIPTIONS_SETTING = false

const LOGO_SOURCE_CHOICES = [
  { id: 'establishment', label: 'Composante' },
  { id: 'university', label: 'Université' },
]

// The logo next to Tafac's (sidebar, header): shown or not, and, when the
// student's establishment has its own (`establishmentLabel`), whose: the
// establishment's or the university's, in a segmented control as the theme's. That row
// unfolds and folds with the switch (its grid row from 0fr to 1fr, no height
// to measure); folded, it's inert.
function LogoSetting({ shown, onShownChange, establishmentLabel, source, onSourceChange }) {
  return (
    <SettingsGroup title="Logo">
      <SwitchRow
        icon="ph:buildings"
        label="Logo de l’établissement"
        description="À côté de celui de Tafac"
        checked={shown}
        onChange={onShownChange}
      />
      {establishmentLabel && typeof onSourceChange === 'function' ? (
        <div
          className={`settings-unfold grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none ${shown ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
          inert={!shown}
        >
          <div className="min-h-0 overflow-hidden">
            {/* On a narrow phone the pill wraps under the label rather than
                running over it. */}
            <div className={`${ROW_CLASSES} flex-wrap`}>
              <span className="shrink-0 font-body text-[16px] font-medium leading-[1.2] tracking-[-0.3125px] text-[var(--color-text)]">Afficher</span>
              <SegmentedControl
                className="ml-auto"
                size="sm"
                stretch={false}
                options={LOGO_SOURCE_CHOICES.map((choice) => ({
                  value: choice.id,
                  label: choice.label,
                  title: choice.id === 'establishment' ? establishmentLabel : undefined,
                }))}
                value={source}
                onChange={onSourceChange}
                label="Logo affiché"
              />
            </div>
          </div>
        </div>
      ) : null}
    </SettingsGroup>
  )
}

// The account card: the photo (the student's own, kept on this device, or
// the ENT's), the name and address. With `onChange`, the badge on the photo
// is the only control: a camera picks a photo, then a bin removes it and
// the camera comes back.
function ProfileCard({ photoSrc, displayInfo, hasCustom, onChange, onReset }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canPick = typeof onChange === 'function'
  const fullName = [displayInfo.firstName, displayInfo.lastName].filter(Boolean).join(' ')

  const handleFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setBusy(true)
    setError('')
    try {
      await onChange(file)
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : String(changeError))
    } finally {
      setBusy(false)
    }
  }

  const handleBadgeClick = () => {
    setError('')
    if (hasCustom) {
      onReset()
    } else {
      inputRef.current?.click()
    }
  }

  return (
    <div className={`${CARD_CLASSES} flex items-center gap-[18px] p-[18px]`}>
      <div className="relative shrink-0">
        <div className={`flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-full border border-[rgba(27,27,27,0.16)] ${MUTED_FILL_CLASSES} dark:border-[var(--color-border)]`}>
          {photoSrc ? (
            <img
              className="h-full w-full object-cover"
              src={photoSrc}
              alt={`Photo de profil de ${displayInfo.firstName || displayInfo.email || 'l’utilisateur'}`}
            />
          ) : (
            <Icon icon="ph:user-circle-fill" className="h-9 w-9 text-[var(--color-text)]" aria-hidden="true" />
          )}
        </div>
        {canPick ? (
          <>
            <button
              type="button"
              className="absolute -bottom-[3px] -right-[3px] flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[var(--color-text)] p-0 text-white transition-transform duration-[120ms] hover:scale-110 disabled:cursor-wait disabled:opacity-60 dark:border-[var(--color-bg-surface)] dark:text-[var(--color-bg-surface)]"
              onClick={handleBadgeClick}
              disabled={busy}
              aria-label={hasCustom ? 'Retirer ma photo de profil' : 'Choisir une photo de profil'}
              title={hasCustom ? 'Retirer ma photo' : 'Choisir une photo'}
            >
              <Icon icon={hasCustom ? 'ph:trash' : 'ph:camera'} className="h-[14px] w-[14px]" aria-hidden="true" />
            </button>
            <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          </>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
        <p className="m-0 truncate font-body text-[19px] font-semibold leading-[1.2] tracking-[-0.3125px]">
          {fullName || '—'}
        </p>
        {/* No line without an address (none from the portal nor the webmail). */}
        {displayInfo.email ? <CopyableEmail email={displayInfo.email} /> : null}
        {error ? (
          <p className="m-0 font-body text-[13px] font-semibold leading-[1.2] text-[#b91c1c] dark:text-[var(--color-error)]" role="alert">{error}</p>
        ) : null}
      </div>
    </div>
  )
}

// Fond d'écran, a gallery: the preview of what shows and its switch, then
// one row of tiles per collection, any tile picked in one tap. A folder's
// first tile is its photo of the day (« Chaque jour »), then its photos one
// by one; « Mes images » holds the student's own image and the tile that
// adds one. Switched off, the gallery folds away.
const WALLPAPER_GRID_CLASSES = 'grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-2'

function WallpaperTileImage({ image }) {
  return (
    <img
      src={image.src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable="false"
      className="absolute inset-0 h-full w-full object-cover"
      style={image.position ? { objectPosition: image.position } : undefined}
    />
  )
}

function WallpaperTile({ selected, label, onSelect, children }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={() => { if (!selected) onSelect() }}
      className={`wallpaper-tile relative block aspect-[16/10] w-full overflow-hidden corners-[10px] border-0 bg-[var(--color-bg-muted)] p-0 cursor-pointer outline-2 ${selected ? 'outline outline-[var(--color-brand)]' : 'outline-transparent hover:brightness-[0.92]'}`}
    >
      {children}
      {selected ? (
        <span className="wallpaper-tile-check lent-button lent-button--tag absolute right-[5px] top-[5px] flex h-[18px] w-[18px] items-center justify-center rounded-full" aria-hidden="true">
          <Icon icon="ph:check-bold" className="h-[10px] w-[10px]" />
        </span>
      ) : null}
    </button>
  )
}

function WallpaperCollection({ title, meta = null, children }) {
  return (
    <div className="flex flex-col gap-[9px]">
      <div className="flex items-baseline justify-between gap-2 px-[2px]">
        <h5 className="m-0 truncate font-body text-[14px] font-semibold leading-[1.2] text-[var(--color-text)]">{title}</h5>
        {meta ? <span className="shrink-0 font-body text-[12px] font-medium leading-none text-text-50">{meta}</span> : null}
      </div>
      <div className={WALLPAPER_GRID_CLASSES}>{children}</div>
    </div>
  )
}

// What the preview's caption says: the folder and how it changes, or
// « Mon image ».
function describeWallpaper(choice, folders) {
  if (choice?.folder === 'custom') return { icon: 'ph:image-bold', text: 'Mon image' }
  const folder = folders.find((entry) => entry.id === choice?.folder)
  if (!folder) return null
  return choice.image
    ? { icon: 'ph:push-pin-bold', text: folder.label }
    : { icon: 'ph:shuffle-bold', text: folder.label }
}

// The caption's words at their own width, never cut: the tag only shows
// more or less of them as it eases to its size.
function WallpaperCaptionContent({ caption, className = '' }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap p-[6px] ${className}`}>
      <Icon icon={caption.icon} className="h-[12px] w-[12px] shrink-0" />
      <span>{caption.text}</span>
    </span>
  )
}

// The preview's caption, on the photo: the glass material, darkened for its
// white text, the same padding all round. Another wallpaper picked: the
// tag eases to its new width (measured on a hidden copy), the old words
// leaving upwards as the new ones rise in (.wallpaper-caption in
// overrides.css). Laid out at once the first time.
function WallpaperCaption({ caption }) {
  const tagRef = useRef(null)
  const measureRef = useRef(null)
  const key = `${caption.icon}|${caption.text}`
  const shownRef = useRef({ key, caption })
  const [width, setWidth] = useState(null)
  const [settled, setSettled] = useState(false)
  const [leaving, setLeaving] = useState(null)

  useLayoutEffect(() => {
    const tag = tagRef.current
    const content = measureRef.current
    if (!tag || !content) return undefined
    // Its stroke too (the tag's width is its border box), rounded up: a
    // fraction short would clip the last letter. The copy's own size, not
    // its box on screen: the card opens slightly scaled down.
    const measure = (size = content.offsetWidth) => setWidth(Math.ceil(size + (tag.offsetWidth - tag.clientWidth)))
    measure()
    if (shownRef.current.key !== key) {
      setLeaving(shownRef.current)
      shownRef.current = { key, caption }
    }
    // Measured again as it changes: the face arriving after the first
    // layout widens the words.
    if (typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver(([entry]) => measure(entry.borderBoxSize?.[0]?.inlineSize ?? content.offsetWidth))
    observer.observe(content)
    return () => observer.disconnect()
  }, [key, caption])

  // Laid out, then free to move.
  useEffect(() => {
    if (width === null || settled) return undefined
    const frame = requestAnimationFrame(() => setSettled(true))
    return () => cancelAnimationFrame(frame)
  }, [width, settled])

  // The old words, gone once they've left.
  useEffect(() => {
    if (!leaving) return undefined
    const timer = window.setTimeout(() => setLeaving(null), 240)
    return () => window.clearTimeout(timer)
  }, [leaving])

  return (
    <span
      ref={tagRef}
      className="glass wallpaper-caption absolute bottom-2 left-2 inline-flex max-w-[calc(100%-16px)] overflow-hidden rounded-full font-body text-[12px] font-semibold leading-none text-white [--glass-fill:rgb(20_20_20/0.32)]"
      style={width === null ? undefined : { width }}
      data-settled={settled || undefined}
    >
      <span ref={measureRef} className="invisible absolute top-0 left-0 inline-flex items-center gap-[5px] whitespace-nowrap p-[6px]" aria-hidden="true">
        <Icon icon={caption.icon} className="h-[12px] w-[12px] shrink-0" />
        <span>{caption.text}</span>
      </span>
      {leaving ? <WallpaperCaptionContent key={`out-${leaving.key}`} caption={leaving.caption} className="wallpaper-caption-out absolute top-0 left-0" /> : null}
      <WallpaperCaptionContent key={key} caption={caption} className={settled ? 'wallpaper-caption-in' : ''} />
    </span>
  )
}

function WallpaperSetting({
  previewSrc,
  previewPosition = null,
  enabled,
  onEnabledChange,
  folders = [],
  choice = null,
  onChoiceChange = null,
  customSrc = null,
  onCustomAdd = null,
  onCustomRemove = null,
}) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canToggle = typeof onEnabledChange === 'function'
  const canChoose = typeof onChoiceChange === 'function' && folders.length > 0
  const canAdd = typeof onCustomAdd === 'function'
  const caption = describeWallpaper(choice, folders)

  const handleFile = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setBusy(true)
    setError('')
    try {
      await onCustomAdd(file)
    } catch (changeError) {
      setError(changeError instanceof Error ? changeError.message : String(changeError))
    } finally {
      setBusy(false)
    }
  }

  const pick = (next) => {
    setError('')
    onChoiceChange(next)
  }

  return (
    <SettingsGroup
      title="Fond d’écran"
      footer={canAdd && enabled ? r('Ton image reste sur cet appareil, elle n’est envoyée nulle part', 'Votre image reste sur cet appareil, elle n’est envoyée nulle part') : null}
    >
      <div>
        {previewSrc ? (
          <div className="p-2 pb-0">
            <div
              className={`relative aspect-[16/6] w-full corners-[14px] bg-cover bg-center transition-[opacity,filter] duration-200 ${enabled ? '' : 'opacity-35 grayscale'}`}
              style={{ backgroundImage: `url("${previewSrc}")`, ...(previewPosition ? { backgroundPosition: previewPosition } : null) }}
              aria-hidden="true"
            >
              {/* Another wallpaper picked: a glow from the old photo to the
                  new one, under the caption. */}
              <WallpaperSwitchGlow src={previewSrc} position={previewPosition} enabled={enabled} />
              {enabled && caption ? <WallpaperCaption caption={caption} /> : null}
            </div>
          </div>
        ) : null}
        {canToggle ? (
          <SwitchRow
            label="Afficher le fond d’écran"
            checked={enabled}
            onChange={onEnabledChange}
          />
        ) : null}
      {canChoose ? (
        <div
          className={`settings-unfold grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none ${enabled ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
          inert={!enabled}
        >
          <div className="min-h-0 overflow-hidden">
            <div role="radiogroup" aria-label="Fond d’écran" className="flex flex-col gap-[18px] px-4 pb-4 pt-[14px]">
              {folders.map((folder) => (
                <WallpaperCollection
                  key={folder.id}
                  title={folder.label}
                  meta={folder.images.length > 1 ? `${folder.images.length} photos` : null}
                >
                  {folder.images.length > 1 ? (
                    <WallpaperTile
                      selected={choice?.folder === folder.id && !choice.image}
                      label={`${folder.label}, une photo différente chaque jour`}
                      onSelect={() => pick({ folder: folder.id, image: null })}
                    >
                      {/* Today's photo, blurred: a way of choosing, not one
                          more photo. */}
                      <span className="absolute inset-[-8px] blur-[6px]" aria-hidden="true">
                        <WallpaperTileImage image={folder.today} />
                      </span>
                      <span className="absolute inset-0 bg-black/35" aria-hidden="true" />
                      <span className="absolute inset-0 flex flex-col items-center justify-center gap-[5px] font-body text-[11px] font-semibold leading-none whitespace-nowrap text-white" aria-hidden="true">
                        <Icon icon="ph:shuffle-bold" className="h-[17px] w-[17px]" />
                        Chaque jour
                      </span>
                    </WallpaperTile>
                  ) : null}
                  {folder.images.map((image, index) => (
                    <WallpaperTile
                      key={image.src}
                      selected={choice?.folder === folder.id && (choice.image === image.src || (folder.images.length === 1 && !choice.image))}
                      label={`${folder.label}, photo ${index + 1}${image.credit?.author ? ` de ${image.credit.author}` : ''}`}
                      onSelect={() => pick({ folder: folder.id, image: folder.images.length > 1 ? image.src : null })}
                    >
                      <WallpaperTileImage image={image} />
                    </WallpaperTile>
                  ))}
                </WallpaperCollection>
              ))}
              {canAdd ? (
                <WallpaperCollection title="Mes images">
                  {customSrc ? (
                    <div className="relative">
                      <WallpaperTile
                        selected={choice?.folder === 'custom'}
                        label="Mon image"
                        onSelect={() => pick({ folder: 'custom', image: null })}
                      >
                        <WallpaperTileImage image={{ src: customSrc }} />
                      </WallpaperTile>
                      <button
                        type="button"
                        onClick={() => { setError(''); onCustomRemove() }}
                        disabled={busy}
                        aria-label="Retirer mon image"
                        title="Retirer mon image"
                        className="absolute left-[5px] top-[5px] flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded-full border-0 bg-black/55 p-0 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
                      >
                        <Icon icon="ph:x-bold" className="h-[11px] w-[11px]" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    disabled={busy}
                    className="flex aspect-[16/10] w-full cursor-pointer flex-col items-center justify-center gap-1 corners-[10px] engraved status-tag--dashed engraved-slot border-0 p-0 font-body text-[12px] font-semibold leading-none text-text-60 transition-colors hover:text-[var(--color-text)] disabled:cursor-wait disabled:opacity-60"
                  >
                    <Icon icon={busy ? 'ph:circle-notch-bold' : 'ph:plus-bold'} className={`h-[14px] w-[14px] ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {/* The font on a span: index.css gives buttons `font: inherit`, outside Tailwind's layers. */}
                    <span className="font-body text-[12px] font-semibold leading-none">{customSrc ? 'Remplacer' : 'Ajouter'}</span>
                  </button>
                  <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
                </WallpaperCollection>
              ) : null}
              {error ? (
                <p className="m-0 font-body text-[13px] font-semibold leading-[1.2] text-[#b91c1c] dark:text-[var(--color-error)]" role="alert">{error}</p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
      </div>
    </SettingsGroup>
  )
}

// The modal's phone shape (its `max-sm:` classes, below 600px): the
// sections as a list, each opened as a screen of its own, as iOS's
// Réglages; wider, the sections in a column beside the one shown.
const PHONE_QUERY = '(max-width: 599.98px)'

function subscribePhone(onChange) {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function usePhoneSettings() {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false)
}

// The list's first row: the student, opening « Compte ».
function ProfileRow({ photoSrc, displayInfo, onOpen }) {
  const fullName = [displayInfo.firstName, displayInfo.lastName].filter(Boolean).join(' ')
  return (
    <SettingsGroup>
      <button type="button" className={`${PRESSABLE_ROW_CLASSES} py-[14px]`} onClick={onOpen}>
        <RowText
          media={(
            <span className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-[rgba(27,27,27,0.16)] ${MUTED_FILL_CLASSES} dark:border-[var(--color-border)]`} aria-hidden="true">
              {photoSrc
                ? <img className="h-full w-full object-cover" src={photoSrc} alt="" />
                : <Icon icon="ph:user-circle-fill" className="h-7 w-7 text-[var(--color-text)]" />}
            </span>
          )}
          label={fullName || 'Compte'}
          description={displayInfo.email || 'Compte'}
        />
        <Icon icon="ph:caret-right" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
      </button>
    </SettingsGroup>
  )
}

// A section's row in the list: its icon, its name, what it's set to when
// that fits (`value`).
function SectionRow({ section, value = null, onOpen }) {
  return (
    <button type="button" className={PRESSABLE_ROW_CLASSES} onClick={onOpen}>
      <RowText icon={section.icon} label={section.label} />
      <span className="flex min-w-0 items-center gap-[6px]">
        {value ? <span className="truncate font-body text-[15px] font-medium text-text-60">{value}</span> : null}
        <Icon icon="ph:caret-right" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
      </span>
    </button>
  )
}

// `initialSectionId`: the section shown on opening (else the last one; on
// a phone, else the list).
function AccountModal({
  open,
  initialSectionId = null,
  onClose,
  onManageAccount,
  manageAccountName = null,
  onReplayOnboarding,
  onLogout,
  onYearChange,
  onTdChange,
  onTpChange,
  displayInfo,
  profilePhotoSrc,
  planningState,
  planningFieldLabels = null,
  widgetToggles = [],
  // « Accueil » lists every application under its cards (src/homeLayout.js).
  homeListsApps = false,
  onWidgetVisibilityChange,
  backgroundPreviewSrc = null,
  showWallpaper = true,
  onShowWallpaperChange,
  backgroundPreviewPosition = null,
  // [{ id, label, images, today }]: the wallpaper's folders (src/heroImage.js);
  // `wallpaperChoice` what shows (src/wallpaperChoice.js).
  wallpaperFolders = [],
  wallpaperChoice = null,
  onWallpaperChoiceChange = null,
  customBackgroundSrc = null,
  showUniversityLogo = true,
  onShowUniversityLogoChange = null,
  establishmentLogoLabel = null,
  logoSource = 'establishment',
  onLogoSourceChange = null,
  theme = 'auto',
  onThemeChange,
  palette = PALETTES[0],
  onPaletteChange,
  onCustomBackgroundChange,
  onCustomBackgroundReset,
  hasCustomProfilePhoto = false,
  onCustomProfilePhotoChange = null,
  onCustomProfilePhotoReset,
  showAppDescriptions = false,
  onShowAppDescriptionsChange,
  sidebarCompact = false,
  onSidebarCompactChange = null,
  showPlanningWeekend = false,
  onShowPlanningWeekendChange = null,
  // « Assiduité » in the phone's tab bar (null: no such page here), in
  // Moodle's place when the bar has Moodle.
  assiduityTab = false,
  onAssiduityTabChange = null,
  assiduityTabReplacesMoodle = false,
  planningSelection = null,
  onPlanningExtraResourcesChange = null,
  anonymousAnalytics = true,
  onAnonymousAnalyticsChange = null,
  // { auto }: Réglages › Messagerie, with the in-app mail page (null
  // without); `auto` the automatic signature's lines.
  mailSignature = null,
  // { grades, absences, mail, moodle, planning, demo }: Réglages ›
  // Notifications, in the iOS app (and in development, simulated; null
  // elsewhere); each kind, whether the university has it.
  notifications = null,
  // Réglages › Agents IA: what the student has for McpSettings (null: no
  // such tab, the iOS app, the demo account).
  mcp = null,
  // Réglages › Notes, where the university has grades.
  hasGrades = false,
}) {
  const [activeSectionId, setActiveSectionId] = useState(initialSectionId ?? 'account')
  // À propos › « Paramètres avancés »: the Agents IA tab, hidden until on.
  const [advancedSettings, setAdvancedSettings] = useState(readAdvancedSettings)
  const tabRefs = useRef({})
  // On opening, the section asked for (set while rendering, not after: no
  // frame on the previous one).
  const isPhone = usePhoneSettings()
  // The tab bar's layout (below 1024px) rather than the sidebar's: which
  // one « Navigation » sets.
  const tabBarLayout = usePhoneViewport()
  // Phone: the sections opened over the list, one over the other (none:
  // the list; À propos › Licences: two), how the last move went ('push' in,
  // 'pop' back, null: no motion), and the screen under the top one shown
  // while a swipe back is under way.
  const [phoneStack, setPhoneStack] = useState(() => (initialSectionId ? [initialSectionId] : []))
  const [phoneMotion, setPhoneMotion] = useState(null)
  const [revealingList, setRevealingList] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open && initialSectionId) setActiveSectionId(initialSectionId)
    if (open) {
      setPhoneStack(initialSectionId ? [initialSectionId] : [])
      setPhoneMotion(null)
      setRevealingList(false)
    }
  }

  // From the list: a section over it. From a section: one more on top.
  const openPhoneSection = (sectionId) => {
    setPhoneMotion('push')
    setPhoneStack([sectionId])
  }
  const pushPhoneSection = (sectionId) => {
    setPhoneMotion('push')
    setPhoneStack((stack) => [...stack, sectionId])
  }
  const phoneBack = () => {
    setPhoneMotion('pop')
    setPhoneStack((stack) => stack.slice(0, -1))
  }
  const inPhoneSection = isPhone && phoneStack.length > 0

  useEffect(() => {
    if (!open) {
      return undefined
    }

    function handleKeyDown(event) {
      // An open dropdown takes its own Escape (and marks it handled). On a
      // phone, a section goes back to what it was opened from first.
      if (event.key === 'Escape' && !event.defaultPrevented) {
        if (inPhoneSection) {
          setPhoneMotion('pop')
          setPhoneStack((stack) => stack.slice(0, -1))
        } else {
          onClose()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose, open, inPhoneSection])

  // iOS app: a swipe from the screen's left edge goes back to what the
  // section was opened from, following the finger (src/swipeBack.js). As it
  // starts, that shows where the section was, the section kept as it is
  // out of sight; let go, the one or the other again. The app's motion is the slide: neither
  // replays its own.
  useSwipeBack(open && inPhoneSection, {
    reveal: () => flushSync(() => {
      setPhoneMotion(null)
      setRevealingList(true)
    }),
    back: () => {
      setRevealingList(false)
      setPhoneStack((stack) => stack.slice(0, -1))
    },
    stay: () => flushSync(() => setRevealingList(false)),
  })

  if (!open) {
    return null
  }

  const yearOptions = buildSelectOptions(planningState.yearOptions, planningState.draftYear)
  const tdOptions = buildSelectOptions(planningState.tdOptions, planningState.draftTd)
  const tpOptions = buildSelectOptions(planningState.tpOptions, planningState.draftTp)

  const isPlanningBusy = planningState.loading || planningState.applying
  // Only swap the planning selects for the loading dots when there is nothing
  // stored to show — with a stored selection the selects render immediately
  // (disabled) while ADE loads in the background.
  const shouldShowPlanningLoader = planningState.loading && !planningState.draftYear

  const loadingPlaceholder = isPlanningBusy ? 'Chargement...' : 'Choisir'
  const fieldLabels = {
    year: planningFieldLabels?.year || 'Année',
    td: planningFieldLabels?.td || 'Classe TD',
    tp: planningFieldLabels?.tp || 'Classe TP',
  }

  const canToggleWidgets = typeof onWidgetVisibilityChange === 'function' && widgetToggles.length > 0
  const hasAppearance = typeof onThemeChange === 'function'
    || typeof onCustomBackgroundChange === 'function'
    || typeof onShowWallpaperChange === 'function'
    || typeof onShowAppDescriptionsChange === 'function'
  const hasPrivacy = typeof onAnonymousAnalyticsChange === 'function'
  // « Navigation »: the bar the screen has, the tab bar below 1024px (4xl,
  // as usePhoneViewport), the sidebar from there; none where that bar has
  // no setting.
  const hasNavigation = typeof (tabBarLayout ? onAssiduityTabChange : onSidebarCompactChange) === 'function'

  const sections = [
    // `iconActive`: the section shown, filled (named whole: the icon bundle
    // only finds names written out).
    // `group`: the sections listed together (the phone's list in cards, a
    // gap between them in the column): the account, the app's pages in
    // the sidebar's order and with its icons, the app as a whole, then
    // privacy and what's about Tafac.
    { id: 'account', group: 'account', label: 'Compte', icon: 'ph:user-circle', iconActive: 'ph:user-circle-fill' },
    canToggleWidgets ? { id: 'dashboard', group: 'pages', label: 'Accueil', icon: 'ph:house', iconActive: 'ph:house-fill' } : null,
    hasGrades ? { id: 'grades', group: 'pages', label: 'Notes', icon: 'ph:chart-pie-slice', iconActive: 'ph:chart-pie-slice-fill' } : null,
    { id: 'planning', group: 'pages', label: 'Planning', icon: 'ph:calendar-blank', iconActive: 'ph:calendar-blank-fill' },
    mailSignature ? { id: 'mail', group: 'pages', label: 'Messagerie', icon: 'ph:envelope-simple', iconActive: 'ph:envelope-simple-fill' } : null,
    notifications ? { id: 'notifications', group: 'app', label: 'Notifications', icon: 'ph:bell', iconActive: 'ph:bell-fill' } : null,
    hasAppearance ? { id: 'appearance', group: 'app', label: 'Apparence', icon: 'ph:palette', iconActive: 'ph:palette-fill' } : null,
    hasNavigation ? { id: 'navigation', group: 'app', label: 'Navigation', icon: 'ph:compass', iconActive: 'ph:compass-fill' } : null,
    hasPrivacy ? { id: 'privacy', group: 'about', label: 'Confidentialité', icon: 'ph:lock', iconActive: 'ph:lock-fill' } : null,
    mcp && advancedSettings ? { id: 'mcp', group: 'about', label: 'Agents IA', icon: 'ph:robot', iconActive: 'ph:robot-fill' } : null,
    { id: 'about', group: 'about', label: 'À propos', icon: 'ph:info', iconActive: 'ph:info-fill' },
    // Opened from À propos, not listed on its own.
    { id: 'licenses', label: 'Licences open source', parent: 'about' },
  ].filter(Boolean)
  // The sections listed (the column, the arrows' order).
  const navSections = sections.filter((section) => !section.parent)
  const activeSection = sections.find((section) => section.id === activeSectionId) ?? sections[0]

  // From inside a section (À propos' Licences, its Confidentialité): on a
  // phone, over it, the way back leading to it.
  const selectSection = (sectionId) => {
    if (isPhone) {
      pushPhoneSection(sectionId)
      return
    }
    setActiveSectionId(sectionId)
    tabRefs.current[sectionId]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }

  const focusSection = (index) => {
    const section = navSections[(index + navSections.length) % navSections.length]
    selectSection(section.id)
    tabRefs.current[section.id]?.focus()
  }

  const handleTabKeyDown = (event) => {
    const index = navSections.findIndex((section) => section.id === (activeSection.parent ?? activeSection.id))
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        event.preventDefault()
        focusSection(index + 1)
        break
      case 'ArrowUp':
      case 'ArrowLeft':
        event.preventDefault()
        focusSection(index - 1)
        break
      case 'Home':
        event.preventDefault()
        focusSection(0)
        break
      case 'End':
        event.preventDefault()
        focusSection(navSections.length - 1)
        break
      default:
        break
    }
  }

  const renderSection = (sectionId) => {
    switch (sectionId) {
      case 'account':
        return (
          <>
            <ProfileCard
              photoSrc={profilePhotoSrc}
              displayInfo={displayInfo}
              hasCustom={hasCustomProfilePhoto}
              onChange={onCustomProfilePhotoChange}
              onReset={onCustomProfilePhotoReset}
            />

            {typeof onManageAccount === 'function' ? (
              <SettingsGroup>
                <button type="button" className={PRESSABLE_ROW_CLASSES} onClick={onManageAccount}>
                  <RowText icon="ph:password" label={manageAccountName ? `Gérer mon compte sur ${manageAccountName}` : 'Gérer mon compte'} />
                  <Icon icon="ph:arrow-square-out" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
                </button>
              </SettingsGroup>
            ) : null}

            <SchoolCertificateGroup />

            {/* Signing out: only here, on every screen (as in the iOS app). */}
            {typeof onLogout === 'function' ? (
              <SettingsGroup>
                <button type="button" className={PRESSABLE_ROW_CLASSES} onClick={onLogout}>
                  <RowText icon="ph:sign-out" label="Se déconnecter" />
                </button>
              </SettingsGroup>
            ) : null}
          </>
        )

      case 'planning':
        return (
          <>
            {HAS_GROUP_CHOICE ? (
              <SettingsGroup
                title="Mon groupe"
                footer={r('Sert à trouver tes cours. Le changement s’applique quand tu fermes les réglages', 'Sert à trouver vos cours. Le changement s’applique quand vous fermez les réglages')}
              >
                {shouldShowPlanningLoader ? (
                  <div className="flex h-[162px] w-full items-center justify-center">
                    <AccountModalLoadingDots label={planningState.loadingMessage || 'Chargement...'} />
                  </div>
                ) : (
                  <>
                    <PlanningSelect
                      label={fieldLabels.year}
                      value={planningState.draftYear?.resourceId ?? ''}
                      options={yearOptions}
                      placeholder={loadingPlaceholder}
                      disabled={isPlanningBusy || yearOptions.length === 0}
                      onChange={onYearChange}
                    />
                    <PlanningSelect
                      label={fieldLabels.td}
                      value={planningState.draftTd?.resourceId ?? ''}
                      options={tdOptions}
                      placeholder={loadingPlaceholder}
                      disabled={isPlanningBusy || !planningState.draftYear}
                      onChange={onTdChange}
                    />
                    <PlanningSelect
                      label={fieldLabels.tp}
                      value={planningState.draftTp?.resourceId ?? ''}
                      options={tpOptions}
                      placeholder={loadingPlaceholder}
                      disabled={isPlanningBusy || !planningState.draftTd}
                      onChange={onTpChange}
                    />
                  </>
                )}
              </SettingsGroup>
            ) : null}

            {HAS_GROUP_CHOICE && planningState.errorMessage ? (
              <p className="m-0 px-1 font-body text-[13px] font-semibold leading-[1.2] text-[#b91c1c] dark:text-[var(--color-error)]" role="alert">
                {planningState.errorMessage}
              </p>
            ) : null}

            {onPlanningExtraResourcesChange && planningSelection?.resourceId ? (
              <PlanningExtraCourses
                extraResources={planningSelection.extraResources ?? []}
                onChange={onPlanningExtraResourcesChange}
              />
            ) : null}

            {typeof onShowPlanningWeekendChange === 'function' ? (
              <SettingsGroup title="Semaine">
                <SwitchRow
                  icon="ph:calendar-blank"
                  label="Week-end"
                  description="Afficher le week-end dans l’emploi du temps"
                  checked={showPlanningWeekend}
                  onChange={onShowPlanningWeekendChange}
                />
              </SettingsGroup>
            ) : null}

            <PlanningExportGroup selection={planningSelection} />

          </>
        )

      case 'mail':
        return <MailSignatureSettings autoSignature={mailSignature.auto} />

      case 'notifications':
        return <NotificationsSettings {...notifications} />

      case 'dashboard':
        return (
          <HomeLayoutSetting
            widgets={widgetToggles}
            onChange={onWidgetVisibilityChange}
            wallpaperSrc={showWallpaper ? backgroundPreviewSrc : null}
            firstName={displayInfo.firstName}
            appsBelow={homeListsApps}
          />
        )

      case 'appearance':
        return (
          <>
            {typeof onThemeChange === 'function' ? (
              <ThemeSetting value={theme} onChange={onThemeChange} />
            ) : null}
            {typeof onPaletteChange === 'function' ? (
              <PaletteSetting value={palette} onChange={onPaletteChange} />
            ) : null}
            {typeof onCustomBackgroundChange === 'function' || typeof onShowWallpaperChange === 'function' ? (
              <WallpaperSetting
                previewSrc={backgroundPreviewSrc}
                previewPosition={backgroundPreviewPosition}
                enabled={showWallpaper}
                onEnabledChange={onShowWallpaperChange}
                folders={wallpaperFolders}
                choice={wallpaperChoice}
                onChoiceChange={onWallpaperChoiceChange}
                customSrc={customBackgroundSrc}
                onCustomAdd={onCustomBackgroundChange}
                onCustomRemove={onCustomBackgroundReset}
              />
            ) : null}
            {typeof onShowUniversityLogoChange === 'function' ? (
              <LogoSetting
                shown={showUniversityLogo}
                onShownChange={onShowUniversityLogoChange}
                establishmentLabel={establishmentLogoLabel}
                source={logoSource}
                onSourceChange={onLogoSourceChange}
              />
            ) : null}
            {SHOW_APP_DESCRIPTIONS_SETTING && typeof onShowAppDescriptionsChange === 'function' ? (
              <SettingsGroup title="Applications">
                <SwitchRow
                  icon="ph:text-align-left"
                  label="Descriptions des applications"
                  description="Une ligne d’explication sous chaque application"
                  checked={showAppDescriptions}
                  onChange={onShowAppDescriptionsChange}
                />
              </SettingsGroup>
            ) : null}
          </>
        )

      case 'navigation':
        return (
          <>
            {/* The tab bar only shows below large screens (4xl), the setting too. */}
            {typeof onAssiduityTabChange === 'function' ? (
              <div className="4xl:hidden">
                <SettingsGroup title="Barre d’onglets">
                  <SwitchRow
                    icon="ph:user-check"
                    label="Assiduité"
                    description={assiduityTabReplacesMoodle ? 'Remplacer Moodle par Assiduité dans la barre d’onglets' : 'Afficher Assiduité dans la barre d’onglets'}
                    checked={assiduityTab}
                    onChange={onAssiduityTabChange}
                  />
                </SettingsGroup>
              </div>
            ) : null}
            {/* The sidebar only shows on large screens (4xl), the setting too. */}
            {typeof onSidebarCompactChange === 'function' ? (
              <div className="hidden 4xl:block">
                <SettingsGroup title="Barre latérale" footer="Elle se replie aussi en la faisant glisser vers la gauche">
                  <SwitchRow
                    icon="ph:sidebar-simple"
                    label="Barre latérale compacte"
                    description="Afficher les icônes sans les libellés"
                    checked={sidebarCompact}
                    onChange={(compact) => onSidebarCompactChange(compact)}
                  />
                  {SIDEBAR_NEXT_CLASS_ENABLED ? <SidebarNextClassRow /> : null}
                </SettingsGroup>
              </div>
            ) : null}
          </>
        )

      case 'privacy':
        return (
          <PrivacyContent
            embedded
            control={(
              <SettingsGroup>
                <SwitchRow
                  icon="ph:chart-line"
                  label="Statistiques anonymes"
                  description={anonymousAnalytics ? 'Activées, merci !' : 'Désactivées, plus rien n’est envoyé'}
                  checked={anonymousAnalytics}
                  onChange={onAnonymousAnalyticsChange}
                />
              </SettingsGroup>
            )}
          />
        )

      case 'grades':
        return <GradeSettings />

      case 'mcp':
        return <McpSettings has={mcp} />

      case 'about':
        return (
          <AboutPage
            updates={<DesktopUpdateSettings />}
            leading={(
              <>
                <ChangelogRow />
                {/* iOS app: the first launch again (its story, then what is
                    left of its steps: docs/IOS-ONBOARDING.md). */}
                {typeof onReplayOnboarding === 'function' ? (
                  <button type="button" className={PRESSABLE_ROW_CLASSES} onClick={onReplayOnboarding}>
                    <RowText icon="ph:play-circle" label="Revoir la présentation" description="Celle du premier lancement" />
                    <Icon icon="ph:caret-right" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
                  </button>
                ) : null}
              </>
            )}
            advanced={mcp ? (
              <SettingsGroup>
                <SwitchRow
                  icon="ph:wrench"
                  label="Paramètres avancés"
                  description="L’onglet Agents IA et le build en bas de page"
                  checked={advancedSettings}
                  onChange={(on) => {
                    setAdvancedSettings(on)
                    writeAdvancedSettings(on)
                  }}
                />
              </SettingsGroup>
            ) : null}
            onPrivacyClick={hasPrivacy ? () => selectSection('privacy') : null}
            onLicensesClick={() => selectSection('licenses')}
          />
        )

      case 'licenses':
        return (
          <>
            {/* Wider than a phone: the way back to À propos (a phone's is
                its header's). */}
            {isPhone ? null : (
              <button
                type="button"
                className="-mt-1 inline-flex h-9 w-fit cursor-pointer items-center gap-[6px] rounded-full border-0 bg-transparent px-2 font-body text-[14px] font-medium text-text-60 hover:text-[var(--color-text)]"
                onClick={() => selectSection('about')}
              >
                <Icon icon="ph:caret-left" className="size-4" aria-hidden="true" />
                À propos
              </button>
            )}
            <LicensesPage />
          </>
        )

      default:
        return null
    }
  }

  if (isPhone) {
    // The screens opened, bottom to top; the one shown: the top one, or
    // while a swipe back is under way the one under it (-1: the list).
    const screens = phoneStack.map((id) => sections.find((section) => section.id === id)).filter(Boolean)
    const shownIndex = screens.length - 1 - (revealingList ? 1 : 0)
    const shownSection = screens[shownIndex] ?? null
    const listShown = !shownSection
    const backLabel = shownIndex > 0 ? `Retour : ${screens[shownIndex - 1].label}` : 'Retour aux réglages'
    const valueOf = (sectionId) => (sectionId === 'appearance' && typeof onThemeChange === 'function'
      ? THEME_CHOICES.find((choice) => choice.id === theme)?.label ?? null
      : null)
    // The account has its own row on top; the other sections in their
    // groups, one card each.
    const groups = navSections
      .filter((section) => section.group !== 'account')
      .reduce((cards, section) => {
        const last = cards[cards.length - 1]
        if (last?.[0].group === section.group) last.push(section)
        else cards.push([section])
        return cards
      }, [])

    return (
      // The whole screen, as iOS's full-screen views: from the screen's top
      // edge (below the status bar, its safe area) to its bottom one.
      <div className="fixed inset-0 z-40" role="presentation">
        <section
          className="glass-solid glass--quiet modal-surface account-modal-card settings-screen-in flex h-full w-full flex-col overflow-hidden rounded-none border-0 [--modal-inset:14px] [--modal-inner-radius:20px] text-[var(--color-text)]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
        >
          {/* The list's header: its title. A section's: the way back to
              the list (a round chevron, as iOS's), its name. */}
          <div className="flex min-h-[38px] shrink-0 items-center gap-[10px] px-[14px] pb-[12px] pt-[calc(env(safe-area-inset-top,0px)+14px)]">
            {listShown ? (
              <h2 id="account-modal-title" className="m-0 flex-1 text-[26.4px] font-bold leading-[26.6px] text-[var(--color-text)]">
                Réglages
              </h2>
            ) : (
              <>
                <button
                  type="button"
                  className="material relative inline-flex size-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full border-0 p-0 text-text"
                  aria-label={backLabel}
                  onClick={phoneBack}
                >
                  <SmoothSurface />
                  <Icon icon="ph:caret-left" className="size-[18px]" aria-hidden="true" />
                </button>
                <h2 id="account-modal-title" className="m-0 min-w-0 flex-1 truncate font-body text-[19px] font-semibold leading-[1.2] tracking-[-0.3125px] text-[var(--color-text)]">
                  {shownSection.label}
                </h2>
              </>
            )}
            <CloseButton large label="Fermer les réglages" onClick={onClose} />
          </div>

          {/* The list stays mounted under a section, its scroll kept for the
              way back. */}
          <div
            hidden={!listShown}
            className={`flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain px-[14px] pb-[calc(env(safe-area-inset-bottom,0px)+21px)] pt-1 [&>*]:shrink-0 ${phoneMotion === 'pop' ? 'settings-screen-pop' : ''}`}
          >
            {sections.some((section) => section.id === 'account') ? (
              <ProfileRow photoSrc={profilePhotoSrc} displayInfo={displayInfo} onOpen={() => openPhoneSection('account')} />
            ) : null}
            {groups.map((group) => (
              <SettingsGroup key={group[0].id}>
                {group.map((section) => (
                  <SectionRow key={section.id} section={section} value={valueOf(section.id)} onOpen={() => openPhoneSection(section.id)} />
                ))}
              </SettingsGroup>
            ))}
          </div>

          {/* Each screen opened stays mounted under the one over it, as the
              list: as it was on the way back. */}
          {screens.map((section, index) => {
            const motion = phoneMotion === 'push' && index === screens.length - 1 ? 'settings-screen-push' : phoneMotion === 'pop' ? 'settings-screen-pop' : ''
            return (
              <div
                key={`${index}-${section.id}`}
                hidden={index !== shownIndex}
                className={`flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain px-[14px] pb-[calc(env(safe-area-inset-bottom,0px)+21px)] pt-1 [&>*]:shrink-0 ${motion}`}
              >
                {renderSection(section.id)}
              </div>
            )
          })}
        </section>
      </div>
    )
  }

  return (
    <div
      className="weather-modal-backdrop fixed inset-0 z-40 flex items-center justify-center bg-backdrop p-5 animate-modal-backdrop-in max-sm:p-[14px]"
      onClick={onClose}
      role="presentation"
    >
      <section
        className="glass-solid glass--quiet modal-surface account-modal-card flex h-[600px] w-[min(780px,100%)] max-h-[calc(var(--app-h)-40px)] flex-col overflow-hidden modal-corners [--modal-inset:21px] [--modal-inner-radius:20px] max-sm:[--modal-inset:14px] border text-[var(--color-text)] animate-modal-card-in max-sm:h-[calc(var(--app-h)-28px)] max-sm:max-h-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between px-[21px] pb-[12px] pt-[21px]">
          <h2
            id="account-modal-title"
            className="m-0 text-[26.4px] font-bold leading-[26.6px] text-[var(--color-text)]"
          >
            Réglages
          </h2>

          <CloseButton large label="Fermer les réglages" onClick={onClose} />
        </div>

        <div className="flex min-h-0 flex-1 max-sm:flex-col">
          <nav
            className="-mt-1 flex w-[208px] shrink-0 flex-col gap-1 overflow-y-auto px-[13px] pt-1 pb-[21px] max-sm:w-auto max-sm:flex-row max-sm:overflow-x-auto max-sm:px-[14px] max-sm:pb-[10px] max-sm:[scrollbar-width:none]"
            role="tablist"
            aria-orientation="vertical"
            aria-label="Sections des réglages"
          >
            {navSections.map((section, index) => {
              const isActive = section.id === (activeSection.parent ?? activeSection.id)
              const startsGroup = index > 0 && navSections[index - 1].group !== section.group
              return (
                <button
                  key={section.id}
                  ref={(element) => { tabRefs.current[section.id] = element }}
                  id={`settings-tab-${section.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls="settings-panel"
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => selectSection(section.id)}
                  onKeyDown={handleTabKeyDown}
                  className={`settings-tab inline-flex h-10 w-full shrink-0 items-center gap-2 rounded-full border px-3 text-left font-body text-[15px] leading-6 whitespace-nowrap text-text cursor-pointer max-sm:w-auto max-sm:h-9 max-sm:text-[14px] ${startsGroup ? 'mt-3 max-sm:mt-0' : ''} ${
                    isActive ? 'glass-solid' : 'border-transparent bg-transparent'
                  }`}
                >
                  {/* As the sidebar's selected row: filled icon, the label
                      semibold, its two weights stacked and cross-fading
                      (Collab Sans has no variable axis); read once. */}
                  <Icon icon={isActive ? section.iconActive : section.icon} className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                  <span className="grid">
                    <span className={`col-start-1 row-start-1 font-body font-medium transition-opacity duration-200 ease-out motion-reduce:transition-none ${isActive ? 'opacity-0' : 'opacity-100'}`} aria-hidden="true">{section.label}</span>
                    <span className={`col-start-1 row-start-1 font-body font-semibold transition-opacity duration-200 ease-out motion-reduce:transition-none ${isActive ? 'opacity-100' : 'opacity-0'}`}>{section.label}</span>
                  </span>
                </button>
              )
            })}
          </nav>

          <div
            key={activeSection.id}
            id="settings-panel"
            role="tabpanel"
            aria-labelledby={`settings-tab-${activeSection.parent ?? activeSection.id}`}
            className="account-modal-layout-panel account-modal-layout-panel--compact flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto overscroll-contain pb-[21px] [&>*]:shrink-0 pl-[8px] pr-[21px] max-sm:px-[14px] max-sm:pt-1"
          >
            <h3 className="m-0 font-body text-[19px] font-semibold leading-[1.2] tracking-[-0.3125px] max-sm:hidden">
              {activeSection.label}
            </h3>
            {renderSection(activeSection.id)}
          </div>
        </div>
      </section>
    </div>
  )
}

export default AccountModal
