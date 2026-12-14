import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import { FEWEST_SHOWN, attendanceDayText, attendanceStats, bdeEventSchedule, bdeEventTile, signUpsChart } from '../../bdeEvents'
import { establishmentLabel } from '../../bdeApi'
import { themeStyle, useBdeThemeColor } from '../../bdeTheme'
import ConfirmDialog from '../ConfirmDialog'
import { TOOLBAR_BUTTON_CLASSES } from '../MailToolbar'
import Tooltip from '../Tooltip'
import { BdeLogo } from '../PlanningBdeEvent'
import { EventForm } from './BdeEventForm'

// A BDE's event as its admins and managers open it from the editor, over
// the whole screen: a panel of the mail reader's (MailPage), sliding in
// from the edge and back out (.mail-reader-panel), its bar held at its
// top, 12px off the window's edges from 1024px (the composer's full
// screen), edge to edge below. In it, what « J'y vais » says of it, given as a grade's detail is (a
// big number, its sign-ups day after day, the formations they come from,
// where it stands among the BDE's other events), and beside it (under it
// on a phone) its form. Never who goes: the server sends counts only: the
// total as it stands, exact, and its breakdowns (by formation, by day)
// never with a group of fewer than FEWEST_SHOWN on its own
// (attendance.rs).
// `events`: the BDE's events (its editor's list, bdeEvents), to compare.

const CARD = 'glass-solid gd-card gd-rise grid min-w-0 gap-4 modal-inner-corners p-5 max-sm:p-4'

function SectionTitle({ icon, children, aside = null, id }) {
  return (
    <div className="flex min-w-0 items-center gap-[6px]">
      <Icon icon={icon} className="size-[15px] shrink-0 text-text-muted" aria-hidden="true" />
      <h3 id={id} className="m-0 font-body text-[14px] font-semibold leading-none text-text-secondary">{children}</h3>
      {aside ? <span className="ml-auto shrink-0 font-body text-[12.5px] font-medium leading-none text-text-muted">{aside}</span> : null}
    </div>
  )
}

const DAY_MS = 24 * 60 * 60 * 1000
const PRINTED = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// The report on paper (overrides/admin/editor.css, @media print: the panel
// alone, as a page). Always in the light theme, ink spared: the dark one
// put back once the print dialog is closed, which `afterprint` says
// (window.print() itself returns at once in Safari, the dialog still open:
// the page would be printed dark).
function printReport() {
  const root = document.documentElement
  const theme = root.getAttribute('data-theme')
  if (theme === 'dark') {
    root.setAttribute('data-theme', 'light')
    window.addEventListener('afterprint', () => root.setAttribute('data-theme', theme), { once: true })
  }
  window.print()
}

