// A mark on the frame the page is about to paint, which the iOS app can see
// arrive: the page's theme-color, its channels' two last bits changed
// (nothing to the eye). WebKit hands the app that colour with the frame
// itself, so the app can wait for the page's frame before it shows what
// goes with it (the glass, src/iosGlass.js; a swipe back's picture taken
// away, src/iosSwipeBack.js). One count for all of them: two marks in a
// row are never the same colour. → the mark ("#rrggbb"), or null where the
// colour isn't one this can mark.
let beat = 0

export function markFrame(doc = document, win = window) {
  const metas = [...doc.querySelectorAll('meta[name="theme-color"]')]
  const meta = metas.find((candidate) => !candidate.media || win.matchMedia(candidate.media).matches) ?? metas[0]
  const read = /^#([0-9a-f]{6})$/i.exec(meta?.content?.trim() ?? '')
  if (!read) return null
  const color = parseInt(read[1], 16)
  let marked = color
  while (marked === color) {
    beat = (beat + 1) % 64
    marked = (color & 0xfcfcfc) | (beat & 3) | (((beat >> 2) & 3) << 8) | (((beat >> 4) & 3) << 16)
  }
  meta.content = `#${marked.toString(16).padStart(6, '0')}`
  return meta.content
}
