import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import { FIELD_CLASS, LINK_CLASS } from './LoginForm'
import { getListedUniversities, openUniversityLogin } from '../universityRuntime'
import { r } from '../register.js'

const repoUrl = universityConfig.branding.about?.repoUrl ?? null

const issuesUrl = repoUrl ? `${repoUrl.replace(/\/$/, '')}/issues` : null
// The guide to adding a university, in the repo.
const addUniversityUrl = repoUrl ? `${repoUrl.replace(/\/$/, '')}/blob/main/docs/ADDING_A_UNIVERSITY.md` : null
// From this many universities, a search field over the list.
const PICKER_SEARCH_FROM = 6

// The picker: a pill per university, like the form's fields (its logo, its
// name, its address). A search field once the list is long; a way to ask
// for a missing university. `addresses` false: no web address under a name
// (the iOS app's first launch, where it is no place to go).
function UniversityPicker({ addresses = true }) {
  const universities = getListedUniversities()
  const [query, setQuery] = useState('')
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return universities
    return universities.filter((entry) => `${entry.name} ${entry.shortName ?? ''} ${entry.slug}`.toLowerCase().includes(needle))
  }, [query, universities])

  return (
    <div className="mt-6 flex w-full flex-col gap-3">
      {universities.length >= PICKER_SEARCH_FROM ? (
        <div className="relative">
          <Icon icon="ph:magnifying-glass" className="pointer-events-none absolute left-[18px] top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            type="search"
            className={`${FIELD_CLASS} pl-11`}
            placeholder="Chercher une université"
            aria-label="Chercher une université"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      ) : null}
      <nav className="flex flex-col gap-2.5" aria-label="Universités">
        {shown.map((entry) => (
          <a
            key={entry.id}
            className="glass-solid group box-border flex min-h-[76px] items-center gap-4 rounded-full border py-3 pl-6 pr-5 text-left text-text no-underline transition-[border-color] duration-150 hover:border-text-30 focus-visible:border-text-60 max-md:gap-3 max-md:pl-5 max-md:pr-4"
            href={`/${entry.slug}`}
            onClick={(event) => openUniversityLogin(event, entry)}
          >
            <span className="flex h-11 w-[120px] shrink-0 items-center justify-start max-md:w-[96px]">
              {entry.logoUrl ? (
                <img className="block max-h-full w-auto max-w-full object-contain dark:invert" src={entry.logoUrl} alt="" />
              ) : (
                <Icon icon="ph:graduation-cap" className="h-7 w-7 text-text" aria-hidden="true" />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-bold leading-[1.2]">{entry.name}</span>
              {addresses ? <span className="truncate text-[13px] font-medium leading-[1.2] text-text-muted font-body">tafac.fr/{entry.slug}</span> : null}
            </span>
            <Icon icon="ph:caret-right" className="h-5 w-5 shrink-0 text-text-muted transition-colors duration-150 group-hover:text-text" aria-hidden="true" />
          </a>
        ))}
        {universities.length === 0 ? (
          <p className="m-0 text-sm font-medium text-text-muted font-body">Aucune université disponible pour le moment</p>
        ) : null}
        {universities.length > 0 && shown.length === 0 ? (
          <p className="m-0 py-2 text-sm font-medium text-text-muted font-body">Aucune université ne correspond</p>
        ) : null}
      </nav>
      {issuesUrl ? (
        <p className="m-0 mt-2 text-[13px] font-medium leading-[1.4] text-text-muted font-body">
          {r("Ton université n'est pas dans la liste", "Votre université n'est pas dans la liste")}{'\u202f'}?{' '}
          <a className={LINK_CLASS} href={issuesUrl} target="_blank" rel="noopener noreferrer">{r('Dis-le-nous', 'Dites-le-nous')}</a>
          {' '}ou{' '}
          <a className={LINK_CLASS} href={addUniversityUrl} target="_blank" rel="noopener noreferrer">{r('ajoute-la', 'ajoutez-la')}</a>
        </p>
      ) : null}
    </div>
  )
}

export default UniversityPicker
