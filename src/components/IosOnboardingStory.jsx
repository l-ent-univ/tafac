import { useCallback, useEffect, useRef, useState } from 'react'
import { isWebKit } from '../alphaVideo'
import { STORY_HOLD_MS, STORY_PAGE_MS, storyDragSkips, storyDragStarts, storyTap, storyTapSide } from '../iosOnboarding'
import { STORY_PAGES, sceneClip } from '../iosOnboardingScenes'
import IosOnboardingStage from './IosOnboardingStages'
import LentButton from './LentButton'
import LogoBut1 from './LogoBut1'

// iOS app, first launch: the story (docs/IOS-ONBOARDING.md). One page per
// feature, each on screen STORY_PAGE_MS; a bar per page at the top, the
// page's own filling as its time passes. A tap on the right half goes on,
// on the left half back; a press held pauses; a swipe down, or « Passer »,
// leaves it for the steps that follow (`onOver`).
// The page shown is its parent's (`page`, `onPage`): the scene behind the
// story follows it, and dims with a swipe down (`onDrag`: how far it
// went, 0 to 1, null once let go).

// The page left for the next step: its content fades out first.
const LEAVE_MS = 200
// A swipe down drags the story with the finger, a little less than the
// finger moves, fading: gone at this distance (never under FADE_FLOOR
// while held).
const DRAG_RATIO = 0.9
const DRAG_FADE_DISTANCE = 360
const DRAG_FADE_FLOOR = 0.25
const SPRING = 'transform 380ms cubic-bezier(0.32, 0.72, 0, 1), opacity 380ms cubic-bezier(0.32, 0.72, 0, 1)'
// The icon's clip starts once its arrival has begun (the story's CSS).
const CLIP_DELAY_MS = 260

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// The page's icon: « Accueil »'s, as a clip that turns once and stops
// facing front; its still picture until the clip has a frame, and for
// whoever asked for less motion. `paused`: the story is held or hidden.
function StoryIcon({ name, paused }) {
  const clip = sceneClip(name)
  const videoRef = useRef(null)
  const [live, setLive] = useState(false)
  const [still] = useState(prefersReducedMotion)

  // Starts a moment in, stops with the story, goes on where it was.
  const startedRef = useRef(false)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return undefined
    if (paused) {
      video.pause()
      return undefined
    }
    if (video.ended) return undefined
    // Refused (a data saver): the still stays, which is the icon.
    const play = () => video.play().catch(() => {})
    if (startedRef.current) {
      play()
      return undefined
    }
    const timer = window.setTimeout(() => {
      startedRef.current = true
      play()
    }, CLIP_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [paused])

  return (
    <span className="ios-onb-icon" aria-hidden="true">
      <img src={clip.still} alt="" width="56" height="56" draggable="false" className={live ? 'invisible' : ''} />
      {still || !clip.mov || !clip.webm ? null : (
        <video
          ref={videoRef}
          src={isWebKit() ? clip.mov : clip.webm}
          width="56"
          height="56"
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          className={live ? '' : 'invisible'}
          onPlaying={() => setLive(true)}
        />
      )}
    </span>
  )
}

