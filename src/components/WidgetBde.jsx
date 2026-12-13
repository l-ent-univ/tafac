import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import bdeIcon from '../assets/home-icons/bde.png'
import universityConfig from '@university'
import { bdeAssetUrl, bdeLogoUrl, establishmentLabel } from '../bdeApi'
import { bdeEventSchedule, bdeEventTile, isForStudents, nextBdeEvent, readBdeEvents } from '../bdeEvents'
import { themeStyle, useBdeThemeColor } from '../bdeTheme'
import { usePageInterval } from '../pageVisit'
import { r } from '../register.js'
import { useHistorySheet } from '../useHistorySheet'
import { useStudentBde } from '../useStudentBde'
import BdeEventSheet from './BdeEventSheet'

// « Accueil »'s « Bureau des étudiants » card: the student associations'
// place on the page, beside « Assiduité » (homeCardsLayout.js). The
// student's BDE, as the admin panel sets it (/bde/admin, src/bdeApi.js):
// their formation's, else their establishment's. Its logo and its name in
// the title; Tafac's own icon and « Bureau des étudiants » where there is
// none, or no answer; « Voir la page » beside it when there's a BDE (its
// « Vie étudiante » page). With none on Tafac, a word in the middle and an e-mail
// asking for access (Tafac's contact address). Under it, « Prochain
// événement »: its next event (NextEvent), opening its sheet; then
// « Derniers posts »: its latest Instagram posts, each
// opening on Instagram (fetched by deploy/instagram/fetch.py, docs/BDE.md).
// The last answer is kept for the next visit, so the card doesn't change
// under the student's eyes (src/useStudentBde.js).

// The posts shown, newest first.
// Its latest posts: three small squares beside the next event (five
// along the card when there's no event to come), so the card stays about
// as low as its row's other one.
const SHOWN = 5

const CONTACT_EMAIL = universityConfig.branding?.about?.contactEmail ?? null

// The e-mail asking for the student's BDE on Tafac, to Tafac's team (the
// student may as well send it on to their BDE): their formation and
// establishment in it, so the team knows which BDE.
const SUBJECT = 'Notre BDE sur Tafac'

function accessRequestLines(establishment, formationLabel) {
  const where = [formationLabel, establishment ? establishmentLabel(establishment) : null].filter(Boolean).join(', ')
  return [
    'Bonjour,',
    `J’aimerais retrouver le BDE de ma formation sur Tafac${where ? ` (${where})` : ''}. Comment peut-il y avoir accès ?`,
    'Merci',
  ]
}

const escapeHtml = (text) => text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character])

// For the mail page's composer (App's handleComposeMail): its `restore`.
function accessRequestMail(establishment, formationLabel) {
  return {
    kind: 'bde',
    to: [{ name: 'Tafac', email: CONTACT_EMAIL }],
    subject: SUBJECT,
    html: accessRequestLines(establishment, formationLabel).map((line) => `<p>${escapeHtml(line)}</p>`).join(''),
    focusBlock: 1,
    inlineImages: [],
  }
}

