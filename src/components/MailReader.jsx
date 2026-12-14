import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import {
  fetchThread,
  initiallyOpen,
  loadMessage,
  messageCache,
  readyThread,
  remember,
  settledValue,
  threadCache,
  threadKey,
} from '../mailReadCache'
import { calendarDayDiff, formatClockTime, getSenderLabel } from './widgetListUtils'
import { getSenderBadgeStyle, getSenderDomainCue, getSenderInitial } from './mailSender'
import { GROUP_CARD_CLASSES, GroupRow } from './GroupCard'
import FileName from './FileName'
import { formatAttachmentSize as formatSize, getAttachmentIcon, getAttachmentKind } from '../mailAttachments'
import { addressMenuItems, attachmentMenuItems } from '../contextMenuItems'
import { copyToClipboard, useContextMenu } from '../useContextMenu'
import { trackMailAction } from '../analytics'
import { bindFrameContextMenu } from '../contextMenuEvents'
import { downloadFile } from '../desktopDownloads'
import { isInHiddenPage } from '../keptPages'
import SmoothSurface from './SmoothSurface'
import { Skeleton } from 'skullet/react'

const fullDateFormatter = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short' })
const weekdayFormatter = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const dayMonthFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' })
const dayMonthYearFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
// Recipients shown before « +N » (a promo-wide mail lists hundreds).
const RECIPIENTS_SHOWN = 2

const SECONDARY_BUTTON_CLASSES = 'material inline-flex shrink-0 items-center gap-[6px] px-3 py-2 rounded-full text-text-secondary text-[13px] font-medium leading-none no-underline cursor-pointer ease-in-out focus-visible:outline-2 focus-visible:outline-text'

// The mail is cleaned on the server (server/mailMessage.js) and shown here in
// a sandboxed iframe as a second wall: no scripts, no forms, no top
// navigation, links in a new tab without referrer. allow-same-origin only
// lets this page read the frame's height (nothing can run inside). The CSP
// lets in the mail's inline styles, data: images and the part proxy's
// (inline cid: images); remote images only once the student asks. Not 'self'
// for images: same-origin, the frame's requests carry the student's cookies,
// and a path such as /__ent_auth/launch (a service opened with the session)
// must not be reachable from a mail's CSS or markup. A path in a source
// matches that path exactly, whatever its query.
const MAIL_PART_PATH = '/__ent_auth/mail/part'
function buildFrameCsp(showRemoteImages) {
  return `default-src 'none'; style-src 'unsafe-inline'; img-src data: ${window.location.origin}${MAIL_PART_PATH}${showRemoteImages ? ' https: http:' : ''}; media-src 'none'; form-action 'none'`
}

// The mail's text sits straight in the reader, without a frame of its own:
// no padding, no background. Except an HTML mail in the dark theme, written
// for white: there it keeps a white sheet (padded, rounded by the iframe).
// A plain text one takes the app's colours.
function buildFrameStyle(format, colors) {
  const base = 'html{-webkit-text-size-adjust:100%;overflow:hidden}body{display:flow-root;box-sizing:border-box;margin:0;padding:0;font:14px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;overflow-wrap:anywhere;transform-origin:0 0}img,video{max-width:100%!important;height:auto!important}table,[style*="width"]{max-width:100%!important}pre{white-space:pre-wrap}blockquote{margin:0 0 0 .8em;padding-left:.8em;border-left:2px solid #ccc}hr.tafac-mail-part-break{border:0;border-top:1px dashed #ccc;margin:24px 0}.tafac-quote-hidden .tafac-quoted{display:none!important}a{color:#0b57d0}'
  if (format === 'html') return `:root{color-scheme:light}${base}body{background:${colors.dark ? '#fff;padding:16px' : 'transparent'};color:#1a1a1a}`
  return `:root{color-scheme:${colors.dark ? 'dark' : 'light'}}${base}body{background:transparent;color:${colors.text}}a{color:${colors.dark ? '#8ab4f8' : '#0b57d0'}}.tafac-mail-text{white-space:pre-wrap}`
}

// Once shown, https: lets in any remote URL, the app's own origin included
// (its requests carry the student's cookies): a mail's absolute URL to this
// site stays held back. By host, as cookies go: any port or scheme, a
// trailing dot.
function isAppOriginUrl(value) {
  try {
    return new URL(value, window.location.href).hostname.replace(/\.$/, '') === window.location.hostname
  } catch {
    return true
  }
}

// The CSS the server held back (data-remote-style, data-remote-css): each of
// its URLs is written url("…") with CSS escapes (server/mailMessage.js).
function revealRemoteCss(css) {
  return css.replace(/url\("((?:[^"\\]|\\[0-9a-f]{1,6} )*)"\)/gi, (whole, escaped) => {
    let value
    try {
      value = escaped.replace(/\\([0-9a-f]{1,6}) /gi, (_match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    } catch {
      return 'none'
    }
    return /^https?:/i.test(value) && isAppOriginUrl(value) ? 'none' : whole
  })
}

// The held-back remote images, put back (data-remote-* set by the server).
// DOMParser builds an inert document: nothing loads or runs while editing it.
function revealRemoteImages(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  for (const image of doc.querySelectorAll('img[data-remote-src]')) {
    const src = image.getAttribute('data-remote-src')
    if (!isAppOriginUrl(src)) image.setAttribute('src', src)
    image.removeAttribute('data-remote-src')
  }
  for (const element of doc.querySelectorAll('[data-remote-background]')) {
    const background = element.getAttribute('data-remote-background')
    if (!isAppOriginUrl(background)) element.setAttribute('background', background)
    element.removeAttribute('data-remote-background')
  }
  for (const element of doc.querySelectorAll('[data-remote-style]')) {
    element.setAttribute('style', revealRemoteCss(element.getAttribute('data-remote-style')))
    element.removeAttribute('data-remote-style')
  }
  for (const style of doc.querySelectorAll('style[data-remote-css]')) {
    style.textContent = revealRemoteCss(style.getAttribute('data-remote-css'))
    style.removeAttribute('data-remote-css')
  }
  return doc.body.innerHTML
}

