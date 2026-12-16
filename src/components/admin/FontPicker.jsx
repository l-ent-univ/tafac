import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import { fontPreviewUrl } from '../../bdeApi'
import { FIELD } from './adminUi'

// The panel's list of Google Fonts families (the font of a BDE's name,
// BdePageEditor.jsx), each shown writing the BDE's name in itself. Kept light:
// - the families' names (googleFonts.json, about 1,600, by popularity:
//   [name, category]) load the first time the list opens, not with the
//   panel;
// - only the rows in sight are drawn (a fixed row height, the list
//   scrolled by hand);
// - a row's preview is the name's letters only, in that family (the
//   server's /admin/font-preview: a few kB, kept by the server and by the
//   browser a day), asked once the row has stayed in sight a moment, so a
//   fast scroll asks nothing; each one loaded once (FontFace), under a
//   name of its own.
// The list is drawn over the page (a portal, fixed under the field, or
// over it where there's no room under): the page's own boxes would cover
// it. `compact`: the field is a small pill beside what it changes (the
// name, on the page itself) and the list has a width of its own, kept
// inside the window. `busy`: the pick is being fetched. `onClear`: « Retirer
// la police » under the list, while one is picked.

const ROW = 52
const HEIGHT = 340
// The list's width under a compact field, and how far it stays from the
// window's edges.
const COMPACT_WIDTH = 380
const EDGE = 12
const AHEAD = 4
const SETTLE_MS = 140

const CATEGORIES = [
  { id: '', label: 'Toutes' },
  { id: 's', label: 'Sans empattement' },
  { id: 'r', label: 'Avec empattement' },
  { id: 'd', label: 'Fantaisie' },
  { id: 'h', label: 'Manuscrite' },
  { id: 'm', label: 'Chasse fixe' },
]

let families = null
function loadFamilies() {
  families ??= import('./googleFonts.json').then((module) => module.default)
  return families
}

const previews = new Map()
function loadPreview(url) {
  if (!previews.has(url)) {
    const name = `bde-preview-${previews.size + 1}`
    previews.set(url, new FontFace(name, `url("${url}")`).load().then((face) => {
      document.fonts.add(face)
      return name
    }).catch(() => null))
  }
  return previews.get(url)
}

