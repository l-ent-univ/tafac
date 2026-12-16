// Writes src/licenses.json: what Réglages › À propos › Licences open source
// lists (src/components/LicensesPage.jsx). Run it after a dependency
// changes (npm run licenses), as the icon bundle; the file is committed.
//
// - Polices, Icônes: the faces and icon sets the page ships, kept by hand
//   below (the faces' own OFL files, Iconify's catalogue for the sets).
// - Page: the npm packages the page's code bundles, from package-lock.json:
//   those reached from the dependencies it imports, not the build's tools
//   (Tailwind's own, which writes the CSS and ships none of itself).
// - Applications: the Rust crates the iPhone, Mac and Windows apps are
//   built with (`cargo metadata`, the normal dependencies only), not the
//   team's own (Tafac's, tonAPI's).
//
// Each with its license (SPDX) and its copyright lines, as its license file
// says them; each license's text once (`texts`), from one of its files.

import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const OUT = path.join(ROOT, 'src', 'licenses.json')

// Dependencies of package.json that the build uses and the page doesn't
// ship.
const BUILD_ONLY = new Set(['@tailwindcss/vite', 'tailwindcss'])
// The apps' targets: the iPhone, the Mac, Windows (the ARM VM's build).
const APP_TARGETS = ['aarch64-apple-ios', 'aarch64-apple-darwin', 'aarch64-pc-windows-msvc']
// The team's own code, AGPL as Tafac: its source is the repository's.
const OWN_SOURCES = [/github\.com\/l-ent-univ\//]

const FONTS = [
  { name: 'Collab Sans', license: 'OFL-1.1', file: 'src/assets/fonts/CollabSans-OFL.txt', url: 'https://github.com/yugalone/collab-sans' },
  { name: 'SN Pro', license: 'OFL-1.1', file: 'src/assets/fonts/SNPro-OFL.txt', url: 'https://github.com/supernotes/sn-pro' },
]

// The sets of src/iconBundle.json, as Iconify's catalogue gives them.
const ICONS = [
  { name: 'Phosphor', license: 'MIT', copyright: ['Copyright (c) Phosphor Icons'], url: 'https://github.com/phosphor-icons/core' },
  { name: 'Tabler Icons', license: 'MIT', copyright: ['Copyright (c) Paweł Kuna'], url: 'https://github.com/tabler/tabler-icons' },
  { name: 'Devicon', license: 'MIT', copyright: ['Copyright (c) konpa'], url: 'https://github.com/devicons/devicon' },
  { name: 'Carbon', license: 'Apache-2.0', copyright: ['Copyright IBM Corp.'], url: 'https://github.com/carbon-design-system/carbon' },
  { name: 'Material Design Icons', license: 'Apache-2.0', copyright: ['Copyright (c) Pictogrammers'], url: 'https://github.com/Templarian/MaterialDesign' },
]

// A notice's lines (a face's reserved name goes with its copyright).
const COPYRIGHT = /^\s*(copyright\b|\(c\)\s|©|with Reserved Font Name)/i
// A license's template lines that start like a copyright notice.
const NOT_A_NOTICE = /copyright (notice|holder|owner|statement|license)|copyright \[yyyy\]|copyright \{yyyy\}|copyright and license/i

function licenseFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => /^(licen[cs]e|copying|copyright|notice)/i.test(name))
    .sort()
    .map((name) => path.join(dir, name))
}

function noticesIn(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => COPYRIGHT.test(line) && !NOT_A_NOTICE.test(line))
  return [...new Set(lines)].slice(0, 4)
}

function withoutNotices(text) {
  return text.split(/\r?\n/).filter((line) => !(COPYRIGHT.test(line.trim()) && !NOT_A_NOTICE.test(line))).join('\n').replace(/^\s+/, '').trimEnd()
}

// The SPDX ids of an expression: « (MIT OR Apache-2.0) », « MIT/Apache-2.0 ».
function idsOf(expression) {
  return [...new Set(String(expression ?? '').replace(/[()]/g, ' ').split(/\s+(?:OR|AND|WITH)\s+|\/|\s+/).map((id) => id.trim()).filter(Boolean))]
}

// Which license a file's text is, from its own words (a file's name says
// little: a single LICENSE under « MIT OR Apache-2.0 » is either).
function licenseOf(text) {
  const words = text.replace(/\s+/g, ' ')
  if (/SIL OPEN FONT LICENSE/i.test(words)) return 'OFL-1.1'
  if (/LLVM Exceptions/i.test(words)) return 'LLVM-exception'
  if (/Apache License,? Version 2\.0|Apache License Version 2\.0/i.test(words) && /TERMS AND CONDITIONS/i.test(words)) return 'Apache-2.0'
  if (/Mozilla Public License,? (Version|v\.?) ?2\.0/i.test(words)) return 'MPL-2.0'
  if (/UNICODE LICENSE V3/i.test(words)) return 'Unicode-3.0'
  if (/Creative Commons Legal Code|CC0 1\.0 Universal/i.test(words)) return 'CC0-1.0'
  if (/This is free and unencumbered software/i.test(words)) return 'Unlicense'
  if (/provided 'as-is'|provided "as-is"/i.test(words) && /altered source versions/i.test(words)) return 'Zlib'
  if (/Permission is hereby granted, free of charge/i.test(words)) {
    return /above copyright notice and this permission notice shall be included/i.test(words) ? 'MIT' : 'MIT-0'
  }
  if (/Permission to use, copy, modify, and\/or distribute/i.test(words)) {
    return /provided that the above copyright notice/i.test(words) ? 'ISC' : '0BSD'
  }
  if (/Redistribution and use in source and binary forms/i.test(words)) {
    return /Neither the name|names of its contributors/i.test(words) ? 'BSD-3-Clause' : 'BSD-2-Clause'
  }
  return null
}

