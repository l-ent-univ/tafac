// Dev only: which side answered each of the page's requests. The Rust
// gateway (back/crates/tafac-gateway) says so on the answers it makes itself
// (`x-tafac-answered-by: tonapi`); every other answer is the Node server's,
// but the demo account's, which the page makes itself (src/demoServer.js).
// src/entApi.js notes each answer here. Its panel (« Qui répond ? » and the
// outlines) was removed: what is noted stays in getBackendAnswers().

const ANSWERED_BY_HEADER = 'x-tafac-answered-by'
const answers = new Map()
const listeners = new Set()
let snapshot = []

// One name per route: ids out of the path, the portal's paths as one.
function routeOf(pathname) {
  if (pathname.startsWith('/__ent_proxy')) return '/__ent_proxy/*'
  return pathname.replace(/\/\d+(?=\/|$)/g, '/:id')
}

// `by`: 'page' for an answer the page made itself, else read from the answer.
export function noteBackendAnswer(url, response, milliseconds, by = null) {
  let pathname
  try {
    pathname = new URL(url, window.location.origin).pathname
  } catch {
    return
  }
  if (!pathname.startsWith('/__ent_auth') && !pathname.startsWith('/__ent_proxy')) return

  const route = routeOf(pathname)
  const previous = answers.get(route)
  answers.set(route, {
    route,
    by: by ?? (response.headers.get(ANSWERED_BY_HEADER) === 'tonapi' ? 'rust' : 'node'),
    status: response.status,
    milliseconds: Math.round(milliseconds),
    count: (previous?.count ?? 0) + 1,
    at: Date.now(),
  })
  snapshot = [...answers.values()].sort((left, right) => left.route.localeCompare(right.route))
  for (const listener of listeners) listener()
}

export function subscribeBackendAnswers(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getBackendAnswers() {
  return snapshot
}
