import { useEffect, useRef, useState } from 'react'

// A text of a BDE's page typed where it sits (BdePageEditor: its name, its
// bio): the same letters at the same place as its students see them (the
// font, the size and the colour are those of what holds it), in a dashed
// frame that says it can be changed (.bde-editable, overrides/admin/
// editor.css). The box is the text's own: a hidden copy of it gives the
// box its size, the field lies over it, and the frame is drawn round it
// without taking any room.
//
// Typing changes nothing yet. Leaving the text saves it (`onSave(text)`,
// a promise: the text typed shows until it settles, then what the server
// kept); so do « Enregistrer » and, for one line, Enter (a `multiline` text
// takes Enter as a new line; ⌘ or Ctrl with it saves). Escape and
// « Annuler » give the text back as it was. The two buttons hang under the
// frame while it is typed in (what follows makes room for them), with the
// count of letters out of `maxLength` when `showCount`. `required`: an
// empty text isn't saved.
export default function InPlaceText({ value, onSave, label, placeholder = '', maxLength, multiline = false, required = false, showCount = false }) {
  const [draft, setDraft] = useState(value)
  const [typing, setTyping] = useState(false)
  const [saving, setSaving] = useState(false)
  const fieldRef = useRef(null)
  const dropped = useRef(false)

  // What the server kept (a save, another person's change), unless typed
  // over or on its way.
  useEffect(() => {
    if (!typing && !saving) setDraft(value)
  }, [value, typing, saving])

  const text = draft.trim()
  const worthSaving = text !== value && (text !== '' || !required)

  function leave() {
    setTyping(false)
    const keep = worthSaving && !dropped.current
    dropped.current = false
    if (!keep) {
      setDraft(value)
      return
    }
    setDraft(text)
    setSaving(true)
    void Promise.resolve(onSave(text)).finally(() => setSaving(false))
  }

  function drop() {
    dropped.current = true
    fieldRef.current?.blur()
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      drop()
    } else if (event.key === 'Enter' && (!multiline || event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      fieldRef.current?.blur()
    }
  }

  // A press on the buttons doesn't take the focus from the text (leaving
  // it would save before « Annuler » is heard).
  const keepFocus = (event) => event.preventDefault()

  return (
    <>
    <span className="bde-editable" data-typing={typing || undefined}>
      {/* A last letter of no width: an empty last line keeps its height. */}
      <span className="bde-editable-copy" aria-hidden="true">{draft || placeholder}{'​'}</span>
      <textarea
        ref={fieldRef}
        className="bde-editable-field"
        rows={1}
        value={draft}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-label={label}
        spellCheck={multiline}
        autoComplete="off"
        enterKeyHint={multiline ? 'enter' : 'done'}
        onChange={(event) => setDraft(multiline ? event.target.value : event.target.value.replace(/\s*\n\s*/g, ' '))}
        onFocus={() => setTyping(true)}
        onBlur={leave}
        onKeyDown={onKeyDown}
      />
      {typing ? (
        <span className="bde-editable-bar glass-solid" onPointerDown={keepFocus} onMouseDown={keepFocus}>
          {showCount && maxLength ? <span className="px-1.5 font-body text-[12px] font-medium tabular-nums text-text-muted">{draft.length}/{maxLength}</span> : null}
          <button type="button" tabIndex={-1} className="bde-editable-action text-text-muted" onClick={drop}>
            <span className="font-body text-[13px] font-medium leading-none">Annuler</span>
          </button>
          <button type="button" tabIndex={-1} className="bde-editable-action bde-editable-action--save" disabled={!worthSaving} onClick={() => fieldRef.current?.blur()}>
            <span className="font-body text-[13px] font-semibold leading-none">Enregistrer</span>
          </button>
        </span>
      ) : null}
    </span>
    <span className="bde-editable-room" data-open={typing || undefined} aria-hidden="true" />
    </>
  )
}
