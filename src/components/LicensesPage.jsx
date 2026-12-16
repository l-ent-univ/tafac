import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import SettingsGroup from './SettingsGroup'
import LoadingDots from './LoadingDots'
import universityConfig from '@university'
import { isNativeApp } from '../desktopApp'

// Réglages › À propos › Licences open source: Tafac's own license first,
// then what it is made with, each with its license and its authors'
// notice, as their licenses ask; the university's photos with their
// authors; then each license's text once. From src/licenses.json (npm run licenses:
// scripts/build-licenses.mjs), loaded as the page opens, not before.
// « Applications »: the Rust crates of the iPhone, Mac and Windows apps,
// shown in the apps only (the website ships none of them).

const GROUPS = [
  { id: 'tafac', title: null },
  { id: 'fonts', title: 'Polices', counted: true },
  { id: 'icons', title: 'Icônes', counted: true },
  { id: 'photos', title: 'Photos', counted: true },
  { id: 'page', title: 'Bibliothèques', counted: true },
  { id: 'app', title: 'Application', counted: true, appOnly: true },
]

// The licenses of an expression: « (MIT OR Apache-2.0) », « MIT/Apache-2.0 ».
function idsOf(expression) {
  return String(expression ?? '').replace(/[()]/g, ' ').split(/\s+(?:OR|AND|WITH)\s+|\/|\s+/).map((id) => id.trim()).filter(Boolean)
}

// « MIT OR Apache-2.0 » read as words.
function licenseSaid(expression) {
  return String(expression).replace(/\s+OR\s+|\s*\/\s*/g, ' ou ').replace(/\s+AND\s+/g, ' et ').replace(/\s+WITH\s+/g, ' avec ')
}

// Tafac itself: free software, its source public (AGPL-3.0, package.json).
const repoUrl = universityConfig.branding.about?.repoUrl?.replace(/\/$/, '') ?? null
const TAFAC = {
  name: universityConfig.branding.appName,
  license: 'AGPL-3.0',
  copyright: repoUrl ? [`Code source : ${repoUrl.replace(/^https?:\/\/(www\.)?github\.com\//, '')}`] : [],
  url: repoUrl ? `${repoUrl}/blob/main/LICENSE` : null,
}

// The university's photos that have an author to credit (its own, its
// establishments'), each once. Tafac's scenes are the team's own.
function universityPhotos() {
  const lists = [
    universityConfig.branding?.heroImages,
    ...Object.values(universityConfig.establishments?.byId ?? {}).map((establishment) => establishment?.heroImages),
  ]
  const seen = new Set()
  const photos = []
  for (const image of lists.flatMap((list) => (Array.isArray(list) ? list : []))) {
    const credit = image?.credit
    if (!credit?.author || seen.has(image.src)) continue
    seen.add(image.src)
    photos.push({ name: credit.author, license: credit.license ?? null, copyright: [], url: credit.url ?? null, picture: image.src })
  }
  return photos
}

function ItemRow({ item }) {
  if (item.picture) {
    return (
      <div className="flex items-center gap-3 px-4 py-[10px]">
        <img src={item.picture} alt="" className="size-10 shrink-0 rounded-[10px] object-cover" />
        <div className="min-w-0 flex-1"><ItemText item={item} /></div>
      </div>
    )
  }
  return (
    <div className="px-4 py-[10px]"><ItemText item={item} /></div>
  )
}

function ItemText({ item }) {
  return (
    <div className="flex flex-col gap-[3px]">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="min-w-0 truncate font-body text-[15px] font-medium leading-[1.25] text-[var(--color-text)]">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-inherit no-underline hover:underline hover:underline-offset-2">{item.name}</a>
          ) : item.name}
          {item.version ? <span className="ml-[6px] text-[13px] text-text-50 tabular-nums">{item.version}</span> : null}
        </span>
        {item.license ? <span className="shrink-0 font-body text-[13px] font-medium text-text-60">{licenseSaid(item.license)}</span> : null}
      </div>
      {item.copyright.map((line) => (
        <span key={line} className="font-body text-[12px] font-medium leading-[1.35] text-text-50 [overflow-wrap:anywhere]">{line}</span>
      ))}
    </div>
  )
}

function LicenseText({ id, text }) {
  return (
    <details className="group">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-[11px] font-body text-[15px] font-medium text-[var(--color-text)] [&::-webkit-details-marker]:hidden">
        {id}
        <Icon icon="ph:caret-down" className="h-4 w-4 shrink-0 text-text-60 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <pre className="m-0 whitespace-pre-wrap px-4 pb-4 font-body text-[12px] font-medium leading-[1.5] text-text-60 [overflow-wrap:anywhere]">{text}</pre>
    </details>
  )
}

export default function LicensesPage() {
  const [licenses, setLicenses] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    import('../licenses.json')
      .then((module) => { if (alive) setLicenses(module.default) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [])

  if (failed) {
    return <p className="m-0 px-1 font-body text-[14px] font-medium text-text-60">La liste n’a pas pu être chargée</p>
  }
  if (!licenses) {
    return (
      <div className="flex h-[160px] items-center justify-center">
        <LoadingDots label="Chargement" />
      </div>
    )
  }

  const native = isNativeApp()
  const listed = { ...licenses, tafac: [TAFAC], photos: universityPhotos() }
  const groups = GROUPS.filter((group) => (!group.appOnly || native) && listed[group.id]?.length)
  // The texts of the licenses listed here only.
  const used = new Set(groups.flatMap((group) => listed[group.id].flatMap((item) => idsOf(item.license))))
  const texts = Object.entries(licenses.texts).filter(([id]) => used.has(id))
  return (
    <>
      {groups.map((group) => (
        <SettingsGroup key={group.id} title={group.counted ? `${group.title} · ${listed[group.id].length}` : group.title ?? undefined}>
          {listed[group.id].map((item) => <ItemRow key={`${item.name}@${item.version ?? item.picture ?? ''}`} item={item} />)}
        </SettingsGroup>
      ))}
      <SettingsGroup title="Textes des licences">
        {texts.map(([id, text]) => <LicenseText key={id} id={id} text={text} />)}
      </SettingsGroup>
    </>
  )
}
