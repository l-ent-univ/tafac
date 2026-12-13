import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import {
  ADMIN_PATH,
  MAX_BIO_CHARS,
  MAX_MANAGERS,
  createEvent,
  bdeLogoUrl,
  deleteAssociation,
  deleteEvent,
  errorText,
  establishmentLabel,
  getStudentBde,
  TEAM_ROLES,
  addToTeam,
  changeTeamRole,
  closeInvitation,
  joinUrlOf,
  listInvitations,
  makeInvitation,
  instagramUrl,
  listEvents,
  listTeam,
  pageAlonePathOf,
  placeLabel,
  removeFromTeam,
  setTitleFont,
  shrinkLogo,
  shrinkWallpaper,
  updateAssociation,
  updateEvent,
} from '../../bdeApi'
import { MAX_UPCOMING_EVENTS, readBdeEvent, readBdeEvents, upcomingBdeEvents, withKeptStats } from '../../bdeEvents'
import { usePhoneViewport } from '../../usePhoneViewport'
import ConfirmDialog from '../ConfirmDialog'
import ContextMenu from '../ContextMenu'
import SegmentedControl from '../SegmentedControl'
import SmoothSurface from '../SmoothSurface'
import StudentLifePage from '../StudentLifePage'
import FontPicker from './FontPicker'
import { isThemeColor, THEME_SWATCHES, useBdeThemeColor } from '../../bdeTheme'
import InPlaceText from './InPlaceText'
import { BUTTON, DANGER_BUTTON, FIELD, Hint, Logo, Problem, QUIET_BUTTON, RoleIcon } from './adminUi'
import { ROLE_ICONS } from './roleIcons'
import BdeEventDetail from './BdeEventDetail'
import { EditorSheet, EventForm } from './BdeEventForm'

// One BDE's page in the admin panel (/bde/admin/<id>): its « Vie
// étudiante » page as its students see it (StudentLifePage, the very
// component), each piece changed where it sits, for an admin or the BDE's
// responsables (its secretaries: its events only, the rest as a student
// has it):
//
// - the cover: « Modifier la couverture », over it (a photo shrunk in the
//   browser, or none; its recommended size said in the button's menu);
// - the logo: the round camera on its corner;
// - the name and the bio: typed in place (InPlaceText); the name's font,
//   in the pill beside the logo (FontPicker);
// - each section of the page: its own controls on it, and an empty slot
//   while it has nothing to show (« Événements à venir »: « Ajouter » at
//   its title's end, each event's card opening its form, in a sheet;
//   « Derniers posts Instagram »: the account, in a pill where its link
//   is; asked in the slot while there is none). A new section's controls
//   go in `sections` below.
//
// Three marks, in the panel's blue: a dashed frame is a text to type, a
// round camera a picture to replace, a pill with a blue icon a value to
// pick (the font, the account).
//
// Every change is sent as it is made and the page shows what the server
// kept. « Aperçu » takes the controls away: the page as a student has it;
// on a computer, also as on a phone (the page alone in a frame the width
// of one, BdePagePreview).
//
// Around the page, the editor's own panel, where the app has its sidebar
// (so the page lies as its students have it, its cover under the panel):
// back to the list, where the BDE is, the two modes, and what isn't one
// spot of the page: « Apparence » (its theme colour, its name's font),
// « Équipe » (its responsables, secretaries and members; not for a
// secretary), and for an admin removing the BDE. On a phone it
// is a bar over the page, the rest in a sheet (« Réglages »).

const MODES = [
  { value: 'edit', label: 'Modifier', icon: 'ph:pencil-simple' },
  { value: 'preview', label: 'Aperçu', icon: 'ph:eye' },
]
const DEVICES = [
  { value: 'desktop', label: 'Ordinateur' },
  { value: 'phone', label: 'Téléphone' },
]

// « Enregistré » stays this long; a refusal, until read or this long.
const SAVED_MS = 2400
const PROBLEM_MS = 7000
// An account just set has no posts yet: the server fetches them within a
// minute or so (docs/BDE.md, « Instagram posts »). Asked again meanwhile.
const POSTS_RETRY_MS = 20_000
const POSTS_RETRIES = 8
// A menu's width when its lines are short (ContextMenu's least).
const MENU_WIDTH = 232

// The BDE's posts as its students get them (GET /association, asked for
// its place): the server answers a BDE to its own university's people
// only, so an admin from another one edits its page without them. Null
// while its account's posts aren't known yet.
function useAssociationPosts(association, university) {
  const { id, establishment, formation, instagram } = association
  const own = association.university === university
  const [kept, setKept] = useState({ account: null, posts: [] })

  useEffect(() => {
    if (!own || !instagram) return undefined
    let current = true
    let timer = 0
    let tries = 0
    const ask = async () => {
      const result = await getStudentBde(establishment, formation)
      if (!current) return
      const posts = result.ok && result.data?.association?.id === id && Array.isArray(result.data.posts) ? result.data.posts : []
      setKept({ account: instagram, posts })
      tries += 1
      if (!posts.length && tries < POSTS_RETRIES) timer = window.setTimeout(ask, POSTS_RETRY_MS)
    }
    void ask()
    return () => {
      current = false
      window.clearTimeout(timer)
    }
  }, [id, establishment, formation, instagram, own])

  if (!instagram || !own) return []
  return kept.account === instagram ? kept.posts : null
}

// The BDE's events not over yet (GET /admin/associations/<id>/events: the
// panel's own, whatever the admin's university), as the server answers
// them; null while they're asked. `setEvents` once one is kept or removed.
function useAssociationEvents(id) {
  const [kept, setKept] = useState({ id: null, events: null })
  useEffect(() => {
    let current = true
    listEvents(id).then((result) => {
      if (current) setKept({ id, events: result.ok && Array.isArray(result.data?.events) ? result.data.events : [] })
    })
    return () => {
      current = false
    }
  }, [id])
  const setEvents = useCallback((change) => setKept((state) => ({ id, events: change(state.events ?? []) })), [id])
  return { events: kept.id === id ? kept.events : null, setEvents }
}

