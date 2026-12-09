import { useId, useMemo, useState, useSyncExternalStore } from 'react'

// SVG user space. The SVGs stretch to their box (preserveAspectRatio="none")
// and the strokes keep their pixel width (vector-effect), so the dots, the
// guide and the hover label are HTML laid over them in percentages.
const WIDTH = 100
const HEIGHT = 100
// The line keeps to this band of the layer (top to bottom, in %): low enough
// under the card's title that the hover label clears it, above the number.
// The tinted fill runs on to the bottom.
const LINE_TOP = 20
const LINE_BOTTOM = 38
// The y range never shrinks below 3 points, so a ±0.1 wobble stays flat.
const MIN_SPAN = 3
// While the semester runs, the grades so far take this share of the width
// (spaced by date) and the faded rest of the semester the remainder. On a
// true time scale, three weeks out of five months would be squeezed into a
// sliver.
const SOLID_SHARE = 0.72

const DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })

// An average's colour: red under 8, orange round 10, yellow-green at 12,
// green from 14, teal at the top. Hue stops, interpolated between.
const HUE_STOPS = [[0, -12], [8, 2], [10, 28], [12, 62], [14, 128], [16, 158], [20, 188]]

function hueFor(value) {
  if (value <= HUE_STOPS[0][0]) return HUE_STOPS[0][1]
  for (let i = 1; i < HUE_STOPS.length; i += 1) {
    const [at, hue] = HUE_STOPS[i]
    if (value <= at) {
      const [prevAt, prevHue] = HUE_STOPS[i - 1]
      return prevHue + ((value - prevAt) / (at - prevAt)) * (hue - prevHue)
    }
  }
  return HUE_STOPS[HUE_STOPS.length - 1][1]
}

function gradeColor(value) {
  const hue = (hueFor(value) + 360) % 360
  // Muted rather than vivid; yellows read pale at the same lightness, so a
  // touch darker there.
  const lightness = hue > 40 && hue < 100 ? 47 : 53
  return `hsl(${hue.toFixed(1)} 48% ${lightness}%)`
}

// Under a palette (Réglages › Apparence), the palette's hue instead: paler
// and softer for a low average, deeper and more vivid for a high one, the
// hue turning a little either side. Read from --p-hue, so it glides with
// the rest of the interface to a new pick.
function paletteColor(value) {
  const t = Math.min(1, Math.max(0, (value - 8) / 10))
  const lightness = 0.76 - 0.18 * t
  const chroma = 0.06 + 0.12 * t
  const turn = -24 + 48 * t
  return `oklch(${lightness.toFixed(3)} ${chroma.toFixed(3)} calc(var(--p-hue) + ${turn.toFixed(1)}))`
}

// Whether a palette is set: <html data-palette> (src/theme.js).
function subscribePalette(onChange) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] })
  return () => observer.disconnect()
}

const readPalette = () => document.documentElement.hasAttribute('data-palette')
const readNoPalette = () => false

function toTime(date) {
  const time = Date.parse(date)
  return Number.isFinite(time) ? time : null
}

// Monotone cubic through the points (Fritsch–Carlson, d3's curveMonotoneX):
// smooth, and never overshoots between two real averages.
function buildMonotonePath(points) {
  const count = points.length
  const dx = []
  const slopes = []
  for (let i = 0; i < count - 1; i += 1) {
    dx.push(points[i + 1].x - points[i].x)
    slopes.push((points[i + 1].y - points[i].y) / dx[i])
  }

  const tangents = [slopes[0]]
  for (let i = 1; i < count - 1; i += 1) {
    tangents.push(slopes[i - 1] * slopes[i] <= 0
      ? 0
      : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slopes[i - 1] + (dx[i] + 2 * dx[i - 1]) / slopes[i]))
  }
  tangents.push(slopes[count - 2])

  let path = `M${points[0].x},${points[0].y}`
  for (let i = 0; i < count - 1; i += 1) {
    const third = dx[i] / 3
    path += `C${points[i].x + third},${points[i].y + tangents[i] * third},${points[i + 1].x - third},${points[i + 1].y - tangents[i + 1] * third},${points[i + 1].x},${points[i + 1].y}`
  }
  return path
}

function formatAverage(value) {
  return String(parseFloat(value.toFixed(2)))
}

function formatDelta(delta) {
  const rounded = parseFloat(delta.toFixed(2))
  if (rounded === 0) return '='
  return `${rounded > 0 ? '+' : '−'}${String(Math.abs(rounded))}`
}

