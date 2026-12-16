# Bureaux des étudiants

Tafac's first data of its own: the student associations (BDE), who runs
them, and who runs the admin panel. Nothing of a university's: tonAPI is
asked nothing.

## Where it lives

- **Database:** SQLite, `<DATA_DIR>/tafac.db` on tafac.fr (`./data/tafac.db`
  on the dev server). Made at the server's start, its tables brought up to
  date then (`back/crates/tafac-bde/src/store.rs`, `PRAGMA user_version`).
  Nothing else holds this data: back it up (« Backups » below), with the
  script, never by copying the file while the server runs.
- **Server:** the `tafac-bde` crate (`back/crates/tafac-bde`), mounted by
  the gateway under `/__ent_auth/bde/*` for a session it holds. Its routes
  are listed at the top of its `lib.rs`. Only tafac.fr's server carries it
  (the gateway's `server` feature). One connection serves everyone, behind
  a lock held for a request's queries only (what is read from the disk,
  the Instagram posts and their images, is read once it is let go), and
  the gateway asks it off its async workers (`off_the_workers`,
  `gateway/mod.rs`): a slow query holds up the BDEs' requests, not the
  students' others.
- **The apps** (iOS, desktop) run their own gateway, without the database:
  nothing of the BDEs answers nor shows there (« The switch », as on a
  server where they are closed). Still to do: the apps asking tafac.fr for
  it.
- **Page:** `src/bdeApi.js`; the « Bureau des étudiants » card on
  « Accueil » (`src/components/WidgetBde.jsx`: its next event, its latest
  posts, « Voir la page » to « Vie étudiante »); the admin panel at
  `/bde/admin` (`src/components/admin/`, not in the apps; the gateway
  serves it and `/bde/admin/<id>` as pages of the app, `own/shell.rs`),
  its look in `src/overrides/admin/` (`theme.css`, and `editor.css` for a
  BDE's page).
- **The demo account** has no BDE and no role: the page answers it so
  itself (`src/demoServer.js`), as the server would.

## The switch

The BDEs are behind one setting of tafac.fr's server, `BDE_ENABLED`, so a
release can carry them to every platform closed, and they open later
without another release.

- **Closed** (unset, or anything but `1`; open by default in front of the
  development server only): the server doesn't open the database (none is
  made), `/__ent_auth/bde/*` answers `404 { ok: false, disabled: true,
  feature: 'bde' }` to anyone, signed in or not (`gateway/mod.rs`), and
  its session check says nothing of them. The page then shows nothing of
  them (`src/bdeEnabled.js`):
  - no card on « Accueil », nor its switch in Réglages › Accueil
    (`dashboardWidgets.js`, `HomeDraftPage.jsx`);
  - no BDE for the student: no « Vie étudiante », none of their events in
    the planning nor in the calendar file, nothing read from what was kept
    while they were open (`useStudentBde.js`);
  - no rights: no « Administration », no « Nouvel événement » in the
    planning (`useCanAdminister.js`);
  - `/bde/admin` and an invitation's link leave for Tafac's own page
    (`leaveIfClosed`);
  - the privacy policy is the one of before the BDEs, word for word, with
    its date (`PrivacyPolicyPage.jsx`: every passage about them hangs on
    the switch).
- **Open** (`BDE_ENABLED=1`): the database is opened, the routes answer,
  and `GET /__ent_auth/session` carries `bdeEnabled: true`, signed in or
  not. The page keeps the last answer (`localStorage`, `l-ent:bde-enabled`)
  and starts from it; a page already open follows at its next session
  check (a reload).
- **To open them on tafac.fr:** in lent-tom's console, add `BDE_ENABLED=1`
  to `/root/.env`, then `docker compose up -d lent`. The server is back in
  a few seconds and the sessions stay (they are in the students' cookies).
  Its log says `[tafac] bde: open` (or `closed`). To close them again: take
  the line out, the same command. What the database holds stays in the
  volume, untouched while closed.
- **The apps** never have them, whatever tafac.fr says: their own server
  has no such data. Opening the BDEs on tafac.fr changes the website only,
  until the apps ask tafac.fr for them.
- **Before opening:** the server's steps of « Deploying » (the data
  volume, `BDE_ATTENDANCE_SECRET` set before the first « J'y vais »,
  `TAFAC_ADMINS`, the backups), and the privacy policy's wording approved:
  opening shows it.

## The admin panel

`/bde/admin` lists the BDEs (an admin: every one, a new one, the roles; a
responsable or a secretary: theirs). `/bde/admin/<id>` is one BDE's page,
changed in place (« The editor » below). A responsable or secretary of one
BDE only (not an admin) has no list: `/bde/admin` takes them straight to its page, and its way back goes
to Tafac rather than to the list. The Instagram account is a username, « @name » or
the profile's address, kept as the username (Instagram's rule: letters,
digits, « . », « _ », 30 at most, no « . » first or last nor two in a
row). Its latest posts show on the card and on the page (« Instagram
posts » below).

### The editor

`/bde/admin/<id>` (`src/components/admin/BdePageEditor.jsx`) shows the
BDE's « Vie étudiante » page as its students see it, and each piece is
changed where it sits. It is the students' own component
(`StudentLifePage`), given an `edit` object: a control for each piece,
which the page puts where the piece is. The controls are loaded with the
panel only, never with the app.

