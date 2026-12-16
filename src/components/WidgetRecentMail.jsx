import { useCallback, useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import { Skeleton } from 'skullet/react'
import { useWidgetLoadReport } from '../analytics'
import { publishBriefingSource } from '../briefingSources'
import { getRecentMail } from '../entApi'
import { useSkeletonsForced, SAMPLE_MESSAGES } from '../skeletonSamples'
import useFitListItems from '../useFitListItems'
import { usePageReturn, usePageShown } from '../pageVisit'
import { usePullRefresh } from '../usePullRefresh'
import { addressMenuItems } from '../contextMenuItems'
import { copyToClipboard, useContextMenu } from '../useContextMenu'
import WidgetListStatus from './WidgetListStatus'
import { getSenderBadgeStyle, getSenderDomainCue, getSenderInitial } from './mailSender'
import {
  SHIMMER_CLASSES,
  formatReceivedAt,
  getSenderLabel,
  openInNewTab,
  parseDate,
  readStoredHref,
  storeHref,
} from './widgetListUtils'
import { r } from '../register.js'

const MAX_VISIBLE_MESSAGES = 2
const MAIL_REFRESH_MS = 5 * 60 * 1000
// Last webmail URL the server gave us, so the card stays clickable when a
// later refresh fails (error payloads carry no webmailHref).
const WEBMAIL_HREF_KEY = 'l-ent:webmail-href'

// Phones: 44px rows (touch targets), hence the taller card there.
// `large` (the « Accueil » page): the card as tall as its cell, at least
// two mails high; as many mails show as fit whole (useFitListItems), out of
// the newest LARGE_MAX_MESSAGES. The list's own height doesn't size the
// cell (contain: size), so a taller cell shows more mails, a tight one less.
// Two rows and the gap between them (rem, as the gap: a larger text size
// keeps both), the empty and failed states as tall.
const LARGE_MAX_MESSAGES = 10
const LARGE_ROOM_CLASSES = 'min-h-[calc(80px+0.25rem)] max-md:min-h-[calc(76px+0.25rem)] max-xs:min-h-[5.75rem]'
const LARGE_LIST_CLASSES = `[contain:size] overflow-hidden ${LARGE_ROOM_CLASSES}`
const LARGE_CARD_CLASSES = 'recent-mail-widget widget-card shadow-md flex-[0_1_420px] p-4 border border-white card-corners overflow-hidden bg-widget-bg text-base leading-6 min-w-0 max-md:flex-[1_1_100%] max-md:p-3 relative flex flex-col gap-2 text-text'
const CARD_CLASSES = 'recent-mail-widget widget-card shadow-md flex-[0_1_360px] h-[140px] p-4 border border-white card-corners overflow-hidden bg-widget-bg text-base leading-6 min-w-0 max-2xl:flex-[1_1_calc(50%-6px)] max-2xl:min-w-0 max-md:h-[124px] max-md:p-3 max-xs:flex-[1_1_100%] max-xs:h-[140px] relative flex flex-col gap-[6px] text-text'
// As the mail page's rows (MailListItem), on two lines to fit the card: the
// sender's badge spanning both, their name (and domain, from outside the
// university), the replied/forwarded/flag marks and the time; then the
// subject, the thread's size and the unread dot.
const ROW_CLASSES = 'grid grid-cols-[20px_minmax(0,1fr)_auto] content-center items-center gap-x-[8px] gap-y-[3px] h-[40px] px-1.5 corners-[10px] min-w-0 max-md:h-[38px] max-xs:h-11'

const fullDateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short' })

// Outcome of the first load, for anonymous analytics (widget_loaded).
function getLoadOutcome(state) {
  if (state.status === 'ok') return { status: state.messages.length > 0 ? 'ok' : 'empty' }
  if (state.status === 'error') return { status: 'error', errorKind: state.errorKind }
  if (state.status === 'unauthenticated') return { status: 'error', errorKind: 'other' }
  return null
}

// `icon`: an image before the title (the « Accueil » page's).
function MailHeader({ unreadCount = 0, icon = null }) {
  return (
    <div className="flex items-center gap-[5px] min-w-0 pr-5">
      {icon ? <img src={icon} alt="" width="22" height="22" draggable="false" className="mr-[3px] size-[22px] shrink-0 select-none" aria-hidden="true" /> : null}
      <span className="m-0 min-w-0 leading-[1.06] text-base font-medium text-text-muted overflow-hidden text-ellipsis whitespace-nowrap max-md:text-[15px]">Mails récents</span>
      {unreadCount > 0 ? (
        <span className="lent-button lent-button--tag mail-unread-pill ml-[3px] inline-flex items-center justify-center min-w-[18px] h-[18px] px-[6px] rounded-full text-[11px] font-semibold leading-none tabular-nums shrink-0" aria-label={`${unreadCount} non lu${unreadCount > 1 ? 's' : ''}`}>
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      ) : null}
    </div>
  )
}

// `onOpen(id)`: the mail opened in the app's mail page; without it (no
// in-app page), the row links to the webmail.
function MailRow({ message, fallbackHref, now, onOpen = null }) {
  const href = message.href || fallbackHref
  const sender = getSenderLabel(message.from)
  const email = message.from?.email?.trim() || null
  // A sender outside the university's domains: their domain after the name
  // (mailSender.js), as the mail page shows it.
  const senderDomain = getSenderDomainCue(message.from)
  const subject = message.subject?.trim() || '(Sans objet)'
  const receivedAt = parseDate(message.receivedAt)
  const timeLabel = formatReceivedAt(receivedAt, now)
  const unread = Boolean(message.unread)
  const badgeStyle = getSenderBadgeStyle((email || sender).toLowerCase())
  const ariaLabel = `${unread ? 'Non lu, ' : ''}${sender}${senderDomain ? ` ${senderDomain}` : ''} : ${subject}${timeLabel ? `, ${timeLabel}` : ''}`
  const content = (
    <>
      <span
        className={`row-span-2 inline-flex size-5 items-center justify-center rounded-[6px] text-[11.5px] font-semibold leading-none ${badgeStyle ? 'app-icon--auto' : 'bg-bg-muted text-text-muted'}`}
        style={badgeStyle ?? undefined}
        aria-hidden="true"
      >
        {getSenderInitial(sender)}
      </span>
      <span className="flex min-w-0 items-baseline gap-[5px]">
        <span className={`min-w-0 truncate text-[13px] leading-[1.15] font-semibold ${unread ? 'text-text-70' : 'text-text-muted'}`}>{sender}</span>
        {senderDomain ? <span className="max-w-[55%] shrink-0 truncate text-[11.5px] leading-[1.15] font-medium text-text-muted" aria-hidden="true">{senderDomain}</span> : null}
      </span>
      <span className="flex shrink-0 items-center gap-[5px]">
        {message.forwarded ? <Icon icon="ph:arrow-bend-up-left" className="size-3 text-text-muted [transform:scaleX(-1)]" aria-label="Transféré" /> : message.replied ? <Icon icon="ph:arrow-bend-up-left" className="size-3 text-text-muted" aria-label="Répondu" /> : null}
        {message.flagged ? <Icon icon="ph:flag-fill" className="size-3 text-[#f0932b]" aria-label="Drapeau" /> : null}
        <span className={`text-[12px] leading-none tabular-nums font-medium whitespace-nowrap ${unread ? 'text-text-70' : 'text-text-muted'}`}>{timeLabel}</span>
      </span>
      <span className="col-start-2 col-span-2 flex min-w-0 items-center gap-[6px]">
        <span className={`min-w-0 truncate text-[14px] leading-[1.15] max-md:text-[13.5px] ${unread ? 'font-semibold text-text' : 'font-medium text-text-70'}`}>{subject}</span>
        {message.count > 1 ? (
          <span className="glass-solid shrink-0 rounded-full px-[5px] text-[10.5px] font-semibold leading-[15px] text-text-muted tabular-nums" aria-label={`${message.count} mails`}>{message.count}</span>
        ) : null}
        {unread ? <span className="mail-unread-dot size-[6px] shrink-0 rounded-full" aria-hidden="true" /> : null}
      </span>
    </>
  )
  const rowClasses = `mail-row ${ROW_CLASSES} w-full border-0 bg-transparent p-0 px-1.5 text-left no-underline text-inherit cursor-pointer transition-[background-color] duration-[120ms] ease-in-out hover:bg-brand-subtle focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-text`
  const title = receivedAt ? `${sender} — ${subject}\n${fullDateFormatter.format(receivedAt)}` : `${sender} — ${subject}`
  // Its right-click menu (a long press): the mail opened, its sender's
  // address copied.
  const menuProps = useContextMenu(() => [
    onOpen && message.id
      ? { id: 'open', label: 'Ouvrir', icon: 'ph:envelope-simple', onSelect: () => onOpen(message.id) }
      : href ? { id: 'open', label: 'Ouvrir', icon: 'ph:arrow-square-out', onSelect: () => openInNewTab(href) } : null,
    'separator',
    ...addressMenuItems(message.from, { copy: copyToClipboard }),
  ])

  if (onOpen && message.id) {
    return (
      <li className="min-w-0">
        <button
          type="button"
          className={rowClasses}
          aria-label={ariaLabel}
          title={title}
          onClick={(event) => {
            event.stopPropagation()
            onOpen(message.id)
          }}
          {...menuProps()}
        >
          {content}
        </button>
      </li>
    )
  }

  if (!href) {
    return <li className={ROW_CLASSES} aria-label={ariaLabel} {...menuProps()}>{content}</li>
  }

  return (
    <li className="min-w-0">
      <a
        className={rowClasses}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={ariaLabel}
        title={title}
        onClick={(event) => event.stopPropagation()}
        {...menuProps()}
      >
        {content}
      </a>
    </li>
  )
}

// `preview`: a getRecentMail() result to show as is (the landing page, which
// changes it): nothing loaded or reported, no link to the webmail.
// `onOpenMail(id)`: the app's mail page, on that mail (`id` null: the page
// itself). Without it (no in-app mail page), the card leads to the webmail
// as before.
function WidgetRecentMail({ visible = false, preview = null, onOpenMail = null, icon = null, large = false }) {
  const skeletonsForced = useSkeletonsForced()
  const [loadedState, setState] = useState({ status: 'loading', unreadCount: null, webmailHref: null, messages: [] })
  const state = preview ?? loadedState
  const [storedWebmailHref, setStoredWebmailHref] = useState(() => readStoredHref(WEBMAIL_HREF_KEY))
  const [now, setNow] = useState(() => new Date())
  const lastLoadAtRef = useRef(0)
  const loadingRef = useRef(false)
  const [listRef] = useFitListItems()
  useWidgetLoadReport('mail', preview ? null : getLoadOutcome(state))

  const loadMail = useCallback(async ({ background = false, fresh = false } = {}) => {
    if (loadingRef.current) return
    loadingRef.current = true
    if (!background) {
      setState((current) => ({ ...current, status: 'loading' }))
    }

    let old = false
    try {
      const result = await getRecentMail({ fresh })
      old = result.refreshing === true
      lastLoadAtRef.current = Date.now()
      setNow(new Date())
      if (result.webmailHref) {
        storeHref(WEBMAIL_HREF_KEY, result.webmailHref)
        setStoredWebmailHref(result.webmailHref)
      }
      // Keep the last good list on a failed background refresh.
      setState((current) => (background && result.status === 'error' && current.status === 'ok' ? current : result))
    } finally {
      loadingRef.current = false
    }
    // An old list the app gave as it opened (src-tauri/src/head_start.rs):
    // shown, and the one that comes replaces it.
    if (old && !fresh) {
      void loadMail({ background: true, fresh: true })
    }
  }, [])

  useEffect(() => {
    if (!preview) void loadMail()
  }, [loadMail, preview])

  // While the card's page is shown: kept behind another (the iOS app,
  // src/pageVisit.js) it asks nothing, and catches up as the page is back.
  const shown = usePageShown()
  useEffect(() => {
    if (!shown || preview || (state.status !== 'ok' && state.status !== 'error')) return undefined

    function refreshIfStale() {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastLoadAtRef.current >= MAIL_REFRESH_MS) {
        void loadMail({ background: true })
      }
    }

    const intervalId = window.setInterval(refreshIfStale, MAIL_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshIfStale)
    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', refreshIfStale)
    }
  }, [loadMail, preview, state.status, shown])
  // Pulled down with its page (the iOS app).
  usePullRefresh(() => loadMail({ background: true }))
  usePageReturn(() => {
    if (preview || (state.status !== 'ok' && state.status !== 'error')) return
    if (Date.now() - lastLoadAtRef.current >= MAIL_REFRESH_MS) void loadMail({ background: true })
  })

  // Unread count, so the busier of mail and deadlines can go first.
  useEffect(() => {
    publishBriefingSource('mailCount', state.status === 'ok'
      ? (state.unreadCount ?? state.messages.filter((message) => message.unread).length)
      : null)
  }, [state])

  useEffect(() => () => publishBriefingSource('mailCount', null), [])

  // Hidden when the mailbox can't be loaded; the background refresh brings
  // the card back once the webmail answers again. On « Accueil » (`large`)
  // a failed load stays, with « Réessayer ».
  if (state.status === 'disabled' || state.status === 'unauthenticated' || (state.status === 'error' && !large)) {
    return null
  }

  const webmailHref = preview ? null : state.webmailHref || storedWebmailHref
  const messages = state.messages.slice(0, large ? LARGE_MAX_MESSAGES : MAX_VISIBLE_MESSAGES)
  const unreadCount = state.status === 'ok'
    ? (state.unreadCount ?? state.messages.filter((message) => message.unread).length)
    : 0
  const inApp = !preview && Boolean(onOpenMail)
  const openCard = inApp ? () => onOpenMail(null) : webmailHref ? () => openInNewTab(webmailHref) : null

  return (
    <article
      className={`${large ? LARGE_CARD_CLASSES : CARD_CLASSES} ${openCard ? 'cursor-pointer' : ''} ${visible ? 'widget-card-visible' : ''}`}
      aria-label={unreadCount > 0 ? `Mails récents, ${unreadCount} non lu${unreadCount > 1 ? 's' : ''}` : 'Mails récents'}
      aria-busy={state.status === 'loading' || undefined}
      onClick={openCard ?? undefined}
    >
      {/* In the app the card itself opens the mail page; otherwise its
          corner arrow opens the webmail, in a new tab. */}
      {inApp ? null : webmailHref ? (
        <a
          className="mail-corner-link absolute top-[10px] right-[10px] inline-flex items-center justify-center w-[22px] h-[22px] rounded-full text-text no-underline focus-visible:outline-2 focus-visible:outline-text max-md:top-2 max-md:right-2"
          href={webmailHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Ouvrir la messagerie"
          title="Ouvrir la messagerie"
          onClick={(event) => event.stopPropagation()}
        >
          <Icon icon="ph:arrow-up-right" className="w-[14px] h-[14px] shrink-0" aria-hidden="true" />
        </a>
      ) : null}

      <MailHeader unreadCount={unreadCount} icon={icon} />

      {/* Loading: a skeleton (skullet) of the last rows shown (`id`, kept
          across visits), of sample rows before there were any. */}
      {state.status === 'loading' || (state.status === 'ok' && messages.length > 0) ? (
        <Skeleton loading={skeletonsForced || undefined} data={state.status === 'ok' ? messages : null} sample={SAMPLE_MESSAGES} id={large ? 'home-mail' : 'dashboard-mail'} label="Chargement des mails" className="flex min-h-0 flex-1 flex-col">
          {(shown) => (
            <ul ref={large ? listRef : null} className={`flex-1 flex flex-col gap-1 min-h-0 m-0 p-0 list-none -mx-1.5 ${large ? LARGE_LIST_CLASSES : ''}`} aria-label="Derniers mails reçus">
              {shown.map((message, index) => (
                <MailRow key={message.id ?? index} message={message} fallbackHref={webmailHref} now={now} onOpen={inApp ? onOpenMail : null} />
              ))}
            </ul>
          )}
        </Skeleton>
      ) : null}

      {state.status === 'ok' && messages.length === 0 ? (
        <div className={`flex flex-1 flex-col ${large ? LARGE_ROOM_CLASSES : ''}`}>
          <WidgetListStatus icon="ph:check-circle" title="Aucun nouveau mail" body={r('Ta boîte de réception est à jour', 'Votre boîte de réception est à jour')} />
        </div>
      ) : null}

      {state.status === 'error' ? (
        <div className={`flex flex-1 flex-col ${LARGE_ROOM_CLASSES}`}>
          <WidgetListStatus
            icon="ph:warning"
            title="Messagerie indisponible"
            body={r('Impossible de charger tes mails', 'Impossible de charger vos mails')}
            action={{ label: 'Réessayer', onClick: () => void loadMail() }}
          />
        </div>
      ) : null}

    </article>
  )
}

export default WidgetRecentMail
