// A BDE's theme colour, its pure part (src/bdeTheme.js has the hook): the
// base colour, the ready ones, reading a logo's pixels, the CSS variables.

// Without a logo, or one without a colour of its own (black, white,
// greys): a warm coral, apart from the courses' nine.
export const BASE_THEME_COLOR = '#ef7a5b'

// What the panel offers besides the logo's: a few ready colours.
export const THEME_SWATCHES = ['#ef7a5b', '#e8508f', '#8f52d8', '#4e5fe2', '#0095d6', '#00b3a4', '#3cb53a', '#f2a600', '#a0522d']

// A logo's colour, once worked out, is kept in this browser under its
// address (src/bdeTheme.js): `l-ent:bde-theme:<address>`. The address
// changes with the BDE (its `?v=`, the time it last changed), so the keys
// would pile up: as one is kept, the same logo's earlier ones go, and of
// the others only the newest stay (by that time), MAX_KEPT_THEMES in all.
export const THEME_STORAGE_PREFIX = 'l-ent:bde-theme:'
export const MAX_KEPT_THEMES = 20

const logoOf = (key) => key.split('?')[0]
const versionOf = (key) => Number(new URLSearchParams(key.split('?')[1] ?? '').get('v')) || 0

// Of the storage's `keys`, those to remove once `kept` (a theme's key) is
// written.
export function staleThemeKeys(keys, kept, max = MAX_KEPT_THEMES) {
  const others = keys.filter((key) => typeof key === 'string' && key.startsWith(THEME_STORAGE_PREFIX) && key !== kept)
  const earlier = others.filter((key) => logoOf(key) === logoOf(kept))
  const rest = others.filter((key) => logoOf(key) !== logoOf(kept)).sort((left, right) => versionOf(right) - versionOf(left))
  return [...earlier, ...rest.slice(Math.max(0, max - 1))]
}

const HEX = /^#[0-9a-f]{6}$/i

export function isThemeColor(value) {
  return typeof value === 'string' && HEX.test(value)
}

const toHex = (channels) => `#${channels.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('')}`

function rgbToHsl(r, g, b) {
  const [red, green, blue] = [r / 255, g / 255, b / 255]
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  const lightness = (max + min) / 2
  if (max === min) return [0, 0, lightness]
  const delta = max - min
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let hue
  if (max === red) hue = (green - blue) / delta + (green < blue ? 6 : 0)
  else if (max === green) hue = (blue - red) / delta + 2
  else hue = (red - green) / delta + 4
  return [hue * 60, saturation, lightness]
}

function hslToRgb(hue, saturation, lightness) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = lightness - chroma / 2
  const [r, g, b] = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : hue < 180 ? [0, chroma, x] : hue < 240 ? [0, x, chroma] : hue < 300 ? [x, 0, chroma] : [chroma, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}

// The colour a logo wears, from its pixels (RGBA, as a canvas gives them):
// the opaque, colourful ones (not black, white or grey) grouped by hue,
// the most present group's average, brought to an accent's strength (as
// bright and saturated as the courses' colours). Null without one.
export function dominantColor(pixels) {
  const buckets = new Map()
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    const [r, g, b, a] = [pixels[index], pixels[index + 1], pixels[index + 2], pixels[index + 3]]
    if (a < 200) continue
    const [hue, saturation, lightness] = rgbToHsl(r, g, b)
    if (saturation < 0.25 || lightness < 0.12 || lightness > 0.92) continue
    const weight = saturation * (1 - Math.abs(lightness - 0.5))
    const key = Math.floor(hue / 15) % 24
    const bucket = buckets.get(key) ?? { weight: 0, r: 0, g: 0, b: 0 }
    bucket.weight += weight
    bucket.r += r * weight
    bucket.g += g * weight
    bucket.b += b * weight
    buckets.set(key, bucket)
  }
  let best = null
  for (const bucket of buckets.values()) if (!best || bucket.weight > best.weight) best = bucket
  // A few stray pixels aren't the logo's colour.
  if (!best || best.weight < 3) return null
  const [hue, saturation, lightness] = rgbToHsl(best.r / best.weight, best.g / best.weight, best.b / best.weight)
  return toHex(hslToRgb(hue, Math.min(0.85, Math.max(0.55, saturation)), Math.min(0.58, Math.max(0.45, lightness))))
}

// As a course's colour's CSS variables (eventAccents.js's accentStyle).
export function themeStyle(color) {
  return { '--accent': color, '--accent-dark': color }
}
