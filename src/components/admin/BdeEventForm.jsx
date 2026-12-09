import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@iconify/react'
import { MAX_EVENT_DESCRIPTION, MAX_EVENT_PLACE, MAX_EVENT_TITLE, eventFormOf, eventRequestOf, moveEventStart, newEventForm } from '../../bdeEvents'
import { useSheetDrag } from '../../useSheetDrag'
import CloseButton from '../CloseButton'
import ConfirmDialog from '../ConfirmDialog'
import Switch from '../Switch'
import { BUTTON, DANGER_BUTTON, FIELD, Problem, QUIET_BUTTON } from './adminUi'

// A BDE's event as its admins and managers write it: its form (EventForm)
// and the sheet a new one is written in (EditorSheet), in the editor
// (BdePageEditor) and from the planning (PlanningEventCreator: a right
// click on the grid). An event already there opens in its own panel, with
// its numbers beside the same form (BdeEventDetail). Loaded with the
// panel, or when the planning first asks for it: never with the app.

// A sheet of the editor's, as the app's others (a dialog in the middle
// from 600px): « Réglages » on a phone (what the panel holds beside the
// page), a new event's form.
export function EditorSheet({ title, onClose, children }) {
  const dialogRef = useRef(null)
  const dismiss = useSheetDrag(dialogRef, onClose)
  useEffect(() => {
    // Its first field when it says so (an event's title), else itself.
    const first = dialogRef.current?.querySelector('[data-autofocus]')
    ;(first ?? dialogRef.current)?.focus({ preventScroll: true })
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) dismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dismiss])

  return createPortal(
    <div className="bde-editor gd-root fixed inset-0 z-50 flex items-center justify-center p-5 max-sm:items-end max-sm:p-0" role="presentation">
      <div className="weather-modal-backdrop absolute inset-0 bg-backdrop animate-modal-backdrop-in" onClick={dismiss} aria-hidden="true" />
      <section
        ref={dialogRef}
        className="glass-solid glass--quiet modal-surface gd-dialog relative isolate flex max-h-[min(720px,calc(var(--app-h)-40px))] w-[min(440px,100%)] flex-col modal-corners [--modal-inset:20px] [--modal-inner-radius:20px] border text-text outline-none max-sm:max-h-[calc(var(--app-h)-16px)] max-sm:rounded-b-none max-sm:border-b-0"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bde-editor-sheet-title"
        tabIndex={-1}
      >
        <div className="gd-clip relative flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
            <span className="gd-grabber relative mx-auto hidden h-[4px] w-9 rounded-full bg-text-30 max-sm:block max-sm:translate-y-2" aria-hidden="true" />
            <header className="flex items-center gap-3 px-5 pt-4 pb-1 max-sm:pt-[18px]">
              <h2 id="bde-editor-sheet-title" className="m-0 min-w-0 flex-1 font-body text-[17px] font-semibold leading-tight text-text">{title}</h2>
              <CloseButton onClick={dismiss} />
            </header>
            <div className="flex flex-col gap-5 px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))]">{children}</div>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  )
}

// A field of the event's form, its name over it.
function FormField({ label, children, className = '' }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className="font-body text-[13px] font-medium leading-none text-text-muted">{label}</span>
      {children}
    </label>
  )
}

