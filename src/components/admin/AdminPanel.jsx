import { useCallback, useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import {
  ADMIN_PATH,
  ROLE_LABELS,
  adminPathOf,
  configuredPlaces,
  createAssociation,
  errorText,
  getBdeMe,
  grantRole,
  isPageAlone,
  listAssociations,
  listRoles,
  loadPlaces,
  placeLabel,
  revokeRole,
} from '../../bdeApi'
import { leaveIfClosed } from '../../bdeEnabled'
import { getListedUniversities } from '../../universityRuntime'
import SmoothSurface from '../SmoothSurface'
import BdePageEditor, { BdePagePreview } from './BdePageEditor'
import { BUTTON, CARD, FIELD, Logo, Problem, QUIET_BUTTON, RoleIcon, Section } from './adminUi'

// Tafac's admin panel (main.jsx): the bureaux des étudiants and who runs
// them. /bde/admin lists the BDEs (an admin: every one, a new one, the
// roles; a responsable or a secretary: theirs), /bde/admin/<id> is one
// BDE's page, changed
// in place (BdePageEditor.jsx: it has the whole window), moved between
// without loading the page again. Anyone else signed in is told their
// identifier, to give it to an admin. The rights are the server's
// (back/crates/tafac-bde): this page only shows what it was answered.

const placeOf = placeLabel

// The universities this server serves, the admin's first: whom a role can
// be given to.
function universityChoices(own) {
  const listed = getListedUniversities().map((entry) => ({ id: entry.id, name: entry.shortName ?? entry.name ?? entry.id }))
  const all = listed.some((entry) => entry.id === own) ? listed : [{ id: own, name: own }, ...listed]
  return [...all.filter((entry) => entry.id === own), ...all.filter((entry) => entry.id !== own)]
}

// A BDE in the list: opens its page.
function AssociationLink({ association, onOpen }) {
  return (
    <li>
      <a
        href={adminPathOf(association.id)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
          event.preventDefault()
          onOpen(association.id)
        }}
        className="-mx-2 flex min-w-0 items-center gap-3 rounded-[12px] px-2 py-2 text-text no-underline hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-text"
      >
        <Logo association={association} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="min-w-0 truncate font-body text-[15px] font-medium">{association.name}</span>
          <span className="min-w-0 truncate font-body text-[13px] text-text-muted">{placeOf(association)}</span>
        </span>
        <Icon icon="ph:caret-right" className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
      </a>
    </li>
  )
}

