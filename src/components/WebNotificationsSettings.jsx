import { useState } from 'react'
import { r } from '../register.js'
import { readWebNotifications, setWebNotifications } from '../webNotifications'
import SettingsGroup, { SwitchRow } from './SettingsGroup'

// Réglages › Notifications, on the website (the iOS app has its own,
// NotificationsSettings).
function WebNotificationsSettings({ user }) {
  const [enabled, setEnabled] = useState(() => Boolean(readWebNotifications(user)?.enabled) && Notification.permission === 'granted')
  const denied = Notification.permission === 'denied'
  return (
    <SettingsGroup title="Notifications" footer={r('Seulement tant que Tafac est ouvert dans ton navigateur, même en arrière-plan.', 'Seulement tant que Tafac est ouvert dans votre navigateur, même en arrière-plan.')}>
      <SwitchRow
        icon="ph:bell"
        label="Notes et planning"
        description={denied ? 'Refusées par le navigateur : à autoriser dans ses réglages' : 'Nouvelle note, cours déplacé, annulé ou changé de salle'}
        checked={enabled}
        onChange={(checked) => void setWebNotifications(user, checked).then(setEnabled)}
      />
    </SettingsGroup>
  )
}

export default WebNotificationsSettings