function IosOnboardingStory({ page, onPage, onDrag, onOver }) {
  const count = STORY_PAGES.length
  const current = STORY_PAGES[page]
  const rootRef = useRef(null)
  // The page's bar started over (the first page tapped back).
  const [run, setRun] = useState(0)
  const [held, setHeld] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden')
  const [leaving, setLeaving] = useState(false)
  const paused = held || dragging || hidden || leaving

  useEffect(() => {
    const handleVisibility = () => setHidden(document.visibilityState === 'hidden')
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  // Leaves the story: its content fades out, then the next step.
  const leaveTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])
  const leave = useCallback(() => {
    if (leaveTimer.current) return
    setLeaving(true)
    leaveTimer.current = window.setTimeout(onOver, prefersReducedMotion() ? 0 : LEAVE_MS)
  }, [onOver])

  const go = useCallback((side) => {
    const next = storyTap(page, side, count)
    if (next.over) leave()
    else if (next.restart) setRun((value) => value + 1)
    else onPage(next.index)
  }, [page, count, leave, onPage])

  // One finger at a time. A press that stays put for STORY_HOLD_MS is a
  // hold; one that moves down is a drag; anything else, let go, is a tap.
  const press = useRef(null)
  const endPress = () => {
    const ended = press.current
    press.current = null
    if (ended) window.clearTimeout(ended.holdTimer)
    return ended
  }

  const settle = (transform, opacity) => {
    const root = rootRef.current
    if (!root) return
    root.style.transition = prefersReducedMotion() ? 'none' : SPRING
    root.style.transform = transform
    root.style.opacity = opacity
  }

  const handlePointerDown = (event) => {
    if (press.current || leaving || event.button > 0) return
    // « Passer » and the keyboard's buttons take their own presses.
    if (event.target.closest?.('button')) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      held: false,
      drag: false,
      holdTimer: window.setTimeout(() => {
        if (!press.current || press.current.drag) return
        press.current.held = true
        setHeld(true)
      }, STORY_HOLD_MS),
    }
  }

  const handlePointerMove = (event) => {
    const active = press.current
    if (!active || active.id !== event.pointerId) return
    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    if (!active.drag) {
      if (!storyDragStarts(dx, dy)) return
      active.drag = true
      window.clearTimeout(active.holdTimer)
      setHeld(false)
      setDragging(true)
    }
    const root = rootRef.current
    if (!root) return
    const offset = Math.max(0, dy) * DRAG_RATIO
    root.style.transition = 'none'
    root.style.transform = `translate3d(0, ${offset}px, 0)`
    root.style.opacity = String(Math.max(DRAG_FADE_FLOOR, 1 - offset / DRAG_FADE_DISTANCE))
    onDrag?.(Math.min(1, offset / DRAG_FADE_DISTANCE))
  }

  const handlePointerUp = (event) => {
    if (press.current?.id !== event.pointerId) return
    const ended = endPress()
    if (ended.drag) {
      setDragging(false)
      onDrag?.(null)
      const distance = event.clientY - ended.y
      if (storyDragSkips(distance, event.timeStamp - ended.time)) {
        settle(`translate3d(0, ${Math.max(0, distance) * DRAG_RATIO + 120}px, 0)`, '0')
        leave()
      } else {
        settle('none', '1')
      }
      return
    }
    if (ended.held) {
      setHeld(false)
      return
    }
    go(storyTapSide(event.clientX, window.innerWidth))
  }

  const handlePointerCancel = (event) => {
    if (press.current?.id !== event.pointerId) return
    const ended = endPress()
    setHeld(false)
    if (ended.drag) {
      setDragging(false)
      onDrag?.(null)
      settle('none', '1')
    }
  }

  // A keyboard, in development and with one attached: the arrows, Space to
  // pause, Escape to leave.
  useEffect(() => {
    const handleKey = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'ArrowRight') go('next')
      else if (event.key === 'ArrowLeft') go('previous')
      else if (event.key === 'Escape') leave()
      else if (event.key === ' ' && !event.target.closest?.('button')) setHeld((value) => !value)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [go, leave])

  return (
    <div
      ref={rootRef}
      className="ios-onb-story"
      role="group"
      aria-roledescription="présentation"
      aria-label="Présentation de Tafac"
      data-paused={paused || undefined}
      data-held={held || dragging || undefined}
      data-leaving={leaving || undefined}
      style={{ '--onb-page-ms': `${STORY_PAGE_MS}ms` }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="ios-onb-chrome">
        <div className="ios-onb-bars" aria-hidden="true">
          {STORY_PAGES.map((item, index) => (
            <span key={item.id} className="ios-onb-bar" data-state={index < page ? 'done' : index === page ? 'on' : 'todo'}>
              {/* Keyed by its run: it starts over when the page does. */}
              <span
                key={index === page ? run : 'rest'}
                className="ios-onb-bar__fill"
                onAnimationEnd={index === page ? () => go('next') : undefined}
              />
            </span>
          ))}
        </div>
        <div className="ios-onb-header">
          <LogoBut1 className="h-[32px]" />
          <button type="button" className="ios-onb-skip" onClick={leave}>
            <span className="ios-onb-skip__pill">Passer</span>
          </button>
        </div>
      </div>

      <div key={current.id} className="ios-onb-page">
        <IosOnboardingStage id={current.id} />
        <div className="ios-onb-text" aria-live="polite">
          <StoryIcon name={current.clip} paused={paused} />
          <h1 className="ios-onb-title">{current.title}</h1>
          <p className="ios-onb-line">{current.line()}</p>
          {current.helper ? <p className="ios-onb-helper">{current.helper}</p> : null}
          <p className="sr-only">{`Page ${page + 1} sur ${count}`}</p>
        </div>
      </div>

      {/* The next page, as a tap on the right half: the last one leaves
          the story. */}
      <div className="ios-onb-continue">
        <LentButton className="min-h-[52px]! w-full text-[16px]!" onClick={() => go('next')}>
          Continuer
        </LentButton>
      </div>

      {/* For VoiceOver and a keyboard: the taps' two halves, as buttons. */}
      <div className="sr-only">
        <button type="button" onClick={() => go('previous')}>Page précédente</button>
        <button type="button" onClick={() => go('next')}>Page suivante</button>
      </div>
    </div>
  )
}

export default IosOnboardingStory