function buildFrameDocument(message, { showRemoteImages, colors }) {
  const body = showRemoteImages ? revealRemoteImages(message.html) : message.html
  return '<!doctype html><html><head><meta charset="utf-8">'
    + `<meta http-equiv="Content-Security-Policy" content="${buildFrameCsp(showRemoteImages)}">`
    + '<meta name="referrer" content="no-referrer"><base target="_blank">'
    + `<style>${buildFrameStyle(message.format, colors)}</style></head><body>${body}</body></html>`
}

// The page's own colours, for a plain text mail (followed when the theme
// changes).
function readThemeColors() {
  const root = document.documentElement
  const styles = getComputedStyle(root)
  return {
    dark: root.dataset.theme === 'dark',
    text: styles.getPropertyValue('--color-text').trim() || (root.dataset.theme === 'dark' ? '#f2f2f2' : '#1a1a1a'),
  }
}

function useThemeColors() {
  const [colors, setColors] = useState(readThemeColors)
  useEffect(() => {
    const observer = new MutationObserver(() => setColors(readThemeColors()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] })
    return () => observer.disconnect()
  }, [])
  return colors
}

// As Apple Mail's header: "15h15" today, "hier à 15h15", "lun. à 15h15"
// this week, "12 sept. à 15h15" older (the year when not this one).
function formatHeaderDate(date, now = new Date()) {
  const dayDiff = -calendarDayDiff(date, now)
  const time = formatClockTime(date)
  if (dayDiff <= 0) return time
  if (dayDiff === 1) return `hier à ${time}`
  if (dayDiff < 7) return `${weekdayFormatter.format(date)} à ${time}`
  const day = date.getFullYear() === now.getFullYear() ? dayMonthFormatter.format(date) : dayMonthYearFormatter.format(date)
  return `${day} à ${time}`
}

// An address with break chances after the @ and before each dot, so a long
// one wraps at its parts rather than mid-word.
function withBreaks(email) {
  return email.split(/(?<=@)|(?=\.)/).flatMap((part, index) => (index ? [<wbr key={index} />, part] : [part]))
}

function addressParts(address) {
  const email = address?.email?.trim() || ''
  const name = address?.name?.trim() || ''
  return { email, name: name && name !== email ? name : '' }
}

// A person's card, opened from their name (the sender, a recipient chip):
// their badge, name and full address, and a button copying it. Closed by a
// click outside or Escape (which then doesn't close the reader). Kept inside
// the reader: shifted left when it would pass its right edge.
function AddressCard({ address, onClose, anchorRef }) {
  const { email, name } = addressParts(address)
  const cardRef = useRef(null)
  const [copied, setCopied] = useState(false)
  const [shift, setShift] = useState(0)
  const badgeStyle = getSenderBadgeStyle((email || name).toLowerCase())

  useLayoutEffect(() => {
    const card = cardRef.current
    const boundary = card?.closest('article')
    if (!card || !boundary) return
    const overflow = card.getBoundingClientRect().right - boundary.getBoundingClientRect().right
    if (overflow > 0) setShift(-overflow)
  }, [])

  useEffect(() => {
    function handlePointerDown(event) {
      if (!cardRef.current?.contains(event.target) && !anchorRef.current?.contains(event.target)) onClose()
    }
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
      anchorRef.current?.focus()
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [anchorRef, onClose])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email)
      setCopied(true)
    } catch {
      // Clipboard refused: the address stays selectable.
    }
  }

  return (
    <div
      ref={cardRef}
      role="dialog"
      aria-label={name || email}
      className="glass-solid absolute left-0 top-[calc(100%+8px)] z-20 grid w-[340px] max-w-[calc(100vw-32px)] gap-4 p-4 rounded-[22px] border text-left animate-modal-card-in"
      style={shift ? { translate: `${shift}px 0` } : undefined}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] text-[17px] font-semibold leading-none ${badgeStyle ? 'app-icon--auto' : 'bg-bg-muted text-text-muted'}`}
          style={badgeStyle ?? undefined}
          aria-hidden="true"
        >
          {getSenderInitial(name || email)}
        </span>
        <div className="grid gap-[2px] min-w-0">
          {name ? <p className="m-0 text-[15px] font-semibold leading-[1.3] text-text break-words">{name}</p> : null}
          <p className="m-0 text-[13px] leading-[1.4] text-text-muted [overflow-wrap:anywhere] select-text">{withBreaks(email)}</p>
        </div>
      </div>
      <button type="button" className="material inline-flex h-9 w-full items-center justify-center gap-2 rounded-full px-4 cursor-pointer" onClick={copy}>
        <SmoothSurface />
        <Icon icon={copied ? 'ph:check' : 'ph:copy'} className="size-[14px] shrink-0" aria-hidden="true" />
        <span className="text-[13px] font-semibold leading-none">{copied ? 'Adresse copiée' : 'Copier l’adresse'}</span>
      </button>
    </div>
  )
}

// A name opening its AddressCard: the sender's in the header, each
// recipient's chip.
function AddressButton({ address, className, children }) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef(null)
  const { email, name } = addressParts(address)
  const close = useCallback(() => setOpen(false), [])
  // Its right-click menu (a long press): a new message to them (MailPage's
  // `compose`), their address copied.
  const menuProps = useContextMenu((_, { services }) => addressMenuItems({ name, email }, { copy: copyToClipboard, compose: services.compose ?? null }))
  return (
    <span className="relative inline-flex min-w-0 max-w-full">
      <button
        ref={anchorRef}
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={name ? `${name}, ${email}` : email}
        onClick={() => setOpen((value) => !value)}
        {...menuProps()}
      >
        {children}
      </button>
      {open ? <AddressCard address={address} anchorRef={anchorRef} onClose={close} /> : null}
    </span>
  )
}

// A recipient: their small badge and name, bare (no fill, no edge), the
// name darker on hover and while their card is open. Their text is styled
// on an inner span: a <button> takes its font from index.css's
// `button { font: inherit }`, outside Tailwind's layers, so over its
// utilities.
const CHIP_CLASSES = 'group inline-flex h-7 min-w-0 max-w-full items-center gap-[7px] rounded-[6px] border-0 bg-transparent p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text'
const CHIP_TEXT_CLASSES = 'text-[13px] font-medium leading-none text-text-muted transition-colors duration-120 group-hover:text-text group-aria-expanded:text-text'

// A recipient as a chip: a small badge and their name (the address when
// it's all the mail gives), opening their card.
function RecipientChip({ address }) {
  const { email, name } = addressParts(address)
  const label = name || email
  const badgeStyle = getSenderBadgeStyle((email || name).toLowerCase())
  return (
    <AddressButton address={address} className={CHIP_CLASSES}>
      <span
        className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-semibold leading-none ${badgeStyle ? 'app-icon--auto' : 'bg-bg-muted text-text-muted'}`}
        style={badgeStyle ?? undefined}
        aria-hidden="true"
      >
        {getSenderInitial(label)}
      </span>
      <span className={`min-w-0 truncate ${CHIP_TEXT_CLASSES}`}>{label}</span>
    </AddressButton>
  )
}