// The changes to the BDE: each one sent on its own, the BDE given back as
// the server answers it. `status`: 'saving' while one is on its way,
// 'saved' a moment after. `working`: which piece is being sent (the
// buttons' own wait). `problem`: the last refusal in words, for the note
// at the window's foot; a form that says its refusals itself asks with
// `quiet`.
function useChanges(association, onChanged) {
  const [status, setStatus] = useState('idle')
  const [working, setWorking] = useState(null)
  const [problem, setProblem] = useState('')
  const sending = useRef(0)

  const send = useCallback(async (piece, request, { quiet = false } = {}) => {
    sending.current += 1
    setStatus('saving')
    setWorking(piece)
    setProblem('')
    const result = await request()
    sending.current -= 1
    // An event's answer has no BDE: the BDE is as it was.
    if (result.ok) {
      if (result.data?.association) onChanged(result.data.association)
    } else if (!quiet) setProblem(errorText(result))
    if (sending.current === 0) {
      setWorking(null)
      setStatus(result.ok ? 'saved' : 'idle')
    }
    return result
  }, [onChanged])

  useEffect(() => {
    if (status !== 'saved') return undefined
    const timer = window.setTimeout(() => setStatus('idle'), SAVED_MS)
    return () => window.clearTimeout(timer)
  }, [status])
  useEffect(() => {
    if (!problem) return undefined
    const timer = window.setTimeout(() => setProblem(''), PROBLEM_MS)
    return () => window.clearTimeout(timer)
  }, [problem])

  const id = association.id
  const save = useCallback((changes, options) => send(Object.keys(changes)[0], () => updateAssociation(id, changes), options), [id, send])
  const pickFont = useCallback((family) => send('titleFont', () => setTitleFont(id, family)), [id, send])
  return { status, working, problem, setProblem, save, pickFont, send }
}

// The way back to the list of BDEs, in place (the panel's own move).
function BackLink({ onBack }) {
  // A manager of one BDE only has no list to go back to (AdminPanel sends
  // them straight here, `onBack` null): back to Tafac instead.
  const label = onBack ? 'Tous les BDE' : 'Retour à Tafac'
  return (
    <a
      href={onBack ? ADMIN_PATH : '/'}
      aria-label={label}
      title={label}
      onClick={onBack ? (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
        event.preventDefault()
        onBack()
      } : undefined}
      className="material relative inline-flex size-[38px] shrink-0 items-center justify-center rounded-full text-text"
    >
      <SmoothSurface />
      <Icon icon="ph:caret-left" className="size-[18px]" aria-hidden="true" />
    </a>
  )
}

// What the changes are doing, said where it's looked for: nothing at
// rest. `iconOnly` on the phone's bar.
function SaveStatus({ status, iconOnly = false }) {
  const saving = status === 'saving'
  const text = saving ? 'Enregistrement…' : status === 'saved' ? 'Enregistré' : ''
  return (
    <p className={`m-0 flex items-center gap-1.5 font-body text-[13px] leading-none text-text-muted ${iconOnly ? 'size-5 justify-center' : 'h-5'}`} role="status" aria-live="polite">
      {text ? <Icon icon={saving ? 'ph:circle-notch' : 'ph:check-circle'} className={`size-4 shrink-0 ${saving ? 'animate-spin' : 'admin-accent'}`} aria-hidden="true" /> : null}
      <span className={iconOnly ? 'sr-only' : ''}>{text}</span>
    </p>
  )
}

// A small card hanging under the control it was opened from (`anchor`),
// over the page (a portal: the page's boxes would clip it), kept inside
// the window; above the control where there's no room under. Its field
// has the focus once it is placed. A press elsewhere or Escape closes it,
// and the focus goes back to the control.
function Popover({ anchor, label, onClose, children }) {
  const cardRef = useRef(null)
  const [place, setPlace] = useState(null)
  const placed = place !== null

  useEffect(() => {
    if (!placed) return undefined
    cardRef.current?.querySelector('input')?.focus({ preventScroll: true })
    return () => {
      if (anchor.isConnected) anchor.focus({ preventScroll: true })
    }
  }, [placed, anchor])

  useLayoutEffect(() => {
    const follow = () => {
      const from = anchor.getBoundingClientRect()
      const width = Math.min(320, window.innerWidth - 24)
      // From the control's left edge, or its right one where the card
      // would pass the window's.
      const left = Math.max(12, from.left + width > window.innerWidth - 12 ? from.right - width : from.left)
      const below = window.innerHeight - from.bottom
      const up = below < (cardRef.current?.offsetHeight ?? 0) + 20 && from.top > below
      setPlace({ left, width, ...(up ? { bottom: window.innerHeight - from.top + 8 } : { top: from.bottom + 8 }) })
    }
    follow()
    const onPress = (event) => {
      if (!cardRef.current?.contains(event.target) && !anchor.contains(event.target)) onClose()
    }
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    document.addEventListener('pointerdown', onPress)
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    return () => {
      document.removeEventListener('pointerdown', onPress)
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
    }
  }, [anchor, onClose])

  return createPortal(
    <div
      ref={cardRef}
      role="dialog"
      aria-label={label}
      className="bde-editor glass-solid bde-popover fixed z-50 flex flex-col gap-3 border p-4 font-body text-[14px] text-text corners-[20px]"
      style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
    >
      {children}
    </div>,
    document.body,
  )
}

