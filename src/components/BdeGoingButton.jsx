import { useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { errorText } from '../bdeApi'
import { usePageInterval } from '../pageVisit'
import { useBdeGoing } from '../useStudentBde'

// « J'y vais » on a BDE's event, in its bottom right corner (its card on
// « Vie étudiante », its sheet, the next one on « Accueil »): pressed, the student goes; again, they don't. Kept on tafac.fr
// (src/useStudentBde.js: markGoing), so it follows them from a device to
// another. How many go is the BDE's to read (its editor), never shown
// here. Nothing for an event over: it goes as the event ends, the page
// still open (its own clock, each minute). `event`: read with
// src/bdeEvents.js; with no `going` of its own (the editor's « Aperçu »),
// the button as a student sees it, still. `now`: the caller's clock, when
// it has one. `large`: the sheet's. `countFirst`: at a card's right end (a
// refusal said before the button).
//
// Marked: a little celebration (overrides/planning/bde-events.css): the
// button springs, its tick turns in, a burst of the BDE's colour around
// it. Taken back: none. Still for reduced motion.

// The burst's pieces, round the button as an ellipse its size: from just
// inside its edge out past it. Their angles (degrees, 0 to the right).
const ANGLES = [0, 32, 70, 110, 148, 180, 212, 250, 290, 328]

function piecesFor(large) {
  const [halfWidth, halfHeight] = large ? [62, 19] : [52, 15]
  return ANGLES.map((angle, index) => {
    const [x, y] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
    const reach = 1 + (index % 2 ? 10 : 16) / Math.hypot(x * halfWidth, y * halfHeight)
    return {
      '--x0': `${x * halfWidth * 0.8}px`,
      '--y0': `${y * halfHeight * 0.8}px`,
      '--x1': `${x * halfWidth * reach}px`,
      '--y1': `${y * halfHeight * reach}px`,
      '--turn': `${angle + 90}deg`,
      '--delay': `${(index % 3) * 25}ms`,
    }
  })
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
export default function BdeGoingButton({ event, now = null, large = false, countFirst = false, className = '' }) {
  const going = useBdeGoing(event)
  const [problem, setProblem] = useState('')
  // The time, each minute while it is shown: a sheet left open has no
  // caller's clock to say its event ended.
  const [clock, setClock] = useState(() => Date.now())
  usePageInterval(() => setClock(Date.now()), 60 * 1000)
  // Each time it's marked: a new burst (its key plays it again).
  const [bursts, setBursts] = useState(0)
  const buttonRef = useRef(null)
  // The tick's wrapper: its turn played from the script, the icon itself
  // never mounted anew (an icon mounted draws nothing for a moment).
  const tickRef = useRef(null)
  // Over, or internal to its BDE (its team's, no « J'y vais »): none.
  if (event.internal || event.end <= Math.max(now ?? 0, clock)) return null
  const pressed = Boolean(going?.going)
  const toggle = going ? async () => {
    setProblem('')
    if (!pressed && !reducedMotion()) {
      setBursts((count) => count + 1)
      buttonRef.current?.animate(
        [{ scale: 1 }, { scale: 0.9, offset: 0.18 }, { scale: 1.1, offset: 0.5 }, { scale: 0.98, offset: 0.78 }, { scale: 1 }],
        { duration: 520, easing: 'ease-out' },
      )
      tickRef.current?.animate(
        [{ rotate: '-90deg', scale: 0.2 }, { rotate: '0deg', scale: 1 }],
        { duration: 460, easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)' },
      )
    }
    const result = await going.toggle()
    if (result && !result.ok) setProblem(errorText(result))
  } : undefined
  // A refusal (the event just ended, no connection), where it was pressed.
  const problemText = problem ? <span className="font-body text-[13px] font-medium leading-tight text-error" role="status">{problem}</span> : null
  return (
    <span className={`flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 ${countFirst ? 'justify-end' : ''} ${className}`}>
      {countFirst ? problemText : null}
      <span className="relative inline-flex shrink-0">
      {bursts && pressed ? (
        <span key={bursts} className="bde-going-burst" aria-hidden="true">
          {piecesFor(large).map((style, index) => <span key={index} style={style} />)}
        </span>
      ) : null}
      <button
        ref={buttonRef}
        type="button"
        className={`bde-going glass-solid relative z-[1] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border text-text ${large ? 'h-[38px] pl-3 pr-4' : 'h-[30px] pl-2.5 pr-3'}`}
        aria-pressed={pressed}
        aria-disabled={going ? undefined : true}
        disabled={going?.busy}
        onClick={toggle}
      >
        <span ref={tickRef} className="inline-flex shrink-0" aria-hidden="true">
          <Icon icon={pressed ? 'ph:check-circle-fill' : 'ph:check-circle'} className={large ? 'size-[18px]' : 'size-4'} />
        </span>
        <span className={`font-body font-semibold leading-none ${large ? 'text-[15px]' : 'text-[13px]'}`}>J’y vais</span>
      </button>
      </span>
      {countFirst ? null : problemText}
    </span>
  )
}