const fold = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function Row({ family, text, top, active, selected, onPick, onHover }) {
  const [face, setFace] = useState(null)
  useEffect(() => {
    if (typeof FontFace === 'undefined') return undefined
    let current = true
    const timer = setTimeout(() => {
      loadPreview(fontPreviewUrl(family, text)).then((name) => {
        if (current) setFace(name)
      })
    }, SETTLE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [family, text])
  return (
    <li
      role="option"
      aria-selected={selected}
      id={`font-${family.replace(/\s+/g, '-')}`}
      className={`absolute inset-x-0 flex cursor-pointer items-center gap-3 rounded-[10px] px-3 ${active ? 'bg-bg-muted' : ''}`}
      style={{ top, height: ROW }}
      onMouseEnter={onHover}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onPick(family)}
    >
      <span className="min-w-0 flex-1 truncate text-[22px] leading-tight text-text" style={face ? { fontFamily: `"${face}"` } : { opacity: 0.25 }}>
        {text}
      </span>
      <span className="shrink-0 font-body text-[12px] text-text-muted">{family}</span>
      {selected ? <Icon icon="ph:check" className="size-4 shrink-0 text-text" aria-hidden="true" /> : null}
    </li>
  )
}

export default function FontPicker({ value = '', text, disabled = false, compact = false, busy = false, onPick, onClear = null }) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [scrollTop, setScrollTop] = useState(0)
  const [active, setActive] = useState(0)
  const boxRef = useRef(null)
  const listRef = useRef(null)
  const searchRef = useRef(null)
  const popoverRef = useRef(null)
  const [place, setPlace] = useState(null)
  const sample = text?.trim() || 'Bureau des étudiants'

  useEffect(() => {
    if (!open) return undefined
    let current = true
    void loadFamilies().then((loaded) => {
      if (current) setList(loaded)
    })
    searchRef.current?.focus()
    const close = (event) => {
      if (!boxRef.current?.contains(event.target) && !popoverRef.current?.contains(event.target)) setOpen(false)
    }
    // Under the field, or over it when the window has more room there.
    const follow = () => {
      const field = boxRef.current?.getBoundingClientRect()
      if (!field) return
      const tall = HEIGHT + (onClear ? 150 : 110)
      const below = window.innerHeight - field.bottom
      const up = below < tall && field.top > below
      const width = compact ? Math.min(COMPACT_WIDTH, window.innerWidth - 2 * EDGE) : field.width
      const left = compact ? Math.max(EDGE, Math.min(field.left, window.innerWidth - width - EDGE)) : field.left
      setPlace({ left, width, ...(up ? { bottom: window.innerHeight - field.top + 8 } : { top: field.bottom + 8 }) })
    }
    follow()
    document.addEventListener('pointerdown', close)
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    return () => {
      current = false
      document.removeEventListener('pointerdown', close)
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
    }
  }, [open, compact, onClear])

  const shown = useMemo(() => {
    if (!list) return []
    const wanted = fold(query.trim())
    return list.filter(([name, kind]) => (!category || kind === category) && (!wanted || fold(name).includes(wanted)))
  }, [list, query, category])

  // A new search: back at the top, the first one active.
  useLayoutEffect(() => {
    setActive(0)
    setScrollTop(0)
    if (listRef.current) listRef.current.scrollTop = 0
  }, [query, category])

  function show(index) {
    const box = listRef.current
    if (!box) return
    if (index * ROW < box.scrollTop) box.scrollTop = index * ROW
    else if ((index + 1) * ROW > box.scrollTop + HEIGHT) box.scrollTop = (index + 1) * ROW - HEIGHT
  }

  function pick(family) {
    setOpen(false)
    if (family !== value) onPick(family)
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const next = Math.max(0, Math.min(shown.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)))
      setActive(next)
      show(next)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (shown[active]) pick(shown[active][0])
    }
  }

  const first = Math.max(0, Math.floor(scrollTop / ROW) - AHEAD)
  const last = Math.min(shown.length, Math.ceil((scrollTop + HEIGHT) / ROW) + AHEAD)

  return (
    <div ref={boxRef} className={compact ? 'relative min-w-0' : 'relative min-w-0 flex-[1_1_240px]'}>
      {compact ? (
        <button
          type="button"
          className="glass-solid admin-dotted inline-flex h-8 max-w-[min(220px,100%)] cursor-pointer items-center gap-1.5 rounded-full border pl-2.5 pr-3 text-text disabled:cursor-default"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={value ? `Police du nom : ${value}` : 'Police du nom'}
          disabled={disabled || busy}
          onClick={() => setOpen((was) => !was)}
        >
          <Icon icon={busy ? 'ph:circle-notch' : 'ph:text-aa'} className={`admin-accent size-4 shrink-0 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span className="min-w-0 truncate font-body text-[13px] font-medium leading-none tracking-normal">{busy ? 'Ajout…' : value || 'Police'}</span>
        </button>
      ) : (
        <button
          type="button"
          className={`${FIELD} flex w-full cursor-pointer items-center justify-between gap-2 text-left disabled:cursor-default`}
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled || busy}
          onClick={() => setOpen((was) => !was)}
        >
          <span className={`min-w-0 truncate ${value ? 'text-text' : 'text-text-muted'}`}>{value || 'Choisir une police'}</span>
          <Icon icon="ph:caret-down" className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
        </button>
      )}
      {open && place ? createPortal(
        <div
          ref={popoverRef}
          className="glass-solid bde-popover fixed z-50 flex flex-col gap-2 border p-2 font-body text-[14px] text-text corners-[20px]"
          style={place}
          onKeyDown={onKeyDown}
        >
          <input
            ref={searchRef}
            className={`${FIELD} w-full`}
            placeholder="Rechercher une police"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="font-picker-list"
            aria-activedescendant={shown[active] ? `font-${shown[active][0].replace(/\s+/g, '-')}` : undefined}
            aria-label="Rechercher une police Google Fonts"
          />
          <div className="flex min-w-0 flex-wrap gap-1 text-[12px]">
            {CATEGORIES.map((choice) => (
              <button
                key={choice.id || 'all'}
                type="button"
                className={`inline-flex h-7 cursor-pointer items-center rounded-full px-2.5 font-body ${category === choice.id ? 'bg-text text-bg' : 'text-text-muted hover:bg-bg-muted'}`}
                onClick={() => setCategory(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <ul
            ref={listRef}
            id="font-picker-list"
            role="listbox"
            aria-label="Polices Google Fonts"
            className="relative m-0 list-none overflow-y-auto overscroll-contain p-0"
            style={{ height: HEIGHT }}
            onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          >
            {list === null ? (
              <li className="px-3 py-2 font-body text-[13px] text-text-muted">Chargement…</li>
            ) : shown.length === 0 ? (
              <li className="px-3 py-2 font-body text-[13px] text-text-muted">Aucune police de ce nom</li>
            ) : (
              <>
                <li aria-hidden="true" style={{ height: shown.length * ROW }} />
                {shown.slice(first, last).map(([family], offset) => {
                  const index = first + offset
                  return (
                    <Row
                      key={family}
                      family={family}
                      text={sample}
                      top={index * ROW}
                      active={index === active}
                      selected={family === value}
                      onPick={pick}
                      onHover={() => setActive(index)}
                    />
                  )
                })}
              </>
            )}
          </ul>
          {value && onClear ? (
            <button
              type="button"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-full px-3 text-text-muted hover:bg-bg-muted"
              onClick={() => {
                setOpen(false)
                onClear()
              }}
            >
              <Icon icon="ph:arrow-counter-clockwise" className="size-4" aria-hidden="true" />
              <span className="font-body text-[13px]">Retirer la police</span>
            </button>
          ) : null}
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
