import { Icon } from '@iconify/react'
import { useState } from 'react'
import { feedUrl, publishCalendarFeed, readCalendarFeed, removeCalendarFeed } from '../calendarFeed'
import { r } from '../register.js'
import { PRESSABLE_ROW_CLASSES as BUTTON } from '../settingsStyles'
import { RowText } from './SettingsGroup'

// Réglages › Agenda: the subscription's address, made and copied, or stopped.
function CalendarFeedRows({ selection, user }) {
  const [feed, setFeed] = useState(() => readCalendarFeed(user))
  const [state, setState] = useState('idle')

  async function copy() {
    setState('busy')
    try {
      const current = feed ?? await publishCalendarFeed({ selection, user })
      setFeed(current)
      try {
        await navigator.clipboard.writeText(feedUrl(current.token))
        setState('copied')
      } catch {
        // The clipboard refused (Safari, after the wait): a second press copies.
        setState('ready')
      }
    } catch {
      setState('error')
    }
  }

  async function stop() {
    setState('busy')
    try {
      await removeCalendarFeed(user)
      setFeed(null)
      setState('idle')
    } catch {
      setState('error')
    }
  }

  const description = {
    idle: r('Adresse à ajouter dans ton agenda, mise à jour quand tu ouvres Tafac', 'Adresse à ajouter dans votre agenda, mise à jour quand vous ouvrez Tafac'),
    busy: 'Préparation…',
    copied: 'Adresse copiée',
    ready: r('Adresse prête : appuie encore pour la copier', 'Adresse prête : appuyez encore pour la copier'),
    error: 'Indisponible pour le moment',
  }[state]

  return (
    <>
      <button type="button" className={BUTTON} onClick={() => void copy()} disabled={state === 'busy'}>
        <RowText icon="ph:calendar-check" label={feed ? 'Copier l’adresse d’abonnement' : 'S’abonner au planning'} description={description} />
        <Icon icon="ph:copy" className="h-4 w-4 shrink-0 text-text-60" aria-hidden="true" />
      </button>
      {feed ? (
        <button type="button" className={BUTTON} onClick={() => void stop()} disabled={state === 'busy'}>
          <RowText icon="ph:calendar-x" label="Arrêter l’abonnement" description="L’adresse cesse de fonctionner" />
        </button>
      ) : null}
    </>
  )
}

export default CalendarFeedRows
