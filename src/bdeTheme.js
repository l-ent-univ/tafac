import { useEffect, useState } from 'react'
import { bdeLogoUrl } from './bdeApi'
import { BASE_THEME_COLOR, THEME_STORAGE_PREFIX, dominantColor, isThemeColor, staleThemeKeys } from './bdeThemeColor.js'

export { BASE_THEME_COLOR, THEME_SWATCHES, dominantColor, isThemeColor, themeStyle } from './bdeThemeColor.js'

// A BDE's theme colour: the one it picked in the panel (`themeColor`,
// #rrggbb), else the one its logo wears (worked out here, in the
// browser, from the logo tafac.fr serves), else BASE. Worn as a course's
// colour is (eventAccents.js): --accent and --accent-dark, a pastel wash
// over its events' cards (overrides/planning/bde-events.css).

// Worked out once per logo (its address changes with it): kept in memory
// and in localStorage, so a logo is read once per device. The addresses no
// longer asked for are dropped as a new one is kept (staleThemeKeys).
const STORAGE_PREFIX = THEME_STORAGE_PREFIX
const derived = new Map()

function keepStored(url, color) {
  try {
    const storage = window.localStorage
    storage.setItem(STORAGE_PREFIX + url, color ?? 'none')
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
    for (const stale of staleThemeKeys(keys, STORAGE_PREFIX + url)) storage.removeItem(stale)
  } catch {
    // Not kept: worked out again next time.
  }
}

function readStored(url) {
  try {
    const value = window.localStorage.getItem(STORAGE_PREFIX + url)
    return value === 'none' ? 'none' : isThemeColor(value) ? value : null
  } catch {
    return null
  }
}

function deriveFromLogo(url) {
  if (derived.has(url)) return derived.get(url)
  const stored = readStored(url)
  const found = stored
    ? Promise.resolve(stored === 'none' ? null : stored)
    : new Promise((resolve) => {
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => {
        try {
          const size = 40
          const canvas = document.createElement('canvas')
          canvas.width = size
          canvas.height = size
          const context = canvas.getContext('2d', { willReadFrequently: true })
          context.drawImage(image, 0, 0, size, size)
          const color = dominantColor(context.getImageData(0, 0, size, size).data)
          keepStored(url, color)
          resolve(color)
        } catch {
          resolve(null)
        }
      }
      image.onerror = () => resolve(null)
      image.src = url
    })
  derived.set(url, found)
  return found
}

// The BDE's theme colour (see above), BASE while its logo's is worked out.
export function useBdeThemeColor(association) {
  const picked = isThemeColor(association?.themeColor) ? association.themeColor : null
  const logo = picked ? null : bdeLogoUrl(association)
  const [fromLogo, setFromLogo] = useState(() => {
    if (!logo) return null
    const stored = typeof window !== 'undefined' ? readStored(logo) : null
    return stored && stored !== 'none' ? { logo, color: stored } : null
  })
  useEffect(() => {
    if (!logo) return undefined
    let live = true
    deriveFromLogo(logo).then((color) => {
      if (live) setFromLogo({ logo, color })
    })
    return () => {
      live = false
    }
  }, [logo])
  if (picked) return picked
  return (fromLogo?.logo === logo ? fromLogo.color : null) ?? BASE_THEME_COLOR
}