// One line of the recipients (À, Cc, Répondre à): the label in its column,
// the first chips, then « +N » for the rest.
function RecipientsRow({ label, list }) {
  const [expanded, setExpanded] = useState(false)
  if (!list?.length) return null
  const shown = expanded ? list : list.slice(0, RECIPIENTS_SHOWN)
  const hidden = list.length - shown.length
  return (
    <>
      <dt className="text-[13px] font-medium leading-7 text-text-muted">{label}</dt>
      <dd className="m-0 flex min-w-0 flex-wrap gap-x-4 gap-y-[2px]">
        {shown.map((address, index) => (
          <RecipientChip key={`${address?.email ?? ''}-${index}`} address={address} />
        ))}
        {hidden > 0 ? (
          <button
            type="button"
            className="group inline-flex h-7 items-center rounded-[6px] border-0 bg-transparent p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
            aria-label={`${hidden} autre${hidden > 1 ? 's' : ''} destinataire${hidden > 1 ? 's' : ''}`}
            onClick={() => setExpanded(true)}
          >
            <span className={`${CHIP_TEXT_CLASSES} tabular-nums`}>+{hidden}</span>
          </button>
        ) : null}
      </dd>
    </>
  )
}

// A mail's attachments as rows, each a download; a right click (a long
// press) offers to see an image in a tab too.
function AttachmentRows({ attachments }) {
  const menuProps = useContextMenu((part) => {
    const attachment = attachments.find((entry) => entry.part === part)
    if (!attachment?.href) return null
    return attachmentMenuItems(attachment, {
      open: (href) => window.open(href, '_blank', 'noopener,noreferrer'),
      download: () => {
        downloadFile(attachment.href, attachment.name)
        trackMailAction('attachment_downloaded')
      },
    })
  })
  return (
    <ul className={GROUP_CARD_CLASSES}>
      {attachments.map((attachment) => (
        <GroupRow
          key={attachment.part}
          icon={getAttachmentIcon(attachment.type)}
          title={<FileName name={attachment.name} />}
          hint={attachment.name}
          compact
          detail={[getAttachmentKind(attachment), formatSize(attachment.size)].filter(Boolean).join(' · ')}
          href={attachment.href}
          download={attachment.name}
          onClick={() => trackMailAction('attachment_downloaded')}
          menuProps={menuProps(attachment.part)}
        />
      ))}
    </ul>
  )
}

// While a mail loads: a skeleton (skullet) measured from a sample header
// laid out as the real one (the badge, the name and time, the subject, the
// recipients) and a few lines of body. skullet waits 150ms first: a quick
// load shows none.
function MailReaderPlaceholder() {
  return (
    <Skeleton loading label="Chargement du mail">
      <div className="grid gap-5">
        <header className="flex items-start gap-3 min-w-0">
          <span skullet-block="" className="inline-flex size-10 shrink-0 rounded-[10px]" />
          <div className="grid flex-1 gap-[3px] min-w-0">
            <div className="flex items-baseline justify-between gap-3 min-w-0">
              <span className="truncate text-[16px] font-semibold leading-[1.3]">Prénom Nom</span>
              <span className="shrink-0 text-[13px] font-medium text-text-muted">10h12</span>
            </div>
            <span className="text-[15px] font-semibold leading-[1.3]">Objet du mail, sur une ligne</span>
            <span className="text-[13px] font-medium text-text-muted">À moi</span>
          </div>
        </header>
        <div className="grid gap-2 text-[15px] leading-[1.5]">
          <p className="m-0">Bonjour,</p>
          <p className="m-0">Les premières lignes du mail, assez longues pour tenir sur plusieurs lignes, comme le corps d’un vrai message qui expliquerait quelque chose en détail.</p>
          <p className="m-0">Une autre ligne, plus courte.</p>
        </div>
      </div>
    </Skeleton>
  )
}

