import { useEffect, useState } from 'react'
import { Icon } from '@iconify/react'
import SettingsGroup, { RowText } from './SettingsGroup'
import Switch from './Switch'
import { PRESSABLE_ROW_CLASSES, ROW_CLASSES } from '../settingsStyles'
import { askIosNotifications, describeIosNotifications, isSimulatedNotifications, offersIosSettings, openIosSettings } from '../iosNotifications'
import { shownNotificationKinds } from '../iosNotificationKinds'
import appIcon from '../assets/ios-app-icon.webp'
import lakeWallpaper from '../assets/wallpapers/tafac/lake.webp'

// Réglages › Notifications, in the iOS app (src/iosNotifications.js; in
// development, outside it, a simulation): « Nouvelles notes », « Absences
// et retards », « Planning », « Travaux Moodle », « Nouveaux mails »,
// each where the university has it (its prop), and « Événements du BDE »
// for a student with a BDE once the app says it has them.
// The app keeps the choices and says whether it can check in the
// background: not for an account that signs in with a code, nor for the
// demo account. Read again as the app comes back to the foreground: the
// system's settings may have changed meanwhile.
//
// On top, the lock screen (Tafac's lake wallpaper) with what each one says,
// as the app words it (src-tauri/src/notifications.rs): the subject and the
// evaluation, never the grade; the subject and when; the class and what
// changed; the course, the work and when it's due; the sender and the
// subject. A notification switched off fades back, so the rows need no
// description.

const WHEN = ['maintenant', 'il y a 12 min', 'il y a 1 h', 'il y a 3 h', 'hier']

const DATE_FORMAT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const TIME_FORMAT = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' })

// One notification as the system shows it: also the first launch's
// (IosOnboarding), which shows a single one.
export function NotificationBanner({ title, body, picture, on, when }) {
  return (
    <div className="notification-banner flex items-center gap-[10px] rounded-[20px] py-[10px] pl-[10px] pr-[14px]" data-on={on ? '' : undefined}>
      <span className="relative size-[40px] shrink-0">
        <img src={picture} alt="" className="size-full object-contain" />
        <img src={appIcon} alt="" className="notification-banner__app absolute -bottom-[2px] -right-[3px] size-[17px] rounded-[5px]" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-semibold leading-[1.25]">{title}</span>
          <span className="notification-banner__when shrink-0 text-[13px] leading-none">{when}</span>
        </div>
        <p className="m-0 truncate text-[15px] leading-[1.3]">{body}</p>
      </div>
    </div>
  )
}

// More than three: the clock a little smaller, so the banners stay in view.
function LockScreenPreview({ kinds }) {
  const now = new Date()
  const many = kinds.length > 3
  return (
    <div className={`notifications-stage modal-inner-corners relative overflow-hidden px-3 pb-3 ${many ? 'pt-4' : 'pt-5'}`} aria-hidden="true">
      <div className="notifications-stage__wallpaper absolute inset-0 bg-cover bg-[center_40%]" style={{ backgroundImage: `url("${lakeWallpaper}")` }} />
      <div className={`relative flex flex-col items-center text-[var(--on-photo)] ${many ? 'pb-3' : 'pb-5'}`}>
        <span className="notifications-stage__date text-[15px] font-semibold first-letter:uppercase">{DATE_FORMAT.format(now)}</span>
        <span className={`notifications-stage__time font-display font-bold leading-[0.95] tabular-nums tracking-[-0.02em] ${many ? 'text-[52px]' : 'text-[64px]'}`}>{TIME_FORMAT.format(now)}</span>
      </div>
      <div className="relative flex flex-col gap-[6px]">
        {kinds.map((kind, index) => (
          <NotificationBanner key={kind.id} title={kind.title} body={kind.body} picture={kind.picture} on={kind.on} when={WHEN[index]} />
        ))}
      </div>
    </div>
  )
}

function NotificationRow({ icon, label, checked, disabled, onChange }) {
  return (
    <label className={`${ROW_CLASSES} ${disabled ? '' : 'cursor-pointer'}`}>
      <RowText icon={icon} label={label} />
      <Switch checked={checked} disabled={disabled} label={label} onChange={onChange} />
    </label>
  )
}

// The app's page in the iPhone's Réglages (src/iosNotifications.js).
export function OpenSettingsRow() {
  return (
    <button type="button" className={PRESSABLE_ROW_CLASSES} onClick={openIosSettings}>
      <RowText icon="ph:gear-six" label="Ouvrir les Réglages" />
      <Icon icon="ph:arrow-up-right" className="h-4 w-4 shrink-0 text-text-50" aria-hidden="true" />
    </button>
  )
}

export default function NotificationsSettings({ demo = false, ...has }) {
  const [state, setState] = useState(null)
  const [asking, setAsking] = useState(false)
  // The simulation has no demo account: it's for trying the switches.
  const isDemo = demo && !isSimulatedNotifications()

  useEffect(() => {
    if (isDemo) return undefined
    let alive = true
    const read = () => {
      void askIosNotifications().then((answer) => {
        if (alive && answer) setState(answer)
      })
    }
    read()
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') read()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isDemo])

  const { disabled, note } = describeIosNotifications(state, { demo: isDemo })
  const offersSettings = offersIosSettings(state, { demo: isDemo })

  const choose = async (choice) => {
    if (asking) return
    setAsking(true)
    // Shown at once; the app's answer says what stands (off without the
    // system's permission).
    setState((current) => (current ? { ...current, ...choice } : current))
    const answer = await askIosNotifications(choice)
    if (answer) setState(answer)
    setAsking(false)
  }

  const kinds = shownNotificationKinds(has, state).map((kind) => ({ ...kind, on: Boolean(state?.[kind.id]) && !disabled }))

  return (
    <>
      <LockScreenPreview kinds={kinds} />
      <SettingsGroup footer={note}>
        {kinds.map((kind) => (
          <NotificationRow
            key={kind.id}
            icon={kind.icon}
            label={kind.label}
            checked={kind.on}
            disabled={disabled}
            onChange={(on) => void choose({ [kind.id]: on })}
          />
        ))}
        {/* Refused in the iPhone's Réglages: the app's page there. */}
        {offersSettings ? <OpenSettingsRow /> : null}
      </SettingsGroup>
    </>
  )
}