// When it is from now: « Dans 3 jours », « Demain », « Aujourd'hui », « En cours ».
function whenText(event, now) {
  if (event.start <= now && now < event.end) return 'En cours'
  const days = Math.round((new Date(event.start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY_MS)
  if (days <= 0) return 'Aujourd’hui'
  if (days === 1) return 'Demain'
  return `Dans ${days} jours`
}

// The big number, as a grade's: how many go, and how it compares with the
// BDE's other events (its gap to their average, its rank).
function Hero({ stats }) {
  const gap = stats.gap == null ? null : Math.round(stats.gap)
  return (
    <div className="gd-rise flex flex-wrap items-end justify-between gap-x-4 gap-y-3" style={{ '--d': '40ms' }}>
      <p className="m-0 flex items-end gap-[8px] leading-none">
        <span className="font-display text-[72px] font-bold leading-[0.8] tracking-[-0.02em] tabular-nums text-text max-sm:text-[60px]">{stats.total}</span>
        <span className="pb-[2px] font-body text-[20px] font-medium leading-[0.8] text-text-muted max-sm:text-[18px]">participant{stats.total > 1 ? 's' : ''}</span>
      </p>
      {gap != null ? (
        <span className="flex flex-wrap items-center gap-2">
          <span className="glass-solid inline-flex items-center gap-[5px] rounded-full border py-[6px] pr-[11px] pl-[8px] text-text-secondary">
            <Icon icon={gap > 0 ? 'ph:arrow-up-right' : gap < 0 ? 'ph:arrow-down-right' : 'ph:minus-circle'} className="size-[14px]" aria-hidden="true" />
            <span className="font-body text-[13px] font-semibold leading-none">
              {gap === 0 ? 'Dans la moyenne' : `${gap > 0 ? '+' : '−'}${Math.abs(gap)} vs la moyenne`}
            </span>
          </span>
          <span className="glass-solid inline-flex items-center gap-[5px] rounded-full border py-[6px] pr-[11px] pl-[8px] text-text-secondary">
            <Icon icon="ph:ranking" className="size-[14px]" aria-hidden="true" />
            <span className="font-body text-[13px] font-semibold leading-none">{stats.rank === 1 ? '1er' : `${stats.rank}e`} sur {stats.ranked.length}</span>
          </span>
        </span>
      ) : null}
    </div>
  )
}

// The sign-ups day after day: the running total as a curve over the days
// the server gives (spaced as they are), a column under each for that
// day's own. The first and last days written under it. Where each point
// is: signUpsChart (shares of the box, never a division by nothing).
function SignUps({ stats, titleId }) {
  const { busiest } = stats
  const curve = signUpsChart(stats.curve)
  const gradientId = useId().replace(/:/g, '')
  if (!curve.length) return null
  const width = 600
  const height = 150
  const top = 14
  const bottom = 118
  const first = curve[0].day
  const max = curve.at(-1).total
  const x = (point) => 16 + point.across * (width - 32)
  const y = (share) => bottom - share * (bottom - top)
  const line = curve.map((point, index) => `${index ? 'L' : 'M'}${x(point)},${y(point.up)}`).join(' ')
  const area = `${line} L${x(curve.at(-1))},${bottom} L${x(curve[0])},${bottom} Z`
  return (
    <section className={CARD} style={{ '--d': '120ms' }} aria-labelledby={titleId}>
      <SectionTitle id={titleId} icon="ph:chart-line-up" aside={`${curve.length} jours`}>Inscriptions</SectionTitle>
      <svg viewBox={`0 0 ${width} ${height}`} className="bde-detail-chart block h-auto w-full overflow-visible" role="img" aria-label={`Inscriptions de ${attendanceDayText(first)} à ${attendanceDayText(curve.at(-1).day)} : ${max} en tout`}>
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.32" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((share) => (
          <line key={share} x1="16" x2={width - 16} y1={y(share)} y2={y(share)} className="bde-detail-grid" />
        ))}
        {curve.map((point) => {
          const columnHeight = Math.max(4, point.column * 34)
          return <rect key={`c${point.day}`} x={x(point) - 5} y={height - columnHeight} width="10" height={columnHeight} rx="3" className="bde-detail-column" />
        })}
        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} className="bde-detail-line" />
        {curve.map((point) => <circle key={`p${point.day}`} cx={x(point)} cy={y(point.up)} r="4.5" className="bde-detail-dot" />)}
        <text x={x(curve.at(-1))} y={y(curve.at(-1).up) - 10} textAnchor="end" className="bde-detail-label">{max}</text>
      </svg>
      <div className="flex justify-between font-body text-[12px] font-medium tabular-nums text-text-muted" aria-hidden="true">
        <span>{attendanceDayText(first)}</span>
        <span>{attendanceDayText(curve.at(-1).day)}</span>
      </div>
      {busiest ? (
        <dl className="m-0 grid grid-cols-2 gap-2">
          <div className="glass-solid grid gap-[6px] corners-[14px] px-3 py-[10px]">
            <dt className="font-body text-[12px] font-medium leading-none text-text-muted">Jour le plus actif</dt>
            <dd className="m-0 font-display text-[17px] font-bold leading-none text-text">{attendanceDayText(busiest.day)}</dd>
          </div>
          <div className="glass-solid grid gap-[6px] corners-[14px] px-3 py-[10px]">
            <dt className="font-body text-[12px] font-medium leading-none text-text-muted">Ce jour-là</dt>
            <dd className="m-0 font-display text-[17px] font-bold leading-none tabular-nums text-text">+{busiest.count}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  )
}