// The BDE's theme colour (src/bdeTheme.js), in a pill beside the font's:
// « Automatique », the one its logo wears (the default), a few ready
// ones, or any other. Its events wear it (the planning, « Vie
// étudiante »).
function ThemeColorPicker({ association, busy, save }) {
  const [anchor, setAnchor] = useState(null)
  const picked = isThemeColor(association.themeColor) ? association.themeColor.toLowerCase() : null
  const shown = useBdeThemeColor(association)
  const fromLogo = useBdeThemeColor({ ...association, themeColor: null })
  const choose = (color) => {
    if (color !== picked) void save({ themeColor: color })
  }
  const swatch = (color, label, selected, onPick) => (
    <button
      key={label}
      type="button"
      className="bde-theme-swatch"
      style={{ '--swatch': color }}
      aria-label={label}
      aria-pressed={selected}
      onClick={onPick}
    >
      {selected ? <Icon icon="ph:check-bold" className="size-3.5" aria-hidden="true" /> : null}
    </button>
  )
  return (
    <>
      <button
        type="button"
        className="glass-solid admin-dotted inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border pl-2 pr-3 text-text disabled:cursor-default"
        aria-haspopup="dialog"
        aria-expanded={Boolean(anchor)}
        aria-label={picked ? `Couleur du thème : ${picked}` : 'Couleur du thème : automatique'}
        disabled={busy}
        onClick={(event) => {
          const button = event.currentTarget
          setAnchor((was) => (was ? null : button))
        }}
      >
        {busy
          ? <Icon icon="ph:circle-notch" className="admin-accent size-4 shrink-0 animate-spin" aria-hidden="true" />
          : <span className="bde-theme-dot" style={{ '--swatch': shown }} aria-hidden="true" />}
        <span className="font-body text-[13px] font-medium leading-none">{picked ? 'Couleur' : 'Couleur auto'}</span>
      </button>
      {anchor ? (
        <Popover anchor={anchor} label="Couleur du thème" onClose={() => setAnchor(null)}>
          <span className="font-semibold">Couleur du thème</span>
          <button
            type="button"
            className={`bde-theme-auto flex items-center gap-2.5 rounded-[12px] border px-2.5 py-2 text-left ${picked ? '' : 'is-selected'}`}
            aria-pressed={!picked}
            onClick={() => choose(null)}
          >
            <span className="bde-theme-dot" style={{ '--swatch': fromLogo }} aria-hidden="true" />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="font-medium leading-tight">Automatique</span>
              <span className="text-[12.5px] leading-tight text-text-muted">{bdeLogoUrl(association) ? 'D’après le logo' : 'Sans logo, la couleur de base'}</span>
            </span>
            {picked ? null : <Icon icon="ph:check-bold" className="admin-accent size-4 shrink-0" aria-hidden="true" />}
          </button>
          <div className="flex flex-wrap gap-2">
            {THEME_SWATCHES.map((color) => swatch(color, `Couleur ${color}`, picked === color, () => choose(color)))}
            <label className="bde-theme-swatch bde-theme-custom" style={picked && !THEME_SWATCHES.includes(picked) ? { '--swatch': picked } : undefined} title="Autre couleur">
              <input
                type="color"
                className="sr-only"
                value={picked ?? fromLogo}
                aria-label="Autre couleur"
                onChange={(event) => choose(event.target.value.toLowerCase())}
              />
              {picked && !THEME_SWATCHES.includes(picked)
                ? <Icon icon="ph:check-bold" className="size-3.5" aria-hidden="true" />
                : <Icon icon="ph:plus" className="size-3.5" aria-hidden="true" />}
            </label>
          </div>
        </Popover>
      ) : null}
    </>
  )
}

// The BDE's Instagram account, typed: a username, « @name » or the
// profile's address (the server keeps the username). `onDone` once kept
// (the card it is in closes), with a way to take the account away.
function InstagramAccountForm({ association, save, submitLabel, onDone = null }) {
  const [account, setAccount] = useState(association.instagram ?? '')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const unchanged = account.trim().replace(/^@/, '').toLowerCase() === (association.instagram ?? '')

  async function keep(value) {
    setBusy(true)
    setProblem('')
    const result = await save({ instagram: value }, { quiet: true })
    setBusy(false)
    if (result.ok) onDone?.()
    else setProblem(result.data?.error === 'invalid' ? 'Ce n’est pas un nom de compte Instagram' : errorText(result))
  }

  return (
    <form
      className="flex min-w-0 flex-col gap-2 text-[14px]"
      onSubmit={(event) => {
        event.preventDefault()
        void keep(account.trim())
      }}
    >
      <div className="flex min-w-0 flex-wrap gap-2">
        <span className={`${FIELD} flex flex-[1_1_180px] items-center gap-1.5`}>
          <Icon icon="ph:instagram-logo" className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
          <input
            className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-text placeholder:text-text-muted"
            value={account}
            placeholder="nom_du_compte"
            aria-label="Compte Instagram"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setAccount(event.target.value)}
            disabled={busy}
          />
        </span>
        <button type="submit" className={BUTTON} disabled={busy || unchanged || !account.trim()}>{submitLabel}</button>
      </div>
      <Problem text={problem} />
      {association.instagram && onDone ? (
        <button type="button" className={`${DANGER_BUTTON} -ml-3 self-start text-[13px]`} disabled={busy} onClick={() => void keep('')}>
          <Icon icon="ph:trash" className="size-4" aria-hidden="true" />
          Retirer le compte
        </button>
      ) : null}
    </form>
  )
}