// Elsewhere: the device's mail app.
function accessRequestHref(establishment, formationLabel) {
  const body = accessRequestLines(establishment, formationLabel).join('\n\n')
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(body)}`
}

// The BDE's next event (src/bdeEvents.js: the first not over): its first
// day on the tile of « Vie étudiante »'s cards, smaller, in the BDE's
// theme colour; its title; when and where. Pressed, its sheet
// (BdeEventSheet, « J'y vais » there). Nothing when there's none to come.
function NextEvent({ association, events }) {
  const theme = themeStyle(useBdeThemeColor(association))
  // The time, every few minutes: an event over gives way to the next.
  const [now, setNow] = useState(() => Date.now())
  usePageInterval(() => setNow(Date.now()), 5 * 60 * 1000)
  // Its own BDE's (another's for the whole establishment: in the planning).
  const next = useMemo(() => nextBdeEvent(readBdeEvents(events).filter(isForStudents), now), [events, now])
  const sheet = useHistorySheet('tafacHomeBdeEventSheet')
  const [opened, setOpened] = useState(null)
  if (!next) return null
  const tile = bdeEventTile(next)
  const { time, oneDay, until } = bdeEventSchedule(next)
  return (
    <section className="flex min-w-0 flex-col gap-2 max-md:gap-[6px]" aria-label="Prochain événement">
      <h3 className="min-w-0 truncate font-body text-[13px] font-medium leading-none text-text-muted">Prochain événement</h3>
      <div style={theme} className="bde-next-event relative isolate flex w-full min-w-0 items-center gap-3 rounded-[14px] p-1 -m-1 text-left text-text">
        <button
          type="button"
          className="absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
          aria-label={next.title}
          onClick={() => {
            setOpened(next)
            sheet.open()
          }}
        />
        <span className="bde-event-tile is-small pointer-events-none" aria-hidden="true">
          <span className="bde-event-tile-weekday">{tile.weekday}</span>
          <span className="bde-event-tile-day">{tile.day}</span>
          <span className="bde-event-tile-month">{tile.month}</span>
        </span>
        <span className="pointer-events-none grid min-w-0 flex-1 gap-1">
          <span className="truncate font-body text-[15px] font-semibold leading-[1.25] max-md:text-[14px]">{next.title}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-[13px] font-medium leading-[1.35] text-text-muted max-md:text-[12.5px]">
            <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
              <Icon icon={oneDay ? 'ph:clock' : 'ph:calendar-blank'} className="size-[14px] shrink-0" aria-hidden="true" />
              {oneDay ? time : until}
            </span>
            {next.place ? (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                <Icon icon="ph:map-pin-simple" className="size-[14px] shrink-0" aria-hidden="true" />
                <span className="truncate">{next.place}</span>
              </span>
            ) : null}
          </span>
        </span>
      </div>
      {sheet.isOpen && opened ? <BdeEventSheet event={opened} association={association} onClose={sheet.close} /> : null}
    </section>
  )
}

// `user`: the signed-in student's login, whose BDE it is. `formation`: the
// slug of the student's formation (src/formationSlug.js),
// from the group they picked; null when none is picked. `formationLabel`:
// its name, for the e-mail asking for access. `onComposeMail(request)`:
// that e-mail in Tafac's Messagerie, where there's one (else the device's
// mail app). `onHide`: the card hidden, offered only with no BDE.
// `onOpenPage`: the BDE's « Vie étudiante » page (« Voir la page »); none,
// no button.
export default function WidgetBde({ user = null, establishment = null, formation = null, formationLabel = null, onComposeMail = null, onHide = null, onOpenPage = null }) {
  const found = useStudentBde(establishment, formation, { user })

  const association = found?.association ?? null
  // The server said there's none (not merely no answer yet).
  const none = Boolean(found) && !association
  const canAsk = none && Boolean(CONTACT_EMAIL)
  const posts = (found?.posts ?? []).slice(0, SHOWN)
  const events = association ? found?.events ?? [] : []
  const name = association?.name || 'Bureau des étudiants'
  const logo = bdeLogoUrl(association)
  return (
    // No floor of its own with a BDE (its row is as high as « Assiduité »
    // beside it needs); without one, the cards' usual height for its note.
    <article className={`widget-card widget-card-visible flex flex-col gap-3 border border-white bg-widget-bg p-4 text-text shadow-md card-corners max-md:p-3 ${association ? '' : 'min-h-[188px] max-md:min-h-[160px]'}`} aria-label={name}>
      <div className="flex min-w-0 items-center gap-[5px]">
        {logo ? (
          <img src={logo} alt="" width="22" height="22" draggable="false" className="mr-[3px] size-[22px] shrink-0 select-none rounded-[6px] object-contain" aria-hidden="true" />
        ) : (
          <img src={bdeIcon} alt="" width="22" height="22" draggable="false" className="mr-[3px] size-[22px] shrink-0 select-none object-contain" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1 truncate text-base font-medium leading-[1.06] text-text-muted max-md:text-[14px]">{name}</span>
        {/* The BDE's own page, « Vie étudiante »: only where there's a
            BDE. Labels in <span>s: the global `button { font: inherit }`
            (index.css). */}
        {association && onOpenPage ? (
          <button
            type="button"
            onClick={onOpenPage}
            className="glass-solid relative -my-1 inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1 rounded-full border pl-3 pr-2.5 text-text transition-[background-color] duration-150 hover:bg-brand-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
          >
            <span className="font-body text-[13px] font-medium leading-none">Voir la page</span>
            <Icon icon="ph:arrow-up-right" className="size-[14px]" aria-hidden="true" />
          </button>
        ) : null}
        {none && onHide ? (
          <button
            type="button"
            onClick={onHide}
            aria-label="Masquer cette carte"
            title="Masquer cette carte"
            className="-my-1 -mr-1 flex size-[28px] shrink-0 cursor-pointer items-center justify-center rounded-full text-text-muted transition-colors hover:bg-text/[0.06] hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
          >
            <Icon icon="ph:x" className="size-[15px]" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {none ? (
        // No BDE on Tafac for this formation: say so, and how to change it.
        <div className="flex flex-1 flex-col items-center justify-center gap-2.5 text-center">
          <p className="m-0 max-w-[30ch] font-body text-[14px] font-medium leading-snug text-text-muted max-md:text-[13px]">
            {r('Ton BDE n’est pas encore sur Tafac, propose-lui de le rejoindre', 'Votre BDE n’est pas encore sur Tafac, proposez-lui de le rejoindre')}
          </p>
          {canAsk ? (
            <a
              href={accessRequestHref(establishment, formationLabel)}
              onClick={onComposeMail ? (event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
                event.preventDefault()
                onComposeMail(accessRequestMail(establishment, formationLabel))
              } : undefined}
              className="glass-solid inline-flex h-[30px] shrink-0 items-center gap-1.5 rounded-full border px-3 font-body text-[13px] font-medium leading-none text-text no-underline transition-[background-color] duration-150 hover:bg-brand-subtle"
            >
              <Icon icon="ph:envelope-simple" className="size-[14px]" aria-hidden="true" />
              Demander l’accès
            </a>
          ) : null}
        </div>
      ) : null}
      {/* At the card's foot, the next event and the posts side by side
          (one over the other where the card is narrow): the cards of a row
          end level (HomeDraftPage), the room left above them. */}
      {association ? (
        <div className="@container mt-auto min-w-0 has-[>div:empty]:hidden">
          <div className="grid min-w-0 grid-cols-1 gap-3 @min-[22rem]:grid-cols-2 @min-[22rem]:gap-4">
            <NextEvent association={association} events={events} />
            {posts.length ? <Posts posts={posts} /> : null}
          </div>
        </div>
      ) : null}
    </article>
  )
}

// « Derniers posts »: the latest posts, a row of three squares; alone
// (no event beside it), five along the card's width.
function Posts({ posts }) {
  return (
        <section className="group/posts flex min-w-0 flex-col gap-2 only:col-span-full max-md:gap-[6px]" aria-label="Derniers posts">
          <h3 className="min-w-0 truncate font-body text-[13px] font-medium leading-none text-text-muted">Derniers posts</h3>
          <ul className="grid grid-cols-3 gap-1.5 group-only/posts:grid-cols-5">
            {posts.map((post, index) => (
              <li key={post.shortcode} className={`min-w-0 ${index >= 3 ? 'hidden group-only/posts:block' : ''}`}>
                <a
                  href={post.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={post.caption ? `Post Instagram : ${post.caption.split('\n')[0]}` : 'Post Instagram'}
                  className="relative block aspect-square overflow-hidden rounded-[8px] bg-text/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
                >
                  <img src={bdeAssetUrl(post.image)} alt="" loading="lazy" draggable="false" className="size-full select-none object-cover" />
                  {post.video ? <Icon icon="ph:play-fill" className="absolute right-[5px] top-[5px] size-[12px] text-white drop-shadow" aria-hidden="true" /> : null}
                </a>
              </li>
            ))}
          </ul>
        </section>
  )
}
