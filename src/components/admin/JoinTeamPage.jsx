import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import { ADMIN_PATH, JOIN_PATH_PATTERN, TEAM_ROLES, acceptInvitation, adminPathOf, errorText, placeLabel, readInvitation } from '../../bdeApi'
import { leaveIfClosed } from '../../bdeEnabled'
import { rememberJoinLink } from '../../bdeJoinReturn'
import { r } from '../../register.js'
import { BUTTON, CARD, Logo, Problem, RoleIcon } from './adminUi'

// An invitation to a BDE's team (/bde/rejoindre/<token>, main.jsx): what
// the link gives (the BDE, the role), and « Rejoindre l'équipe ». The
// server reads who joins from the session, so no one has to know anyone's
// login. Signed out: the sign-in first, and back here after it
// (bdeJoinReturn). The website only, as the panel.

const roleOf = (id) => TEAM_ROLES.find((role) => role.id === id) ?? { id, label: id }
// Where a new team member goes next: the panel for who has a part in it
// (a responsable, a secretary), Tafac for a member.
const inPanel = (role) => role === 'bde_manager' || role === 'bde_secretary'

function Note({ icon, children, action = null }) {
  return (
    <section className={`${CARD} items-start`}>
      <Icon icon={icon} className="admin-accent size-7" aria-hidden="true" />
      <p className="m-0 font-body text-[16px] font-medium leading-snug text-text">{children}</p>
      {action}
    </section>
  )
}

export default function JoinTeamPage() {
  const token = window.location.pathname.match(JOIN_PATH_PATTERN)?.[1] ?? ''
  // 'loading', 'signed-out', 'gone', 'elsewhere', 'error', 'ready', 'joined'.
  const [state, setState] = useState('loading')
  const [invitation, setInvitation] = useState(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex'
    document.head.append(robots)
    document.title = 'Rejoindre un BDE · Tafac'
    return () => robots.remove()
  }, [])

  useEffect(() => {
    let current = true
    readInvitation(token).then((result) => {
      if (!current) return
      // No bureaux des étudiants on this server: no invitation either.
      if (leaveIfClosed(result)) return
      if (result.ok) {
        setInvitation(result.data)
        setState('ready')
      } else if (result.status === 401) setState('signed-out')
      else if (result.status === 404) setState('gone')
      else if (result.data?.error === 'other_university') setState('elsewhere')
      else {
        setProblem(errorText(result))
        setState('error')
      }
    })
    return () => {
      current = false
    }
  }, [token])

  async function join() {
    setBusy(true)
    setProblem('')
    const result = await acceptInvitation(token)
    setBusy(false)
    if (!result.ok) {
      if (result.status === 404) setState('gone')
      else setProblem(errorText(result))
      return
    }
    setInvitation((known) => ({ ...known, current: result.data.role }))
    setState('joined')
  }

  const association = invitation?.association
  const role = roleOf(invitation?.current ?? invitation?.role)
  const next = invitation && inPanel(invitation.current ?? invitation.role)
    ? { href: association ? adminPathOf(association.id) : ADMIN_PATH, label: 'Ouvrir l’administration' }
    : { href: '/', label: 'Aller sur Tafac' }

  return (
    <main className="admin-page flex min-h-dvh items-center justify-center bg-bg px-6 py-10 text-text max-md:px-3">
      <div className="flex w-full max-w-[420px] flex-col gap-4">
        {state === 'loading' ? <p className="m-0 text-center font-body text-[14px] text-text-muted">Chargement…</p> : null}
        {state === 'signed-out' ? (
          <Note
            icon="ph:sign-in"
            action={(
              <a
                href="/"
                className={`${BUTTON} text-[14px]`}
                onClick={() => rememberJoinLink(window.location.pathname.replace(/\/+$/, ''))}
              >
                Se connecter
              </a>
            )}
          >
            {r('Connecte-toi à Tafac pour rejoindre l’équipe de ce BDE', 'Connectez-vous à Tafac pour rejoindre l’équipe de ce BDE')}
          </Note>
        ) : null}
        {state === 'gone' ? (
          <Note icon="ph:link-break" action={<a href="/" className={`${BUTTON} text-[14px]`}>Aller sur Tafac</a>}>
            Ce lien a expiré ou a déjà servi
          </Note>
        ) : null}
        {state === 'elsewhere' ? (
          <Note icon="ph:buildings" action={<a href="/" className={`${BUTTON} text-[14px]`}>Aller sur Tafac</a>}>
            Ce lien est pour le BDE d’une autre université
          </Note>
        ) : null}
        {state === 'error' ? <section className={CARD}><Problem text={problem} /></section> : null}

        {(state === 'ready' || state === 'joined') && association ? (
          <section className={`${CARD} items-center gap-5 text-center`}>
            <Logo association={association} size={72} />
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="m-0 font-display text-[24px] font-bold leading-tight">{association.name}</h1>
              <span className="font-body text-[14px] text-text-muted">{placeLabel(association)}</span>
            </div>
            <span className="glass-solid inline-flex h-9 items-center gap-2 rounded-full border pl-2 pr-3.5 font-body text-[14px] font-medium">
              <RoleIcon role={role.id} size={22} />
              {role.label}
            </span>
            {state === 'joined' ? (
              <p className="m-0 flex items-center gap-1.5 font-body text-[15px] font-medium">
                <Icon icon="ph:check-circle" className="admin-accent size-5" aria-hidden="true" />
                {r('Tu fais partie de l’équipe', 'Vous faites partie de l’équipe')}
              </p>
            ) : invitation.current ? (
              <p className="m-0 font-body text-[15px] text-text-muted">{r('Tu fais déjà partie de l’équipe', 'Vous faites déjà partie de l’équipe')}</p>
            ) : null}
            {state === 'ready' && !invitation.current ? (
              <button type="button" className={`${BUTTON} h-11 w-full text-[15px]`} disabled={busy} onClick={join}>
                {busy ? <Icon icon="ph:circle-notch" className="size-4 animate-spin" aria-hidden="true" /> : null}
                Rejoindre l’équipe
              </button>
            ) : (
              <a href={next.href} className={`${BUTTON} h-11 w-full text-[15px]`}>{next.label}</a>
            )}
            <Problem text={problem} />
          </section>
        ) : null}
      </div>
    </main>
  )
}