// The BDE's team: its responsables, secretaries and members (its
// responsable or an admin). One row each, its role's picture first:
// pressed, a menu to change the role or take the person away. « + » by the
// title adds one, in a card (AddToTeam). A responsable gives and takes
// back the secretaries and members; only an admin, the responsables (the
// server says so again).
function Team({ association, admin }) {
  const [team, setTeam] = useState(null)
  const [problem, setProblem] = useState('')
  const [menu, setMenu] = useState(null)
  const [adding, setAdding] = useState(null)
  const offered = TEAM_ROLES.filter((role) => admin || role.id !== 'bde_manager')
  const closeMenu = useCallback(() => setMenu(null), [])

  const load = useCallback(async () => {
    const result = await listTeam(association.id)
    if (result.ok) setTeam(result.data.team)
    else setProblem(errorText(result))
  }, [association.id])
  useEffect(() => {
    void load()
  }, [load])
  // The card closed: the team asked again (someone may have joined by its
  // link meanwhile).
  const closeAdding = useCallback(() => {
    setAdding(null)
    void load()
  }, [load])

  // A change sent, the team asked again once it is made.
  const apply = async (request) => {
    setProblem('')
    const result = await request()
    if (result.ok) void load()
    else setProblem(errorText(result))
  }
  const labelOf = (id) => TEAM_ROLES.find((role) => role.id === id)?.label ?? id
  // Its responsables are MAX_MANAGERS at most (the server says so again).
  const managersFull = (team ?? []).filter((person) => person.role === 'bde_manager').length >= MAX_MANAGERS
  // A responsable can't change another responsable: only an admin.
  const mayChange = (person) => admin || person.role !== 'bde_manager'

  const openMenu = (person) => (event) => {
    // The button read now: React clears `currentTarget` once the click is
    // handled, and the update below may run after.
    const button = event.currentTarget
    const from = button.getBoundingClientRect()
    setMenu((open) => (open?.person.id === person.id ? null : { person, anchor: button, x: from.right - MENU_WIDTH, y: from.bottom + 4 }))
  }
  const menuItems = menu ? [
    ...offered.map((role) => ({
      id: role.id,
      label: role.label,
      image: ROLE_ICONS[role.id],
      checked: menu.person.role === role.id,
      disabled: role.id === 'bde_manager' && managersFull && menu.person.role !== 'bde_manager',
      detail: role.id === 'bde_manager' && managersFull && menu.person.role !== 'bde_manager' ? 'Complet' : null,
      onSelect: () => {
        if (menu.person.role !== role.id) void apply(() => changeTeamRole(association.id, menu.person.id, role.id))
      },
    })),
    'separator',
    { id: 'remove', label: 'Retirer de l’équipe', icon: 'ph:user-minus', destructive: true, onSelect: () => void apply(() => removeFromTeam(association.id, menu.person.id)) },
  ] : []

  return (
    <section className="flex min-w-0 flex-col gap-1.5" aria-labelledby="bde-team-title">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 id="bde-team-title" className="m-0 flex items-center gap-1.5 font-body text-[13px] font-medium text-text-muted">
          <Icon icon="ph:users" className="admin-accent size-4" aria-hidden="true" />
          Équipe
          {team?.length ? <span className="tabular-nums">· {team.length}</span> : null}
        </h2>
        <button
          type="button"
          className="glass-solid admin-dotted inline-flex size-[30px] shrink-0 cursor-pointer items-center justify-center rounded-full border text-text"
          aria-label="Ajouter à l’équipe"
          title="Ajouter à l’équipe"
          aria-haspopup="dialog"
          aria-expanded={Boolean(adding)}
          onClick={(event) => {
            const button = event.currentTarget
            setAdding((open) => (open ? null : button))
          }}
        >
          <Icon icon="ph:plus" className="admin-accent size-4" aria-hidden="true" />
        </button>
      </div>
      {team === null ? (
        <Hint>Chargement…</Hint>
      ) : team.length === 0 ? (
        <Hint>Personne pour l’instant</Hint>
      ) : (
        <ul className="m-0 -mx-2 flex list-none flex-col p-0">
          {team.map((person) => {
            const row = (
              <>
                <RoleIcon role={person.role} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="min-w-0 truncate font-body text-[14px] font-medium leading-tight text-text">{person.login}</span>
                  <span className="font-body text-[12.5px] leading-tight text-text-muted">{labelOf(person.role)}</span>
                </span>
              </>
            )
            return (
              <li key={person.id}>
                {mayChange(person) ? (
                  <button
                    type="button"
                    className="bde-team-row flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-[12px] border-0 bg-transparent px-2 py-1.5 text-left"
                    aria-haspopup="menu"
                    aria-expanded={menu?.person.id === person.id}
                    aria-label={`${person.login}, ${labelOf(person.role)}`}
                    onClick={openMenu(person)}
                  >
                    {row}
                    <Icon icon="ph:dots-three-bold" className="bde-team-more size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  </button>
                ) : (
                  <div className="flex min-w-0 items-center gap-2.5 px-2 py-1.5">{row}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <Problem text={problem} />
      {menu ? <ContextMenu x={menu.x} y={menu.y} anchor={menu.anchor} items={menuItems} title={menu.person.login} label={`Rôle de ${menu.person.login}`} onClose={closeMenu} /> : null}
      {adding ? (
        <Popover anchor={adding} label="Ajouter à l’équipe" onClose={closeAdding}>
          <AddToTeam
            association={association}
            offered={offered}
            managersFull={managersFull}
            onAdd={async (login, role) => {
              const result = await addToTeam(association.id, login, role)
              if (result.ok) {
                closeAdding()
                void load()
              }
              return result
            }}
          />
        </Popover>
      ) : null}
    </section>
  )
}

// A round button with an icon alone, under the link (QUIET_BUTTON's own
// padding would leave the icon no room).
const LINK_ACTION = 'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-muted hover:bg-bg-muted disabled:cursor-default disabled:opacity-50'

// The day a link ends, in words: « 17 déc. ».
const shortDay = (ms) => new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

// Someone added to the team: the role first (each with its picture, a
// member at first), then its invitation link (anyone who opens it signed
// in joins: no one has to know their login), or their identifier when it
// is known.
function AddToTeam({ association, offered, managersFull, onAdd }) {
  const [role, setRole] = useState('bde_member')
  const [links, setLinks] = useState(null)
  const [linkBusy, setLinkBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [login, setLogin] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let current = true
    listInvitations(association.id).then((result) => {
      if (!current) return
      if (result.ok) setLinks(Object.fromEntries(result.data.invitations.map((invitation) => [invitation.role, invitation])))
      else {
        setLinks({})
        setProblem(errorText(result))
      }
    })
    return () => {
      current = false
    }
  }, [association.id])
  useEffect(() => {
    if (!copied) return undefined
    const timer = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  const link = links?.[role] ?? null
  const url = link ? joinUrlOf(link.token) : ''
  const forOne = role !== 'bde_member'

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setProblem('Copie impossible, sélectionne le lien')
    }
  }
  // A new link (in place of the last one) or none; a new one is copied.
  async function changeLink(make) {
    setLinkBusy(true)
    setProblem('')
    const result = make ? await makeInvitation(association.id, role) : await closeInvitation(association.id, role)
    setLinkBusy(false)
    if (!result.ok) {
      setProblem(errorText(result))
      return
    }
    setLinks((known) => ({ ...known, [role]: make ? result.data.invitation : null }))
    if (make) void copy(joinUrlOf(result.data.invitation.token))
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <span className="font-semibold">Ajouter à l’équipe</span>
      <div className="flex flex-col gap-1" role="radiogroup" aria-label="Rôle">
        {offered.map((option) => {
          // No room left for one more responsable.
          const full = option.id === 'bde_manager' && managersFull
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={role === option.id}
              disabled={full}
              className="bde-role-option flex min-h-10 items-center gap-2.5 rounded-[12px] border px-2.5 text-left"
              onClick={() => {
                setRole(option.id)
                setCopied(false)
              }}
            >
              <RoleIcon role={option.id} size={22} />
              <span className="min-w-0 flex-1 font-medium leading-tight">{option.label}</span>
              {full ? <span className="shrink-0 text-[12.5px] text-text-muted">Complet</span> : null}
              {role === option.id ? <Icon icon="ph:check-bold" className="admin-accent size-4 shrink-0" aria-hidden="true" /> : null}
            </button>
          )
        })}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <span className="text-[13px] font-medium text-text-muted">Lien d’invitation</span>
        {links === null ? (
          <Hint>Chargement…</Hint>
        ) : link ? (
          <>
            <div className="flex min-w-0 gap-2">
              <input
                className={`${FIELD} w-0 flex-1 text-[13px] text-text-muted`}
                value={url.replace(/^https?:\/\//, '')}
                readOnly
                aria-label="Lien d’invitation"
                onFocus={(event) => event.target.select()}
              />
              <button type="button" className={`${BUTTON} text-[14px]`} onClick={() => void copy(url)}>
                <Icon icon={copied ? 'ph:check-bold' : 'ph:copy'} className="admin-accent size-4" aria-hidden="true" />
                {copied ? 'Copié' : 'Copier'}
              </button>
            </div>
            <div className="flex min-w-0 items-center gap-1 text-[12.5px] text-text-muted">
              <span className="min-w-0 flex-1 truncate">
                {forOne ? 'Une personne' : link.joined ? `${link.joined} ${link.joined > 1 ? 'arrivés' : 'arrivé'}` : 'Plusieurs personnes'}
                {` · jusqu’au ${shortDay(link.expiresAt)}`}
              </span>
              <button type="button" className={LINK_ACTION} disabled={linkBusy} onClick={() => void changeLink(true)} aria-label="Nouveau lien" title="Nouveau lien (l’ancien ne marche plus)">
                <Icon icon="ph:arrows-clockwise" className="size-4" aria-hidden="true" />
              </button>
              <button type="button" className={`${LINK_ACTION} hover:text-error`} disabled={linkBusy} onClick={() => void changeLink(false)} aria-label="Désactiver le lien" title="Désactiver le lien">
                <Icon icon="ph:link-break" className="size-4" aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <button type="button" className={`${BUTTON} self-start text-[14px]`} disabled={linkBusy} onClick={() => void changeLink(true)}>
            <Icon icon={linkBusy ? 'ph:circle-notch' : 'ph:link'} className={`admin-accent size-4 ${linkBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
            Créer un lien
          </button>
        )}
      </div>

      <form
        className="flex min-w-0 flex-col gap-2 border-t border-border pt-3"
        onSubmit={async (event) => {
          event.preventDefault()
          setBusy(true)
          setProblem('')
          const result = await onAdd(login.trim(), role)
          setBusy(false)
          if (!result.ok) setProblem(result.data?.error === 'duplicate' ? 'Déjà dans l’équipe' : errorText(result))
        }}
      >
        <span className="text-[13px] font-medium text-text-muted">Par identifiant</span>
        <div className="flex min-w-0 gap-2">
          <input
            className={`${FIELD} w-0 flex-1`}
            placeholder="Identifiant"
            value={login}
            onChange={(event) => setLogin(event.target.value)}
            aria-label="Identifiant"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={busy}
            required
          />
          <button type="submit" className={`${BUTTON} text-[14px]`} disabled={busy || !login.trim()}>
            {busy ? <Icon icon="ph:circle-notch" className="size-4 animate-spin" aria-hidden="true" /> : null}
            Ajouter
          </button>
        </div>
      </form>
      <Problem text={problem} />
    </div>
  )
}

// Removing the BDE (admin), asked twice.
function RemoveBde({ association, onRemoved }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const cancel = useCallback(() => setAsking(false), [])
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {/* Quiet until asked: the red is the question's. */}
      <button type="button" className={`${QUIET_BUTTON} -ml-3 self-start text-[13px] hover:text-error`} disabled={busy} onClick={() => setAsking(true)}>
        <Icon icon="ph:trash" className="size-4" aria-hidden="true" />
        Supprimer ce BDE
      </button>
      <Problem text={problem} />
      <ConfirmDialog
        open={asking}
        title={`Supprimer « ${association.name} » ?`}
        confirmLabel="Supprimer"
        destructive
        onCancel={cancel}
        onConfirm={async () => {
          setAsking(false)
          setBusy(true)
          setProblem('')
          const result = await deleteAssociation(association.id)
          setBusy(false)
          if (result.ok) onRemoved(association.id)
          else setProblem(errorText(result))
        }}
      >
        Sa page, ses événements et son équipe sont supprimés
      </ConfirmDialog>
    </div>
  )
}

// Which BDE this is and where: what the page itself doesn't say.
function Identity({ association }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Logo association={association} size={44} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="min-w-0 truncate font-body text-[15px] font-semibold leading-tight text-text">{association.name}</span>
        <span className="min-w-0 font-body text-[13px] leading-snug text-text-muted">{placeLabel(association)}</span>
      </div>
    </div>
  )
}

export default function BdePageEditor({ association, me, onChanged, onRemoved, onBack }) {
  const isPhone = usePhoneViewport()
  const [mode, setMode] = useState('edit')
  const [device, setDevice] = useState('desktop')
  const [menu, setMenu] = useState(null)
  const [instagramAnchor, setInstagramAnchor] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const coverFileRef = useRef(null)
  const logoFileRef = useRef(null)
  const posts = useAssociationPosts(association, me.university)
  const { status, working, problem, setProblem, save, pickFont, send } = useChanges(association, onChanged)
  const { events, setEvents } = useAssociationEvents(association.id)
  // The event whose form is open: `null` none, 'new', or one (bdeEvents).
  const [eventForm, setEventForm] = useState(null)
  const closeEventForm = useCallback(() => setEventForm(null), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const closeInstagram = useCallback(() => setInstagramAnchor(null), [])

  const editing = mode === 'edit'
  // An admin or its responsable: the whole page and its team. Its
  // secretary: its events only (the server says so again).
  const editsPage = me.admin || (me.manages ?? []).includes(association.id)
  const hasCover = Boolean(association.wallpaper)
  const hasLogo = Boolean(association.logo)
  const onPhoneFrame = !editing && !isPhone && device === 'phone'

  // A photo picked for the cover or the logo: shrunk here to what the
  // server keeps (bdeApi), then sent.
  async function pickImage(event, piece, shrink) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const image = await shrink(file).catch(() => null)
    if (!image) {
      setProblem('Image illisible ou trop lourde')
      return
    }
    await save({ [piece]: image })
  }

  // A button's menu, hung under it: from its left edge, or from its right
  // one where the menu (MENU_WIDTH at least) would pass the window's.
  const openMenu = (kind) => (event) => {
    // Read now: React clears `currentTarget` once the click is handled.
    const button = event.currentTarget
    const from = button.getBoundingClientRect()
    const x = from.left + MENU_WIDTH > window.innerWidth - 12 ? from.right - MENU_WIDTH : from.left
    setMenu((open) => (open?.kind === kind ? null : { kind, anchor: button, x, y: from.bottom + 6 }))
  }
  const menus = {
    cover: {
      label: 'Couverture',
      title: 'Conseillé : 1920 × 640 px',
      items: [
        { id: 'pick', label: hasCover ? 'Changer de photo' : 'Importer une photo', icon: 'ph:upload-simple', onSelect: () => coverFileRef.current?.click() },
        ...(hasCover ? [{ id: 'remove', label: 'Retirer la couverture', icon: 'ph:trash', destructive: true, onSelect: () => void save({ wallpaper: null }) }] : []),
      ],
    },
    logo: {
      label: 'Logo',
      items: [
        { id: 'pick', label: hasLogo ? 'Changer de logo' : 'Importer un logo', icon: 'ph:upload-simple', onSelect: () => logoFileRef.current?.click() },
        ...(hasLogo ? [{ id: 'remove', label: 'Retirer le logo', icon: 'ph:trash', destructive: true, onSelect: () => void save({ logo: null }) }] : []),
      ],
    },
  }

  // An event kept (added or changed) or removed: sent, the list as the
  // server answers, its form closed. True once done.
  const saveEvent = async (body) => {
    const editing = eventForm === 'new' ? null : eventForm
    const result = await send('events', () => (editing ? updateEvent(association.id, editing.id, body) : createEvent(association.id, body)))
    if (!result.ok) return false
    // The answer says how many go, not their detail: one changed keeps the
    // numbers the list had of it (withKeptStats), in the list too, so
    // they're still there when it is opened again.
    const kept = withKeptStats(result.data.event, editing ? events?.find((entry) => entry.id === editing.id) : null)
    setEvents((list) => [...list.filter((entry) => entry.id !== kept.id), kept])
    // A new one: its sheet closes. One changed: its panel stays open on
    // it as it is now.
    setEventForm(editing ? readBdeEvent(kept) ?? editing : null)
    return true
  }
  const removeEvent = async () => {
    const removed = eventForm
    const result = await send('events', () => deleteEvent(association.id, removed.id))
    if (!result.ok) return false
    setEvents((list) => list.filter((entry) => entry.id !== removed.id))
    setEventForm(null)
    return true
  }
  // A new one, unless the BDE holds as many as it may.
  const addEvent = () => {
    if (upcomingBdeEvents(readBdeEvents(events), Date.now()).length >= MAX_UPCOMING_EVENTS) setProblem(`${MAX_UPCOMING_EVENTS} événements à venir au plus`)
    else setEventForm('new')
  }

  const sendingCover = working === 'wallpaper'
  // The page's pieces as the editor has them (StudentLifePage's `edit`).
  const eventsEdit = {
    // « Ajouter », at the section's title's end, as a pill of the
    // panel's: pressed, a new event's form.
    add: events?.length ? (
      <button
        type="button"
        className="glass-solid admin-dotted inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border pl-2.5 pr-3 text-text"
        onClick={addEvent}
      >
        <Icon icon="ph:plus" className="admin-accent size-4 shrink-0" aria-hidden="true" />
        <span className="font-body text-[13px] font-medium leading-none">Ajouter</span>
      </button>
    ) : null,
    open: (event) => setEventForm(event),
    empty: (
      <div className="bde-empty-slot flex min-h-[132px] flex-col items-start justify-center gap-3 p-5 max-md:p-4">
        <span className="font-body text-[14px] font-medium text-text">{events === null ? 'Chargement…' : 'Aucun événement à venir'}</span>
        {events === null ? null : (
          <button type="button" className={`${BUTTON} text-[14px]`} onClick={addEvent}>
            <Icon icon="ph:plus" className="admin-accent size-4" aria-hidden="true" />
            Ajouter un événement
          </button>
        )}
      </div>
    ),
  }
  const edit = !editsPage ? { sections: { events: eventsEdit } } : {
    cover: (
      <button
        type="button"
        className="glass-solid inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border pl-3 pr-3.5 text-text transition-transform duration-150 ease-out active:scale-[0.97] disabled:cursor-default"
        aria-haspopup="menu"
        aria-expanded={menu?.kind === 'cover'}
        disabled={sendingCover}
        onClick={openMenu('cover')}
      >
        <Icon icon={sendingCover ? 'ph:circle-notch' : 'ph:camera'} className={`size-[17px] shrink-0 ${sendingCover ? 'animate-spin' : ''}`} aria-hidden="true" />
        <span className="font-body text-[14px] font-medium leading-none">{sendingCover ? 'Envoi…' : hasCover ? 'Modifier la couverture' : 'Ajouter une couverture'}</span>
      </button>
    ),
    logo: (badge) => (
      <span className="relative inline-block align-top">
        {badge}
        <button
          type="button"
          className="bde-edit-dot glass-solid absolute -right-3 bottom-0 size-[30px] border"
          aria-label={hasLogo ? 'Modifier le logo' : 'Ajouter un logo'}
          aria-haspopup="menu"
          aria-expanded={menu?.kind === 'logo'}
          disabled={working === 'logo'}
          onClick={openMenu('logo')}
        >
          <Icon icon={working === 'logo' ? 'ph:circle-notch' : 'ph:camera'} className={`size-4 ${working === 'logo' ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </span>
    ),
    // The name. Its font and the theme colour are the whole page's: in
    // the panel (« Apparence »).
    name: (
      <span className="relative block">
        <InPlaceText value={association.name} label="Nom du BDE" maxLength={80} required onSave={async (name) => (await save({ name })).ok} />
      </span>
    ),
    bio: (
      <InPlaceText
        value={association.bio ?? ''}
        label="Bio"
        placeholder="Ajouter une bio"
        maxLength={MAX_BIO_CHARS}
        multiline
        showCount
        onSave={async (bio) => (await save({ bio })).ok}
      />
    ),
    sections: {
      events: eventsEdit,
      instagram: {
        // The account, where its link is (« Voir sur Instagram », which
        // « Aperçu » shows): pressed, its card.
        account: association.instagram ? (
          <button
            type="button"
            className="glass-solid admin-dotted inline-flex h-[30px] max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border pl-2.5 pr-3 text-text max-md:max-w-[168px]"
            aria-label={`Compte Instagram : @${association.instagram}`}
            aria-haspopup="dialog"
            aria-expanded={Boolean(instagramAnchor)}
            onClick={(event) => {
              const button = event.currentTarget
              setInstagramAnchor((open) => (open ? null : button))
            }}
          >
            <Icon icon="ph:instagram-logo" className="admin-accent size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate font-body text-[13px] font-medium leading-none">@{association.instagram}</span>
          </button>
        ) : null,
        empty: association.instagram ? (
          <p className="bde-empty-slot m-0 flex min-h-[132px] items-center justify-center px-4 text-center font-body text-[14px] text-text-muted">
            {posts === null
              ? 'Chargement…'
              : association.university === me.university
                ? `Aucun post de @${association.instagram} pour l’instant`
                : 'Posts non affichés ici : BDE d’une autre université'}
          </p>
        ) : (
          <div className="bde-empty-slot flex min-h-[132px] flex-col items-start justify-center gap-2.5 p-5 max-md:p-4">
            <span className="font-body text-[14px] font-medium text-text">Compte Instagram du BDE</span>
            <div className="w-full max-w-[420px]">
              <InstagramAccountForm association={association} save={save} submitLabel="Ajouter" />
            </div>
          </div>
        ),
      },
    },
  }

  const modeSwitch = (size) => <SegmentedControl options={MODES} value={mode} onChange={setMode} label="Mode" size={size} />
  // What the whole page wears, not one spot of it: its theme colour and
  // its name's font.
  const appearance = (
    <section className="flex min-w-0 flex-col gap-2.5" aria-labelledby="bde-appearance-title">
      <h2 id="bde-appearance-title" className="m-0 flex items-center gap-1.5 font-body text-[13px] font-medium text-text-muted">
        <Icon icon="ph:palette" className="admin-accent size-4" aria-hidden="true" />
        Apparence
      </h2>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="font-body text-[14px] font-medium text-text">Couleur</span>
        <ThemeColorPicker association={association} busy={working === 'themeColor'} save={save} />
      </div>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="shrink-0 font-body text-[14px] font-medium text-text">Police</span>
        <FontPicker
          compact
          value={association.titleFont?.family ?? ''}
          text={association.name}
          busy={working === 'titleFont'}
          onPick={(family) => void pickFont(family)}
          onClear={() => void save({ titleFont: null })}
        />
      </div>
    </section>
  )
  const settings = editsPage ? (
    <>
      {appearance}
      <Team association={association} admin={me.admin} />
      {me.admin ? <RemoveBde association={association} onRemoved={onRemoved} /> : null}
    </>
  ) : null

  return (
    <main className="bde-editor flex min-h-dvh flex-col bg-bg text-text">
      <input ref={coverFileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => pickImage(event, 'wallpaper', shrinkWallpaper)} />
      <input ref={logoFileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => pickImage(event, 'logo', shrinkLogo)} />

      {isPhone ? (
        // On a phone, a bar over the page.
        <header className="bde-editor-bar sticky top-0 z-30 flex h-[54px] shrink-0 items-center gap-2 px-3">
          <BackLink onBack={onBack} />
          <div className="mx-auto w-[min(230px,100%)] min-w-0">{modeSwitch('sm')}</div>
          <SaveStatus status={status} iconOnly />
          {settings ? <button type="button" className="material relative inline-flex size-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full text-text" aria-label="Réglages" title="Réglages" onClick={() => setSettingsOpen(true)}>
            <SmoothSurface />
            <Icon icon="ph:gear-six" className="size-[18px]" aria-hidden="true" />
          </button> : null}
        </header>
      ) : (
        // Beside the page, in the sidebar's place.
        <aside className="bde-editor-rail sidebar-panel fixed top-3 bottom-3 left-3 z-30 flex w-[var(--sidebar-width,280px)] flex-col gap-5 overflow-y-auto overflow-x-hidden border p-5 card-corners" aria-label="Édition de la page">
          <div className="flex min-w-0 items-center gap-2.5">
            <BackLink onBack={onBack} />
            <span className="flex min-w-0 items-center gap-1.5 font-display text-[18px] font-bold leading-tight text-text">
              <Icon icon="ph:shield-check" className="admin-accent size-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Administration</span>
            </span>
          </div>
          <Identity association={association} />
          <div className="flex min-w-0 flex-col gap-2">
            {modeSwitch('md')}
            {editing ? null : <SegmentedControl options={DEVICES} value={device} onChange={setDevice} label="Écran" size="sm" />}
            <SaveStatus status={status} />
          </div>
          {editsPage ? (
            <>
              <div className="h-px shrink-0 bg-border" aria-hidden="true" />
              {appearance}
              <div className="h-px shrink-0 bg-border" aria-hidden="true" />
              <Team association={association} admin={me.admin} />
            </>
          ) : null}
          {me.admin ? (
            <div className="mt-auto pt-2">
              <RemoveBde association={association} onRemoved={onRemoved} />
            </div>
          ) : null}
        </aside>
      )}

      {/* The page, laid out as in the app: its own column, scrolled in
          itself beside the panel (the cover's parallax follows it). */}
      <div className={`app-column relative isolate flex min-w-0 flex-1 flex-col 4xl:h-dvh 4xl:overflow-y-auto 4xl:pl-[calc(var(--sidebar-width,280px)+12px)] ${onPhoneFrame ? 'bde-editor-stage' : ''}`}>
        {onPhoneFrame ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="bde-phone-frame">
              <iframe title="La page sur un téléphone" src={pageAlonePathOf(association.id)} />
            </div>
          </div>
        ) : (
          <StudentLifePage
            association={association}
            posts={posts ?? []}
            events={events}
            establishment={association.establishment}
            userName={me.login}
            edit={editing ? edit : null}
            asStudent={!editing}
          />
        )}
      </div>

      {menu ? <ContextMenu x={menu.x} y={menu.y} anchor={menu.anchor} items={menus[menu.kind].items} title={menus[menu.kind].title} label={menus[menu.kind].label} onClose={closeMenu} /> : null}
      {instagramAnchor ? (
        <Popover anchor={instagramAnchor} label="Compte Instagram" onClose={closeInstagram}>
          <span className="font-body text-[14px] font-medium text-text">Compte Instagram du BDE</span>
          <InstagramAccountForm association={association} save={save} submitLabel="Enregistrer" onDone={closeInstagram} />
          <a href={instagramUrl(association.instagram)} target="_blank" rel="noopener noreferrer" className={`${QUIET_BUTTON} -ml-3 -mt-2 self-start text-[13px]`}>
            <Icon icon="ph:arrow-up-right" className="size-4" aria-hidden="true" />
            Voir @{association.instagram}
          </a>
        </Popover>
      ) : null}
      {/* A new event in a sheet; one there already full screen, with what
          « J'y vais » says of it (BdeEventDetail). */}
      {eventForm === 'new' ? (
        <EditorSheet title="Nouvel événement" onClose={closeEventForm}>
          <EventForm event={null} scope={association.establishment ? establishmentLabel(association.establishment) : null} onSave={saveEvent} onRemove={removeEvent} onCancel={closeEventForm} />
        </EditorSheet>
      ) : eventForm ? (
        <BdeEventDetail event={eventForm} events={readBdeEvents(events ?? [])} association={association} onSave={saveEvent} onRemove={removeEvent} onClose={closeEventForm} />
      ) : null}
      {settingsOpen && isPhone && settings ? (
        <EditorSheet title="Réglages" onClose={() => setSettingsOpen(false)}>
          <Identity association={association} />
          {settings}
        </EditorSheet>
      ) : null}
      {problem ? createPortal(
        <div className="bde-editor-toast glass-solid fixed bottom-5 left-1/2 z-[70] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-full border py-1.5 pl-3.5 pr-1.5 text-text" role="alert">
          <Icon icon="ph:warning-circle" className="size-[18px] shrink-0 text-error" aria-hidden="true" />
          <span className="min-w-0 font-body text-[14px] font-medium leading-tight">{problem}</span>
          <button type="button" className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-text-muted hover:bg-bg-muted" aria-label="Fermer" onClick={() => setProblem('')}>
            <Icon icon="ph:x" className="size-4" aria-hidden="true" />
          </button>
        </div>,
        document.body,
      ) : null}
    </main>
  )
}

// The BDE's page alone, as a student has it (pageAlonePathOf, bdeApi):
// what the editor's phone frame shows, in a window the width of a phone.
export function BdePagePreview({ association, me }) {
  const posts = useAssociationPosts(association, me.university)
  const { events } = useAssociationEvents(association.id)
  useEffect(() => {
    document.documentElement.classList.add('bde-page-alone')
    return () => document.documentElement.classList.remove('bde-page-alone')
  }, [])
  return (
    <main className="min-h-dvh bg-bg text-text">
      <StudentLifePage association={association} posts={posts ?? []} events={events} establishment={association.establishment} userName={me.login} asStudent />
    </main>
  )
}
