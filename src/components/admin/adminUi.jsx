import { Icon } from '@iconify/react'
import { bdeLogoUrl } from '../../bdeApi'
import { ROLE_ICONS } from './roleIcons'

// What the admin panel's pages share (AdminPanel.jsx, BdePageEditor.jsx): the
// controls' classes, a section, a refusal, a BDE's logo. Its touch of blue
// (the dots, the accent: overrides/admin/theme.css) is the home page's
// « Administration » button's.

// Buttons and fields take their parent's font (index.css): the sizes are
// set on what holds them.
export const FIELD = 'field h-9 min-w-0 rounded-[10px] px-3 font-body text-text'
export const BUTTON = 'material admin-dotted inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 font-body font-semibold text-text no-underline disabled:cursor-default disabled:opacity-50'
// A round one, for an icon alone.
export const ROUND_BUTTON = 'material admin-dotted admin-dotted-round inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-text disabled:cursor-default disabled:opacity-50'
const QUIET = 'inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-full px-3 font-body font-normal no-underline hover:bg-bg-muted disabled:cursor-default disabled:opacity-50'
export const QUIET_BUTTON = `${QUIET} text-text-muted`
export const DANGER_BUTTON = `${QUIET} text-error`
export const CARD = 'widget-card widget-card-visible flex flex-col gap-4 border border-white bg-widget-bg p-5 shadow-md card-corners max-md:p-4'

export function Section({ title, icon, children, action = null }) {
  return (
    <section className={CARD}>
      <header className="flex min-w-0 items-center gap-2">
        <Icon icon={icon} className="admin-accent size-5 shrink-0" aria-hidden="true" />
        <h2 className="m-0 min-w-0 flex-1 truncate font-body text-[17px] font-semibold text-text">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}

export function Problem({ text }) {
  if (!text) return null
  return <p role="alert" className="m-0 font-body text-[13px] text-error">{text}</p>
}

export function Hint({ children }) {
  return <p className="m-0 font-body text-[13px] text-text-muted">{children}</p>
}

// A BDE role's own picture (roleIcons.js), shown at `size`; an admin's,
// Tafac's shield.

export function RoleIcon({ role, size = 20 }) {
  const src = ROLE_ICONS[role]
  if (!src) return <Icon icon="ph:shield-check" className="admin-accent shrink-0" style={{ width: size, height: size }} aria-hidden="true" />
  return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} draggable={false} />
}

export function Logo({ association, size = 40 }) {
  const url = bdeLogoUrl(association)
  const radius = Math.round(size / 4)
  return url ? (
    <img src={url} alt="" width={size} height={size} className="shrink-0 bg-bg-muted object-contain" style={{ width: size, height: size, borderRadius: radius }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center bg-bg-muted text-text-muted" style={{ width: size, height: size, borderRadius: radius }} aria-hidden="true">
      <Icon icon="ph:confetti" style={{ width: size / 2, height: size / 2 }} />
    </span>
  )
}
