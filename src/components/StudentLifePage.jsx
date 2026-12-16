import { useMemo, useState } from 'react'
import { Icon } from '@iconify/react'
import bdeIcon from '../assets/home-icons/bde.png'
import { themeStyle, useBdeThemeColor } from '../bdeTheme'
import { bdeAssetUrl, bdeLogoUrl, instagramUrl } from '../bdeApi'
import { bdeEventSchedule, bdeEventTile, isForStudents, participantsText, readBdeEvents, upcomingBdeEvents } from '../bdeEvents'
import { useHistorySheet } from '../useHistorySheet'
import { usePageInterval } from '../pageVisit'
import BdeEventSheet from './BdeEventSheet'
import BdeGoingButton from './BdeGoingButton'
import HomePhoneHeader from './HomePhoneHeader'
import { usePhoneViewport } from '../usePhoneViewport'
import { useBdeTitleFont } from '../useBdeTitleFont'

// « Vie étudiante »: the student associations' place (the bureaux des
// étudiants, docs/BDE.md), offered only where the student's formation has
// a BDE (navItems.js). Its top is « Accueil »'s (HomePhoneHeader): the
// BDE's wallpaper as its cover (none: no photo, not the student's), its
// logo where the icons are, its name where the greeting is (in its own
// font, if it picked one) and its bio under it. Under it, the page's
// sections (SECTIONS), one after the other.
//
// The same page is the admin panel's editor (/bde/admin/<id>,
// src/components/admin/BdePageEditor.jsx): there `edit` brings a control
// for each piece, put where the piece is, so what a BDE changes is what its
// students see. None of them is loaded with the app: this page only gives
// them their place.
//
//   edit.cover     the cover's button, over it
//   edit.logo      (logo) => the logo with its button
//   edit.name      the name, typed in place (stands for it in the title)
//   edit.bio       the bio, typed in place
//   edit.sections  { <section's id>: … }: each section's own (below)