// On a phone, text below this (a mail in 10pt, as most clients send them)
// is hard to read: its sizes are raised so its main text reaches it.
const READABLE_TEXT_PX = 15
const MAX_TEXT_BOOST = 1.4
const PHONE_QUERY = '(max-width: 1023px)'

// The size most of the mail's text is in, by its length.
function mainTextSize(doc) {
  const lengths = new Map()
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent.trim().length
    if (!length || !node.parentElement) continue
    const size = parseFloat(doc.defaultView.getComputedStyle(node.parentElement).fontSize)
    if (size) lengths.set(size, (lengths.get(size) ?? 0) + length)
  }
  let main = 0
  let longest = 0
  for (const [size, length] of lengths) {
    if (length > longest) {
      main = size
      longest = length
    }
  }
  return main
}

// Every text size (and line height set in pixels) times the same factor, so
// a signature stays smaller than the text above it. Read before written:
// sizes in em would otherwise grow twice.
function raiseTextSizes(doc) {
  const main = mainTextSize(doc)
  if (!main || main >= READABLE_TEXT_PX) return
  const factor = Math.min(READABLE_TEXT_PX / main, MAX_TEXT_BOOST)
  const elements = [doc.body, ...doc.body.querySelectorAll('*')]
  const sizes = elements.map((element) => {
    const style = doc.defaultView.getComputedStyle(element)
    return [element, parseFloat(style.fontSize), style.lineHeight]
  })
  for (const [element, size, lineHeight] of sizes) {
    if (size) element.style.setProperty('font-size', `${size * factor}px`, 'important')
    if (lineHeight.endsWith('px')) element.style.setProperty('line-height', `${parseFloat(lineHeight) * factor}px`, 'important')
  }
}

