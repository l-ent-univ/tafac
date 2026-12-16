import { GRID_HEIGHT, HOURS, LABEL_COLUMN, dayColumn, layoutDayBlocks, yForHour, yForTime } from '../planningGrid'
import { fullDayText, startOfWeek, weekRangeText } from '../planningDates'
import { eventsOnDay } from '../planningEvents'
import { dayNoteKind, failedWeeks, pageNoteKind } from '../planningStates'
import PlanningEventBlock from './PlanningEventBlock'
import PlanningNote from './PlanningNote'
import { BdeAllDayChip, BdeEventBlock } from './PlanningBdeEvent'

// A column's note sits at 10:30, where the day's first classes would be;
// a page's, larger, from 08:30.
const NOTE_HOUR = 10.5
const PAGE_NOTE_HOUR = 8.5
const NOW_MARK_WIDTH = LABEL_COLUMN - 4
// A whole day's events (a BDE's: src/bdeEvents.js), along the top of their
// day above the hours: a row each, as many rows as the fullest day needs.
const ALL_DAY_ROW = 28
const ALL_DAY_GAP = 4
const ALL_DAY_BELOW = 10

// The hours: their labels and hairlines (no half hours), and in a view of
// several days a hairline between the days. Faded out on a page without
// any class, where only the notes stay.
function HourGrid({ dayCount, width, bare }) {
  return (
    <div className={`planning-grid ${bare ? 'is-bare' : ''}`} aria-hidden="true">
      {HOURS.map((hour) => (
        <div key={hour} className="planning-hour" style={{ top: yForHour(hour) - 5 }}>
          <span className="planning-hour-label">{`${String(hour).padStart(2, '0')}:00`}</span>
          <span className="planning-hour-line" />
        </div>
      ))}
      {Array.from({ length: dayCount - 1 }, (_, index) => (
        <span key={index} className="planning-day-divider" style={{ left: dayColumn(width, index + 1, dayCount).x - 0.75, top: yForHour(HOURS[0]), height: yForHour(HOURS.at(-1)) - yForHour(HOURS[0]) }} />
      ))}
    </div>
  )
}

// A column's note (PlanningNote), beside days with classes: compact, in a
// week's narrow column the icon over the text.
function DayNote({ kind, column, stacked, onRetry, onOpenAccount }) {
  const inset = stacked ? 4 : 8
  return (
    <PlanningNote
      kind={kind}
      compact
      stacked={stacked}
      onRetry={onRetry}
      onOpenAccount={onOpenAccount}
      style={{ position: 'absolute', left: column.x + inset, width: column.width - 2 * inset, top: yForHour(NOTE_HOUR) - 18 }}
    />
  )
}

// Now, on today's column: a "Maint." capsule over the hours and a line
// (only once its week has loaded with classes: PlanningDayPage). In
// the week, the line is drawn across today's column alone, faint over the
// days before it.
function NowLine({ now, todayKey, column, week }) {
  const y = yForTime(now, todayKey)
  if (y < yForHour(HOURS[0]) || y > yForHour(HOURS.at(-1))) return null
  return (
    <div className="planning-now" style={{ top: y - 11, width: column.x + column.width - 1 }} aria-hidden="true">
      <span className="planning-now-mark" style={{ width: NOW_MARK_WIDTH }}>Maint.</span>
      {week ? (
        <>
          <span className="planning-now-line is-faint" style={{ left: NOW_MARK_WIDTH, width: column.x - NOW_MARK_WIDTH }} />
          <span className="planning-now-line" style={{ left: column.x }} />
        </>
      ) : <span className="planning-now-line" style={{ left: NOW_MARK_WIDTH }} />}
    </div>
  )
}

