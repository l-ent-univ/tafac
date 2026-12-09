import { useEffect, useState } from 'react'
import { bdeAssetUrl } from './bdeApi'

// A BDE's title font (association.titleFont: { family, url }, a Google
// Fonts family the server fetched once and serves itself, docs/BDE.md):
// loaded from tafac.fr (the page's font-src is 'self') under a name of its
// own, then given back as a font-family with the app's display font behind
// it; until it has loaded, or without one, null (the app's own).
const loaded = new Map()
// How many faces were named: each font its own name, for good (one that
// failed leaves `loaded`, and its number isn't given again: two fonts
// under one name would show as one).
let named = 0

function load(url) {
  if (!loaded.has(url)) {
    named += 1
    const name = `bde-title-${named}`
    const face = new FontFace(name, `url("${url}")`, { display: 'swap' })
    loaded.set(url, face.load().then((ready) => {
      document.fonts.add(ready)
      return name
    }).catch(() => {
      loaded.delete(url)
      return null
    }))
  }
  return loaded.get(url)
}

export function useBdeTitleFont(titleFont) {
  const url = bdeAssetUrl(titleFont?.url)
  const [family, setFamily] = useState(null)
  useEffect(() => {
    if (!url || typeof FontFace === 'undefined') {
      setFamily(null)
      return undefined
    }
    let current = true
    load(url).then((name) => {
      if (current) setFamily(name ? `"${name}", var(--font-display)` : null)
    })
    return () => {
      current = false
    }
  }, [url])
  return url ? family : null
}