// The formations they come from, a bar each as wide as its share.
function Formations({ stats, titleId }) {
  return (
    <section className={CARD} style={{ '--d': '160ms' }} aria-labelledby={titleId}>
      <SectionTitle id={titleId} icon="ph:graduation-cap">Par formation</SectionTitle>
      <ul className="m-0 grid list-none gap-3 p-0">
        {stats.formations.map((entry) => (
          <li key={entry.label} className="grid min-w-0 gap-[7px]">
            <span className="flex min-w-0 items-baseline justify-between gap-3 font-body text-[14px] font-medium">
              <span className={`truncate ${entry.others ? 'text-text-secondary' : 'text-text'}`}>{entry.label}</span>
              <span className="shrink-0 tabular-nums text-text-muted">
                <span className="font-semibold text-text">{entry.count}</span> · {Math.round(entry.share * 100)} %
              </span>
            </span>
            <span className="bde-detail-track" aria-hidden="true">
              <span className={`bde-detail-bar ${entry.others ? 'is-others' : ''}`} style={{ '--share': entry.share }} />
            </span>
          </li>
        ))}
      </ul>
      {stats.othersFew ? <p className="m-0 font-body text-[13px] text-text-muted">Autres formations : moins de {FEWEST_SHOWN}</p> : null}
    </section>
  )
}

