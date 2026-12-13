import { Icon } from '@iconify/react'
import bdeIcon from '../assets/home-icons/bde.png'
import { bdeAssetUrl } from '../bdeApi'
import { bdeEventSchedule } from '../bdeEvents'
import { themeStyle, useBdeThemeColor } from '../bdeTheme'
import { formatTime } from '../planningDates'

// A BDE's event in the planning, among the classes (src/bdeEvents.js's
// entries): not a class, and it shows it. Its BDE's logo and name over its
// title, a pastel wash of the BDE's theme colour as a course's is
// (src/bdeTheme.js, .bde-event in overrides/planning/bde-events.css), a
// dashed line inside its edge, and no course's bar; its hours written in it, as the
// grid can't always tell them (an evening goes past its last hour). On the
// grid (BdeEventBlock), along the top of a day for a whole day
// (BdeAllDayChip), in the list (BdeListCard). Each one opens its sheet
// (BdeEventSheet).

// The BDE's logo, or the app's BDE icon without one.
export function BdeLogo({ association, size, className = '' }) {
  const logo = bdeAssetUrl(association?.logo)
  return (
    <img
      src={logo ?? bdeIcon}
      alt=""
      width={size}
      height={size}
      draggable="false"
      className={`bde-event-logo shrink-0 select-none object-contain ${logo ? 'has-logo' : ''} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
}

// What a screen reader says of it.
function spokenLabel(entry) {
  const { time, days } = bdeEventSchedule(entry.event)
  const kind = entry.event.internal ? 'Événement interne' : 'Événement'
  return [`${kind} du ${entry.association.name}`, entry.title, days, time, entry.location].filter(Boolean).join(', ')
}

// An internal event (its BDE's team's only) says so at a glance: a
// lock (InternalMark) and stripes over its wash (.is-internal,
// overrides/planning/bde-events.css), as busy time is drawn.
const internalClass = (entry) => (entry.event.internal ? 'is-internal' : '')

export function InternalMark({ size = 13, className = '' }) {
  return <Icon icon="ph:lock-simple-fill" className={`bde-event-lock shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true" />
}

// Its hours on the grid: the event's own (an evening's end past midnight
// included), and where it goes on.
function hoursText(entry) {
  if (entry.allDay) return 'Toute la journée'
  return `${formatTime(entry.event.start)} – ${formatTime(entry.event.end)}`
}

// The lines of a block on the grid, by its height: its padding, its BDE's
// row (logo and name), a title's line, a line of hours or place. Written
// as large as the classes beside it (their variant, eventBlockLayout:
// `regular` larger).
function blockLines(variant, height) {
  const wide = variant === 'regular'
  // Each with the gap over it (overrides/planning/bde-events.css).
  const title = wide ? 20 : 18
  const line = wide ? 20 : 18
  const from = wide ? 22 : 19
  const padding = wide ? 16 : 14
  // Short: the logo before the title, then the hours if there's room.
  if (height < 58) return { wide, from: false, titleLines: 1, metaLines: height >= 40 ? 1 : 0 }
  let room = height - padding - from - title
  const metaLines = room >= 2 * line ? 2 : room >= line ? 1 : 0
  room -= metaLines * line
  const titleLines = 1 + Math.min(2, Math.max(0, Math.floor(room / title)))
  return { wide, from: true, titleLines, metaLines }
}

// On the grid: a card the height of its hours. Its lines as they fit
// (blockLines): the BDE, the title, its hours, its place.
export function BdeEventBlock({ entry, variant = 'compact', width, height, style, onOpen, menuProps = null }) {
  const theme = themeStyle(useBdeThemeColor(entry.association))
  const lines = blockLines(variant, height)
  const hours = hoursText(entry)
  const meta = lines.metaLines === 2 && entry.location ? [hours, entry.location] : lines.metaLines ? [[hours, entry.location].filter(Boolean).join(' · ')] : []
  return (
    <button
      type="button"
      className={`planning-block bde-event widget-card widget-card-visible isolate border text-text ${lines.from ? '' : 'is-short'} ${lines.wide ? 'is-wide' : ''} ${internalClass(entry)}`}
      style={{ width, height, borderRadius: width < 120 || height < 56 ? 12 : 16, ...theme, ...style }}
      onClick={() => onOpen(entry)}
      {...menuProps?.(entry.id)}
      aria-label={spokenLabel(entry)}
    >
      <span className="latest-grade-wash planning-accent-fill" aria-hidden="true" />
      <span className="bde-event-wash" aria-hidden="true" />
      <span className="bde-event-body">
        {lines.from ? (
          <span className="bde-event-from">
            <BdeLogo association={entry.association} size={lines.wide ? 17 : 15} />
            <span className="bde-event-from-name">{entry.association.name}</span>
            {entry.event.internal ? <InternalMark size={lines.wide ? 13 : 12} className="ml-auto" /> : null}
          </span>
        ) : null}
        <span className="bde-event-title" style={{ WebkitLineClamp: lines.titleLines }}>
          {lines.from ? null : <BdeLogo association={entry.association} size={14} className="mr-1 inline-block align-[-2px]" />}
          {!lines.from && entry.event.internal ? <InternalMark size={12} className="mr-1 inline-block align-[-1px]" /> : null}
          {entry.title}
        </span>
        {meta.map((text) => <span key={text} className="bde-event-meta">{text}</span>)}
      </span>
    </button>
  )
}

// A whole day: a slim card along the top of its day, above the hours.
export function BdeAllDayChip({ entry, width, style, onOpen, menuProps = null }) {
  const theme = themeStyle(useBdeThemeColor(entry.association))
  return (
    <button
      type="button"
      className={`planning-block bde-event bde-event-chip widget-card widget-card-visible isolate border text-text ${internalClass(entry)}`}
      style={{ width, ...theme, ...style }}
      onClick={() => onOpen(entry)}
      {...menuProps?.(entry.id)}
      aria-label={spokenLabel(entry)}
    >
      <span className="latest-grade-wash planning-accent-fill" aria-hidden="true" />
      <span className="bde-event-wash" aria-hidden="true" />
      <BdeLogo association={entry.association} size={16} />
      {entry.event.internal ? <InternalMark size={12} /> : null}
      <span className="bde-event-chip-title">{entry.title}</span>
    </button>
  )
}

// In the list: as a class's card (PlanningListCard), the hours first (« Toute
// la journée » for a day), then the title, the BDE and the place.
export function BdeListCard({ entry, onOpen, menuProps = null }) {
  const theme = themeStyle(useBdeThemeColor(entry.association))
  return (
    <button
      type="button"
      className={`planning-list-card bde-event widget-card widget-card-visible isolate relative flex w-full min-w-0 items-stretch gap-3 overflow-hidden card-corners-sm border p-[13px] text-left text-text cursor-pointer 4xl:gap-4 4xl:px-4 ${internalClass(entry)}`}
      style={theme}
      onClick={() => onOpen(entry)}
      {...menuProps?.(entry.id)}
      aria-label={spokenLabel(entry)}
    >
      <span className="latest-grade-wash planning-accent-fill" aria-hidden="true" />
      <span className="bde-event-wash" aria-hidden="true" />
      {/* No course's bar: its room kept, the hours in line with the classes'. */}
      <span className="w-[6px] shrink-0" aria-hidden="true" />
      <span className="flex min-w-0 flex-1 flex-col gap-1 4xl:flex-row 4xl:items-center 4xl:gap-5">
        <span className="font-body text-[13.5px] font-semibold leading-[1.2] tabular-nums text-text-secondary 4xl:w-[118px] 4xl:shrink-0 4xl:text-[15px] 4xl:text-text">{hoursText(entry)}</span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="line-clamp-2 font-body text-[16px] font-semibold leading-[1.25] text-text [overflow-wrap:anywhere]">{entry.title}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-[13.5px] font-medium leading-[1.35] text-text-muted">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <BdeLogo association={entry.association} size={16} />
              <span className="truncate">{entry.association.name}</span>
            </span>
            {entry.location ? <span className="truncate">{entry.location}</span> : null}
            {entry.event.internal ? (
              <span className="bde-internal-pill">
                <InternalMark size={11} />
                Interne
              </span>
            ) : null}
          </span>
        </span>
      </span>
    </button>
  )
}
