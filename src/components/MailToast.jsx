import { useState, useSyncExternalStore } from 'react'
import { TOAST_MS, expireMailToast, getMailToast, subscribeMailToast } from '../mailToastStore'

// The notice after an action, fixed at the screen's foot over the list's
// column (between the sidebar and, when open, the reader's panel; above the
// tab bar on a phone, and the reader's toolbar when a mail is open), with
// its « Annuler » when the action can be undone: a stroke goes round that
// button as the time to undo runs out (paused under the pointer), and the
// notice closes once it has (expireMailToast). It rises in and sinks out
// (.mail-toast-in, .mail-toast-out): the last one is kept while it leaves.
// `duration`: its own time to undo (TOAST_MS by default); `steady`: the
// ring doesn't pause under the pointer (a send's: its timer runs on, its
// end isn't the notice's to decide).
export default function MailToast({ readerOpen, onOpenMail }) {
  const toast = useSyncExternalStore(subscribeMailToast, getMailToast, getMailToast)
  const [shown, setShown] = useState(toast)
  if (toast && toast !== shown) setShown(toast)
  const leaving = !toast && Boolean(shown)

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4 bottom-6 4xl:left-[calc(var(--sidebar-width,280px)+12px)] ${readerOpen ? '4xl:right-[calc(var(--mail-reader-width)+24px)] max-4xl:bottom-[calc(env(safe-area-inset-bottom)+148px)]' : 'max-4xl:bottom-[calc(env(safe-area-inset-bottom)+96px)]'}`}
      role="status"
    >
      {shown ? (
        <div
          key={shown.key}
          className={`mail-toast ${shown.steady ? 'mail-toast--steady' : ''} ${leaving ? 'mail-toast-out' : 'mail-toast-in'} pointer-events-auto select-none flex max-w-full items-center gap-3 rounded-full bg-black py-1.5 text-white shadow-[0_12px_32px_rgba(0,0,0,0.18)] dark:bg-white dark:text-black ${shown.onUndo ? 'pl-4 pr-1.5' : 'px-4 min-h-[39px]'}`}
          inert={leaving || undefined}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && leaving) setShown(null)
          }}
        >
          <span className="text-[13px] font-medium leading-tight whitespace-nowrap">{shown.text}</span>
          {shown.onUndo ? (
            <button
              type="button"
              className="relative inline-flex h-7 shrink-0 items-center rounded-full border-0 bg-white/15 px-3 text-inherit cursor-pointer transition-[background-color] duration-120 hover:bg-white/25 dark:bg-black/10 dark:hover:bg-black/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white dark:focus-visible:outline-black"
              onClick={() => {
                shown.onUndo()
                if (shown.opensMail) onOpenMail()
              }}
            >
              <span className="text-[13px] font-semibold leading-none">Annuler</span>
              <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
                <rect
                  className="mail-toast-ring fill-none stroke-white dark:stroke-black"
                  pathLength="1"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  style={{ '--toast-duration': `${shown.duration ?? TOAST_MS}ms` }}
                  onAnimationEnd={(event) => {
                    event.stopPropagation()
                    expireMailToast(shown.key)
                  }}
                />
              </svg>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