// A new BDE of the admin's university: an establishment, then the whole of
// it or one of its formations, from the planning's tree (loadPlaces); the
// establishments of the university's settings alone when the planning
// doesn't answer.
function NewAssociation({ university, taken, onMade }) {
  const [places, setPlaces] = useState(null)
  const [placesProblem, setPlacesProblem] = useState('')
  const [establishment, setEstablishment] = useState('')
  const [formation, setFormation] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let current = true
    loadPlaces()
      .then((list) => (list.length ? list : Promise.reject(new Error('empty'))))
      .catch(() => {
        if (current) setPlacesProblem('Formations indisponibles : le planning ne répond pas')
        return configuredPlaces()
      })
      .then((list) => {
        if (!current) return
        setPlaces(list)
        setEstablishment(list[0]?.id ?? '')
      })
    return () => {
      current = false
    }
  }, [])

  const place = places?.find((candidate) => (candidate.id ?? '') === establishment) ?? null
  const isTaken = (slug) => taken.some((association) => (association.establishment ?? '') === (place?.id ?? '') && (association.formation ?? '') === slug)
  // The choice shown: the one made, else (it has its BDE now) the first
  // still free there, the whole establishment first.
  const shown = !isTaken(formation) ? formation : isTaken('') ? place?.formations.find((candidate) => !isTaken(candidate.slug))?.slug ?? '' : ''
  const chosen = place?.formations.find((candidate) => candidate.slug === shown) ?? null

  return (
    <form
      className="flex flex-col gap-2 border-t border-border pt-4 text-[14px]"
      onSubmit={async (event) => {
        event.preventDefault()
        setBusy(true)
        setProblem('')
        const result = await createAssociation({
          university,
          establishment: place?.id ?? null,
          formation: chosen?.slug ?? null,
          formationLabel: chosen?.label ?? null,
          name,
        })
        setBusy(false)
        if (!result.ok) {
          setProblem(errorText(result))
          return
        }
        setName('')
        onMade(result.data.association)
      }}
    >
      <span className="font-body text-[14px] font-semibold text-text">Nouveau BDE</span>
      {places === null ? (
        <p className="m-0 font-body text-text-muted">Chargement des formations…</p>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap gap-2">
            <select
              className={`${FIELD} flex-[1_1_200px]`}
              value={establishment}
              onChange={(event) => {
                setEstablishment(event.target.value)
                setFormation('')
              }}
              aria-label="Établissement"
              disabled={places.length < 2}
            >
              {places.map((candidate) => <option key={candidate.id ?? ''} value={candidate.id ?? ''}>{candidate.label}</option>)}
            </select>
            <select className={`${FIELD} flex-[2_1_240px]`} value={shown} onChange={(event) => setFormation(event.target.value)} aria-label="Formation">
              <option value="" disabled={isTaken('')}>{place?.id ? 'Tout l’établissement' : 'Toute l’université'}{isTaken('') ? ' (a déjà son BDE)' : ''}</option>
              {(place?.formations ?? []).map((candidate) => (
                <option key={candidate.slug} value={candidate.slug} disabled={isTaken(candidate.slug)}>
                  {candidate.label}{isTaken(candidate.slug) ? ' (a déjà son BDE)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2">
            <input className={`${FIELD} flex-[2_1_240px]`} placeholder={`BDE ${chosen?.label ?? place?.label ?? ''}`.trim()} value={name} maxLength={80} onChange={(event) => setName(event.target.value)} aria-label="Nom" required />
            <button type="submit" className={BUTTON} disabled={busy || !name.trim() || isTaken(shown)}>
              <Icon icon="ph:plus" className="size-4" aria-hidden="true" />
              Ajouter
            </button>
          </div>
          <Problem text={placesProblem} />
        </>
      )}
      <Problem text={problem} />
    </form>
  )
}

function RolesSection({ me, associations }) {
  const [roles, setRoles] = useState(null)
  const [problem, setProblem] = useState('')
  const [values, setValues] = useState({ university: me.university, login: '', role: 'bde_manager', associationId: '' })
  const [busy, setBusy] = useState(false)
  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))

  const load = useCallback(async () => {
    const result = await listRoles()
    if (result.ok) setRoles(result.data.roles)
    else setProblem(errorText(result))
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const nameOf = (id) => associations.find((association) => association.id === id)?.name ?? `BDE ${id}`
  // Every role but an admin's is in one BDE.
  const needsAssociation = values.role !== 'admin'

  return (
    <Section title="Rôles" icon="ph:users-three">
      {roles === null ? (
        <p className="m-0 font-body text-[14px] text-text-muted">Chargement…</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {roles.map((role) => (
            <li key={role.id ?? `named-${role.university}-${role.login}`} className="flex min-w-0 items-center gap-3 rounded-[10px] px-2 py-1.5 text-[13px] hover:bg-bg-subtle">
              <RoleIcon role={role.role} size={24} />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="min-w-0 truncate font-body text-[14px] font-medium text-text">{role.login}<span className="font-normal text-text-muted"> · {role.university}</span></span>
                <span className="min-w-0 truncate font-body text-[13px] text-text-muted">
                  {ROLE_LABELS[role.role] ?? role.role}
                  {role.associationId ? ` · ${nameOf(role.associationId)}` : ''}
                  {role.id === null ? ' · réglage du serveur' : ''}
                </span>
              </div>
              {role.id !== null ? (
                <button
                  type="button"
                  className={QUIET_BUTTON}
                  aria-label={`Retirer le rôle de ${role.login}`}
                  onClick={async () => {
                    const result = await revokeRole(role.id)
                    if (result.ok) void load()
                    else setProblem(errorText(result))
                  }}
                >
                  <Icon icon="ph:x" className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-col gap-2 border-t border-border pt-4 text-[14px]"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setProblem('')
          const result = await grantRole({
            university: values.university.trim(),
            login: values.login.trim(),
            role: values.role,
            associationId: needsAssociation ? Number(values.associationId) || null : null,
          })
          setBusy(false)
          if (!result.ok) {
            setProblem(errorText(result))
            return
          }
          setValues((current) => ({ ...current, login: '' }))
          void load()
        }}
      >
        <span className="font-body text-[14px] font-semibold text-text">Donner un rôle</span>
        <div className="flex min-w-0 flex-wrap gap-2">
          <input className={`${FIELD} flex-[1_1_140px]`} placeholder="Identifiant" value={values.login} onChange={set('login')} aria-label="Identifiant" required />
          <select className={`${FIELD} flex-[1_1_170px]`} value={values.university} onChange={set('university')} aria-label="Université">
            {universityChoices(me.university).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
          <select className={`${FIELD} flex-[1_1_170px]`} value={values.role} onChange={set('role')} aria-label="Rôle">
            {Object.entries(ROLE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          {needsAssociation ? (
            <select className={`${FIELD} flex-[2_1_180px]`} value={values.associationId} onChange={set('associationId')} aria-label="BDE" required>
              <option value="">BDE…</option>
              {associations.filter((association) => association.university === values.university).map((association) => <option key={association.id} value={association.id}>{association.name} ({placeOf(association)})</option>)}
            </select>
          ) : null}
          <button type="submit" className={BUTTON} disabled={busy || !values.login.trim() || (needsAssociation && !values.associationId)}>
            <Icon icon="ph:plus" className="size-4" aria-hidden="true" />
            Ajouter
          </button>
        </div>
        <Problem text={problem} />
      </form>
    </Section>
  )
}

// The BDE an address of the panel is for: /bde/admin/<id>, else null.
function bdeIdOf(pathname) {
  const id = pathname.match(/^\/bde\/admin\/(\d+)\/?$/)?.[1]
  return id ? Number(id) : null
}

// The BDEs a person has in the panel: those they are responsable or
// secretary of (a member has nothing there).
const panelBdesOf = (me) => [...new Set([...(me?.manages ?? []), ...(me?.secretaryOf ?? [])])]

// The one BDE a responsable or secretary has, when they have one only and
// aren't an admin; else null.
function soleBdeOf(me) {
  const theirs = panelBdesOf(me)
  return me && !me.admin && theirs.length === 1 ? Number(theirs[0]) : null
}

export default function AdminPanel() {
  const [me, setMe] = useState(null)
  const [state, setState] = useState('loading')
  const [associations, setAssociations] = useState([])
  const [problem, setProblem] = useState('')
  const [openId, setOpenId] = useState(() => bdeIdOf(window.location.pathname))

  // From the list to a BDE and back: the address follows, Back too.
  const open = useCallback((id) => {
    window.history.pushState(null, '', id ? adminPathOf(id) : ADMIN_PATH)
    setOpenId(id)
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    const onPop = () => setOpenId(bdeIdOf(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.append(robots)
    return () => robots.remove()
  }, [])

  useEffect(() => {
    let current = true
    ;(async () => {
      const who = await getBdeMe()
      if (!current) return
      // No bureaux des étudiants on this server: no panel either.
      if (leaveIfClosed(who)) return
      if (who.status === 401) return setState('signed-out')
      if (!who.ok) {
        setProblem(errorText(who))
        return setState('error')
      }
      setMe(who.data)
      if (!who.data.admin && panelBdesOf(who.data).length === 0) return setState('no-access')
      const listed = await listAssociations()
      if (!current) return
      if (listed.ok) setAssociations(listed.data.associations)
      else setProblem(errorText(listed))
      // Of one BDE only, not an admin: no list to pick from,
      // straight to its page (the address too, in place of the list's).
      const only = soleBdeOf(who.data)
      if (only != null && bdeIdOf(window.location.pathname) == null) {
        window.history.replaceState(null, '', adminPathOf(only))
        setOpenId(only)
      }
      setState('ready')
    })()
    return () => {
      current = false
    }
  }, [])

  const opened = openId ? associations.find((association) => association.id === openId) ?? null : null
  useEffect(() => {
    document.title = opened ? `${opened.name} · Administration · Tafac` : 'Administration · Tafac'
  }, [opened])

  const changed = useCallback((association) => setAssociations((list) => list.map((item) => (item.id === association.id ? association : item))), [])
  const removed = useCallback((id) => {
    setAssociations((list) => list.filter((item) => item.id !== id))
    open(null)
  }, [open])
  const backToList = useCallback(() => open(null), [open])
  const identifier = me ? `${me.university}:${me.login}` : ''

  // A BDE's page: the editor in place of the panel's own layout; in the
  // editor's phone frame, the page alone.
  if (state === 'ready' && opened) {
    return isPageAlone()
      ? <BdePagePreview association={opened} me={me} />
      : <BdePageEditor key={opened.id} association={opened} me={me} onChanged={changed} onRemoved={removed} onBack={soleBdeOf(me) === opened.id ? null : backToList} />
  }
  // One way back, as Réglages has it: the round button beside the title.
  // From a BDE to the list, in place; from the list to Tafac.
  const back = openId ? { href: ADMIN_PATH, label: 'Tous les BDE' } : { href: '/', label: 'Retour à Tafac' }

  return (
    <main className="admin-page min-h-dvh bg-bg px-6 py-10 text-text max-md:px-3 max-md:py-6">
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5">
        <header className="flex min-w-0 items-center gap-3">
          <a
            href={back.href}
            aria-label={back.label}
            title={back.label}
            onClick={(event) => {
              if (!openId || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
              event.preventDefault()
              open(null)
            }}
            className="material relative inline-flex size-[38px] shrink-0 items-center justify-center rounded-full text-text"
          >
            <SmoothSurface />
            <Icon icon="ph:caret-left" className="size-[18px]" aria-hidden="true" />
          </a>
          <h1 className="m-0 flex min-w-0 flex-1 items-center gap-2 truncate font-display text-[28px] font-bold leading-tight max-md:text-[24px]">
            <Icon icon="ph:shield-check" className="admin-accent size-[26px] shrink-0 max-md:size-[22px]" aria-hidden="true" />
            <span className="min-w-0 truncate">Administration</span>
          </h1>
          {me ? <span className="min-w-0 shrink truncate font-body text-[13px] text-text-muted max-md:hidden">{identifier}</span> : null}
        </header>

        {state === 'loading' ? <p className="m-0 font-body text-[14px] text-text-muted">Chargement…</p> : null}
        {state === 'signed-out' ? (
          <section className={CARD}>
            <p className="m-0 font-body text-[15px]">Connexion à Tafac nécessaire</p>
            <a href="/" className={`${BUTTON} self-start text-[14px]`}>Se connecter</a>
          </section>
        ) : null}
        {state === 'error' ? <section className={CARD}><Problem text={problem} /></section> : null}
        {state === 'no-access' ? (
          <section className={CARD}>
            <p className="m-0 font-body text-[15px]">Aucun accès à l’administration pour ce compte</p>
            <p className="m-0 font-body text-[14px] text-text-muted">Identifiant à donner à un admin :</p>
            <code className="self-start rounded-[8px] bg-bg-muted px-2 py-1 font-mono text-[14px]">{me?.login}</code>
          </section>
        ) : null}

        {state === 'ready' && openId ? (
          <section className={CARD}><p className="m-0 font-body text-[15px]">Ce BDE n’existe pas, ou n’est pas à ce compte</p></section>
        ) : null}

        {state === 'ready' && !openId ? (
          <>
            <Problem text={problem} />
            <Section title="Bureaux des étudiants" icon="ph:confetti">
              {associations.length === 0 ? <p className="m-0 font-body text-[14px] text-text-muted">Aucun BDE pour l’instant</p> : null}
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {associations.map((association) => <AssociationLink key={association.id} association={association} onOpen={open} />)}
              </ul>
              {me.admin ? (
                <NewAssociation
                  university={me.university}
                  taken={associations.filter((association) => association.university === me.university)}
                  onMade={(made) => {
                    setAssociations((list) => [...list, made])
                    open(made.id)
                  }}
                />
              ) : null}
            </Section>
            {me.admin ? <RolesSection me={me} associations={associations} /> : null}
          </>
        ) : null}
      </div>
    </main>
  )
}
