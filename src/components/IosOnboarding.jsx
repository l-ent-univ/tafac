import { useCallback, useEffect, useRef, useState } from 'react'
import '../iosOnboarding.css'
import { SCENE_PHOTOS, STEPS_SCENE, STORY_PAGES } from '../iosOnboardingScenes'
import AboutModal from './AboutModal'
import IosOnboardingSteps from './IosOnboardingSteps'
import IosOnboardingStory from './IosOnboardingStory'

// iOS app: the first launch (docs/IOS-ONBOARDING.md), over the whole
// screen. A story of what the app does, then, in a sheet, the university,
// the sign-in, the group and the notifications. Which step shows is the page's to say
// (`step`, src/useIosOnboarding.js); the sign-in is the app's own (`login`:
// what LoginPage takes).
//   group          the group's choice: GroupSetupPage's props, and
//                  `loading` while the profile loads
//   notifications  the kinds the university has ({ grades, absences, … })
//   preview        development's preview, outside the app: a status bar's
//                  and a home indicator's room are kept, as on a phone
//   onLeaveStory   the story is over, or skipped
//   onFinish       the last step is left: the app takes over

// The last step left: the whole fades out, then the app.
const LEAVE_MS = 280

// What is behind the story and the sheet: one of Tafac's renders across
// the top of the screen, melting into the page. `scene`: the photo and the
// part of it the screen looks at ({ photo, x, y, z }: src/
// iosOnboardingScenes.js); `ahead`: the one to come, asked for now. The
// same photo framed otherwise travels there; another photo fades in over
// the one before, which stays under it meanwhile. No more than those three
// are kept: a render is 8 MB once decoded.
function Scene({ scene, ahead }) {
  // The photo shown and the one it took over from.
  const [shown, setShown] = useState({ photo: scene.photo, before: null })
  if (shown.photo !== scene.photo) setShown({ photo: scene.photo, before: shown.photo })
  // photo → the scene it was last framed for.
  const [frames, setFrames] = useState({})
  const wanted = { ...frames, [scene.photo]: scene }
  if (ahead && ahead.photo !== scene.photo) wanted[ahead.photo] = ahead
  if (Object.keys(wanted).some((photo) => wanted[photo] !== frames[photo])) setFrames(wanted)

  const before = shown.photo === scene.photo ? shown.before : shown.photo
  const photos = [...new Set([before, scene.photo, ahead?.photo].filter(Boolean))]

  return (
    <div className="ios-onb-scene" aria-hidden="true">
      {photos.map((photo) => {
        const frame = wanted[photo] ?? scene
        return (
          <div key={photo} className="ios-onb-scene__photo" data-on={photo === scene.photo ? '' : undefined}>
            <img
              src={SCENE_PHOTOS[photo]}
              alt=""
              decoding="async"
              draggable="false"
              style={{ '--x': frame.x, '--y': frame.y ?? 50, '--z': frame.z ?? 1 }}
            />
          </div>
        )
      })}
      <div className="ios-onb-scene__melt" />
      <div className="ios-onb-scene__fade" />
      <div className="ios-onb-scene__haze" />
    </div>
  )
}

function IosOnboarding({ step, login, group = null, notifications = null, preview = false, onLeaveStory, onFinish }) {
  const story = step === 'story'
  const [page, setPage] = useState(0)
  // Whether the steps came after the story (their sheet rises) or the page
  // opened on them (a reload, a relaunch: the sheet is already there).
  const [sawStory, setSawStory] = useState(story)
  if (story && !sawStory) setSawStory(true)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)

  const leaveTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])
  const finish = () => {
    if (leaveTimer.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onFinish()
      return
    }
    setLeaving(true)
    leaveTimer.current = window.setTimeout(onFinish, LEAVE_MS)
  }

  // The story dragged down (its swipe): the scene dims with it, by
  // how far the drag went (0 to 1, null once let go), as a surface being
  // left. On the element itself: nothing renders again while a finger moves.
  const rootRef = useRef(null)
  const handleDrag = useCallback((progress) => {
    const root = rootRef.current
    if (!root) return
    root.toggleAttribute('data-dragging', progress !== null)
    root.style.setProperty('--onb-drag', String(progress ?? 0))
  }, [])
  // The story gone (skipped mid-drag): the scene comes back whole.
  useEffect(() => {
    if (!story) handleDrag(null)
  }, [story, handleDrag])

  const scene = story ? STORY_PAGES[page] : STEPS_SCENE
  // Asked for ahead: the next page's photo; on the last page, the steps'.
  const ahead = story ? STORY_PAGES[page + 1] ?? STEPS_SCENE : null

  return (
    <section
      ref={rootRef}
      className="ios-onb"
      aria-label="Premier lancement"
      data-mode={story ? 'story' : 'steps'}
      data-leaving={leaving || undefined}
      data-preview={preview || undefined}
    >
      <Scene scene={scene} ahead={ahead} />
      {story ? (
        <IosOnboardingStory page={page} onPage={setPage} onDrag={handleDrag} onOver={onLeaveStory} />
      ) : (
        <IosOnboardingSteps
          step={step}
          rises={sawStory}
          login={login}
          group={group}
          notifications={notifications}
          onAbout={() => setAboutOpen(true)}
          onFinish={finish}
        />
      )}
      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        demoLinkLabel="Accéder à la démo"
        onDemoLinkClick={() => {
          setAboutOpen(false)
          login.onDemoLogin?.()
        }}
      />
    </section>
  )
}

export default IosOnboarding
