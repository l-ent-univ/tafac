import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { buildLandingPreview } from '../landingPreview'
import { buildGradesPreview, buildMailPreview, buildPlanningPreview } from '../landingShowcasePreview'
import { formatClassesDayLabel, formatHour } from '../nextClassesDay'
import calendarIcon from '../assets/home-icons/calendar.png'
import MailRowContent from './MailRowContent'
import PlanningEventBlock from './PlanningEventBlock'
import { PlanningListCard } from './PlanningListView'
import WidgetAverageGrade from './WidgetAverageGrade'
import WidgetDeadlines from './WidgetDeadlines'
import WidgetLatestGrade from './WidgetLatestGrade'
import WidgetUes from './WidgetUes'
import { formatReceivedAt, getSenderLabel, parseDate } from './widgetListUtils'

// iOS app, first launch: what each page of the story shows of its feature
// (docs/IOS-ONBOARDING.md). The app's own cards and rows, filled with the
// demo account's data as the landing's previews are (src/landingPreview.js,
// src/landingShowcasePreview.js): nothing is asked of a server. Pictures
// of the app, not controls: the story puts them in an inert frame.

const noop = () => {}

// One card of a page, arriving after the one before it (`order`).
function StageCard({ order = 0, className = '', children }) {
  return (
    <div className={`ios-onb-card ${className}`} style={{ '--order': order }}>
      {children}
    </div>
  )
}

// « Accueil »: its « Prochains cours » card as the dashboard draws it
// (WidgetNextClasses): the next day's classes, each the Planning's block
// beside its hours, on demo data. The blocks are laid out in pixels: the
// card's width measured. Under it the latest grade and the average.
const HOME_CLASSES = 2
const HOME_BLOCK_HEIGHT = 76
const HOME_TIME_COLUMN = 52
const HOME_TIME_GAP = 12

function HomeStage() {
  const day = useMemo(() => {
    const now = new Date()
    const first = buildPlanningPreview(now).days[0]
    return first ? { label: formatClassesDayLabel(first.day, now), classes: first.classes.slice(0, HOME_CLASSES) } : null
  }, [])
  // Under it, as on « Accueil »: the latest grade and the average.
  const latest = useMemo(() => buildLandingPreview().latestGrades[0] ?? null, [])
  const releve = useMemo(() => buildGradesPreview().releve, [])
  const listRef = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return undefined
    setWidth(list.clientWidth)
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(list)
    return () => observer.disconnect()
  }, [])
  const blockWidth = Math.max(0, width - HOME_TIME_COLUMN - HOME_TIME_GAP)
  return (
    <div className="ios-onb-stage">
      <StageCard>
        <article className="next-classes-widget widget-card widget-card-visible flex min-w-0 flex-col gap-2 border border-white bg-widget-bg p-3 text-text shadow-md card-corners">
          <div className="flex min-w-0 items-center gap-2">
            <img src={calendarIcon} alt="" width="22" height="22" draggable="false" className="size-[22px] shrink-0" />
            <h2 className="m-0 min-w-0 truncate font-body text-[15px] font-medium leading-[1.06] text-text-muted">Prochains cours</h2>
            {day?.label ? <span className="ml-auto shrink-0 font-body text-[13px] font-semibold text-text-secondary">{day.label}</span> : null}
          </div>
          <ol ref={listRef} className="m-0 grid list-none gap-2 p-0 pt-1">
            {(day?.classes ?? []).map(({ event, accent }) => (
              <li key={event.id} className="flex items-center" style={{ gap: HOME_TIME_GAP }}>
                <span className="shrink-0 text-center font-body tabular-nums" style={{ width: HOME_TIME_COLUMN }}>
                  <span className="block text-[15px] font-semibold leading-[1.25]">{formatHour(new Date(event.start))}</span>
                  <span className="block text-[12px] font-medium leading-[1.3] text-text-muted">{formatHour(new Date(event.end))}</span>
                </span>
                {blockWidth > 0 ? (
                  <PlanningEventBlock
                    event={event}
                    accent={accent}
                    variant="compact"
                    stackFirst
                    width={blockWidth}
                    height={HOME_BLOCK_HEIGHT}
                    style={{ position: 'relative', flex: 'none' }}
                  />
                ) : (
                  <span className="flex-1" style={{ height: HOME_BLOCK_HEIGHT }} />
                )}
              </li>
            ))}
          </ol>
        </article>
      </StageCard>
      <div className="ios-onb-stage--pair ios-onb-home-row grid gap-2">
        {latest ? (
          <StageCard order={1}>
            <WidgetLatestGrade visible preview={latest} />
          </StageCard>
        ) : null}
        <StageCard order={2}>
          <WidgetAverageGrade releve={releve} visible />
        </StageCard>
      </div>
    </div>
  )
}

// The Planning: the next classes as its list draws them.
const PLANNING_CLASSES = 2

function PlanningStage() {
  const classes = useMemo(() => buildPlanningPreview().days.flatMap((day) => day.classes).slice(0, PLANNING_CLASSES), [])
  return (
    <div className="ios-onb-stage ios-onb-stage--list">
      {classes.map(({ event, accent, ongoing }, index) => (
        <StageCard key={event.id} order={index}>
          <PlanningListCard event={event} accent={accent} ongoing={ongoing} onOpen={noop} />
        </StageCard>
      ))}
    </div>
  )
}