// The earlier mails a reply quotes, after its own text: the clients' quote
// blocks (Apple's and Thunderbird's blockquote, Gmail's, Outlook's, Zimbra's
// « zwchr » line), with the « Le …, X a écrit : » line just above; in a
// plain text mail, from that line, an « original message » rule or the
// first « > » line.
const QUOTE_SELECTOR = 'blockquote, .gmail_quote, .gmail_extra, #zwchr, #divRplyFwdMsg, #appendonsend, .moz-cite-prefix, [name="messageReplySection"], .yahoo_quoted'
const QUOTE_ATTRIBUTION = /(a écrit|wrote|schrieb|escribió)\s*:?$/i
const TEXT_QUOTE_START = /(^|\n)((?:Le|On) [^\n]{4,200}(?:a écrit|wrote)\s*:?[ \t]*(?=\n|$)|-{2,}\s*(?:Mail|Message) (?:original|d'origine)\s*-{2,}|>)/i

function findQuoteStart(doc) {
  const root = doc.body.querySelector(QUOTE_SELECTOR)
  if (root) {
    let previous = root.previousSibling
    while (previous && ((previous.nodeType === Node.TEXT_NODE && !previous.textContent.trim()) || previous.nodeName === 'BR')) {
      previous = previous.previousSibling
    }
    const attribution = previous?.textContent.trim() ?? ''
    return attribution && attribution.length < 400 && QUOTE_ATTRIBUTION.test(attribution) ? previous : root
  }
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const match = TEXT_QUOTE_START.exec(node.data)
    if (!match) continue
    const index = match.index + match[1].length
    return index > 0 ? node.splitText(index) : node
  }
  return null
}

// Marks the quoted part (.tafac-quoted: it and all that follows, up to the
// body; bare text wrapped in a span), so the frame's style can hide it.
// Not when nothing would show before it (a forward, all quote). Whether
// there was one.
function markQuotedPart(doc) {
  if (!doc?.body) return false
  if (doc.body.querySelector('.tafac-quoted')) return true
  const start = findQuoteStart(doc)
  if (!start) return false
  const before = doc.createRange()
  before.setStart(doc.body, 0)
  before.setEndBefore(start)
  if (!before.toString().trim()) return false

  const mark = (node) => {
    if (node.nodeType === Node.ELEMENT_NODE) {
      node.classList.add('tafac-quoted')
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) {
      const wrapper = doc.createElement('span')
      wrapper.className = 'tafac-quoted'
      node.replaceWith(wrapper)
      wrapper.append(node)
    }
  }
  let node = start
  let sibling = start
  while (node && node !== doc.body) {
    while (sibling) {
      const next = sibling.nextSibling
      mark(sibling)
      sibling = next
    }
    node = node.parentNode
    sibling = node?.nextSibling ?? null
  }
  return true
}

// The mail's body, as tall as its content (followed as images load). Fixed
// widths give way to the frame (buildFrameStyle), so most mails wrap to it.
// `onResumeDraft`: a draft's body, with « Reprendre le brouillon » under
// it, before the quote's button.
function MailBodyFrame({ message, showRemoteImages, title, onResumeDraft = null }) {
  const colors = useThemeColors()
  const frameRef = useRef(null)
  const observerRef = useRef(null)
  // The app's right-click menu on the body's links and selection, bound on
  // each load (bindFrameContextMenu).
  const unbindMenuRef = useRef(null)
  const [height, setHeight] = useState(120)
  // A reply's quoted part (markQuotedPart): folded until asked for, the
  // choice kept when the frame reloads (remote images shown).
  const [hasQuote, setHasQuote] = useState(false)
  const [quoteShown, setQuoteShown] = useState(false)
  const quoteShownRef = useRef(false)

  // A mail still wider than the frame (a newsletter's table that can't
  // wrap) is scaled down to its width, as Apple Mail does, rather than
  // scrolled sideways:
  // the body laid out at the mail's own width, then shrunk (a transform,
  // which leaves the layout and so these measures alone). The frame then
  // takes the body's height (a flow root: floats and margins inside), not
  // the <html>'s, which never gets shorter than the frame.
  const fit = useCallback(() => {
    const doc = frameRef.current?.contentDocument
    const body = doc?.body
    // Kept behind another page, out of the layout: fitted as it was.
    if (!body || isInHiddenPage(frameRef.current)) return
    body.style.width = ''
    body.style.transform = ''
    const available = doc.documentElement.clientWidth
    const overflow = Math.max(body.scrollWidth, doc.documentElement.scrollWidth)
    let scale = 1
    if (available > 0 && overflow > available + 1) {
      // The overflow stops at the content's edge: the right padding back.
      const natural = overflow + (parseFloat(doc.defaultView.getComputedStyle(body).paddingRight) || 0)
      scale = available / natural
      body.style.width = `${natural}px`
      body.style.transform = `scale(${scale})`
    }
    const next = Math.ceil(body.offsetHeight * scale)
    if (next) setHeight(next)
  }, [])

  const handleLoad = useCallback(() => {
    observerRef.current?.disconnect()
    unbindMenuRef.current?.()
    unbindMenuRef.current = bindFrameContextMenu(frameRef.current)
    const doc = frameRef.current?.contentDocument
    if (!doc?.body) return
    if (window.matchMedia(PHONE_QUERY).matches) raiseTextSizes(doc)
    const quoted = markQuotedPart(doc)
    setHasQuote(quoted)
    doc.body.classList.toggle('tafac-quote-hidden', quoted && !quoteShownRef.current)
    fit()
    observerRef.current = new ResizeObserver(fit)
    observerRef.current.observe(doc.body)
    // The frame narrowed or widened (the panel resized) while the body,
    // scaled, keeps the mail's width.
    observerRef.current.observe(frameRef.current)
    // Images loading late (cid, remote) grow the body without a resize of
    // the frame itself.
    for (const image of doc.images) image.addEventListener('load', fit, { once: true })
  }, [fit])

  useEffect(() => () => {
    observerRef.current?.disconnect()
    unbindMenuRef.current?.()
  }, [])

  const toggleQuote = () => {
    const shown = !quoteShown
    quoteShownRef.current = shown
    setQuoteShown(shown)
    frameRef.current?.contentDocument?.body?.classList.toggle('tafac-quote-hidden', !shown)
    fit()
  }

  return (
    <>
      <iframe
        ref={frameRef}
        title={title}
        className={`block w-full ${message.format === 'html' && colors.dark ? 'rounded-[12px] bg-white' : ''}`}
        style={{ height }}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        srcDoc={buildFrameDocument(message, { showRemoteImages, colors })}
        onLoad={handleLoad}
      />
      {hasQuote || onResumeDraft ? (
        <div className="-mt-1 flex flex-wrap items-center gap-2">
          {onResumeDraft ? (
            <button type="button" className="material inline-flex h-8 items-center gap-2 rounded-full px-3 cursor-pointer" onClick={onResumeDraft}>
              <SmoothSurface />
              <Icon icon="ph:pencil-simple" className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
              <span className="text-[13px] font-semibold leading-none text-text">Reprendre le brouillon</span>
            </button>
          ) : null}
          {hasQuote ? (
            <button
              type="button"
              className="material inline-flex h-8 items-center gap-2 rounded-full px-3 cursor-pointer"
              aria-expanded={quoteShown}
              onClick={toggleQuote}
            >
              <SmoothSurface />
              <Icon icon={quoteShown ? 'ph:caret-up' : 'ph:dots-three'} className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
              <span className="text-[13px] font-semibold leading-none text-text">{quoteShown ? 'Masquer le message cité' : 'Afficher le message cité'}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

// In place of the list only (in the side panel, from 4xl, the list stays
// beside it, its open row closing it again): back to it, as iOS's back
// button — a pill of the app's material (.material, as the search and the
// reader's toolbar), named after the folder left, held at the top
// as a long mail scrolls under it. Its text on a span: a <button> takes its
// font from index.css's `button { font: inherit }`. In the iOS app it is of
// the system's glass (src/iosGlass.js).
function ReaderBackRow({ onBack, label = 'Réception' }) {
  return (
    <div className="sticky top-[calc(env(safe-area-inset-top)+12px)] z-20 flex 4xl:hidden">
      <button
        type="button"
        className="material inline-flex h-11 items-center gap-[6px] rounded-full pl-3 pr-4 text-text cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text/30"
        aria-label={`Retour : ${label}`}
        data-ios-glass=""
        onClick={onBack}
      >
        <SmoothSurface />
        <Icon icon="ph:caret-left" className="size-[18px] shrink-0" aria-hidden="true" />
        <span className="text-[15px] font-semibold leading-none">{label}</span>
      </button>
    </div>
  )
}

// One mail, read in the app: header, attachments, body. `webmailHref` for
// what the reader can't show (a cut mail, a failure). `embedded`: one of a
// thread's (MailThread), which has the back button and Escape itself;
// `autoFocus` then on its newest only.
// `draft`: a draft in its thread (not sent yet), said so on its header, and
// `onResumeDraft` opens it in the composer.
function MailReader({ id, webmailHref, onBack, onLoaded, embedded = false, autoFocus = !embedded, backLabel, draft = false, onResumeDraft = null, onReply = null }) {
  const [state, setState] = useState(() => {
    const cached = settledValue(messageCache, id)
    return cached ? { status: 'ok', message: cached, notFound: false } : { status: 'loading', message: null, notFound: false }
  })
  const [showRemoteImages, setShowRemoteImages] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const headingRef = useRef(null)
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => {
    onLoadedRef.current = onLoaded
  })

  useEffect(() => {
    let cancelled = false
    const cached = settledValue(messageCache, id)
    setState(cached ? { status: 'ok', message: cached, notFound: false } : { status: 'loading', message: null, notFound: false })
    setShowRemoteImages(false)
    loadMessage(id)
      .then((message) => {
        if (cancelled) return
        setState({ status: 'ok', message, notFound: false })
        onLoadedRef.current?.(message)
      })
      .catch((error) => {
        if (!cancelled) setState({ status: 'error', message: null, notFound: error?.status === 404 })
      })
    return () => {
      cancelled = true
    }
  }, [id, attempt])

  useEffect(() => {
    if (state.status === 'ok' && autoFocus) headingRef.current?.focus({ preventScroll: true })
  }, [state.status, autoFocus])

  useEffect(() => {
    if (embedded) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) onBack()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onBack, embedded])

  const { message } = state
  const receivedAt = message?.receivedAt ? new Date(message.receivedAt) : null
  const subject = message?.subject?.trim() || '(Sans objet)'
  const sender = getSenderLabel(message?.from)
  const senderEmail = message?.from?.email?.trim() || null
  const senderDomain = message ? getSenderDomainCue(message.from, { always: true }) : null
  const senderBadgeStyle = message ? getSenderBadgeStyle((senderEmail || sender).toLowerCase()) : null

  return (
    <article className="mail-reader-enter grid gap-4 min-w-0" aria-busy={state.status === 'loading' || undefined}>
      {embedded ? null : <ReaderBackRow onBack={onBack} label={backLabel} />}

      {state.status === 'loading' ? <MailReaderPlaceholder /> : null}

      {state.status === 'error' ? (
        <div className="grid justify-items-start gap-3">
          <p className="m-0 text-[14px] text-text-muted">{state.notFound ? 'Ce mail n’existe plus' : 'Ce mail n’a pas chargé'}</p>
          <div className="flex flex-wrap gap-2">
            {state.notFound ? null : (
              <button type="button" className={SECONDARY_BUTTON_CLASSES} onClick={() => setAttempt((value) => value + 1)}><SmoothSurface />Réessayer</button>
            )}
            {webmailHref ? (
              <a className={SECONDARY_BUTTON_CLASSES} href={webmailHref} target="_blank" rel="noopener noreferrer"><SmoothSurface />
                Ouvrir le webmail
                <Icon icon="ph:arrow-up-right" className="size-[14px] shrink-0" aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </div>
      ) : null}

      {message ? (
        <>
          {/* As Apple Mail's: the sender's badge, their name and the date,
              the subject, then the recipients. The address on the name's
              hover, the full date on the date's. */}
          <header className="flex items-start gap-3 min-w-0">
            <span
              className={`inline-flex size-10 shrink-0 items-center justify-center rounded-[10px] text-[17px] font-semibold leading-none ${senderBadgeStyle ? 'app-icon--auto' : 'bg-bg-muted text-text-muted'}`}
              style={senderBadgeStyle ?? undefined}
              aria-hidden="true"
            >
              {getSenderInitial(sender)}
            </span>
            <div className="grid flex-1 gap-[3px] min-w-0">
              <div className="flex items-baseline justify-between gap-3 min-w-0">
                {senderEmail ? (
                  // The domain the mail came from after the name, whoever
                  // sent it (mailSender.js): a name is the sender's to
                  // choose, the domain isn't. Kept in view when the name is
                  // cut; the button's label already reads the whole address.
                  <span className="flex min-w-0 items-baseline gap-[6px]">
                    <AddressButton
                      address={message.from}
                      className="min-w-0 max-w-full p-0 border-0 bg-transparent text-left text-text cursor-pointer rounded-[4px] decoration-text-30 underline-offset-[3px] hover:underline aria-expanded:underline focus-visible:outline-2 focus-visible:outline-text"
                    >
                      <span className="block truncate text-[16px] font-semibold leading-[1.3]">{sender}</span>
                    </AddressButton>
                    {senderDomain ? (
                      <span className="max-w-[50%] shrink-0 truncate text-[13px] font-medium text-text-muted" aria-hidden="true">{senderDomain}</span>
                    ) : null}
                  </span>
                ) : (
                  <p className="m-0 min-w-0 truncate text-[16px] font-semibold leading-[1.3] text-text">{sender}</p>
                )}
                {draft ? (
                  <DraftTag />
                ) : receivedAt ? (
                  <time className="shrink-0 text-[13px] font-medium text-text-muted tabular-nums" dateTime={receivedAt.toISOString()} title={fullDateFormatter.format(receivedAt)}>
                    {formatHeaderDate(receivedAt)}
                  </time>
                ) : null}
              </div>
              <h2 ref={headingRef} tabIndex={-1} className="m-0 text-[14px] font-medium leading-[1.35] text-text break-words outline-none select-text">{subject}</h2>
              <dl className="m-0 mt-2 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-2">
                <RecipientsRow label="À" list={message.to} />
                <RecipientsRow label="Cc" list={message.cc} />
                {message.replyTo && message.replyTo.email !== message.from?.email ? (
                  <RecipientsRow label="Répondre à" list={[message.replyTo]} />
                ) : null}
              </dl>
              {onReply ? <MessageReplyActions onReply={onReply} /> : null}
            </div>
          </header>

          {/* Titled and carded as a class's occurrences (PlanningEventSheet),
              on a tint so the white card stands out of the white panel; its
              corners the card's plus the tint's 8px. */}
          {message.attachments.length ? (
            <section className="glass-solid grid gap-[10px] rounded-[28px] p-2" aria-labelledby="mail-attachments-title">
              <div className="flex items-center gap-[5px] px-2 pt-[6px] text-brand">
                <Icon icon="ph:paperclip" className="size-[17px] shrink-0" aria-hidden="true" />
                <h3 id="mail-attachments-title" className="m-0 font-body text-base font-medium leading-[1.06]">Pièces jointes</h3>
                <span className="ml-auto font-body text-[13px] font-medium leading-none text-text-muted tabular-nums">{message.attachments.length}</span>
              </div>
              <AttachmentRows attachments={message.attachments} />
            </section>
          ) : null}

          {message.remoteImages > 0 && !showRemoteImages ? (
            <ul className={GROUP_CARD_CLASSES}>
              <GroupRow
                icon="ph:image"
                title="Images externes masquées"
                compact
                trailing="Afficher"
                onClick={() => setShowRemoteImages(true)}
              />
            </ul>
          ) : null}

          {message.html ? (
            <MailBodyFrame message={message} showRemoteImages={showRemoteImages} title={`Contenu du mail : ${subject}`} onResumeDraft={draft ? onResumeDraft : null} />
          ) : (
            <p className="m-0 text-[14px] text-text-muted">Ce mail n’a pas de texte</p>
          )}

          {message.truncated ? (
            <p className="m-0 text-[13px] text-text-muted">
              Mail trop long, la suite est dans le webmail
              {webmailHref ? (
                <>
                  {' · '}
                  <a className="text-text-70 font-medium underline" href={webmailHref} target="_blank" rel="noopener noreferrer">Ouvrir le webmail</a>
                </>
              ) : null}
            </p>
          ) : null}
        </>
      ) : null}
    </article>
  )
}

// « Brouillon » where a mail's date goes: a draft isn't sent, it has no
// date to show (as Apple Mail marks one, in red).
// In a thread, under each mail's header: « Répondre », « Répondre à
// tous », « Transférer » this one, not the thread's newest (the toolbar's).
const MESSAGE_REPLY_ACTIONS = [
  { kind: 'reply', label: 'Répondre', icon: 'ph:arrow-bend-up-left' },
  { kind: 'reply-all', label: 'Répondre à tous', icon: 'ph:arrow-bend-double-up-left' },
  // As the toolbar's: the reply arrow, turned round.
  { kind: 'forward', label: 'Transférer', icon: 'ph:arrow-bend-up-left', iconClassName: '[transform:scaleX(-1)]' },
]

function MessageReplyActions({ onReply }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {MESSAGE_REPLY_ACTIONS.map((action) => (
        <button key={action.kind} type="button" className={SECONDARY_BUTTON_CLASSES} onClick={() => onReply(action.kind)}>
          <SmoothSurface />
          <Icon icon={action.icon} className={`size-[15px] ${action.iconClassName ?? ''}`} aria-hidden="true" />
          {action.label}
        </button>
      ))}
    </div>
  )
}

function DraftTag() {
  return <span className="shrink-0 text-[13px] font-semibold text-error">Brouillon</span>
}

// An older mail of a thread, folded: its sender, date and preview on one
// row, opening it in full.
function ThreadFoldedMail({ message, onExpand }) {
  const sender = getSenderLabel(message.from)
  const email = message.from?.email?.trim() || null
  const senderDomain = getSenderDomainCue(message.from)
  const badgeStyle = getSenderBadgeStyle((email || sender).toLowerCase())
  const receivedAt = message.receivedAt ? new Date(message.receivedAt) : null
  return (
    <button
      type="button"
      className="mail-reader-enter flex w-full min-w-0 items-center gap-3 -mx-2 px-2 py-3 rounded-[12px] border-0 bg-transparent text-left cursor-pointer transition-[background-color] duration-120 hover:bg-bg-subtle focus-visible:outline-2 focus-visible:outline-text"
      aria-expanded="false"
      onClick={onExpand}
    >
      <span
        className={`inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-[14px] font-semibold leading-none ${badgeStyle ? 'app-icon--auto' : 'bg-bg-muted text-text-muted'}`}
        style={badgeStyle ?? undefined}
        aria-hidden="true"
      >
        {getSenderInitial(sender)}
      </span>
      <span className="grid min-w-0 flex-1 gap-[3px]">
        <span className="flex min-w-0 items-baseline justify-between gap-3">
          {/* As the list's rows: the domain only when it isn't the university's. */}
          <span className="flex min-w-0 items-baseline gap-[5px]">
            <span className={`min-w-0 truncate text-[14px] leading-tight ${message.unread ? 'font-bold text-text' : 'font-semibold text-text-70'}`}>{sender}</span>
            {senderDomain ? <span className="max-w-[55%] shrink-0 truncate text-[12px] leading-tight font-medium text-text-muted">{senderDomain}</span> : null}
          </span>
          {message.draft ? <DraftTag /> : receivedAt ? <span className="shrink-0 text-[12px] font-medium text-text-muted tabular-nums">{formatHeaderDate(receivedAt)}</span> : null}
        </span>
        {message.snippet ? <span className="truncate text-[13px] leading-tight text-text-muted">{message.snippet}</span> : null}
      </span>
    </button>
  )
}

// A thread in the reader, as Apple Mail shows one: its mails oldest first,
// the newest and the unread ones open, the others folded to a row that
// opens them. Hairlines between them. One mail alone reads as before.
// `folder`: the one it's read from (its trash or junk mails only there).
// `onLoaded(messages)` once its mails are known (to mark them read), and
// again with the fresh list when it opened from the cache.
// `backLabel`: the folder the back button returns to. `onResumeDraft(mail)`:
// a draft of the thread opened in the composer. `onReply(kind, messageId)`:
// one of its mails answered or forwarded ('reply', 'reply-all', 'forward').
export function MailThread({ id, folder, webmailHref, onBack, onLoaded, backLabel, onResumeDraft = null, onReply = null }) {
  // A thread already seen opens at once (refreshed behind); a new one waits
  // for the mails it opens with too, so its one skeleton gives way to the
  // whole thread rather than to each mail's own.
  const [state, setState] = useState(() => {
    const cached = readyThread(id, folder)
    return cached ? { status: 'ok', messages: cached } : { status: 'loading', messages: [] }
  })
  const [attempt, setAttempt] = useState(0)
  const [expanded, setExpanded] = useState(() => new Set(state.messages.length ? initiallyOpen(state.messages) : []))
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => {
    onLoadedRef.current = onLoaded
  })
  // The mails already handed to onLoaded as unread while this thread is
  // shown. A thread opened from the cache reports twice (the cached copy at
  // once, the fresh one behind it): the second time those count as read, so
  // only mails new since then (arrived in the thread meanwhile) are marked.
  const reportedUnreadRef = useRef(new Set())

  useEffect(() => {
    let cancelled = false
    const report = (messages) => {
      const reported = reportedUnreadRef.current
      const fresh = messages.map((message) => (message.unread && reported.has(message.id) ? { ...message, unread: false } : message))
      for (const message of messages) if (message.unread) reported.add(message.id)
      onLoadedRef.current?.(fresh)
    }
    const cached = readyThread(id, folder)
    if (cached) {
      setState({ status: 'ok', messages: cached })
      report(cached)
    } else {
      setState({ status: 'loading', messages: [] })
    }
    // A list just fetched by the row's hover (or still on its way) is used
    // as is, its bodies are what's missing; a thread shown from the cache is
    // refreshed behind.
    const listed = cached ? null : threadCache.get(threadKey(id, folder))
    const thread = listed ? Promise.resolve(listed) : fetchThread(id, folder)
    thread
      .then(async (messages) => {
        // Unseen: its open mails' bodies first (a failed one shows its own
        // error once there).
        if (!cached) await Promise.allSettled(initiallyOpen(messages).map((messageId) => loadMessage(messageId)))
        if (cancelled) return
        setExpanded((current) => new Set([...(cached ? current : []), ...initiallyOpen(messages)]))
        setState({ status: messages.length ? 'ok' : 'error', messages })
        // From the cache too: the fresh list may hold mails the cached one
        // didn't (they'd never be marked read otherwise).
        if (messages.length) report(messages)
        // Read now or soon (onLoaded marks them so, a mail the page opened
        // itself after a short wait): a later opening shows them read.
        remember(threadCache, threadKey(id, folder), messages.map((message) => ({ ...message, unread: false })))
      })
      .catch(() => {
        if (!cancelled && !cached) setState({ status: 'error', messages: [] })
      })
    return () => {
      cancelled = true
    }
  }, [id, folder, attempt])

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) onBack()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onBack])

  const { messages } = state
  return (
    <div className="mail-push-in grid gap-4 min-w-0" aria-busy={state.status === 'loading' || undefined}>
      <ReaderBackRow onBack={onBack} label={backLabel} />
      {state.status === 'loading' ? <MailReaderPlaceholder /> : null}
      {state.status === 'error' ? (
        <div className="grid justify-items-start gap-3">
          <p className="m-0 text-[14px] text-text-muted">Ce fil n’a pas chargé</p>
          <button type="button" className={SECONDARY_BUTTON_CLASSES} onClick={() => setAttempt((value) => value + 1)}><SmoothSurface />Réessayer</button>
        </div>
      ) : null}
      {state.status === 'ok' && messages.length > 1 ? (
        <p className="m-0 -mb-1 text-[12.5px] font-semibold text-text-muted">{threadCountLabel(messages)}</p>
      ) : null}
      {state.status === 'ok' ? messages.map((message, index) => (
        <div key={message.id} className={`min-w-0 ${index > 0 ? 'border-t border-border pt-4' : ''}`}>
          {expanded.has(message.id) ? (
            <MailReader
              id={message.id}
              webmailHref={webmailHref}
              onBack={onBack}
              embedded
              autoFocus={index === messages.length - 1}
              draft={Boolean(message.draft)}
              onResumeDraft={message.draft && onResumeDraft ? () => onResumeDraft(message) : null}
              // Its own replies once the thread has more than one mail
              // (alone, the toolbar's answer it already); none on a draft.
              onReply={onReply && messages.length > 1 && !message.draft ? (kind) => onReply(kind, message.id) : null}
            />
          ) : (
            <ThreadFoldedMail message={message} onExpand={() => {
              trackMailAction('thread_expanded')
              setExpanded((current) => new Set(current).add(message.id))
            }} />
          )}
        </div>
      )) : null}
    </div>
  )
}

// « 3 mails dans ce fil », its drafts counted apart: « 1 mail et
// 1 brouillon dans ce fil ».
function threadCountLabel(messages) {
  const drafts = messages.filter((message) => message.draft).length
  const mails = messages.length - drafts
  const mailText = `${mails} mail${mails > 1 ? 's' : ''}`
  if (!drafts) return `${mailText} dans ce fil`
  return `${mailText} et ${drafts} brouillon${drafts > 1 ? 's' : ''} dans ce fil`
}

export default MailReader
