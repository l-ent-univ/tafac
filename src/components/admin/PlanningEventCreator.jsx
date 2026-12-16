import { useState } from 'react'
import { createEvent, errorText, establishmentLabel } from '../../bdeApi'
import { refreshStudentBde } from '../../useStudentBde'
import { EditorSheet, EventForm } from './BdeEventForm'

// A BDE's event added from the planning (PlanningPage: a right click on its
// grid, for an admin of the panel or the BDE's manager): the editor's form
// (BdeEventForm), starting at the day and the hour clicked (`initial`).
// Kept, the student's BDE is asked again (src/useStudentBde.js), so the
// event shows in the planning, on « Accueil » and on « Vie étudiante ».
// Loaded only when asked (React.lazy): the panel's code stays out of the
// app.
export default function PlanningEventCreator({ association, initial, onClose }) {
  const [refusal, setRefusal] = useState('')
  const save = async (body) => {
    setRefusal('')
    const result = await createEvent(association.id, body)
    if (!result.ok) {
      setRefusal(errorText(result))
      return false
    }
    refreshStudentBde()
    onClose()
    return true
  }
  return (
    <EditorSheet title={`Nouvel événement · ${association.name}`} onClose={onClose}>
      <EventForm initial={initial} scope={association.establishment ? establishmentLabel(association.establishment) : null} onSave={save} onRemove={async () => false} onCancel={onClose} refusal={refusal} />
    </EditorSheet>
  )
}
