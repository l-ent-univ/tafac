import { useState } from 'react'

// An average hidden on screen (Réglages › Notes › « Masquer ma moyenne »):
// dots in its place, a tap shows it, another hides it again. Shown as is
// when not hidden. Reveals for this card only, until it leaves the screen.
function MaskedAverage({ value, hidden, className = '' }) {
  const [revealed, setRevealed] = useState(false)
  if (!hidden) return <span className={className}>{value}</span>

  return (
    <button
      type="button"
      className={`masked-average pointer-events-auto cursor-pointer select-none ${revealed ? 'is-revealed' : ''} ${className}`}
      aria-label={revealed ? undefined : 'Moyenne masquée, afficher'}
      aria-pressed={revealed}
      onClick={(event) => {
        event.stopPropagation()
        setRevealed((shown) => !shown)
      }}
    >
      {revealed ? value : <span aria-hidden="true">••.••</span>}
    </button>
  )
}

export default MaskedAverage
