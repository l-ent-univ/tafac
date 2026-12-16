// The swipe from the screen's left edge that leaves a view for the one it
// was opened from (a mail for its list, a UE for « Toutes les UE »), as
// iOS does it: the iOS app's own gesture (src/iosSwipeBack.js,
// src-tauri/plugins/swipeback). Here, without React or the app, which view
// can be left that way and what it does at each step of a swipe.
//
// A view that has a way back says how it goes (useSwipeBack,
// src/useSwipeBack.js):
// - `reveal()`: what it came from is shown in its place, as it will be once
//   back there (its scroll too), the view itself kept as it is, out of
//   sight. The app shows the view sliding off over it: a picture of it,
//   taken as the finger starts;
// - `back()`: the swipe went through. The step back itself (the history's),
//   with nothing more to see: what it came from is on screen already;
// - `stay()`: the swipe was let go of. The view as it was, its scroll too,
//   under the app's picture of it until it is drawn.
// The last one added is the one a swipe leaves (a view opened inside
// another). None, and there is no swipe: a tab's own page has no back.

const backs = []
const listeners = new Set()

function changed() {
  for (const listener of listeners) listener(backs.length > 0)
}

// → takes it back.
export function addSwipeBack(back) {
  const entry = { back }
  backs.push(entry)
  changed()
  return () => {
    const index = backs.indexOf(entry)
    if (index === -1) return
    backs.splice(index, 1)
    changed()
  }
}

// `listener(hasAny)`, now and at each change. → stops.
export function watchSwipeBack(listener) {
  listeners.add(listener)
  listener(backs.length > 0)
  return () => listeners.delete(listener)
}

export function currentSwipeBack() {
  return backs.at(-1)?.back ?? null
}

// What the page does at each step of a swipe the app reports
// ({ phase: 'began' | 'ended' | 'cancelled' }), and what it tells the app
// back (`tell`): `{ ready, phase }` once what it now shows is drawn (`drawn`
// resolves with the mark of that frame, src/iosFrameMark.js), or
// `{ refused: true }` when there is no view to leave any more (the app
// then puts its picture back). One swipe at a time: a step for another
// swipe than the one under way, or out of order, is left alone.
export function createSwipeSteps({ current = currentSwipeBack, tell, drawn }) {
  let active = null

  const ready = async (phase) => {
    const mark = await drawn()
    tell({ ready: mark ?? '', phase })
  }

  return function step({ phase } = {}) {
    if (phase === 'began') {
      if (active) return
      const back = current()
      if (!back) {
        tell({ refused: true })
        return
      }
      active = back
      back.reveal()
      void ready('began')
      return
    }
    if (!active || (phase !== 'ended' && phase !== 'cancelled')) return
    const back = active
    active = null
    if (phase === 'ended') {
      back.back()
    } else {
      back.stay()
      void ready('cancelled')
    }
  }
}
