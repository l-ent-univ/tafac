import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bdeEventSchedule, ticketSite } from '../bdeEvents'
import { themeStyle, useBdeThemeColor } from '../bdeTheme'
import { useSheetDrag } from '../useSheetDrag'
import BdeGoingButton from './BdeGoingButton'
import CloseButton from './CloseButton'
import { GROUP_CARD_CLASSES, GroupRow } from './GroupCard'
import { BdeLogo, InternalMark } from './PlanningBdeEvent'

// A BDE's event opened (from the planning, or its BDE's « Vie étudiante »
// page): a sheet as a class's (PlanningEventSheet), washed in the BDE's
// theme colour (src/bdeTheme.js) rather than a course's. Its BDE (logo and name), its title,
// then a card with when it is, where, what the BDE says of it and where its
// tickets are sold (« Billetterie », opened in a new tab), and in
// its bottom right corner « J'y vais » (BdeGoingButton, while it isn't
// over), as on the event's cards.
// `event`: read with src/bdeEvents.js; `association`: its BDE (name and
// logo). `onOpenBde`: its « Vie étudiante » page, offered as a row (null:
// not offered, as on that page itself).
export default function BdeEventSheet({ event, association, onClose, onOpenBde = null }) {
  const dialogRef = useRef(null)
  const dismiss = useSheetDrag(dialogRef, onClose)
  const scrollRef = useRef(null)
  const [isStuck, setIsStuck] = useState(false)
  const { time, days } = bdeEventSchedule(event)
  const theme = themeStyle(useBdeThemeColor(association))

  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return undefined
    const handleScroll = () => setIsStuck(scroller.scrollTop > 2)
    scroller.addEventListener('scroll', handleScroll, { passive: true })
    return () => scroller.removeEventListener('scroll', handleScroll)
  }, [])

  // Focus in, Escape out, focus back where it was.
  useEffect(() => {
    const previous = document.activeElement
    dialogRef.current?.focus({ preventScroll: true })
    const handleKey = (keyEvent) => {
      if (keyEvent.key === 'Escape') dismiss()
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      if (previous?.isConnected) previous.focus?.({ preventScroll: true })
    }
  }, [dismiss])

  return createPortal(
    <div className="gd-root fixed inset-0 z-50 flex items-center justify-center p-5 max-sm:items-end max-sm:p-0" role="presentation">
      <div className="weather-modal-backdrop absolute inset-0 bg-backdrop animate-modal-backdrop-in" onClick={dismiss} aria-hidden="true" />
      <section
        ref={dialogRef}
        className="glass-solid glass--quiet modal-surface gd-dialog planning-sheet bde-event-sheet relative isolate flex max-h-[min(820px,calc(var(--app-h)-40px))] w-[min(448px,100%)] flex-col modal-corners [--modal-inset:24px] [--modal-inner-radius:20px] max-sm:[--modal-inset:16px] max-sm:[--modal-inner-radius:18px] border text-text outline-none max-sm:max-h-[calc(var(--app-h)-16px)] max-sm:rounded-b-none max-sm:border-b-0"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bde-event-sheet-title"
        tabIndex={-1}
        style={theme}
      >
        <div className="gd-clip relative flex min-h-0 flex-1 flex-col">
          <span className="bde-event-sheet-wash" aria-hidden="true" />
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
            <header className={`gd-header sticky top-0 z-20 ${isStuck ? 'is-stuck' : ''}`}>
              <span className="gd-header-blur" aria-hidden="true">
                <span /><span /><span /><span /><span />
              </span>
              <span className="gd-grabber relative mx-auto hidden h-[4px] w-9 rounded-full bg-text-30 max-sm:block max-sm:translate-y-2" aria-hidden="true" />
              <div className="relative flex items-center justify-end gap-2 px-6 pt-4 pb-2 max-sm:px-4 max-sm:pt-[14px]">
                <CloseButton glass onClick={dismiss} />
              </div>
            </header>

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 select-text px-6 pt-0 pb-6 max-sm:px-4 max-sm:pb-[max(20px,env(safe-area-inset-bottom))]">
              <div className="gd-rise grid min-w-0 gap-2.5">
                <span className="flex min-w-0 items-center gap-2">
                  <BdeLogo association={association} size={28} />
                  <span className="min-w-0 truncate font-body text-[14px] font-semibold leading-tight text-text-secondary">{association.name}</span>
                  {event.internal ? (
                    <span className="bde-internal-pill">
                      <InternalMark size={11} />
                      Interne
                    </span>
                  ) : null}
                </span>
                <h2 id="bde-event-sheet-title" className="m-0 font-display text-[24px] font-bold leading-[1.15] text-text [overflow-wrap:anywhere] max-sm:text-[22px]">{event.title}</h2>
              </div>
              <ul className={`${GROUP_CARD_CLASSES} gd-rise`} style={{ '--d': '60ms' }}>
                <GroupRow icon="ph:clock" title={time} />
                <GroupRow icon="ph:calendar-blank" title={days} wrap />
                {event.place ? <GroupRow icon="ph:map-pin-simple" title={event.place} wrap /> : null}
                {event.description ? <GroupRow icon="ph:text-align-left" title={event.description} wrap /> : null}
                {event.ticketUrl ? <GroupRow icon="ph:ticket" title="Billetterie" detail={ticketSite(event.ticketUrl)} href={event.ticketUrl} /> : null}
                {event.internal ? <GroupRow icon="ph:lock-simple" title="Interne au BDE" detail="Visible de l’équipe du BDE seulement" wrap /> : null}
              </ul>
              {onOpenBde ? (
                <ul className={`${GROUP_CARD_CLASSES} gd-rise`} style={{ '--d': '120ms' }}>
                  <GroupRow icon="ph:confetti" title={association.name} detail="Vie étudiante" onClick={onOpenBde} />
                </ul>
              ) : null}
              <BdeGoingButton event={event} large countFirst className="gd-rise" />
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  )
}