| Piece | Changed with |
| --- | --- |
| Cover | « Modifier la couverture », over it: a photo, or none. The recommended size (1920 × 640 px) is said in the button's menu |
| Logo | the round camera on its corner: a picture, or none |
| Name | typed in place; Enter or leaving it saves, Escape gives it back |
| Name's font | « Apparence » in the panel (`FontPicker.jsx`) |
| Theme colour | « Apparence » in the panel: « Automatique » (its logo's, the default), a ready colour or any other (« Its theme colour » below) |
| Bio | typed in place, its letters counted (200 at most) |
| Instagram account | the pill with its name, where « Voir sur Instagram » is; asked in the section's empty slot while there is none |
| Events | « Ajouter » at « Événements à venir »'s title's end (« Ajouter un événement » in its empty slot); each card, framed and with a pencil, opens its form in a sheet (« Its events » below), « Supprimer » there. Each card says how many go (« 42 participants », « J'y vais » below) |

- Every change is sent as it is made (the same requests as before:
  `PATCH /admin/associations/<id>`, `PUT …/title-font`) and the page shows
  what the server kept. « Enregistré » says so; a refusal is said at the
  window's foot.
- A text typed in place (`InPlaceText.jsx`) keeps the page's letters, to
  the pixel: a hidden copy of the text sizes the box, the field lies over
  it, and the dashed frame is drawn round it out of the flow. While it is
  typed in, « Annuler » and « Enregistrer » hang under it and what follows
  moves down to make room.
- Three marks, all in the panel's blue: a dashed frame is a text to type,
  a round camera a picture to replace, a pill with a blue icon a value to
  pick (the font, the account).
- Without a cover the editor keeps the cover's room, drawn as an empty
  slot; the students' page has none (« Aperçu » shows it so).
- « Aperçu » takes the controls away: the page as a student has it. On a
  computer, « Téléphone » shows it as on a phone: the page alone
  (`/bde/admin/<id>?apercu`, `BdePagePreview`) in a frame the width of
  one, so it lays itself out as there.
- The posts shown are the students' (`GET /association`, asked for the
  BDE's place). The server answers a BDE to its own university's people
  only: an admin from another university edits its page without its
  posts.
- Around the page is the editor's own panel, where the app has its
  sidebar, so the page lies as its students have it (its cover under the
  panel): the way back, where the BDE is, « Modifier » and « Aperçu »,
  and what isn't one spot of the page: « Apparence » (the theme colour,
  the name's font), « Équipe » (« Who is who » below), and for an admin
  « Supprimer ce BDE ». On a phone it is a bar over the page, the rest in
  a sheet (« Réglages »).
- A secretary has the events' controls only: the rest of the page is as
  a student has it, and the panel holds no « Apparence » nor « Équipe »
  (nor, on a phone, « Réglages »).

A new part of a BDE's page is a new section: see « Its sections » below.

### Its theme colour

What its events wear (the planning's cards, the date tiles on « Vie
étudiante », the event's sheet), pastel as a course's colour
(`src/bdeTheme.js`, `--accent` and `--accent-dark` as `eventAccents.js`):

- the one the BDE picked (`themeColor`, `#rrggbb`, step 7 of the
  database; `PATCH` with `null` goes back to automatic);
- else its logo's: worked out in the browser from the logo tafac.fr
  serves (its colourful pixels grouped by hue, the most present group's
  average, brought to a course colour's strength), kept per logo address
  in `localStorage` (`l-ent:bde-theme:<address>`);
- else, without a logo or with one of greys only, a warm coral
  (`BASE_THEME_COLOR`, `#ef7a5b`).

## Who is who

A person is their university's id and the login their Tafac session holds,
lower case: `univ-rennes:jdoe`. The panel shows each person their own when
they open `/bde/admin`.

| Role | Said | May |
| --- | --- | --- |
| `admin` | Admin | everything: add, rename, move or remove a BDE; give and take away roles |
| `bde_manager` | Responsable | one BDE's page (its name, logo, cover, name's font, bio, Instagram account), its events, and its team: add and remove its secretaries and members |
| `bde_secretary` | Secrétaire | one BDE's events (add, change, remove, their numbers); nothing else of its page |
| `bde_member` | Membre | nothing in the panel: sees the BDE's internal events in their planning |

Each role has its picture in the panel (`src/assets/bde-roles/`,
`admin/roleIcons.js`): the responsable's coral trefoil, the secretary's
green pair, the member's blue ball.

The three of a BDE are its team; each sees its internal events (« Its
events » below). One role per person and BDE (409 `duplicate`): to change
one, take it away and give the other. A BDE's role is given to a person
of its university.

A BDE's team is given in its editor (« Équipe »,
`/admin/associations/<id>/team`): its responsable adds and removes its
secretaries and members, and changes one's role (a row's menu); only an
admin adds, removes or names a responsable. **Two responsables at most**
per BDE (`MAX_MANAGERS`, 409 `too_many_managers` by every way in: the
team, « Rôles », a role changed, a link made or used; « Responsable »
greyed out, « Complet », once there are two). An admin also gives every
role from the list's « Rôles » (`/admin/roles`).

### Invitation links

No one knows a student's login, and no directory gives it: at Rennes the
webmail's address list has the mail account's `uid` (`tom.heliere`), not
the CAS login (`theliere`), and the portal's people search answers
nothing to a student (tried 2026-12-10). So a BDE's team is joined by a
link: « + » by « Équipe », a role, « Créer un lien », copied.

- **The link:** `/bde/rejoindre/<token>` (`JoinTeamPage.jsx`, loaded alone
  as the panel is; the gateway serves it as a page of the app,
  `own/shell.rs`). The token is 24 random bytes, base64url; kept as it is
  (step 13, table `invitations`) so its BDE can copy it again. One per BDE
  and role: « Nouveau lien » makes another and the last stops working,
  « Désactiver » closes it. Open 7 days (`INVITATION_DAYS`).
- **Who:** a member's link is for anyone of the BDE's university (it
  counts who joined); a secretary's or a responsable's for one person,
  gone once used. A responsable makes the secretaries' and the members';
  only an admin a responsable's. Another university's student: 403
  `other_university`.
- **Joining:** the page reads the link (`GET /invitations/<token>`: the
  BDE, the role, the role the student already has there), then
  « Rejoindre l'équipe » (`POST`): the role given as by whoever made the
  link (`granted_by`). Already in the team: nothing changes. Who joins is
  the session's login: no one types anyone's.
- **Signed out:** « Se connecter » keeps the link's address for the tab
  (`sessionStorage`, `src/bdeJoinReturn.js`, only a link's own address)
  and the app opens it again once signed in.
- **The apps:** not there (no database), as the panel.

The first admins are set on the server, and the panel can't remove them:

```sh
TAFAC_ADMINS=univ-rennes:jdoe,univ-rennes-2:other
```

On the dev server, put it in `.env.local` and restart `npm run dev`.

## A BDE

One per place: a formation of an establishment (« BUT MMI » at `iutlan`),
a whole establishment, or (for a university without establishments in its
settings) the whole university. A student gets their formation's, else
their establishment's, else their university's.

The panel offers the places from the admin's university's planning: its
tree of groups, the first level the establishments (named by the
university's `establishments` settings, as the student's is detected), the
second the formations, as a student's group names theirs (`programLabel`).
A formation is kept as its slug (`src/formationSlug.js`, « but-mmi »), the
one the home card sends, and its name. When the planning doesn't answer,
the establishments of the settings alone, without formations. The logo is sent by the page shrunk to 256 pixels (WebP, else
PNG) and kept in the database, 64 kB at most; PNG, JPEG and WebP only.

## Security

- **Who asks:** the gateway's session (encrypted cookie, HttpOnly, Secure
  on tafac.fr, SameSite=Lax), made at a university sign-in. Nobody signed
  in: 401. A session signed in to read only (Tafac's MCP server): 403.
- **What they may do:** asked of the database at each request
  (`Bde::rights`, `Rights`), never of the page. A role taken away stops at
  the next request. A responsable can't move their BDE, make another, or
  give a role beyond its secretaries and members; a secretary touches its
  events only; a member nothing.
- **Changes:** only from Tafac's own page (Sec-Fetch-Site, as the mail's
  writes: 403 otherwise) and said to be JSON (415 otherwise), on top of
  SameSite=Lax. Reads go anywhere a session goes.
- **Whose BDE:** the session says the university and the login. The
  establishment and the formation are what the student's page sends
  (`?establishment=&formation=`, from the group they picked): the server
  takes them as said. It can't check them cheaply: what the gateway knows
  of a student's establishment is tonAPI's guess, kept in memory only
  (lost at a restart, looked for at the first question, sometimes not
  found), under tonAPI's own names (« iut-lannion », « autres » for every
  other one at Rennes, none where a university has no establishments
  there), and it knows no formation at all. So a student who writes the
  request by hand can read another BDE's page and events **of their own
  university** (never another university's), say « J'y vais » to them,
  and be counted under a formation that isn't theirs: the numbers a BDE
  reads by formation are as students declare them. Nothing private is
  behind it (a BDE's page is its university's students' to see), and
  « J'y vais » stays once per login and event whatever is sent.
- **« J'y vais »:** kept as an HMAC under a key the database doesn't hold
  (« J'y vais » below); only the student's own state and the counts are
  answered, and no route answers who goes. The key is the limit: whoever
  holds both it and the database (who runs the server) can work out
  whether a given login marked a given event.
- **Input:** SQL parameters bound, never written into a query; names 80
  characters at most; an event checked whole (« Its events » below); a
  body 768 kB at most (the gateway's `body_limit` for BDE requests).
- **Logos:** PNG, JPEG or WebP, their first bytes checked to be one, 64 kB
  at most, sent with `X-Content-Type-Options: nosniff`. No SVG (it could
  hold a script).
- **Not there yet:** a log of who changed a BDE (only roles say who gave
  them); a limit on requests. Any admin can make another admin: give the
  role to few people.

## « Vie étudiante »

A page of its own (`src/components/StudentLifePage.jsx`): « Accueil »'s
header with the BDE's cover (its wallpaper), logo, name and bio, then its
sections, the first one « Derniers posts
Instagram », its latest posts (the 6 the server keeps, the card's own), each with its caption's first lines, in a
row, scrolled sideways on a phone, and « Voir sur Instagram » beside its title (the account, when the BDE set one). Offered only to a student who has a BDE: their formation's, else their
establishment's or university's, the one the card shows
(`src/useStudentBde.js`, the last answer kept so the menu doesn't flicker:
`l-ent:bde-association`, `src/bdeKept.js`, read back only for the same
university, login, establishment and formation, and dropped at each
sign-in and sign-out).
In the sidebar after « Assiduité »; on a phone, not on the tab bar (full)
but a tile first in « Accueil »'s « Applications », as any page the bar
leaves out (`navItems.js`, `getTabBarLeftOut`).

Top right of its header, for an admin of the panel or a BDE's responsable
or secretary (`/bde/me`, `src/useCanAdminister.js`; the website only): « Administration »,
the way into the panel (`/bde/admin`). It used to be on « Accueil »; an
admin whose own formation has no BDE has no « Vie étudiante », and goes
to `/bde/admin` by its address.

### Its sections

Under its header the page is a list of sections (`SECTIONS` in
`StudentLifePage.jsx`), drawn in order. A section is a component given the
BDE, its posts and, in the editor, its own controls (`edit.sections.<id>`
in `BdePageEditor.jsx`); with nothing to show a student it renders
nothing, and in the editor it shows an empty slot instead, with what
fills it. To add one (the BDE's events, its links…):

1. write its component in `StudentLifePage.jsx` (in `PageSection`, which
   gives it its title and its row) and add it to `SECTIONS`;
2. give it its controls in `BdePageEditor.jsx`'s `sections`, and what its
   empty slot asks for;
3. its data: a field of the BDE (`PATCH /admin/associations/<id>`,
   `tafac-bde`) or, as the posts and the events, a list answered with
   `/association`.

### Its events

A BDE's events, made in the editor by its admins, responsables and
secretaries, shown to
its students on « Vie étudiante » (« Événements à venir », the first
section: those not over, as cards, 6 then « Afficher tout ») and in their
planning, among their classes. Pressed, an event opens its sheet
(`BdeEventSheet.jsx`): its BDE, its title, when, where, what it says, and
from the planning a way to « Vie étudiante ».

**For the whole establishment** (« Pour tout l'établissement » in its
form, `wide`; step 10 of the database): every student of the BDE's
establishment sees it in their planning (and its `.ics`), whatever BDE
they have, or none, under that BDE's name, logo and colour (`from` on the
event in `GET /association`), and may say « J'y vais ». Not on their own
BDE's page nor on « Accueil »'s card: those are their BDE's. A BDE of no
establishment: the whole university. Only such an event's numbers say the
formations its participants come from (the others' are their BDE's own
students): the server keeps the formation for them only.

**Internal to the BDE** (« Interne » at the top of its form, `internal`; step
11 of the database): a meeting of the bureau, say. Only the BDE's team
(its responsables, secretaries and members) see it, in their planning
(and its `.ics`), wherever their own formation is: `GET /association`
adds the internal events of every BDE they are of (with `from` when it
isn't the BDE they resolve to). Never its students, nor admins who aren't
of it;
on « Vie étudiante » for them too (their own BDE's page, striped and
marked « Interne »), never on « Accueil »'s card nor in the editor's
preview (the page as a student has it, `asStudent`); no « J'y vais » (`going` left out, the
route answers 404) and so no numbers. Never `wide` too (400 `invalid`).

- **What an event is** (`tafac-bde/src/events.rs`, table `events`, step 6
  of `store.rs`): a title (80 characters), a start and an end, or whole
  days (its first and its last), a place (80, optional), a description
  (500, a few lines, optional), a ticket link (« Billetterie », step 14,
  `ticketUrl`, optional: an https address of a named host, no login in
  it, 300 characters at most, « https:// » added when left out; anything
  else refused, 400 `invalid`, and the page keeps only an https one
  whatever it is answered). Its end after its start, 14 days long at
  most, not over when it's sent, starting within a year. A BDE holds 30
  events not over yet at most (409 `too_many_events`). Who made it is
  kept (`created_by`), never sent. Removed with its BDE.
- **Times:** UTC milliseconds; whole days as days (« 2026-12-12 »), so a
  day is the same day wherever it's read. The editor's form turns what is
  typed in the browser's clock into them (`src/bdeEvents.js`, checked as
  the server does).
- **Who sees them:** the students `/association` answers that BDE to,
  with it (`events`: those not over, and those over within 31 days for
  the planning's past weeks, 60 at most), the very answer of « Accueil »'s
  card and « Vie étudiante » (`src/useStudentBde.js`): the three always
  agree. No route gives a BDE's events by its number outside the panel's
  (`/admin/associations/<id>/events`, its admins, responsables and
secretaries). Asked
  again when the page comes back after 15 minutes (the iOS app stays
  open).
- **In the planning** (`PlanningPage.jsx`, `src/bdeEvents.js`): each event
  an entry a day it spans (`kind: 'bde'`), merged with the classes on the
  student's own planning, never on a room's or a person's. The day and
  week views (`PlanningBdeEvent.jsx`): a card in the BDE's wash (pink to
  the BDE's theme colour, a dashed line, `overrides/planning/bde-events.css`), its logo and
  name, its hours written in it; an evening past 22:00 kept at the grid's
  foot, its night after left to it; a whole day along the top of its day,
  over the hours. The list too. Their own sheet, menu (« Voir le détail »,
  « Afficher le jour », « Copier ») and no course's colour: the classes'
  colours, occurrences, shared image, analytics and the « Prochain cours »
  card and iOS widget stay the classes' alone. An event isn't a class for
  the planning's states either (`src/planningStates.js`): a week whose
  timetable failed or is still loading says so, with its « Réessayer »,
  even with a BDE's event on it.
- **Its ticket link:** a « Billetterie » row on its sheet, with the
  site's name (« helloasso.com »), opened in a new tab (`noopener
  noreferrer`: the ticket site learns nothing of the page). Tafac only
  holds the link; the sale is the site's.
- **In the `.ics` export** (`usePlanningExport.js`, `planningIcs.js`), on
  the student's own planning only: the BDE's events over the exported
  days with the classes, each its own UID (from its id, so importing
  again updates it), a whole day as DATEs, the BDE's name and the
  description in DESCRIPTION (and its ticket link, also as `URL`),
  `CATEGORIES:BDE`.
- **Every university the same:** Tafac's own data, nothing asked of the
  timetable's source (ADE, TEMPO, ScoDoc's groups); the BDE is the one
  the student's establishment and formation resolve to, as for the card.
- **Added from the planning:** for an admin of the panel or the BDE's
  responsable or secretary, a right click (a long press on a touch screen) on the empty
  hours of their own planning (the day and week views, not a room's or a
  person's) offers « Nouvel événement du BDE »: the editor's form
  (`admin/BdeEventForm.jsx`, loaded only then:
  `admin/PlanningEventCreator.jsx`), at that day from the half hour
  pressed, two hours long. Kept, the student's BDE is asked again, so it
  shows at once. Who may is asked of `/bde/me` (`useCanEditBde`,
  `src/useCanAdminister.js`); the server checks it again, as for the
  editor's. The website only.
- **On « Accueil »:** the card shows the next event (the first not over,
  one under way included) above « Derniers posts »: its first day on the
  date tile of « Vie étudiante » (smaller), in the BDE's theme colour, its
  title, when and where, « J'y vais » in its bottom right corner. Pressed,
  its sheet. Nothing when there's none to come.
- **The apps:** no database there (« Where it lives »): no events until
  they ask tafac.fr.

### « J'y vais »

A student says they go to an event: a button in the bottom right corner
of its card on « Vie étudiante », of its sheet, and of the next event on
« Accueil »'s card (`BdeGoingButton.jsx`); pressed again, they don't.
Students never see how many go: that is the BDE's, in its editor (« 42
participants » on each card, « Participants » over the event's form).
Nothing for an event over.

- **Kept on tafac.fr** (step 8 of `store.rs`, table `attendances`), so it
  follows the student from a device to another. A row is the event and an
  HMAC-SHA256 of the event and the person (`event\nuniversity:login`),
  under a key made from the server's `BDE_ATTENDANCE_SECRET`, else from
  its `SESSION_SECRET` (`attendance_secret`, `with_attendance_secret`;
  never in the database): a copy of `tafac.db` alone gives no login back,
  and the same student is another key at each event, so nothing in it
  links two of their marks. With the key **and** the database, a given
  login's mark can be worked out again: that is how a student's own state
  is read, and what whoever runs the server could do for a list of logins.
  No name; since step 9, the day they said it (UTC days, no time) and, for
  an event for the whole establishment only, the formation their page said
  (as they resolve their BDE; « Security »: not checked). Gone with the
  event (and its BDE), taken back by the student at any time, and
  forgotten once the event is over: at the first `GET /association` or
  « J'y vais » of any student after it, an hour apart at most (so within
  the hour on a server students use; nothing runs on a clock of its own).
  A backup keeps it as long as the backup lives (« Backups »).
- **What leaves the server:** to a student, their own state only:
  `GET /association` gives each event `going` (asked in one query for all
  the events they see), and the `PUT` answers `{ going }`; never how many
  go. To the BDE (its responsables and secretaries, and Tafac's admins), the editor's
  `GET /admin/associations/<id>/events` gives each event:
  - `goingCount`: how many go, **exact and as it stands now**, one or two
    included (the BDE plans with it: rooms, drinks, buses). Someone who
    watches it move can tell a mark was just made, not whose;
  - once some go, `attendance` (`attendance.rs`), always in groups of 3 or
    more: for an event for the whole establishment, the formations with 3
    or more (the rest together as « Autres formations » when they make 3,
    else only said to be fewer); the sign-ups by day (a day under 3 added
    to the next; none under 3 in all). Under 3 in all, the total alone.

  No route answers who goes, to anyone: not to the BDE's team, not to
  Tafac's admins. The privacy policy says all of this in the same words
  (`src/components/PrivacyPolicyPage.jsx`, « Les bureaux des étudiants »):
  change the two together.
- **Said** with `PUT /association/events/<id>/going?establishment=&formation=`
  `{ going }`: only for an event of the BDE the student resolves to (the
  rule of reading its events; 404 for any other, so an event's number says
  nothing of another BDE's), refused once it is over (409 `event_over`;
  taken back at any time). Once per student and event, whatever is sent.
  From Tafac's own page only, as every change (« Security »).
- **On the page** (`src/useStudentBde.js`: `markGoing`, `useBdeGoing`):
  shown at once, then as the server answers (back as it was on a
  refusal, said beside the button), in the kept answer, so the card, the
  page, the planning and an open sheet say the same. Said again before
  the answer came (the card and the sheet at once): only the answer to
  the latest is shown. The button goes when the event ends, the page
  still open.
- **Its secret:** `BDE_ATTENDANCE_SECRET` (32 bytes at least,
  `openssl rand -base64 32`; the server refuses a shorter one), so the
  sessions' secret can be renewed without touching the marks. Unset,
  `SESSION_SECRET` is used, as before it had its own: nothing changes for
  the marks already kept. Whichever is in use, another value makes the
  marks already kept no one's: each student's own shows off again, the
  counts keep them until their event is over (a student who says it again
  counts twice meanwhile). So set it once, and when it must change, change
  it when no event with marks is to come.

### Notifications

Wanted: « Nouvel événement de ton BDE » when one is added, and a reminder
about an hour before each event the student goes to.

- **Done:** what they say and when, pure and tested
  (`src/bdeNotifications.js`): `bdeEventReminders` (an hour before, a
  whole day's at 08:00 of its first day; « À 18:30 · Le Pixie »), and
  `newBdeEventNotices` (the events a refresh brings that weren't seen; the
  first time, nothing is told, as for the app's other kinds). Réglages ›
  Notifications has « Événements du BDE » (`iosNotificationKinds.js`), for a
  student with a BDE, shown only once the app's answer to
  `POST /__ios/notifications` carries `bde` (none does yet; the
  development's simulation does).
- **Missing: the BDE's events in the apps.** The iOS and desktop apps run
  their own gateway, without the database, and sign in to the university
  themselves: tafac.fr has no session of theirs, so `/__ent_auth/bde/*`
  answers 404 there, the app has no events, and nothing can be planned.
  The piece of work, not done here:
  1. a session of tafac.fr for the app: at its sign-in, the app proves to
     tafac.fr who the student is (tafac.fr asks the university's CAS for
     a service ticket of its own, as the website's sign-in does, or the
     app's gateway passes on one it got), and keeps a token of tafac.fr's
     (a bearer, not a cookie), the same `university:login` as the website's;
  2. the app's gateway answering `/__ent_auth/bde/*` by asking tafac.fr
     with it (the page unchanged), and the routes taking the bearer as the
     session (a header no page of another site can send);
  3. the app's check (`notifications.rs`) asking `/association` too:
     `newBdeEventNotices` there (in Rust, or the page's answer kept as for
     the planning's), and the reminders planned as local notifications
     with a time (the plugin's `UNCalendarNotificationTrigger`, a new
     command beside `finish`), planned again at each check and each
     « J'y vais », the ids staying the event's;
  4. its answer carrying `bde`, so the switch shows.
- **Web push: not built.** No groundwork: the service worker is Workbox's
  (`vite-plugin-pwa`, `generateSW`), no push handler, no VAPID keys, no
  store of subscriptions on the server. It would need all four, a worker
  of our own (`injectManifest`), and a job on tafac.fr sending at the
  reminder's time; iOS only delivers it to an installed PWA.

### Its page

What a BDE sets for its « Vie étudiante » page, on the page itself (« The
editor » above): a cover (its wallpaper),
shrunk in the browser (1920 pixels wide at most, WebP, 480 kB at most; the
server keeps 512 kB and reads a BDE request of 768 kB, the gateway's
`body_limit`), and a bio of 200 characters at most. Without a cover the
page shows no photo (never the student's own).

Its title's font: a Google Fonts family, by its name. The page can't load
it from Google (the CSP's `font-src 'self'`) and mustn't (Google would see
every student who opens the page, which the privacy policy rules out): the
gateway fetches it once, when the BDE picks it (`bde_fonts.rs`: the
family's bold, else its one weight, its Latin face as WOFF2, from
fonts.gstatic.com only), tafac-bde keeps the file (`title_font_data`, 512 kB
at most) and serves it from tafac.fr; the page loads it with FontFace
(`src/useBdeTitleFont.js`). Only the server ever talks to Google.

The editor picks it in a list (`src/components/admin/FontPicker.jsx`): the
families' names (`googleFonts.json`, about 1,600 with Latin letters, by
popularity, made from fonts.google.com/metadata/fonts) load when the list
first opens; only the rows in sight are drawn; each one writes the BDE's
name in its family, from `GET /admin/font-preview` (the gateway asks Google
for those letters only, `&text=`, a few kB, keeps 600 of them in memory, and
the browser a day), asked once a row has stayed in sight a moment. Picking
one fetches the whole font, as above; « Retirer la police », under the
list, gives the name back the app's own.

## Instagram posts

The card shows the BDE's latest posts (« Derniers posts ») once its
Instagram account is set in the panel. Tafac's server doesn't fetch them:
Instagram refuses anonymous visits from a server's address. A service of
its own, `deploy/instagram/fetch.py` (Python, [Instaloader](https://instaloader.github.io)),
runs beside it, logged in as an Instagram account of its own:

- every 3 hours, a round: it reads the accounts in `tafac.db` (read only)
  and fetches each one's latest 6 posts. An account is asked for by its number,
  looked up once on its profile page and kept in `instagram/ids.json`;
- it writes them to `<DATA_DIR>/instagram/<username>/`: `posts.json` and
  each post's image, shrunk to 640 pixels (Instagram's own image addresses
  expire);
- an account just set in the panel doesn't wait for the next round: the
  server leaves an empty file named after it in `instagram/wanted/`, and the
  service, which looks every minute (asking Instagram nothing when there's
  nothing new), fetches it at once. So does any account without posts yet.
  One that fails waits an hour before it's tried again that way;
- `instagram/status.json` says how the last fetch went: `logged_out` means
  the session is over.

The server answers the posts with `/association` and their images at
`/associations/<id>/instagram/<code>` (`tafac-bde/src/instagram.rs`): the
students' browsers never ask Instagram, only to open a post.

### The session

Instagram asks a new login for a check it won't let a script pass, and
distrusts a server's address. The session is made on a computer instead:

1. log in to instagram.com with the account in Safari, clear the check;
2. `instaloader --load-cookies safari` (the Terminal needs « Full Disk
   Access »): the session is saved to
   `~/.config/instaloader/session-<account>`;
3. copy it to the server (`/root/instaloader/session-<account>` on
   tafac.fr's).

It lasts weeks to months. When `status.json` says `logged_out`, redo the
three steps. Instagram's terms forbid automated reading: the account can be
banned at any time; use one made for this, never a person's.

### On the server

`deploy/docker-compose.yml` has the service under the `instagram` profile:

```sh
docker compose --profile instagram up -d --build
```

- **Its image** is built from `deploy/instagram/` (`Dockerfile`,
  `requirements.txt`, `fetch.py`): Python, Instaloader and Pillow at exact
  versions, installed once, at the build. Nothing is installed as it
  starts. Watchtower doesn't update it. Instagram changes and Instaloader
  follows: when the posts stop coming though the session is good, raise
  its version in `requirements.txt` and run the command again.
- **What it is given:** `INSTAGRAM_ACCOUNT` (and `INSTAGRAM_EVERY_HOURS`),
  read from `.env` by Compose and passed alone: not the server's `.env`
  (no `SESSION_SECRET`, no `BDE_ATTENDANCE_SECRET`).
- **What it can touch:** it runs as uid 1000, the server's own. Tafac's
  data volume is mounted read only (`/data`, for the accounts' names in
  `tafac.db`); the posts are a volume of their own, `instagram_data`,
  mounted on `/data/instagram` here and on `/app/data/instagram` in the
  server, which reads them there and leaves the accounts to fetch at once
  in its `wanted/`. Both images make that folder for uid 1000, so a new
  volume is theirs to write; if the service says « Permission denied »,
  `docker compose run --rm --user 0 --entrypoint chown instagram -R 1000:1000 /data/instagram`.
- **The session** is in `./instaloader` beside the compose file, and
  renewed there as it's used: `chown -R 1000:1000 instaloader`.
- **Without the database** (the server hasn't made it yet, or is starting
  again: a database no one holds open can't be opened from a volume that
  can't be written) it fetches nothing, says so, and looks again a minute
  later.

## Backups

`tafac.db` is the only copy of what the BDEs wrote (their pages, their
events, who runs them) and of « J'y vais ». Three things keep it:

- **A volume that outlives the container:** `/app/data` (`DATA_DIR`) must
  be a volume, as `deploy/docker-compose.yml` mounts it (`lent_data`),
  owned by uid 1000, the user the server runs as. Without one the
  database is made inside the container and goes with it at the next
  update. To check, on the server:
  `docker compose exec lent sh -c 'id -u; ls -ln /app/data/tafac.db'`
  (1000, and a file owned by 1000); to put right,
  `docker compose exec --user 0 lent chown -R 1000:1000 /app/data`.
- **A copy every day:** `deploy/backup-tafac-db.sh`, on the server, as
  root (it needs `sqlite3`: `apt install sqlite3`). It asks SQLite for the
  database as it is at one moment (`VACUUM INTO`), checks the copy
  (`PRAGMA integrity_check`), and keeps the newest 14 (`BACKUP_KEEP`) in
  `backups/` beside it (`BACKUP_DIR`), readable by root alone. Never copy
  `tafac.db` as a file while the server runs: half of a change can be in
  `tafac.db-wal`. By cron (`crontab -e` as root), every night:

  ```sh
  17 4 * * * /root/backup-tafac-db.sh >> /var/log/tafac-backup.log 2>&1
  ```

  (the script where the compose file is: it reads which volume the `lent`
  service has from it). Without Docker, give it the database:
  `backup-tafac-db.sh /path/to/data/tafac.db`.
- **A copy elsewhere:** a backup on the server's own disk is lost with it.
  The copies hold what the database holds (the teams' logins, the
  fingerprints of « J'y vais »): wherever they go, the privacy policy
  must say (its « Hébergement » line, and « Sauvegardes »: 14 days, the
  script's `BACKUP_KEEP` run once a day. Change the two together).

To bring one back: stop the server (`docker compose stop lent`), put the
copy in the volume as `tafac.db`, remove `tafac.db-wal` and `tafac.db-shm`
beside it, give it to uid 1000 (`chown 1000:1000`), start the server.
« J'y vais » comes back as it was that night; a mark made since is lost,
one taken back since is back.

## Deploying

The steps for the first release with the BDEs, in order. The BDEs ship
closed (« The switch »): the release itself changes nothing a student
sees, and steps 2 to 5 may be done any time before `BDE_ENABLED=1` is set
(step 8), not before the merge. Merging to `main` publishes a release and
Watchtower puts it on tafac.fr within five minutes. Nothing here reaches the server: the owner runs the commands in
lent-tom's console (Proxmox), in `/root` where its compose file is.

1. **The branch.** `bde-1` was cut from `css-rewrite` (PR #87): it goes to
   `main` with it, or after it, rebased. Its PR says what ships; the
   merge publishes a release (say which version, and whether other ready
   branches go with it). The modified Xcode scheme
   (`src-tauri/gen/apple/…/tafac-desktop_iOS.xcscheme`) is regenerated by
   Tauri and is not part of it.
2. **The data volume.** `/app/data` is already the `lent_data` volume on
   lent-tom (since v0.31.0). Check it is uid 1000's:
   `docker compose exec lent sh -c 'id -u; ls -ln /app/data'`; else
   `docker compose exec --user 0 lent chown -R 1000:1000 /app/data`.
3. **The settings,** in `/root/.env`:
   - `BDE_ATTENDANCE_SECRET=` the output of `openssl rand -base64 32`, set
     now, before the first « J'y vais », and never changed afterwards
     (« J'y vais », « Its secret »). Unset, the marks hang on
     `SESSION_SECRET`, and setting it later makes every mark already kept
     no one's.
   - `TAFAC_ADMINS=univ-rennes:<login>` (the owner's, as in
     `.env.local`; others comma separated). Without it no one can open `/bde/admin`.
4. **The backups** (« Backups »): `apt install sqlite3`, copy
   `deploy/backup-tafac-db.sh` to `/root/backup-tafac-db.sh`
   (`chmod 700`), and the cron line as root. Run it once by hand after
   the release and check `backups/` holds a copy. The policy promises a
   copy a day kept 14 days: the cron and `BACKUP_KEEP` must match it.
5. **The Instagram posts** (optional, can come later; « On the server »):
   - copy `deploy/instagram/` to `/root/instagram/`, and from
     `deploy/docker-compose.yml` the `instagram` service, the
     `instagram_data` volume and its mount on the `lent` service into
     `/root/docker-compose.yml`;
   - `INSTAGRAM_ACCOUNT=<account>` in `/root/.env`, the account whose
     session is already in `/root/instaloader/session-<account>`;
     `chown -R 1000:1000 /root/instaloader`;
   - after the release: `docker compose --profile instagram up -d --build`
     (the image has never been built: there is no Docker on the Mac),
     then `docker compose logs --since 10m instagram`.
6. **The merge,** once CI is green. Watchtower updates `lent` within five
   minutes.
7. **Checks on tafac.fr, closed:** no « Bureau des étudiants » card on
   « Accueil » nor in Réglages › Accueil, `/bde/admin` leaves for Tafac's
   own page, the privacy policy has no « Les bureaux des étudiants », and
   `docker compose logs --since 10m lent` says `[tafac] bde: closed`.
8. **Opening them:** steps 2 to 4 done, `BDE_ENABLED=1` in `/root/.env`,
   `docker compose up -d lent` (« The switch »).
9. **Checks on tafac.fr, open:**
   - `/bde/admin` opens for the owner; a student has no « Administration »
     button on « Vie étudiante »;
   - a BDE made there shows on « Accueil » and « Vie étudiante » for a
     student of its formation, its events in their planning and in the
     calendar file;
   - « J'y vais » given, then read back after `docker compose restart lent`
     (the secret holds);
   - the privacy policy shows « Les bureaux des étudiants (BDE) »;
   - `docker compose logs --since 30m lent` shows no new warning;
   - the backup of step 4, run by hand.

Rollback: an image tag of the release before, in the compose file
(`image: ghcr.io/l-ent-univ/l-ent:<version>`), then `docker compose up -d
lent`. `tafac.db` stays in the volume: the release after reads it as it
was.

## Before going further

- **On the server, by hand:** see « Deploying ». A copy of the backups
  away from the server is still to choose (« Backups »).
- **The privacy policy** (`src/components/PrivacyPolicyPage.jsx`, « Les
  bureaux des étudiants ») says what is kept here: the roles and who gave
  them, the BDEs' pages, who made each event (kept, never shown), « J'y
  vais » (a fingerprint under the server's key, the formation for an
  event for the whole establishment, the day; what a BDE reads of it;
  what the key's holder could do), the posts and the title fonts the
  server fetches, the backups. Its wording is to be approved by who
  answers for it, and kept true: a change to what is kept or shown here
  changes it too.
- `docs/UNIVERSITY_PARITY.md`: nothing per university yet; the card, the
  page and the events in the planning show for every one.
