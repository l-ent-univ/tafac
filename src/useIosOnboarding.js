import { useCallback, useEffect, useState } from 'react'
import universityConfig from '@university'
import { isIosApp } from './desktopApp'
import { isMultiUniversity, readUniversityChoice } from './universityRuntime'
import {
  ONBOARDING_DONE,
  ONBOARDING_PREVIEW_KEY,
  ONBOARDING_REPLAY,
  ONBOARDING_STARTED,
  readOnboarding,
  readPreviewCommand,
  resolveOnboardingStep,
  writeOnboarding,
} from './iosOnboarding'

// iOS app: the first launch, on the page's side (docs/IOS-ONBOARDING.md;
// its logic is src/iosOnboarding.js, its screens
// src/components/IosOnboarding.jsx). Says which step shows, if any, keeps
// where it is, and brings its screens: a chunk of their own, asked for only
// where they will show.

// Development, outside the iOS app: the first launch shows when the address
// asks for it (`?onboarding`, `?onboarding=steps`, `?onboarding=off`), and
// until it is over: kept across the reloads its steps make. The address is
// read once, then cleaned: a reload doesn't start it again.
function readPreview() {
  if (!import.meta.env.DEV || isIosApp()) return false
  try {
    const { pathname, search, hash } = window.location
    const command = readPreviewCommand(search)
    if (command === 'off') {
      window.localStorage.removeItem(ONBOARDING_PREVIEW_KEY)
    } else if (command) {
      window.localStorage.setItem(ONBOARDING_PREVIEW_KEY, '1')
      writeOnboarding(command === 'steps' ? ONBOARDING_STARTED : null)
    }
    if (command) {
      const params = new URLSearchParams(search)
      params.delete('onboarding')
      const rest = params.toString()
      window.history.replaceState(window.history.state, '', `${pathname}${rest ? `?${rest}` : ''}${hash}`)
    }
    return window.localStorage.getItem(ONBOARDING_PREVIEW_KEY) === '1'
  } catch {
    return false
  }
}

const PREVIEW = readPreview()
// Where it can show at all: the iOS app, and development's preview.
const ELIGIBLE = isIosApp() || PREVIEW
// The page runs for a university: none to pick.
const HAS_UNIVERSITY = universityConfig.neutral !== true

// The screens and the first photos they show, decoded: the page waits for
// both under the app's splash rather than show the story come in pieces.
// A photo never holds it for long.
const PHOTOS_WAIT_MS = 700

async function loadScreens() {
  const [screens, scenes] = await Promise.all([
    import('./components/IosOnboarding.jsx'),
    import('./iosOnboardingScenes.js'),
  ])
  const photos = [scenes.STORY_PAGES[0].photo, scenes.STEPS_SCENE.photo]
  await Promise.race([
    Promise.all(photos.map((name) => scenes.decodeScenePhoto(name))),
    new Promise((resolve) => setTimeout(resolve, PHOTOS_WAIT_MS)),
  ])
  return screens.default
}

// `checked`: the first session check is back. `authenticated`: somebody is
// signed in. `needsGroup`: no group for the planning yet (the group's step).
// `skipNotifications`: nothing to offer on that step.
// Returns:
//   step      'story' | 'university' | 'signin' | 'group' | 'notifications', or null
//   Screens   the component that shows them (null until it is loaded)
//   holding   a step is due and its screens aren't there yet
//   preview   development's preview, outside the app
//   canReplay whether Réglages › À propos offers « Revoir la présentation » (the iOS
//             app, development's preview)
//   leaveStory, finish, replay
export function useIosOnboarding({ checked, authenticated, needsGroup = false, skipNotifications }) {
  const [stored, setStored] = useState(() => (ELIGIBLE ? readOnboarding() : ONBOARDING_DONE))
  // As the page found it: a university already picked, on a server with
  // several, is an install from before the first launch existed.
  const [hadChoice] = useState(() => isMultiUniversity() && Boolean(readUniversityChoice()))
  // The screens: null while they load, false if they couldn't.
  const [screens, setScreens] = useState(null)

  const resolved = checked
    ? resolveOnboardingStep({ stored, authenticated, hasUniversity: HAS_UNIVERSITY, hadChoice, needsGroup, skipNotifications, preview: PREVIEW })
    : { step: null, store: stored }

  // What the step found stores: `done` for an install from before, or once
  // there is nothing left to show.
  useEffect(() => {
    if (!checked || resolved.store === stored) return
    writeOnboarding(resolved.store)
    setStored(resolved.store)
  }, [checked, resolved.store, stored])

  const over = stored === ONBOARDING_DONE
  useEffect(() => {
    if (over) return undefined
    let alive = true
    loadScreens().then(
      (component) => {
        if (alive) setScreens(() => component)
      },
      () => {
        if (alive) setScreens(false)
      },
    )
    return () => {
      alive = false
    }
  }, [over])

  const leaveStory = useCallback(() => {
    writeOnboarding(ONBOARDING_STARTED)
    setStored(ONBOARDING_STARTED)
  }, [])

  const finish = useCallback(() => {
    writeOnboarding(ONBOARDING_DONE)
    setStored(ONBOARDING_DONE)
  }, [])

  // « Revoir la présentation »: the story again, then what is left to a
  // signed-in student (the group, the notifications). Its screens load
  // again (the effect above), under the splash's place.
  const replay = useCallback(() => {
    if (!ELIGIBLE) return
    writeOnboarding(ONBOARDING_REPLAY)
    setScreens((current) => current || null)
    setStored(ONBOARDING_REPLAY)
  }, [])

  // Screens that couldn't load: the app's usual pages, the first launch
  // left for a next time.
  const step = screens === false ? null : resolved.step
  return {
    step,
    Screens: screens || null,
    holding: Boolean(step) && !screens,
    preview: PREVIEW,
    canReplay: ELIGIBLE,
    leaveStory,
    finish,
    replay,
  }
}