// A section of the page: its title, as « Accueil »'s rows title
// themselves, `action` at the row's end (a way out), then its content.
function PageSection({ id, title, action = null, children }) {
  return (
    <section className="grid min-w-0 max-w-[1320px] gap-4 pt-10 max-md:gap-3 max-md:pt-7" aria-labelledby={`student-life-${id}-title`}>
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="m-0 min-w-0 flex-1 truncate font-body text-base font-medium leading-[1.06] text-text-muted max-md:text-[15px]" id={`student-life-${id}-title`}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

// « Derniers posts Instagram »: the BDE's latest posts (the server keeps 6,
// deploy/instagram/fetch.py), each with its caption's first lines, opening
// on Instagram; a row across the page, scrolled sideways on a phone.
// Beside its title, the BDE's account on Instagram, for all its posts.
// Without posts, nothing (to a student). In the editor (`edit`):
// `account`, the account's own control, in that link's place; `empty`,
// what stands for the posts while there are none.
function InstagramSection({ association, posts, edit }) {
  const profile = instagramUrl(association?.instagram)
  if (!posts.length && !edit) return null
  // The label in a <span>: the global `a, button { font: inherit }` (index.css).
  const account = profile ? (
    <a
      href={profile}
      target="_blank"
      rel="noopener noreferrer"
      className="glass-solid inline-flex h-[30px] shrink-0 items-center gap-1 rounded-full border pl-3 pr-2.5 text-text no-underline transition-[background-color] duration-150 hover:bg-brand-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
    >
      <span className="font-body text-[13px] font-medium leading-none">Voir sur Instagram</span>
      <Icon icon="ph:arrow-up-right" className="size-[14px]" aria-hidden="true" />
    </a>
  ) : null
  return (
    <PageSection id="posts" title="Derniers posts Instagram" action={edit?.account ?? account}>
      {posts.length ? (
        <ul className="m-0 grid list-none grid-cols-6 gap-4 p-0 max-md:-mx-3 max-md:flex max-md:snap-x max-md:snap-mandatory max-md:gap-3 max-md:overflow-x-auto max-md:px-3 max-md:pb-2 max-md:-mb-2 max-md:scroll-px-3 max-md:[scrollbar-width:none]">
          {posts.map((post) => (
            <li key={post.shortcode} className="min-w-0 max-md:w-[42%] max-md:shrink-0 max-md:snap-start">
              <a
                href={post.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col gap-2.5 rounded-[14px] text-text no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text max-md:rounded-[12px]"
              >
                <span className="relative block aspect-square overflow-hidden rounded-[14px] bg-text/[0.06] shadow-md transition-transform duration-150 group-hover:scale-[1.02] max-md:rounded-[12px]">
                  <img src={bdeAssetUrl(post.image)} alt="" loading="lazy" draggable="false" className="size-full select-none object-cover" />
                  {post.video ? <Icon icon="ph:play-fill" className="absolute right-2 top-2 size-4 text-white drop-shadow" aria-hidden="true" /> : null}
                </span>
                {/* The caption as one paragraph, its first lines. */}
                <span className="line-clamp-3 px-0.5 font-body text-[13px] leading-[1.35] text-text-secondary [overflow-wrap:anywhere] max-md:text-[12px]">
                  {post.caption ? post.caption.replace(/\s+/g, ' ').trim() : 'Post Instagram'}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : edit.empty}
    </PageSection>
  )
}

// The events shown before « Afficher tout ».
const EVENTS_SHOWN = 6

// An event's card: its first day on a tile in the BDE's theme colour, its
// title, when and where, the first lines of its description, « J'y vais »
// in its bottom right corner (BdeGoingButton, how many go beside it). Pressed, its sheet (or, in the editor, its
// form: `onOpen`): the whole card is that button (stretched over it), but
// « J'y vais », which lies over it. `editable`: the editor's mark on it
// (a dashed frame, a pencil), and how many go in place of « J'y vais ».
function EventCard({ event, now, onOpen, editable = false }) {
  const tile = bdeEventTile(event)
  const { time, oneDay, until } = bdeEventSchedule(event)
  return (
    <div className={`bde-event-card widget-card widget-card-visible relative isolate flex w-full min-w-0 items-start gap-3.5 border bg-widget-bg p-3.5 text-left text-text card-corners-sm ${editable ? 'bde-editable-card' : ''}`}>
      <button
        type="button"
        className="bde-event-card-open absolute inset-0 z-0 cursor-pointer rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
        onClick={() => onOpen(event)}
        aria-label={editable ? `Modifier « ${event.title} »` : event.title}
      />
      {event.internal ? <span className="bde-internal-stripes" aria-hidden="true" /> : null}
      <span className="bde-event-tile pointer-events-none" aria-hidden="true">
        <span className="bde-event-tile-weekday">{tile.weekday}</span>
        <span className="bde-event-tile-day">{tile.day}</span>
        <span className="bde-event-tile-month">{tile.month}</span>
      </span>
      <span className="pointer-events-none flex min-w-0 flex-1 flex-col gap-1 self-stretch pt-0.5">
        <span className="line-clamp-2 font-body text-[16px] font-semibold leading-[1.25] [overflow-wrap:anywhere]">{event.title}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 font-body text-[13.5px] font-medium leading-[1.35] text-text-muted">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Icon icon={oneDay ? 'ph:clock' : 'ph:calendar-blank'} className="size-[15px] shrink-0" aria-hidden="true" />
            {oneDay ? time : until}
          </span>
          {event.wide ? (
            <span className="inline-flex items-center gap-1">
              <Icon icon="ph:buildings" className="size-[15px] shrink-0" aria-hidden="true" />
              Tout l’établissement
            </span>
          ) : null}
          {event.internal ? (
            <span className="bde-internal-pill">
              <Icon icon="ph:lock-simple-fill" className="bde-event-lock size-[11px] shrink-0" aria-hidden="true" />
              Interne
            </span>
          ) : null}
          {event.place ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <Icon icon="ph:map-pin-simple" className="size-[15px] shrink-0" aria-hidden="true" />
              <span className="truncate">{event.place}</span>
            </span>
          ) : null}
          {editable && event.goingCount !== null && !event.internal ? (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Icon icon="ph:users-three" className="size-[15px] shrink-0" aria-hidden="true" />
              {participantsText(event.goingCount)}
            </span>
          ) : null}
        </span>
        {event.description ? (
          <span className="line-clamp-2 whitespace-pre-line font-body text-[13px] leading-[1.35] text-text-secondary [overflow-wrap:anywhere]">{event.description}</span>
        ) : null}
        {editable ? null : <BdeGoingButton event={event} now={now} countFirst className="pointer-events-auto mt-auto self-end pt-1.5" />}
      </span>
      {/* The pencil opens it too (the card's own button, stretched over
          it, says it to a screen reader and the keyboard: this one is
          for the pointer only). */}
      {editable ? (
        <button
          type="button"
          className="bde-edit-dot glass-solid absolute -right-2 -top-2 z-[1] size-[28px] border"
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => onOpen(event)}
        >
          <Icon icon="ph:pencil-simple" className="size-[14px]" />
        </button>
      ) : null}
    </div>
  )
}

// « Événements à venir »: the BDE's events not over yet, in order, as
// cards (a column on a phone), each opening its sheet (BdeEventSheet). The
// first EVENTS_SHOWN, then « Afficher tout ». Without any, nothing (to a
// student). In the editor (`edit`): `add`, the way to add one, at the
// title's end; `open(event)`, its form; `empty`, what stands for them
// while there are none.
function EventsSection({ association, events, edit, asStudent = false }) {
  // The BDE's theme colour, on its date tiles (src/bdeTheme.js).
  const theme = themeStyle(useBdeThemeColor(association))
  // The time, every few minutes while the page is shown: an event over
  // leaves the list.
  const [now, setNow] = useState(() => Date.now())
  usePageInterval(() => setNow(Date.now()), 5 * 60 * 1000)
  // Its own: another BDE's for the whole establishment is in the planning,
  // not on this BDE's page. One internal to the BDE: only its team gets
  // it (the server's answer, the editor's list), and see it here, marked;
  // never in the page as a student has it (`asStudent`: the editor's
  // preview).
  const upcoming = useMemo(() => upcomingBdeEvents(readBdeEvents(events).filter((event) => (asStudent ? isForStudents(event) : !event.from)), now), [events, now, asStudent])
  const [showAll, setShowAll] = useState(false)
  const sheet = useHistorySheet('tafacBdeEventSheet')
  const [opened, setOpened] = useState(null)
  if (!upcoming.length && !edit) return null
  const shown = showAll || edit ? upcoming : upcoming.slice(0, EVENTS_SHOWN)
  const open = (event) => {
    if (edit) {
      edit.open(event)
      return
    }
    setOpened(event)
    sheet.open()
  }
  return (
    <PageSection id="events" title="Événements à venir" action={edit?.add ?? null}>
      {upcoming.length ? (
        <>
          {/* In the editor, room between the cards for their frames. */}
          <ul style={theme} className={`m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(300px,1fr))] p-0 max-md:grid-cols-1 ${edit ? 'gap-5' : 'gap-4 max-md:gap-2.5'}`}>
            {shown.map((event) => (
              <li key={event.id} className="flex min-w-0">
                <EventCard event={event} now={now} onOpen={open} editable={Boolean(edit)} />
              </li>
            ))}
          </ul>
          {shown.length < upcoming.length ? (
            <button type="button" className="glass-solid inline-flex h-[34px] cursor-pointer items-center gap-1 justify-self-start rounded-full border px-3.5 text-text" onClick={() => setShowAll(true)}>
              <span className="font-body text-[13px] font-medium leading-none">Afficher tout ({upcoming.length})</span>
              <Icon icon="ph:caret-down" className="size-[14px]" aria-hidden="true" />
            </button>
          ) : null}
        </>
      ) : edit.empty}
      {sheet.isOpen && opened && association ? <BdeEventSheet event={opened} association={association} onClose={sheet.close} /> : null}
    </PageSection>
  )
}

// The page's sections under its top, in this order. Each one is given the
// BDE, its posts, its events and, in the editor, its own controls (`edit`,
// what BdePageEditor's `sections` has under its id); one with nothing to
// show a student renders nothing. A new part of a BDE's page (its links…)
// is a section added here, and its controls there.
const SECTIONS = [
  { id: 'events', Section: EventsSection },
  { id: 'instagram', Section: InstagramSection },
]

function StudentLifePage({
  association = null,
  posts = [],
  events = null,
  establishment = null,
  showUniversityLogo = true,
  logoSource = 'establishment',
  userName = '',
  profilePhotoSrc = null,
  onOpenAccount = null,
  showAdministration = false,
  edit = null,
  asStudent = false,
}) {
  const isPhone = usePhoneViewport()
  const wallpaperSrc = bdeAssetUrl(association?.wallpaper)
  const titleFontFamily = useBdeTitleFont(association?.titleFont)
  const logo = bdeLogoUrl(association)
  const size = isPhone ? 48 : 60
  const badge = (
    <img
      src={logo ?? bdeIcon}
      alt=""
      width={size}
      height={size}
      draggable="false"
      className={`block select-none object-contain ${logo ? 'rounded-[14px] bg-widget-bg shadow-md' : ''}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
  return (
    <section className="student-life-page w-full grid pt-4 px-6 pb-6 4xl:pt-5 max-md:px-3 max-md:pt-3 max-md:pb-5" aria-labelledby="student-life-page-title">
      <HomePhoneHeader
        wide={!isPhone}
        greeting={edit?.name ?? (association?.name || 'Vie étudiante')}
        showAdministration={showAdministration && !edit}
        wallpaper={wallpaperSrc ? { src: wallpaperSrc } : null}
        briefing={edit?.bio ?? (association?.bio ? <span className="whitespace-pre-line">{association.bio}</span> : null)}
        badge={edit?.logo ? edit.logo(badge) : badge}
        titleId="student-life-page-title"
        titleFontFamily={titleFontFamily}
        coverAction={edit?.cover ?? null}
        emptyPhoto={Boolean(edit?.cover) && !wallpaperSrc}
        establishment={establishment}
        showUniversityLogo={showUniversityLogo}
        logoSource={logoSource}
        userName={userName}
        profilePhotoSrc={profilePhotoSrc}
        onOpenAccount={onOpenAccount}
      />
      {SECTIONS.map((section) => (
        <section.Section key={section.id} association={association} posts={posts} events={events} edit={edit?.sections?.[section.id] ?? null} asStudent={asStudent} />
      ))}
    </section>
  )
}

export default StudentLifePage