// An event's form (« Événements à venir »): its title, a whole day or
// hours, its start and its end (the end follows a moved start, the event
// lasting as long), whether it is for the whole establishment, its place
// and its description. Checked here as the server will (src/bdeEvents.js):
// what's wrong is said over the buttons.
// `event`: the one changed (read with bdeEvents), null for a new one;
// `initial`: a new one's form to start from (eventFormAt's, at the day
// and hour pressed in the planning). `onSave(body)` and `onRemove()`:
// promises, true once done; a refusal is said by the editor's note at the
// window's foot, or here (`refusal`, in words) where there's none (the
// planning).
// `scope`: where the BDE is (« IUT de Lannion »), said beside « Pour tout
// l'établissement »; none for a BDE of the whole university.
// `hideRemove`: « Supprimer » left to its holder (the event's panel, in its bar).
export function EventForm({ event, initial = null, scope = null, hideRemove = false, onSave, onRemove, onCancel, refusal = '' }) {
  const [form, setForm] = useState(() => (event ? eventFormOf(event) : initial ?? newEventForm(Date.now())))
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  // The time the form opened: what « over already » is measured against.
  const [now] = useState(() => Date.now())
  const checked = eventRequestOf(form, now)
  // An empty title waits for one, quietly; the rest is said.
  const problem = checked.problem && form.title.trim() ? checked.problem : ''
  const set = (changes) => setForm((current) => ({ ...current, ...changes }))
  const moveStart = (changes) => setForm((current) => moveEventStart(current, changes))
  const closeQuestion = useCallback(() => setAsking(false), [])

  async function submit(submitted) {
    submitted.preventDefault()
    if (!checked.body || busy) return
    setBusy(true)
    // Kept or not, it can be changed again (an event's panel stays open).
    await onSave(checked.body)
    setBusy(false)
  }

  return (
    <form className="flex min-w-0 flex-col gap-4 text-[15px]" onSubmit={submit}>
      <FormField label="Titre">
        <input
          className={`${FIELD} h-10`}
          value={form.title}
          maxLength={MAX_EVENT_TITLE}
          placeholder="Soirée d’intégration"
          aria-required="true"
          // A new one starts with its title; one opened to change isn't
          // typed in at once (a phone's keyboard would cover it).
          data-autofocus={event ? undefined : ''}
          disabled={busy}
          onChange={(change) => set({ title: change.target.value })}
        />
      </FormField>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="font-body text-[14px] font-medium text-text" aria-hidden="true">Toute la journée</span>
        <Switch checked={form.allDay} onChange={(allDay) => set({ allDay })} label="Toute la journée" disabled={busy} />
      </div>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-3">
        <FormField label={form.allDay ? 'Premier jour' : 'Début'}>
          <input type="date" className={`${FIELD} h-10`} value={form.startDay} required disabled={busy} onChange={(change) => moveStart({ startDay: change.target.value })} />
        </FormField>
        {form.allDay ? <span /> : (
          <input type="time" className={`${FIELD} h-10 w-[128px]`} value={form.startTime} aria-label="Heure de début" required disabled={busy} onChange={(change) => moveStart({ startTime: change.target.value })} />
        )}
        <FormField label={form.allDay ? 'Dernier jour' : 'Fin'}>
          <input type="date" className={`${FIELD} h-10`} value={form.endDay} min={form.startDay} required disabled={busy} onChange={(change) => set({ endDay: change.target.value })} />
        </FormField>
        {form.allDay ? <span /> : (
          <input type="time" className={`${FIELD} h-10 w-[128px]`} value={form.endTime} aria-label="Heure de fin" required disabled={busy} onChange={(change) => set({ endTime: change.target.value })} />
        )}
      </div>
      {/* For every student of the BDE's establishment, not only its own
          (their formations then said in its numbers). */}
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="grid min-w-0 gap-0.5" aria-hidden="true">
          <span className="font-body text-[14px] font-medium text-text">{scope ? 'Pour tout l’établissement' : 'Pour toute l’université'}</span>
          {scope ? <span className="truncate font-body text-[12.5px] text-text-muted">{scope}, toutes formations</span> : null}
        </span>
        <Switch checked={Boolean(form.wide)} onChange={(wide) => set({ wide })} label={scope ? `Pour tout l’établissement, ${scope}` : 'Pour toute l’université'} disabled={busy} />
      </div>
      <FormField label="Lieu">
        <input className={`${FIELD} h-10`} value={form.place} maxLength={MAX_EVENT_PLACE} placeholder="Facultatif" disabled={busy} onChange={(change) => set({ place: change.target.value })} />
      </FormField>
      <FormField label="Description">
        <span className="relative flex min-w-0">
          <textarea
            className={`${FIELD} bde-event-description h-auto min-h-[104px] w-full resize-y py-2.5 leading-[1.4]`}
            value={form.description}
            maxLength={MAX_EVENT_DESCRIPTION}
            rows={4}
            placeholder="Facultatif"
            disabled={busy}
            onChange={(change) => set({ description: change.target.value })}
          />
          <span className="pointer-events-none absolute right-2.5 bottom-2 font-body text-[12px] font-medium tabular-nums text-text-muted" aria-hidden="true">
            {form.description.length}/{MAX_EVENT_DESCRIPTION}
          </span>
        </span>
      </FormField>
      <Problem text={problem || refusal} />
      <div className="flex min-w-0 flex-wrap items-center gap-2 pt-1">
        {event && !hideRemove ? (
          <button type="button" className={`${DANGER_BUTTON} -ml-3 text-[14px]`} disabled={busy} onClick={() => setAsking(true)}>
            <Icon icon="ph:trash" className="size-4" aria-hidden="true" />
            Supprimer
          </button>
        ) : null}
        <span className="flex-1" />
        <button type="button" className={`${QUIET_BUTTON} text-[14px]`} disabled={busy} onClick={onCancel}>Annuler</button>
        <button type="submit" className={`${BUTTON} text-[14px]`} disabled={busy || !checked.body}>
          {busy ? <Icon icon="ph:circle-notch" className="size-4 animate-spin" aria-hidden="true" /> : null}
          {event ? 'Enregistrer' : 'Ajouter'}
        </button>
      </div>
      <ConfirmDialog
        open={asking}
        title={`Supprimer « ${event?.title ?? ''} » ?`}
        confirmLabel="Supprimer"
        destructive
        onCancel={closeQuestion}
        onConfirm={async () => {
          setAsking(false)
          setBusy(true)
          if (!(await onRemove())) setBusy(false)
        }}
      >
        Il disparaît de la page et du planning des étudiants
      </ConfirmDialog>
    </form>
  )
}
