import { useEffect, useRef, useState } from 'react'
import { isWebKit } from '../alphaVideo'
import { TRIGGER_STRETCH, pulledEdge, stretchFor } from '../edgePull'
import { runRefreshers } from '../pullRefresh'

// On a phone, the page pulled past its top or its bottom stretches and shows
// « Accueil »'s 3D icons; let go far enough, it reloads what is on screen
// (src/pullRefresh.js). Not in the iOS app, which has its own pull
// (src/iosRefresh.js). One at each end of the page's column (`edge`).

const clips = import.meta.glob('../assets/home-icons-3d/{apps,calendar,grades,homework,mail}.{webm,mov,png}', { eager: true, query: '?url', import: 'default' })
const ICONS = ['apps', 'calendar', 'grades', 'homework', 'mail']
const clip = (name, extension) => clips[`../assets/home-icons-3d/${name}.${extension}`]

// Where a drag is the page's own: not in a sheet, a dialog, a field, nor a
// part that scrolls by itself.
function isPagePull(target) {
  if (target.closest?.('[role="dialog"], input, textarea, [contenteditable="true"]')) return false
  for (let node = target; node && node !== document.body; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY)) return false
  }
  return getComputedStyle(document.body).overflowY !== 'hidden'
}

function PullLoader({ edge }) {
  const [height, setHeight] = useState(0)
  const [phase, setPhase] = useState('idle')
  const busyRef = useRef(false)

  useEffect(() => {
    const phone = window.matchMedia('(max-width: 767px)')
    // Android's own pull to reload would run over this one.
    document.documentElement.style.overscrollBehaviorY = 'contain'
    let start = null
    let pulled = 0
    const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight

    const down = (event) => {
      start = null
      if (!phone.matches || busyRef.current || event.touches.length !== 1 || !isPagePull(event.target)) return
      const { clientX: x, clientY: y } = event.touches[0]
      start = { x, y, scrollY: window.scrollY, maxScroll: maxScroll(), claimed: false }
    }
    const move = (event) => {
      if (!start) return
      const dx = event.touches[0].clientX - start.x
      const dy = event.touches[0].clientY - start.y
      if (!start.claimed) {
        if (Math.hypot(dx, dy) < 8) return
        if (pulledEdge({ dx, dy, scrollY: start.scrollY, maxScroll: start.maxScroll }) !== edge || !event.cancelable) {
          start = null
          return
        }
        start.claimed = true
        setPhase('pulling')
      }
      event.preventDefault()
      pulled = stretchFor(edge === 'top' ? dy : -dy)
      setHeight(pulled)
    }
    const up = () => {
      if (!start?.claimed) return
      start = null
      if (pulled < TRIGGER_STRETCH) {
        setPhase('idle')
        setHeight(0)
        return
      }
      busyRef.current = true
      setPhase('loading')
      setHeight(TRIGGER_STRETCH)
      void runRefreshers({ minMs: 1100 }).then(() => {
        busyRef.current = false
        setPhase('idle')
        setHeight(0)
      })
    }

    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', up)
    window.addEventListener('touchcancel', up)
    return () => {
      document.documentElement.style.overscrollBehaviorY = ''
      window.removeEventListener('touchstart', down)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', up)
      window.removeEventListener('touchcancel', up)
    }
  }, [edge])

  // At the bottom, the room added is followed, so it shows as it grows.
  useEffect(() => {
    if (edge === 'bottom' && height) window.scrollTo(0, document.documentElement.scrollHeight)
  }, [edge, height])

  return (
    <div
      className={`pull-loader ${phase === 'pulling' ? '' : 'pull-loader--settle'} ${phase === 'loading' ? 'pull-loader--loading' : ''}`}
      style={{ height }}
      role="status"
    >
      {phase === 'loading' ? <span className="sr-only">Actualisation…</span> : null}
      {height ? (
        <div className="flex items-center gap-4" style={{ opacity: Math.min(height / TRIGGER_STRETCH, 1) }} aria-hidden="true">
          {ICONS.map((name, index) => (
            <span key={name} className="pull-loader-icon block size-9" style={{ animationDelay: `${index * 110}ms` }}>
              {phase === 'loading' ? (
                <video className="size-full object-contain" src={clip(name, isWebKit() ? 'mov' : 'webm')} poster={clip(name, 'png')} autoPlay loop muted playsInline disablePictureInPicture />
              ) : (
                <img className="size-full" src={clip(name, 'png')} alt="" draggable="false" style={{ transform: `scale(${Math.min(height / TRIGGER_STRETCH, 1)}) rotate(${(height - TRIGGER_STRETCH) / 3}deg)` }} />
              )}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export default PullLoader