const texts = {}

function noteTexts(expression, files) {
  const ids = idsOf(expression)
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    const id = licenseOf(text)
    if (id && ids.includes(id) && !texts[id]) texts[id] = withoutNotices(text)
  }
}

function entry({ name, version = null, license, files = [], copyright = null, authors = [], url = null }) {
  let notices = copyright ?? files.flatMap((file) => noticesIn(readFileSync(file, 'utf8')))
  // No notice in its files: its authors, as its manifest names them.
  if (notices.length === 0) notices = authors.filter(Boolean).map((author) => `Copyright (c) ${author.replace(/\s*[<(][^>)]*[>)]/g, '').trim()}`)
  noteTexts(license, files)
  return { name, ...(version ? { version } : {}), license: license || 'Inconnue', copyright: [...new Set(notices)].slice(0, 4), ...(url ? { url } : {}) }
}

// ── The page's npm packages ──────────────────────────────────────────────
function pagePackages() {
  const lock = JSON.parse(readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8')).packages
  const root = lock['']
  // `dependency` as node resolves it from the package at `from`.
  const resolve = (from, dependency) => {
    for (let at = from; ; at = at.replace(/\/?node_modules\/(@[^/]+\/)?[^/]+$/, '')) {
      const candidate = `${at ? `${at}/` : ''}node_modules/${dependency}`
      if (lock[candidate]) return candidate
      if (!at) return null
    }
  }
  const seen = new Set()
  const queue = Object.keys(root.dependencies ?? {}).filter((name) => !BUILD_ONLY.has(name)).map((name) => resolve('', name)).filter(Boolean)
  while (queue.length) {
    const at = queue.shift()
    if (seen.has(at)) continue
    seen.add(at)
    const info = lock[at]
    for (const dependency of Object.keys({ ...info.dependencies, ...info.optionalDependencies })) {
      const found = resolve(at, dependency)
      if (found && !seen.has(found)) queue.push(found)
    }
  }
  return [...seen]
    // Type declarations: no code of theirs is bundled.
    .filter((at) => !at.includes('node_modules/@types/'))
    .map((at) => {
      const info = lock[at]
      const name = at.replace(/^.*node_modules\//, '')
      const dir = path.join(ROOT, at)
      const manifest = existsSync(path.join(dir, 'package.json')) ? JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) : {}
      const repository = typeof manifest.repository === 'string' ? manifest.repository : manifest.repository?.url
      const url = manifest.homepage || repository?.replace(/^git\+/, '').replace(/\.git$/, '') || null
      const author = typeof manifest.author === 'string' ? manifest.author : manifest.author?.name
      return entry({ name, version: info.version, license: info.license ?? manifest.license, files: licenseFiles(dir), authors: [author], url })
    })
    .sort((left, right) => left.name.localeCompare(right.name))
}

// ── The apps' Rust crates ────────────────────────────────────────────────
function appCrates() {
  const crates = new Map()
  for (const target of APP_TARGETS) {
    const metadata = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--locked', '--manifest-path', path.join(ROOT, 'src-tauri', 'Cargo.toml'), '--filter-platform', target], { maxBuffer: 256 * 1024 * 1024 }).toString())
    const byId = new Map(metadata.packages.map((info) => [info.id, info]))
    const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]))
    const queue = [metadata.resolve.root]
    const seen = new Set()
    while (queue.length) {
      const id = queue.shift()
      if (seen.has(id)) continue
      seen.add(id)
      for (const dependency of nodes.get(id)?.deps ?? []) {
        if (dependency.dep_kinds.some((kind) => kind.kind === null)) queue.push(dependency.pkg)
      }
    }
    for (const id of seen) {
      const info = byId.get(id)
      // A path crate (the app's, the gateway's, the plugins') or the team's.
      if (!info.source || OWN_SOURCES.some((own) => own.test(info.source))) continue
      const key = `${info.name}@${info.version}`
      if (crates.has(key)) continue
      const files = licenseFiles(path.dirname(info.manifest_path))
      crates.set(key, entry({ name: info.name, version: info.version, license: info.license ?? info.license_file ?? '', files, authors: info.authors ?? [], url: info.repository ?? info.homepage ?? null }))
    }
  }
  return [...crates.values()].sort((left, right) => left.name.localeCompare(right.name) || String(left.version).localeCompare(String(right.version)))
}

const fonts = FONTS.map((font) => entry({ name: font.name, license: font.license, files: [path.join(ROOT, font.file)], url: font.url }))
const icons = ICONS.map((set) => entry(set))
const page = pagePackages()
const app = appCrates()

const used = new Set([...fonts, ...icons, ...page, ...app].flatMap((item) => idsOf(item.license)))
const missing = [...used].filter((id) => !texts[id])
writeFileSync(OUT, `${JSON.stringify({ fonts, icons, page, app, texts: Object.fromEntries(Object.entries(texts).filter(([id]) => used.has(id)).sort()) })}\n`)
console.log(`src/licenses.json: ${fonts.length} faces, ${icons.length} icon sets, ${page.length} packages, ${app.length} crates, ${Object.keys(texts).length} texts`)
if (missing.length) console.log(`no text found for: ${missing.join(', ')}`)