// The general average over the semester, drawn as the card's background:
// a line coloured by the average it reaches (red to green, or the palette's
// hue from pale to deep when one is set), with a soft glow and
// a tinted fill, solid up to the latest grade (a pulsing dot), then dashed
// for the rest of the semester. It draws itself in on mount; under the
// pointer, the line past the hovered grade dims and a guide, a dot and a
// label (date, average, change since the grade before) follow it.
function AverageSparkline({ history, semesterEnd = null, className = '' }) {
  const [hoverIndex, setHoverIndex] = useState(null)
  // The last hovered point stays put while the hover fades out.
  const [shownIndex, setShownIndex] = useState(null)
  // Read once on mount: is the semester still running?
  const [now] = useState(Date.now)
  const hasPalette = useSyncExternalStore(subscribePalette, readPalette, readNoPalette)
  const baseId = useId()
  const strokeId = `${baseId}-stroke`
  const fadeId = `${baseId}-fade`
  const maskId = `${baseId}-mask`

  const chart = useMemo(() => {
    const dated = (history ?? [])
      .map((point) => ({ ...point, time: toTime(point.date) }))
      .filter((point) => point.time != null)
    if (dated.length < 2) return null

    const start = dated[0].time
    const last = dated[dated.length - 1].time
    const endTime = toTime(semesterEnd)
    // Only a semester still running has a rest to come (and a live latest
    // grade); a past one is drawn whole.
    const hasRest = endTime != null && endTime > last && endTime > now
    const solidWidth = hasRest ? WIDTH * SOLID_SHARE : WIDTH
    const values = dated.map((point) => point.average)
    const low = Math.min(...values)
    const high = Math.max(...values)
    const span = Math.max(high - low, MIN_SPAN)
    const floor = (low + high) / 2 - span / 2
    const toX = (time) => ((time - start) / (last - start)) * solidWidth
    const toY = (value) => LINE_TOP + (1 - (value - floor) / span) * (LINE_BOTTOM - LINE_TOP)

    const points = dated.map((point, index) => ({
      ...point,
      x: toX(point.time),
      y: toY(point.average),
      color: (hasPalette ? paletteColor : gradeColor)(point.average),
      delta: index > 0 ? point.average - dated[index - 1].average : null,
    }))
    const tip = points[points.length - 1]
    const line = buildMonotonePath(points)
    return {
      points,
      tip,
      isOngoing: hasRest,
      line,
      // One fill under the line and the rest of the semester alike, so
      // there's no seam at the latest grade.
      area: `${line}H${WIDTH}V${HEIGHT}H0Z`,
      rest: hasRest ? `M${tip.x},${tip.y}H${WIDTH}` : null,
      // The stroke's colour stops, one per grade along x; the rest of the
      // semester keeps the latest one.
      stops: points.map((point) => ({ offset: point.x / WIDTH, color: point.color })),
      summary: `Évolution de la moyenne : ${formatAverage(points[0].average)} le ${DAY_FORMAT.format(points[0].time)}, ${formatAverage(tip.average)} le ${DAY_FORMAT.format(tip.time)}`,
    }
  }, [history, semesterEnd, now, hasPalette])

  if (!chart) return null

  // Nearest point to the pointer, in x only.
  const handlePointer = (event) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * WIDTH
    let nearest = 0
    for (let i = 1; i < chart.points.length; i += 1) {
      if (Math.abs(chart.points[i].x - x) < Math.abs(chart.points[nearest].x - x)) nearest = i
    }
    setHoverIndex(nearest)
    setShownIndex(nearest)
  }

  const active = hoverIndex != null
  const shown = shownIndex != null ? chart.points[Math.min(shownIndex, chart.points.length - 1)] : null
  // The lit part of the line ends at the hovered grade, the whole line otherwise.
  const litRight = active ? WIDTH - chart.points[hoverIndex].x : 0
  const strokeUrl = `url(#${strokeId})`

  return (
    <div
      role="img"
      aria-label={chart.summary}
      data-active={active ? 'true' : undefined}
      className={`average-sparkline ${className}`}
      onPointerMove={handlePointer}
      onPointerDown={handlePointer}
      onPointerLeave={() => setHoverIndex(null)}
    >
      <div className="average-sparkline-draw absolute inset-0">
        {/* Under it all: the fill and the line, dimmed. */}
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 block h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={strokeId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={WIDTH} y2="0">
              {chart.stops.map((stop, index) => (
                <stop key={index} offset={stop.offset} style={{ stopColor: stop.color }} />
              ))}
            </linearGradient>
            <linearGradient id={fadeId} gradientUnits="userSpaceOnUse" x1="0" y1={LINE_TOP} x2="0" y2={HEIGHT}>
              <stop offset="0" stopColor="white" stopOpacity="1" />
              <stop offset="0.55" stopColor="white" stopOpacity="0.25" />
              <stop offset="1" stopColor="white" stopOpacity="0" />
            </linearGradient>
            <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={WIDTH} height={HEIGHT}>
              <rect x="0" y="0" width={WIDTH} height={HEIGHT} fill={`url(#${fadeId})`} />
            </mask>
          </defs>
          <path d={chart.area} fill={strokeUrl} mask={`url(#${maskId})`} className="average-sparkline-area" />
          {chart.rest ? (
            <path d={chart.rest} fill="none" style={{ stroke: chart.tip.color }} strokeOpacity="0.4" strokeWidth="2.5" strokeDasharray="1 7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          ) : null}
          <path d={chart.line} fill="none" stroke={strokeUrl} strokeOpacity="0.28" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Over it, lit up to the hovered grade: the glow and the line. */}
        <div className="average-sparkline-lit absolute inset-0" style={{ clipPath: `inset(-20% ${litRight}% -20% -20%)` }}>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="average-sparkline-glow absolute inset-0 block h-full w-full" aria-hidden="true">
            <path d={chart.line} fill="none" stroke={strokeUrl} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 block h-full w-full" aria-hidden="true">
            <path d={chart.area} fill={strokeUrl} mask={`url(#${maskId})`} className="average-sparkline-area-lit" />
            <path d={chart.line} fill="none" stroke={strokeUrl} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
      </div>

      {/* Each grade, a small bead, while the pointer is on the line. */}
      <span aria-hidden="true" className="average-sparkline-marks pointer-events-none absolute inset-0">
        {chart.points.map((point, index) => (
          <span
            key={index}
            className="absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-widget-bg"
            style={{ left: `${point.x}%`, top: `${point.y}%`, backgroundColor: point.color, transitionDelay: `${index * 18}ms` }}
          />
        ))}
      </span>

      {/* Latest grade of a semester still running: a dot with a ring pulsing out of it. */}
      {chart.isOngoing ? (
        <span
          aria-hidden="true"
          className="average-sparkline-tip pointer-events-none absolute size-[13px] -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${chart.tip.x}%`, top: `${chart.tip.y}%`, color: chart.tip.color }}
        >
          <span className="absolute inset-0 rounded-full bg-current opacity-50 animate-ping motion-reduce:animate-none motion-reduce:opacity-0" />
          <span className="chart-dot absolute inset-0 rounded-full" />
        </span>
      ) : null}

      {shown ? (
        <>
          {/* The guide, from the grade down: under the card's number. */}
          <span
            aria-hidden="true"
            className="average-sparkline-hover average-sparkline-guide pointer-events-none absolute bottom-0 w-[2px] -translate-x-1/2 rounded-full"
            style={{ left: `${shown.x}%`, top: `${shown.y}%`, '--spark-color': shown.color }}
          />
        {/* Dot and label over the card's title and number. */}
        <span aria-hidden="true" className="average-sparkline-hover pointer-events-none absolute inset-0 z-20">
          <span
            className="average-sparkline-dot absolute size-[15px] -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${shown.x}%`, top: `${shown.y}%`, color: shown.color }}
          >
            <span className="chart-dot absolute inset-0 rounded-full" />
          </span>
          <span
            className="average-sparkline-label absolute flex items-center gap-[6px] whitespace-nowrap rounded-full bg-black py-[4px] pl-[5px] pr-[8px] text-[11px] font-semibold leading-none text-white dark:bg-white dark:text-black"
            // Slid by its own width in step with the grade's x (centred mid-way,
            // flush to an edge at either end), so it never leaves the card,
            // however wide it is.
            style={{ left: `calc(10px + (100% - 20px) * ${shown.x / WIDTH})`, top: `${shown.y}%`, transform: `translate(-${shown.x}%, calc(-100% - 13px))` }}
          >
            <span className="size-[9px] shrink-0 rounded-full" style={{ backgroundColor: shown.color }} />
            <span className="opacity-70">{DAY_FORMAT.format(shown.time)}</span>
            <span className="tabular-nums">{formatAverage(shown.average)}</span>
            {shown.delta != null ? (
              <span
                className="average-sparkline-delta tabular-nums rounded-full px-[5px] py-[2px] -my-[2px] -mr-[3px]"
                data-trend={shown.delta > 0.005 ? 'up' : shown.delta < -0.005 ? 'down' : 'flat'}
              >
                {formatDelta(shown.delta)}
              </span>
            ) : null}
          </span>
        </span>
        </>
      ) : null}
    </div>
  )
}

export default AverageSparkline
