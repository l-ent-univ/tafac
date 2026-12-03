// Dev only (the design gallery's « Exporter »): the page as it stands, saved
// as one self-contained HTML file. The live DOM is cloned with its theme and
// palette on <html>, every stylesheet is folded into one <style>, and the
// images and fonts it uses are inlined as data URLs, so the file opens
// anywhere (a browser, a print to PDF, a Figma HTML import) without the dev
// server. Scripts are dropped: the file is a still. Elements marked
// data-export-skip (the gallery's controls) are left out.

const dataUrlCache = new Map()

function toDataUrl(url) {
  if (!dataUrlCache.has(url)) {
    dataUrlCache.set(url, (async () => {
      try {
        const response = await fetch(url)
        if (!response.ok) return url
        const blob = await response.blob()
        return await new Promise((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => resolve(url)
          reader.readAsDataURL(blob)
        })
      } catch {
        return url
      }
    })())
  }
  return dataUrlCache.get(url)
}

// Same-origin files become data URLs; others keep an absolute URL.
async function inlineUrl(raw, base) {
  if (!raw || raw.startsWith('data:') || raw.startsWith('#') || raw.startsWith('blob:')) return raw
  let absolute
  try {
    absolute = new URL(raw, base)
  } catch {
    return raw
  }
  return absolute.origin === window.location.origin ? toDataUrl(absolute.href) : absolute.href
}

const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g

async function inlineCssUrls(css, base) {
  const urls = [...new Set([...css.matchAll(CSS_URL)].map((match) => match[2]))]
  const resolved = new Map(await Promise.all(urls.map(async (url) => [url, await inlineUrl(url, base)])))
  return css.replace(CSS_URL, (whole, quote, url) => `url("${resolved.get(url) ?? url}")`)
}

function sheetRules(sheet) {
  try {
    return [...sheet.cssRules]
  } catch {
    return null
  }
}

async function sheetCss(sheet) {
  const rules = sheetRules(sheet)
  const base = sheet.href ?? window.location.href
  if (!rules) return sheet.href ? `@import url("${sheet.href}");` : ''
  const parts = await Promise.all(rules.map((rule) => (rule instanceof CSSImportRule && rule.styleSheet ? sheetCss(rule.styleSheet) : rule.cssText)))
  return inlineCssUrls(parts.join('\n'), base)
}

async function collectCss() {
  const sheets = [...document.styleSheets, ...(document.adoptedStyleSheets ?? [])]
  return (await Promise.all(sheets.map(sheetCss))).join('\n')
}

// What a clone loses: canvas pixels and the current value of form fields.
function freezeLiveState(live, copy) {
  const liveCanvases = live.querySelectorAll('canvas')
  copy.querySelectorAll('canvas').forEach((canvas, index) => {
    const source = liveCanvases[index]
    if (!source) return
    const image = document.createElement('img')
    try {
      image.src = source.toDataURL()
    } catch {
      return
    }
    image.className = source.className
    image.setAttribute('style', source.getAttribute('style') ?? '')
    image.width = source.width
    image.height = source.height
    canvas.replaceWith(image)
  })

  const liveFields = live.querySelectorAll('input, textarea, select')
  copy.querySelectorAll('input, textarea, select').forEach((field, index) => {
    const source = liveFields[index]
    if (!source) return
    if (field instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio')) {
      field.toggleAttribute('checked', source.checked)
    } else if (field instanceof HTMLTextAreaElement) {
      field.textContent = source.value
    } else if (field instanceof HTMLSelectElement) {
      field.querySelectorAll('option').forEach((option, optionIndex) => option.toggleAttribute('selected', optionIndex === source.selectedIndex))
    } else {
      field.setAttribute('value', source.value)
    }
  })
}

async function inlineImages(copy) {
  const base = window.location.href
  const jobs = []
  copy.querySelectorAll('img').forEach((image) => {
    const src = image.getAttribute('src')
    image.removeAttribute('srcset')
    image.removeAttribute('loading')
    if (src) jobs.push(inlineUrl(src, base).then((url) => image.setAttribute('src', url)))
  })
  copy.querySelectorAll('[style*="url("]').forEach((element) => {
    jobs.push(inlineCssUrls(element.getAttribute('style'), base).then((style) => element.setAttribute('style', style)))
  })
  copy.querySelectorAll('link[rel~="icon"]').forEach((link) => {
    jobs.push(inlineUrl(link.getAttribute('href'), base).then((url) => link.setAttribute('href', url)))
  })
  await Promise.all(jobs)
}

function download(html, fileName) {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportPage(fileName) {
  const live = document.documentElement
  const copy = live.cloneNode(true)
  freezeLiveState(live, copy)

  copy.querySelectorAll('[data-export-skip], script, noscript, style, link[rel~="stylesheet"], link[rel~="modulepreload"], link[rel~="preload"], vite-error-overlay').forEach((element) => element.remove())

  await inlineImages(copy)

  const style = document.createElement('style')
  style.textContent = await collectCss()
  copy.querySelector('head').append(style)
  if (!copy.querySelector('meta[charset]')) {
    const charset = document.createElement('meta')
    charset.setAttribute('charset', 'utf-8')
    copy.querySelector('head').prepend(charset)
  }

  download(`<!DOCTYPE html>\n<!-- Exported from ${window.location.href} on ${new Date().toISOString()} -->\n${copy.outerHTML}`, fileName)
}