// Where it stands among the BDE's events to come: a bar each, this one in
// the BDE's colour.
function Compared({ stats, titleId }) {
  const most = Math.max(1, ...stats.ranked.map((entry) => entry.count))
  return (
    <section className={CARD} style={{ '--d': '200ms' }} aria-labelledby={titleId}>
      <SectionTitle id={titleId} icon="ph:ranking" aside={stats.average != null ? `moyenne ${Math.round(stats.average)}` : null}>Vos événements</SectionTitle>
      <ol className="m-0 grid list-none gap-2.5 p-0">
        {stats.ranked.slice(0, 6).map((entry) => (
          <li key={entry.id} className={`bde-detail-rank grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-[6px] ${entry.current ? 'is-current' : ''}`}>
            <span className="truncate font-body text-[13.5px] font-medium text-text">{entry.title}</span>
            <span className="font-body text-[13px] font-semibold tabular-nums text-text-secondary">{entry.count}</span>
            <span className="bde-detail-track col-span-2" aria-hidden="true">
              <span className="bde-detail-bar" style={{ '--share': entry.count / most }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function BdeEventDetail({ event, events = [], association, onSave, onRemove, onClose }) {
  const panelRef = useRef(null)
  const titleId = useId()
  const signUpsId = useId()
  const formationsId = useId()
  const comparedId = useId()
  const formId = useId()
  const theme = themeStyle(useBdeThemeColor(association))
  const stats = attendanceStats(event, events)
  const tile = bdeEventTile(event)
  const { time, days } = bdeEventSchedule(event)
  // The time it opened: « Dans 3 jours » measured against it.
  const [now] = useState(() => Date.now())
  // Closing: it slides back out (.is-closing), then it's gone (onClose).
  const [closing, setClosing] = useState(false)
  const [asking, setAsking] = useState(false)
  const close = useCallback(() => setClosing(true), [])
  // Focus in; Escape closes it (unless a dialog of its own, the removal's
  // question, took it). The page beside it stays as it is, as the mail
  // list beside the reader.
  useEffect(() => {
    const previous = document.activeElement
    panelRef.current?.focus({ preventScroll: true })
    const onKey = (key) => {
      if (key.key === 'Escape' && !key.defaultPrevented) close()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (previous?.isConnected) previous.focus?.({ preventScroll: true })
    }
  }, [close])

  return createPortal(
    <div
      ref={panelRef}
      className={`bde-editor bde-event-detail mail-reader-panel card-corners fixed z-40 flex flex-col overflow-y-auto overscroll-contain border p-5 text-text outline-none max-4xl:inset-0 max-4xl:rounded-none max-4xl:border-0 max-sm:p-4 4xl:inset-3 4xl:px-8 4xl:pb-8 ${closing ? 'is-closing' : ''}`}
      style={theme}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onAnimationEnd={(animation) => {
        if (animation.target === animation.currentTarget && closing) onClose()
      }}
    >
      <span className="bde-event-detail-wash" aria-hidden="true" />
      {/* Held at the panel's top as it scrolls, over its colour (the mail
          reader's toolbar): its BDE, removing it, closing. */}
      <div role="toolbar" aria-label="Actions de l’événement" className="mail-toolbar-veil sticky top-0 z-10 mb-5 flex items-center gap-2">
        <span className="pointer-events-auto flex min-w-0 flex-1 items-center gap-2">
          <BdeLogo association={association} size={26} />
          <span className="truncate font-body text-[14px] font-semibold text-text-secondary">{association.name}</span>
        </span>
        <div className="pointer-events-auto button-group">
          {event.internal ? null : (
            <button type="button" className={TOOLBAR_BUTTON_CLASSES} aria-label="Imprimer le rapport" onClick={printReport}>
              <Icon icon="ph:printer" className="size-[18px] shrink-0" aria-hidden="true" />
              <Tooltip title="Imprimer" side="bottom" className="max-4xl:hidden" />
            </button>
          )}
          <button type="button" className={TOOLBAR_BUTTON_CLASSES} aria-label="Supprimer l’événement" onClick={() => setAsking(true)}>
            <Icon icon="ph:trash" className="size-[18px] shrink-0" aria-hidden="true" />
            <Tooltip title="Supprimer" side="bottom" className="max-4xl:hidden" />
          </button>
        </div>
        <div className="pointer-events-auto button-group">
          <button type="button" className={TOOLBAR_BUTTON_CLASSES} aria-label="Fermer" onClick={close}>
            <Icon icon="ph:x" className="size-[18px] shrink-0" aria-hidden="true" />
            <Tooltip title="Fermer" side="bottom-end" className="max-4xl:hidden" />
          </button>
        </div>
      </div>

      {/* Its numbers, and beside them (under them below 1024px) its form,
          held in view as the numbers scroll. */}
      <div key={event.id} className="mail-reader-enter relative mx-auto grid w-full min-w-0 max-w-[1180px] gap-6 4xl:grid-cols-[minmax(0,1.3fr)_minmax(360px,1fr)] 4xl:items-start">
        <div className="grid min-w-0 gap-5">
          <div className="gd-rise flex min-w-0 items-start gap-4">
            <span className="bde-event-tile bde-event-tile--large" aria-hidden="true">
              <span className="bde-event-tile-weekday">{tile.weekday}</span>
              <span className="bde-event-tile-day">{tile.day}</span>
              <span className="bde-event-tile-month">{tile.month}</span>
            </span>
            <div className="grid min-w-0 gap-2 pt-1">
              <h2 id={titleId} className="m-0 text-balance font-display text-[30px] font-bold leading-[1.1] text-text [overflow-wrap:anywhere] max-sm:text-[24px]">{event.title}</h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-[6px] font-body text-[13.5px] font-medium text-text-muted">
                <span className="inline-flex items-center gap-[5px]"><Icon icon="ph:calendar-blank" className="size-[15px]" aria-hidden="true" />{days}</span>
                <span className="inline-flex items-center gap-[5px] tabular-nums"><Icon icon="ph:clock" className="size-[15px]" aria-hidden="true" />{time}</span>
                {event.place ? <span className="inline-flex items-center gap-[5px]"><Icon icon="ph:map-pin-simple" className="size-[15px]" aria-hidden="true" />{event.place}</span> : null}
                {event.end > now ? <span className="glass-solid rounded-full px-[9px] py-[5px] text-[12px] font-semibold leading-none text-text-secondary">{whenText(event, now)}</span> : null}
                {event.wide ? (
                  <span className="glass-solid inline-flex items-center gap-1 rounded-full px-[9px] py-[5px] text-[12px] font-semibold leading-none text-text-secondary">
                    <Icon icon="ph:buildings" className="size-[13px]" aria-hidden="true" />
                    Tout l’établissement
                  </span>
                ) : null}
                {event.internal ? (
                  <span className="glass-solid inline-flex items-center gap-1 rounded-full px-[9px] py-[5px] text-[12px] font-semibold leading-none text-text-secondary">
                    <Icon icon="ph:lock-simple-fill" className="size-[13px]" aria-hidden="true" />
                    Interne
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Internal (its managers' only): no « J'y vais », nothing to count. */}
          {event.internal ? null : (
            <>
              <Hero stats={stats} />

              {stats.detailed ? (
                <>
                  {stats.curve.length > 1 ? <SignUps stats={stats} titleId={signUpsId} /> : null}
                  {/* For its own students only, one formation: nothing to break down. */}
                  {event.wide && (stats.formations.length || stats.othersFew) ? <Formations stats={stats} titleId={formationsId} /> : null}
                </>
              ) : (
                <section className={`${CARD} justify-items-start`} style={{ '--d': '120ms' }}>
                  <SectionTitle icon="ph:chart-line-up">Inscriptions</SectionTitle>
                  <p className="m-0 font-body text-[14px] font-medium leading-[1.4] text-text-secondary">
                    {stats.total ? `Le détail s’affiche à partir de ${FEWEST_SHOWN} participants` : 'Personne pour l’instant'}
                  </p>
                </section>
              )}
              {stats.ranked.length > 1 ? <Compared stats={stats} titleId={comparedId} /> : null}

              <p className="gd-rise m-0 flex items-start gap-2 font-body text-[12.5px] font-medium leading-[1.4] text-text-muted" style={{ '--d': '240ms' }}>
                <Icon icon="ph:shield-check" className="admin-accent mt-px size-4 shrink-0" aria-hidden="true" />
                Tafac n’affiche jamais qui y va. Un groupe de moins de {FEWEST_SHOWN} n’est jamais détaillé
              </p>
            </>
          )}
          {/* On paper only: what the form says on screen, and when it was
              printed. */}
          {event.description ? (
            <section className={`${CARD} hidden print:grid`}>
              <SectionTitle icon="ph:text-align-left">Description</SectionTitle>
              <p className="m-0 whitespace-pre-line font-body text-[14px] leading-[1.45] text-text">{event.description}</p>
            </section>
          ) : null}
          <p className="m-0 hidden font-body text-[12px] text-text-muted print:block">Rapport imprimé le {PRINTED.format(new Date())} · Tafac</p>
        </div>

        <section className={`${CARD} 4xl:sticky 4xl:top-[76px] print:hidden`} style={{ '--d': '80ms' }} aria-labelledby={formId}>
          <SectionTitle id={formId} icon="ph:pencil-simple">Détails</SectionTitle>
          <EventForm event={event} scope={association.establishment ? establishmentLabel(association.establishment) : null} hideRemove onSave={onSave} onRemove={onRemove} onCancel={close} />
        </section>
      </div>
      <ConfirmDialog
        open={asking}
        title={`Supprimer « ${event.title} » ?`}
        confirmLabel="Supprimer"
        destructive
        onCancel={() => setAsking(false)}
        onConfirm={async () => {
          setAsking(false)
          await onRemove()
        }}
      >
        {event.internal ? 'Il disparaît du planning des responsables' : 'Il disparaît de la page et du planning des étudiants'}
      </ConfirmDialog>
    </div>,
    document.body,
  )
}
