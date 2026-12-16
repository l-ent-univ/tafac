import { useEffect } from 'react'
import { upcomingDays } from '../offlinePlanning'

const dayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const hourFormat = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
const savedFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

// The server can't be reached: the planning kept on the device
// (offlinePlanning), read-only. The session is checked again when the
// network comes back, or on « Réessayer ».
function OfflinePlanning({ planning, onRetry }) {
  useEffect(() => {
    window.addEventListener('online', onRetry)
    return () => window.removeEventListener('online', onRetry)
  }, [onRetry])

  const days = upcomingDays(planning.events)
  return (
    <main className="mx-auto flex min-h-dvh max-w-[640px] flex-col gap-4 px-4 py-8 text-text">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="m-0 font-display text-[24px] font-bold">Planning hors ligne</h1>
          <p className="m-0 text-[13px] text-text-60">Enregistré le {savedFormat.format(planning.savedAt)}</p>
        </div>
        <button type="button" onClick={() => void onRetry()} className="min-h-11 cursor-pointer rounded-full border border-current bg-transparent px-4 text-[14px] text-text">
          Réessayer
        </button>
      </header>
      {days.length === 0 ? <p>Aucun cours à venir dans le planning enregistré.</p> : null}
      {days.map(({ day, events }) => (
        <section key={day} aria-label={dayFormat.format(Date.parse(day))}>
          <h2 className="mb-1 text-[15px] font-semibold first-letter:uppercase">{dayFormat.format(Date.parse(day))}</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {events.map((event) => (
              <li key={event.id} className="rounded-xl bg-[var(--color-bg-subtle)] px-3 py-2">
                <p className="m-0 text-[13px] text-text-60">{hourFormat.format(event.start)} – {hourFormat.format(event.end)}</p>
                <p className="m-0 font-semibold">{event.title}</p>
                <p className="m-0 text-[13px] text-text-60">{[event.location, event.teacher].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  )
}

export default OfflinePlanning