// One page of the planning: its `days` side by side (one, two, or a week's
// five or seven). `onRetry(monday)`: a failed week asked again;
// `onOpenAccount`: Mon compte, where the group is chosen. `menuProps`: a
// block's right-click menu (PlanningPage's useContextMenu). `events` may
// hold the student's BDE's among the classes (`kind: 'bde'`,
// src/bdeEvents.js): drawn as theirs (PlanningBdeEvent), a whole day's
// along the top of its day, over the hours moved down for them. They
// aren't classes: the page's and the days' notes (no class, loading,
// failed and its "Réessayer") count the classes only (planningStates.js).
// `slotMenuProps(day)`: the right-click menu of a day's hours under its
// blocks (PlanningPage's « Nouvel événement du BDE »), none without it. `marks`: the class lit up and the absences shown
// ({ highlightId, absenceOf(event) }).
function PlanningDayPage({ days, width, events, statusOn, accentFor, now, todayKey, weekBlocks = false, onOpen, menuProps = null, marks = null, slotMenuProps = null, onRetry = null, onOpenAccount = null }) {
  const dayCount = days.length
  const week = dayCount > 2
  const perDay = days.map((day) => eventsOnDay(events, day))
  // Nothing drawn on the hours, a BDE's event no more than a class.
  const bare = perDay.every((list) => list.length === 0)
  const allDayPerDay = perDay.map((list) => list.filter((event) => event.allDay))
  const timedPerDay = perDay.map((list) => list.filter((event) => !event.allDay))
  const allDayRows = Math.max(0, ...allDayPerDay.map((list) => list.length))
  const allDayHeight = allDayRows ? allDayRows * (ALL_DAY_ROW + ALL_DAY_GAP) - ALL_DAY_GAP + ALL_DAY_BELOW : 0
  const todayIndex = days.indexOf(todayKey)
  // The now line only over a week with classes: none while it loads, none
  // on an empty week.
  const todayMonday = startOfWeek(todayKey)
  const showNow = todayIndex >= 0
    && statusOn(todayKey) === 'loaded'
    && events.some((event) => startOfWeek(event.day) === todayMonday)
  // No class on the whole page: one note, in full, in its middle (its
  // "Réessayer" asks every failed week of the page again). A BDE's event
  // isn't a class: a planning that failed or is on its way still says so.
  const pageKind = pageNoteKind(perDay, days.map(statusOn))
  const retryPage = onRetry ? () => failedWeeks(days, statusOn).forEach((monday) => onRetry(monday)) : null

  return (
    <div className="planning-page-day" style={{ height: GRID_HEIGHT + allDayHeight }} role="region" aria-label={week ? `Semaine du ${weekRangeText(days[0])}` : days.map(fullDayText).join(' et ')}>
      {width > 0 && allDayRows ? days.flatMap((day, index) => {
        const column = dayColumn(width, index, dayCount)
        const inset = index >= 1 ? 2 : 1
        return allDayPerDay[index].map((entry, row) => (
          <BdeAllDayChip
            key={entry.id}
            entry={entry}
            width={column.width - 2 * inset}
            style={{ position: 'absolute', left: column.x + inset, top: row * (ALL_DAY_ROW + ALL_DAY_GAP), height: ALL_DAY_ROW }}
            onOpen={onOpen}
            menuProps={menuProps}
          />
        ))
      }) : null}
      {width > 0 ? (
        <div className="absolute inset-x-0 bottom-0" style={{ top: allDayHeight }}>
          <HourGrid dayCount={dayCount} width={width} bare={bare} />
          {slotMenuProps ? days.map((day, index) => {
            const column = dayColumn(width, index, dayCount)
            return <div key={`slot-${day}`} className="planning-slot" style={{ position: 'absolute', left: column.x, width: column.width, top: 0, height: GRID_HEIGHT }} {...slotMenuProps(day)} />
          }) : null}
          {days.flatMap((day, index) => layoutDayBlocks(timedPerDay[index], { dayKey: day, dayIndex: index, dayCount, width, weekBlocks })).map((block) => (block.event.kind === 'bde' ? (
            <BdeEventBlock
              key={block.event.id}
              entry={block.event}
              variant={block.variant}
              width={block.width}
              height={block.height}
              style={{ position: 'absolute', left: block.x, top: block.y }}
              onOpen={onOpen}
              menuProps={menuProps}
            />
          ) : (
            <PlanningEventBlock
              key={block.event.id}
              event={block.event}
              accent={accentFor(block.event.title)}
              variant={block.variant}
              stackFirst={block.stackFirst}
              width={block.width}
              height={block.height}
              style={{ position: 'absolute', left: block.x, top: block.y }}
              onOpen={onOpen}
              menuProps={menuProps}
              highlighted={marks?.highlightId === block.event.id}
              absence={marks?.absenceOf?.(block.event) ?? null}
            />
          )))}
          {pageKind ? (
            <PlanningNote
              kind={pageKind}
              text={pageKind === 'loaded' && week ? 'Aucun cours cette semaine' : null}
              onRetry={retryPage}
              onOpenAccount={onOpenAccount}
              style={{ position: 'absolute', left: 16, width: width - 32, top: yForHour(PAGE_NOTE_HOUR) }}
            />
          ) : days.map((day, index) => {
            const kind = dayNoteKind(perDay[index], statusOn(day))
            return kind ? (
              <DayNote
                key={day}
                kind={kind}
                column={dayColumn(width, index, dayCount)}
                stacked={week}
                onRetry={onRetry ? () => onRetry(startOfWeek(day)) : null}
                onOpenAccount={onOpenAccount}
              />
            ) : null
          })}
          {showNow ? <NowLine now={now} todayKey={todayKey} column={dayColumn(width, todayIndex, dayCount)} week={week} /> : null}
        </div>
      ) : null}
    </div>
  )
}

export default PlanningDayPage