// The Messagerie: the inbox's first mails, as its list shows them.
const MAIL_ROWS = 2

function MailStage() {
  const mail = useMemo(() => buildMailPreview(), [])
  const now = new Date()
  return (
    <div className="ios-onb-stage">
      <StageCard>
        <div className="ios-onb-inbox glass glass--quiet card-corners px-4 pt-3 pb-1">
          <p className="m-0 flex items-center gap-2 pb-1 font-body text-[15px] font-semibold text-text">
            <Icon icon="ph:envelope-simple" className="size-[17px]" aria-hidden="true" />
            Réception
            <span className="lent-button lent-button--tag mail-unread-pill inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-[6px] text-[11px] font-semibold leading-none tabular-nums">{mail.unreadCount}</span>
          </p>
          <ul className="m-0 list-none p-0">
            {mail.messages.slice(0, MAIL_ROWS).map((message) => (
              <li key={message.id} className="flex min-w-0 flex-col gap-[3px] border-b border-border py-3 last:border-b-0">
                <MailRowContent
                  message={message}
                  person={message.from}
                  sender={getSenderLabel(message.from)}
                  senderDomain={message.domainCue}
                  timeLabel={formatReceivedAt(parseDate(message.receivedAt), now)}
                />
              </li>
            ))}
          </ul>
        </div>
      </StageCard>
    </div>
  )
}

// « Mes notes »: the semester's average and the UEs validated.
function GradesStage() {
  const grades = useMemo(() => buildGradesPreview(), [])
  return (
    <div className="ios-onb-stage ios-onb-stage--pair">
      <StageCard>
        <WidgetAverageGrade releve={grades.releve} visible />
      </StageCard>
      <StageCard order={1}>
        <WidgetUes releve={grades.releve} config={grades.config} visible />
      </StageCard>
    </div>
  )
}

// Moodle: the work to hand in, as « Accueil »'s card lists it.
function MoodleStage() {
  const preview = useMemo(() => buildLandingPreview(), [])
  return (
    <div className="ios-onb-stage">
      <StageCard>
        <WidgetDeadlines visible preview={preview.deadlines[0] ?? { status: 'ok', moodleHref: null, items: [] }} />
      </StageCard>
    </div>
  )
}

// The home screen's widget, medium (src-tauri/gen/apple/TafacWidget,
// docs/IOS.md): « Prochains cours », its day, then two classes, each its
// hours beside the Planning's block in its course's colour, as « Accueil »'s
// card, which the widget is the sibling of: a tile has the course and its
// room, no teacher. A day with one class left shows the next day's first
// under it, that day said under its hours.
// Drawn at the widget's own size (338 pt wide: the blocks are laid out in
// points).
const WIDGET_CLASSES = 2
const WIDGET_BLOCK = { width: 248, height: 50 }

function WidgetStage() {
  const widget = useMemo(() => {
    const now = new Date()
    const days = buildPlanningPreview(now).days
    const classes = days
      .flatMap((day, index) => day.classes.map((item) => ({ ...item, under: index > 0 ? formatClassesDayLabel(day.day, now) : null })))
      .slice(0, WIDGET_CLASSES)
    return { label: days[0] ? formatClassesDayLabel(days[0].day, now) : null, classes }
  }, [])
  return (
    <div className="ios-onb-stage ios-onb-stage--centred">
      <StageCard>
        <div className="ios-onb-widget">
          <div className="flex items-center gap-[6px]">
            <img src={calendarIcon} alt="" width="18" height="18" className="size-[18px] shrink-0" />
            <span className="min-w-0 flex-1 truncate font-body text-[15px] font-medium leading-none text-text-muted">Prochains cours</span>
            {widget.label ? <span className="shrink-0 font-body text-[13px] font-semibold leading-none text-text-secondary">{widget.label}</span> : null}
          </div>
          <ol className="m-0 grid list-none gap-[6px] p-0">
            {widget.classes.map(({ event, accent, under }) => (
              <li key={event.id} className="flex items-center gap-[10px]">
                <span className="w-[48px] shrink-0 text-center font-body tabular-nums">
                  <span className="block text-[15px] font-semibold leading-[1.2]">{formatHour(new Date(event.start))}</span>
                  <span className="block text-[12px] font-medium leading-[1.25] text-text-muted">{formatHour(new Date(event.end))}</span>
                  {under ? <span className="block text-[11px] font-semibold leading-[1.25] text-brand">{under}</span> : null}
                </span>
                <PlanningEventBlock
                  event={{ ...event, teacher: null }}
                  accent={accent}
                  variant="compact"
                  stackFirst
                  width={WIDGET_BLOCK.width}
                  height={WIDGET_BLOCK.height}
                  style={{ position: 'relative', flex: 'none' }}
                />
              </li>
            ))}
          </ol>
        </div>
      </StageCard>
    </div>
  )
}

const STAGES = {
  home: HomeStage,
  planning: PlanningStage,
  mail: MailStage,
  grades: GradesStage,
  moodle: MoodleStage,
  widget: WidgetStage,
}

// The stage of the story's page `id` (src/iosOnboardingScenes.js).
export default function IosOnboardingStage({ id }) {
  const Stage = STAGES[id]
  return Stage ? (
    <div inert aria-hidden="true">
      <Stage />
    </div>
  ) : null
}
