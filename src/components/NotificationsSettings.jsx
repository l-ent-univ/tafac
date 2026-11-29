import { useEffect, useState } from 'react'
import SettingsGroup, { RowText } from './SettingsGroup'
import Switch from './Switch'
import { ROW_CLASSES } from '../settingsStyles'
import { askIosNotifications, describeIosNotifications } from '../iosNotifications'

// Réglages › Notifications, in the iOS app only (src/iosNotifications.js):
// « Nouvelles notes » and « Nouveaux mails », each where the university has
// it (`grades`, `mail`). The app keeps the choices and says whether it can
// check in the background: not for an account that signs in with a code,
// nor for the demo account. Read again as the app comes back to the
// foreground: the system's settings may have changed meanwhile.
function NotificationRow({ icon, label, description, checked, disabled, onChange }) {
  return (
    <label className={`${ROW_CLASSES} ${disabled ? '' : 'cursor-pointer'}`}>
      <RowText icon={icon} label={label} description={description} />
      <Switch checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  )
}

export default function NotificationsSettings({ grades = false, mail = false, demo = false }) {
  const [state, setState] = useState(null)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    if (demo) return undefined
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
  }, [demo])

  const { disabled, note } = describeIosNotifications(state, { demo })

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

  return (
    <SettingsGroup footer={note}>
      {grades ? (
        <NotificationRow
          icon="ph:chart-pie-slice"
          label="Nouvelles notes"
          description="La matière, jamais la note"
          checked={Boolean(state?.grades) && !disabled}
          disabled={disabled}
          onChange={(on) => void choose({ grades: on })}
        />
      ) : null}
      {mail ? (
        <NotificationRow
          icon="ph:envelope-simple"
          label="Nouveaux mails"
          description="L’expéditeur et l’objet"
          checked={Boolean(state?.mail) && !disabled}
          disabled={disabled}
          onChange={(on) => void choose({ mail: on })}
        />
      ) : null}
    </SettingsGroup>
  )
}
