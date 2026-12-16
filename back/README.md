# back

Tafac's backend in Rust. It signs the student in, holds the session and
answers every route of the page's API, through
[tonAPI](https://github.com/l-ent-univ/tonAPI). The apps run it alone, in
their own process (« The apps »); on tafac.fr it is the server, alone. The
Node server it replaced is gone (27 November 2026): what this file says of
Node is what the gateway took over from it, and answers alike.

One Cargo workspace; each crate under `crates/`. Today there is one,
`tafac-gateway`. The apps call it in-process from their bridge
(`src-tauri/src/bridge.rs`, the crate's `app` feature); on tafac.fr it is
the server itself (the `server` feature, the default). How it fits with the rest: `docs/DESKTOP.md`, « tonAPI ».

```sh
cd back
cargo test                                   # every crate
cargo build --release -p tafac-gateway       # tafac.fr's server
```

tonAPI's repository is public (github.com/l-ent-univ/tonAPI): Cargo fetches
it at the commit `crates/tafac-gateway/Cargo.toml` pins, with no account or
token, here, in CI and in the Docker image alike.

## Who does what

```
the page ──▶ the gateway (Rust) ──▶ tonAPI ──▶ the university
                   │                            (CAS, portal, Moodle, ScoDoc,
                   │                             school records, planning,
                   │                             the webmail)
                   └┄┄▶ nothing behind it. TAFAC_GATEWAY_NODE, a leftover
                        of the move, would still pass on what is left
                        outside the API and say when a session ends:
                        unset on tafac.fr, absent from the apps
```

- **The gateway** answers `POST /login`, `POST /logout`, `GET /session`,
  `GET /account`, the portal's applications (`GET /apps`), the Moodle
  deadlines and the five grades routes, for the universities of `routes.rs`
  (Rennes, Rennes 2, the Sorbonne Nouvelle). It makes the session at the
  sign-in and says when it is over. It is also the launch relay (`GET
  /launch`, `/launch-preview`: a service opened signed in, `launch/`), and
  answers what Moodle's view in the apps may show (`GET /moodle/view`), the
  student's photo (`GET /student-pic`, from ScoDoc) and the school
  certificate (`GET /documents/school-certificate`, and its `/status`).
  The planning is answered here too, with no translator: `GET /timetable`,
  `/timetable/tree` and `/timetable/resources` give the page tonAPI's own
  answers, as tonAPI's server gives them on its `/v1` routes of the same
  names, its refusals as problems (`gateway/planning.rs`). The page makes
  of them what it shows (`src/planningTree.js`, `src/planningEvents.js`).
  The mail is answered here too, every path under `/__ent_auth/mail` in
  any case (`gateway/mail/`): the webmail (Zimbra, RENATER Partage at
  Rennes and Rennes 2) signed in to with the CAS ticket through its SAML
  chain, once per session, by tonAPI (`tonapi_providers::zimbra::webmail`:
  each hop and the final origin held to the webmail's sign-in domains,
  `launch/targets.rs`), then Node's sixteen routes with Node's JSON,
  statuses and error codes, its checks in Node's order (another site, the
  body, the feature, the mail's own limits, `mail/`), the part and the
  upload streamed as they come (`proxy.rs`). A sign-out ends the webmail's
  session too.
  With Node's `DATA_DIR`, it answers the applications' icons too (`POST
  /app-icons`, `own/icons.rs`), from and into Node's own file; and with
  the page's build (`TAFAC_GATEWAY_DIST` on tafac.fr; the build the apps
  carry, `own/site.rs`), the page's files, `robots.txt` and Apple's file
  (`own/statics.rs`), and the page itself with its sitemap (`own/page.rs`,
  `own/shell.rs`): the same bytes and the same headers as Node's, its
  security policy included, held to Node's answers by the fixtures
  recorded from it (compared with Node on a real build before it went).
  For a session it holds, it answers all of these whatever happens: a
  service down or slow, a parameter to refuse, are said here in the status
  and the words Node's own route has for them (`translate/failed.rs`;
  `gateway/settled.rs` for the launch relay, Moodle's view, the photo and
  the certificate).
- **Tafac's own routes** are no university's (`own/`): which universities
  the server serves and their logos (`own/universities.rs`), from
  `universities/directory.json`, written from the universities' `shared.js`
  (`scripts/universities-directory.mjs`; a test holds the file to them).
  The server reads what it serves from its environment (`UNIVERSITY`,
  `UNIVERSITIES`, `MULTI_UNIVERSITY`, Node's names for them); the apps
  serve every university (`Served::every`). The
  session check of a request without a cookie is answered here, at the
  university the request is for. In the apps the list also carries what
  their remote settings lay over the page's settings (`settings`,
  `own/settings/remote.rs`). It also answers Tafac's own statistics
  (`POST /analytics`, `own/analytics.rs`), signed in or not, and sends them
  to PostHog itself, from tafac.fr or from the student's device.
- **tafac.fr's own routes** are its server's, whoever asks and whatever
  the session (`own/`): the apps' remote settings (`GET /app/settings.json`
  and its `.sig`, sent as they are) and the desktop app's update (`GET
  /desktop/latest.json`, `/desktop/download/<platform>`, and the newest
  release's manifest followed). The apps ask tafac.fr for them over the
  network, never their bridge. Their settings are Node's
  (`APP_SETTINGS_FILE`, `DESKTOP_LATEST_*`), read by `main.rs`.
- **Nobody signed in** is answered here too, on every route
  (`gateway/nobody.rs`): no cookie, a cookie that isn't read (past its
  lifetime, the demo account's from before, sealed with a secret no longer
  taken), a session signed out, a session of a university the gateway
  doesn't serve. Each route says what Node's said where it read no session,
  its status and its JSON, Node's feature gate first (a university without
  grades or Moodle's deadlines: 404 `disabled`, from Node's settings, which
  `universities/directory.json` carries), and `X-Tafac-Session: expired`
  on every answer but the session check's, the sign-out's and the
  statistics', as Node's middleware said it. The planning's routes, never
  Node's, refuse nobody as tonAPI does (`invalid_token`). A session of one
  of the gateway's universities without its CAS ticket can't be asked
  with: it is over (the page is told, as by the mail). A sign-in at a
  university the gateway doesn't serve is refused, in Node's words for an
  unknown university (`400 { error: 'Unknown university "<id>".' }`); one
  without a login or a password as Node refuses it (400).
- **What is no route** is a 404 here: any other path of the page's API,
  Node's old `/__ent_auth/planning` and `/__ent_auth/ade/*` among them
  (`404 { error: 'Not found.' }`). `/__ent_proxy/*`, Node's portal proxy,
  is down to what still comes: an old link to a page of the portal's, sent
  on to the launch relay as Node sent it; anything else refused in Node's
  words (`gateway/portal_proxy.rs`). The account's photo is
  `/__ent_auth/student-pic` (ScoDoc's): the page no longer asks the portal
  for one.
- **What is left outside the page's API** (a POST to `/`, an address
  where the server has no build) gets the 404 page Express gave, and
  nothing is passed on. Only `TAFAC_GATEWAY_NODE`, a leftover of the move
  to Rust unset on tafac.fr, would hand it to another server.
  Rennes 2 and the Sorbonne Nouvelle are answered here like Rennes: see
  « Rennes 2 and the Sorbonne Nouvelle ».
- **The demo account is nobody's here.** The page serves it by itself,
  with no session (`src/demoServer.js`, `src/demoSession.js`): its login
  is never posted, and posted all the same it is a login like any other,
  which the CAS refuses. A session cookie that says `demo` (Node made
  those when it served the demo) is read as nobody signed in (`session/cookie.rs`).
- **When a session ends** (signed out, or found expired), its webmail
  session and its CAS session are ended too. `node.rs` would also tell a
  server behind (`TAFAC_GATEWAY_NODE`); there is none, so nobody is. A
  sign-in at Rennes is made here, the CAS's second factor included; a
  portal session that lapsed is opened again by tonAPI, with the CAS
  ticket; an error is worded here; and whether the statistics are on
  (`analyticsEnabled`, in the session check) is read from
  `POSTHOG_PROJECT_KEY`.

## Where things are

A request goes down this list, top to bottom:

```
crates/tafac-gateway/
├─ Cargo.toml             tonAPI at one commit: the only place it is named
├─ build.rs               puts tonAPI's universities (its settings files) in the crate
└─ src/
   ├─ lib.rs              what the crate is, and its public names
   ├─ routes.rs           THE TABLE: each route of the page, and what answers it
   │
   ├─ gateway/            a request in, its answer out (None: outside the page's API)
   │  ├─ mod.rs           the Gateway: which route, whose session, a route that fails, and a session the university no longer knows
   │  ├─ signin.rs        POST /login and /logout: the session made (tonAPI signs in, one-time code included), and ended
   │  ├─ attempts.rs      the sign-in's limits, the codes sent, and the address a request came from
   │  ├─ portal.rs        routes the portal answers: the session check, the account
   │  ├─ services.rs      routes a service answers: the portal's applications, Moodle's deadlines, ScoDoc's grades
   │  ├─ behind.rs        the home page's three answers: an old one given while the university is asked again, all three asked at the sign-in
   │  ├─ settled.rs       routes answered to their end here, failures included: the two files below
   │  ├─ launch.rs        GET /launch and /launch-preview: the target, who asks, the walk
   │  ├─ student.rs       the student's own files: ScoDoc's photo, the school certificate
   │  ├─ nobody.rs        every route for who holds no session here: Node's answers for nobody, its feature gate, the 404
   │  └─ portal_proxy.rs  /__ent_proxy/*: an old link to the portal's page sent to the relay, anything else refused
   │
   ├─ own/                Tafac's own routes, which no university answers
   │  ├─ universities.rs  the universities served, the one a request is for, GET /universities and the logos
   │  ├─ shell.rs         the page itself: index.html filled for each request, and the sitemap
   │  ├─ analytics.rs     POST /analytics: the statistics, the allowlist (analytics/schema.rs), sent on to PostHog (analytics/posthog.rs)
   │  ├─ icons.rs         POST /app-icons: Node's file, the picking of src/appIconPicks.js from icons.json (scripts/gateway-data.mjs writes it)
   │  ├─ js.rs            what JavaScript does to text where Rust does otherwise
   │  │                   with the `app` feature (the apps, and tafac.fr's server):
   │  ├─ site.rs          the apps' page and its files: statics.rs then page.rs, from the build they carry
   │  ├─ settings/        the apps' remote settings: remote.rs asks tafac.fr, keeps the file, lays it over the page's settings; minisign.rs, document.rs, guard.rs check it
   │  │                   tafac.fr's server's alone, answered before the gateway and Node:
   │  ├─ express.rs       what Express does around a route of Node's: the path matched, HEAD, the headers, a redirect
   │  ├─ settings.rs      GET /app/settings.json and its .sig, sent as they are
   │  ├─ desktop_update.rs   GET /desktop/latest.json, /desktop/download/*; desktop_update/: the manifest, the releases followed
   │  ├─ statics.rs       the page's built files, robots.txt, Apple's file
   │  ├─ conditional.rs   what Express puts in a file's answer: ETags, dates, a copy still good, a range
   │  └─ page_headers.rs  the page's security headers, for whoever serves the page
   │
   ├─ session/            the student's session
   │  ├─ cookie.rs        its cookie, read and written, in the format Node wrote
   │  ├─ handed.rs        what of it tonAPI is handed, and what a new session's cookie is written with
   │  └─ memory.rs        what it holds in this process: services' sessions, component, sessions ended, and the student's answers kept
   │
   ├─ tonapi/             the questions to tonAPI, one file per thing asked
   │  ├─ mod.rs           what they share: patience, a panic caught, why there is no answer
   │  ├─ signin.rs        the CAS: signed in, a code sent and given, signed out, asked whether it still knows a session
   │  ├─ profile.rs       the portal: who the student is
   │  ├─ apps.rs          the portal: the applications it lists
   │  ├─ homework.rs      Moodle: what is due
   │  ├─ grades.rs        ScoDoc: the report, a department's notice, a distribution, the PDF
   │  ├─ picture.rs       ScoDoc: the student's photo
   │  └─ documents.rs     the school records: the documents listed, the file of one
   │
   ├─ launch/             the launch relay, Tafac's own: a service's sign-in walked with the CAS ticket
   │  ├─ targets.rs       which addresses it may ask and send to: the university's services, over https
   │  ├─ site.rs          a request another site started is not the student asking
   │  ├─ walk.rs          the steps: the chain followed for the preview, and for the launch
   │  ├─ moodle.rs        Moodle behind the federation: the chain as far as the form the browser posts
   │  ├─ html.rs, page.rs what a page of a chain says of where to go next; the page that hands a form over
   │  └─ tickets.rs       a service ticket's value never goes to the page
   │
   ├─ translate/          one translator per moved route: tonAPI's answer as the page reads it today
   │  ├─ mod.rs           what they share: the answer's headers, « no answer », « the session is lost »
   │  ├─ signin.rs        POST /__ent_auth/login and /logout
   │  ├─ expired.rs       any route, once the CAS says the session is over
   │  ├─ failed.rs        any route, when it has no answer of its own: Node's errors, worded here
   │  ├─ session.rs       GET /__ent_auth/session
   │  ├─ account.rs       GET /__ent_auth/account
   │  ├─ apps.rs          GET /__ent_auth/apps: tonAPI's own list, as the page reads it
   │  ├─ moodle_deadlines.rs   GET /__ent_auth/moodle/deadlines
   │  ├─ grades/          the grades' routes: ScoDoc's shape written back from tonAPI's report
   │  │  ├─ report.rs        GET /__ent_auth/grades and /grades/semester/<id>
   │  │  ├─ message.rs       GET /__ent_auth/grades/department-message
   │  │  ├─ distribution.rs  GET /__ent_auth/grades/evaluation-distribution
   │  │  └─ transcript.rs    GET /__ent_auth/grades/report.pdf
   │  ├─ settled.rs       what a route answered to its end comes to: its answer, or a session to ask the CAS about
   │  ├─ launch.rs        GET /__ent_auth/launch and /launch-preview
   │  ├─ moodle_view.rs   GET /__ent_auth/moodle/view
   │  ├─ student_pic.rs   GET /__ent_auth/student-pic
   │  └─ school_certificate.rs   GET /__ent_auth/documents/school-certificate and its /status
   │
   ├─ node.rs             Node, where tafac.fr's server has it behind: what it is told, and what the two share (the User-Agent, whether the statistics are on)
   ├─ universities.rs     tonAPI's settings, and where each university's services are
   ├─ portals.rs          what differs from one portal software to another (uPortal, Drupal, iSorbonne, ESUP-Portillon)
   │
   ├─ proxy.rs            tafac.fr: the HTTP server
   ├─ main.rs             tafac.fr: the binary, and its settings (TAFAC_GATEWAY_NODE: where Node is, if anywhere)
   │
   ├─ testing/            a made-up campus (portal, CAS, Moodle, ScoDoc, school records, a federation) for the tests, here and in the apps,
   │                      and two more whose portal is not uPortal (other_portals.rs, pages/)
   └─ tests/              the gateway on those campuses, one file per kind of route
```

## The rules

- **One table.** `routes.rs` says what answers each route of the page's
  API: every one is the gateway's, HEAD wherever GET is (its status and
  headers, no body, as Express). A path of the API not listed is a 404; a
  test fails when Node gains a route the table doesn't have (but for the
  two the page no longer asks, which go with Node's code).
- **The session is made here.** tonAPI signs in at the CAS; the gateway
  writes the session's cookie (`session/cookie.rs`) and ends the session
  (signed out, or found expired: only the CAS says a session is over). It
  lives in one encrypted cookie the browser holds, and nowhere else: no
  server keeps sessions. What tonAPI gets from the services while it answers
  (Moodle's session, ScoDoc's, a portal session of its own, the student's
  component) is held in this process with the session's id (`session/memory.rs`), not in the cookie:
  two requests at once would each write it, and it has 4 kB. A process that
  starts again (the apps at each launch, the server at each update) looks
  for the component again at the first question that needs it, one look at
  a time, and keeps it only once the university said (`tonapi/mod.rs`): a
  look that failed is tried again at the next question.
- **The cookie is the one Node wrote.** Same format, same `SESSION_SECRET`
  (and `SESSION_SECRET_PREVIOUS`, the older secrets still read during a
  rotation: a cookie of one of them goes back sealed with the current one).
  A session Node made before the switch is one like any other: nobody is
  signed out by it. A fixture of each (one Node wrote, one the gateway
  wrote) holds the format (`session/cookie.rs`).
- **A session may read only.** A sign-in that says `scope: "read"` (Tafac's
  MCP server, `mcp/tafac-mcp.js`, whose cookie lies in a file an agent may
  read) makes one, said in its answer (`scope: "read"`) and in its cookie
  (`scope`, Tafac's own field, written only then: a whole session's cookie
  is still Node's format). It gets the session check, the account, the
  applications, Moodle's deadlines, the grades, the planning, the photo,
  the certificate and the sign-out (`routes::read_only_may_ask`); anything
  else, the mail and the launch relay first, is `403 { error:
  'read_only_session' }`, nothing asked and the session untouched
  (`Gateway::read_only_refused`). Any other scope: `400 { error: 'Unknown
  scope.' }`, no attempt counted; a cookie with a scope it doesn't know is
  nobody's.
- **One User-Agent.** The CAS binds its ticket to the User-Agent that signed
  in. The gateway keeps the one Node presented (`node.rs`), so sessions
  from before the switch go on: changing it signs everyone out.
- **The icons' lists are not typed again.** Their keywords, concepts, hues
  and each university's look come from `own/icons.json`, which
  `scripts/gateway-data.mjs` writes from `src/appIconPicks.js` and the
  universities' `shared.js`, with the fixture the picks are held to
  (`tests/fixtures/app-icon-picks.json`). The page's files are held to
  what Node served (`tests/fixtures/static-files.json`, kept as it was).
  The Node tests fail when one is out of date.
- **The page changes one screen at a time.** A moved route is answered
  here in the JSON and the status the page reads today, which are Node's
  (`translate/`), until its screen reads tonAPI's own model: the
  applications do (`translate/apps.rs`, `src/portalApps.js`), and Node
  gives the same list for the portals it reads itself. A route's errors
  are Node's words too (`translate/failed.rs`): one fixed sentence where
  Node runs in production, the reason on a development server (which the
  session cookie's name tells apart). Each translator lists Node's answers,
  and the ones that are still Node's to give: those of a session the
  gateway doesn't hold.
- **The home page doesn't wait for the university twice.** The
  applications, Moodle's deadlines and the grades' report take the
  university seconds each, and a student asked for them at every sign-in.
  Their answers are kept for the student, not the session
  (`session/memory.rs`): fresh as long as tonAPI says, then old, up to a
  day after they were read. An old one is given at once, marked
  `X-Tafac-Refreshing: 1`, while the university is asked again behind it;
  the page shows it and asks once more with `?fresh=1`, a request that
  waits for the answer that comes (`gateway/behind.rs`, `src/entApi.js`).
  A sign-in asks the three at once, before the page does. They are held
  in this process only, never written, and go when the student signs out.
  What is asked behind an answer ends no session: one the university no
  longer knows takes the old answer away, and the next request finds it.
- **Nothing of tonAPI is copied here.** Its code and its settings come from
  the commit named in `Cargo.toml`.
- **The relay opens the university's services only.** The launch relay
  asks a target with the student's CAS ticket and sends the browser where
  the CAS sends it: only an address of the university's own services, over
  https, is asked or sent to (`launch/targets.rs`: the hosts tonAPI's
  settings name, and Tafac's own list of domains, held to Node's settings
  by a test). A request another site started gets no sign-in, and a service
  ticket's value never goes to the page.

## To move a route

1. Its line in `routes.rs` (`moved(…)`).
2. Its question in `tonapi/`: which of tonAPI's providers is asked.
3. Its translator in `translate/`: the page's JSON from tonAPI's answer,
   with each of Node's answers written at the top, its errors and its
   refusals too (`translate/failed.rs` words them).
4. Three lines in `gateway/` (`portal.rs` or `services.rs`).
5. Its tests in `tests/`, on the made-up campus (`testing/`).

## Rennes 2 and the Sorbonne Nouvelle

Rennes 2 (`univ-rennes-2`) and the Sorbonne Nouvelle
(`univ-sorbonne-nouvelle`) have their settings and their providers in
tonAPI (a Drupal portal and TEMPO for the first, the iSorbonne portal for
the second), written from this repository's Node code. Both ids are in
`routes::UNIVERSITIES` since 2026-11-26: the gateway answers every moved
route for them, and the launch relay has their own lists
(`launch/targets.rs`). Its tests run on two made-up campuses whose
settings are tonAPI's own files with the addresses changed
(`tests/other_portals.rs`).

The lists below say how each route is answered there: what to look at
when one of them goes wrong (the gateway's log, `TAFAC_LOG_REQUESTS=1`,
says which route failed or was refused). « Node's answer » is what Node
gave for the same request. Neither university has grades
(`features.grades` is off, the page doesn't ask): the routes answer 500
here, as for a component without ScoDoc.

Another university is added the same way: its id in `UNIVERSITIES` and
its lists in `launch/targets.rs` (a test holds them to Node's settings).

What is known to differ from Node, at both:

- the account has no `email`. Neither portal says one; Node read Rennes
  2's in the webmail (Partage). The page shows an empty address in « Mon
  compte » until the gateway reads it (TEMPO's `/user/settings` has it);
- the account has a `sub` (the login), which Node's hadn't; the page
  doesn't read it;
- an application the portal lists twice (two categories) shows once.

### Rennes 2

1. **Sign-in.** `POST /login` is answered here (`x-tafac-answered-by:
   tonapi`) with `user` the login in lower case. tonAPI goes from the
   portal's root to the CAS and back through `/casservice`; the session
   cookie holds the CAS's `TGC` and the portal's session cookie. A wrong
   password is refused in the CAS's own words. No second factor is set
   for it (no `auth.mfa` in Node's settings either).
2. **Services with that session.** The mail and the planning (TEMPO's)
   are the gateway's own (`gateway/mail/`, `gateway/planning.rs`), signed
   in to with the cookie's CAS ticket: Rennes 2's CAS binds its ticket to
   the User-Agent that signed in. The launch relay is
   the gateway's, for the services under `univ-rennes2.fr`.
3. **Session check.** `GET /session` is answered here from one request to
   the portal's `/user` page, with the cookie's own portal cookies (the log
   says nothing was left to Node). Then again once the portal's session has
   lapsed: the gateway opens one with the ticket, the page sees nothing and
   the cookie isn't written. Whether Drupal writes its session cookie anew
   at each request isn't known; if it does, every check goes that second
   way, which works, with a portal session of the gateway's own.
4. **Account.** `name`, `given_name` and `family_name` are Node's answer's;
   `email` is missing (above).
5. **Applications.** `GET /apps` gives the list Node's answer gives for the
   same account: the same ids (`portal-tool-…`), in the same order, with
   the same titles, descriptions, addresses and categories. The page's
   favourites and its order stay as they were.
6. **Moodle's deadlines.** Cursus signs in through its own CAS login with
   the ticket; the items are Node's.
7. **Sign-out.** `POST /logout` ends the CAS's session (`/logout`): the
   university's own sign-in page asks for the password again.
8. **A session that is over.** While the CAS knows the ticket, its `/login`
   without a service shows its « signed in » page; once it doesn't (its
   own lifetime), it shows its form, and the next route asked answers
   `session_expired` and clears the cookie.

### Sorbonne Nouvelle

The page's settings list it in development only (`devOnly`).

1. **Sign-in.** As at Rennes 2, from the portal's page
   `/ENT/secure/index.xhtml` and with the CAS under `/cas/`; the cookie
   holds the `TGC` and iSorbonne's session cookie.
2. **The planning.** ADE 6.12 has no provider in tonAPI: the planning's
   routes answer tonAPI's `service_absent`, and the page says there is no
   timetable there (Node's own reader, `planningRpc.js`, is no longer
   asked). The launch relay
   is the gateway's, for the services under `sorbonne-nouvelle.fr` and
   `univ-paris3.fr`.
3. **Session check.** One request to the portal's page with the cookie's
   own portal cookies; then, the portal's session lapsed, one the gateway
   opens with the ticket.
4. **Account.** The name is read from the logout link, family name first:
   `given_name` is its last word, as Node's.
5. **Applications.** The list Node's answer gives: ids `portal-tool-<n>`,
   the categories in the order of the portal's buttons, descriptions cut
   at 160 characters.
6. **Moodle's deadlines.** iCampus (`icampus.univ-paris3.fr`) signs in
   through its own CAS login with the ticket.
7. **Sign-out.** `POST /logout` ends the CAS's session (`/cas/logout`).
8. **A session that is over.** The gateway asks `/cas/login`; Node asked
   `/login` on the same host, without `/cas`.

The timetables are tonAPI's at Rennes (ADE's portal) and Rennes 2
(TEMPO). The Sorbonne Nouvelle's ADE 6.12
has no provider in tonAPI (tonAPI's `docs/recherche/sorbonne-nouvelle.md`).
Node's `/__ent_auth/planning` and `/__ent_auth/ade/*` are no longer asked
by the page: the gateway answers them 404.

## Aix-Marseille

Aix-Marseille (`univ-amu`) was written in tonAPI first (tonAPI's
`docs/rapports/univ-amu.md`): an Apereo CAS under `/cas/`, the ENT
ESUP-Portillon (a page and its service, tonAPI's provider
`esup-portillon`), ADE MyPlanning, Moodle (« AMeTICE ») through its CAS
login, MonDossierWeb. Its id is in `routes::UNIVERSITIES` since
2026-12-13, with its own list for the launch relay (`univ-amu.fr`), and
ESUP-Portillon is a portal of `portals.rs`: it names the student, and its
applications keep the portal's own names.

1. **The planning.** The student's own timetable, from ADE MyPlanning
   (project 8, the year's: to change each year in tonAPI's settings). A
   student ADE has no resource for (distance learning) gets tonAPI's
   `service_absent`, which the page shows as no timetable. No tree to
   browse: no « Salles et personnels » there (`planning.directory`).
2. **The school certificate.** MonDossierWeb's, through tonAPI's
   `mon-dossier-web` (`features.schoolCertificate`).
3. **Not answered there.** The grades and the exams are MonDossierWeb's,
   which tonAPI reads the certificate from only (`features.grades` off);
   the mail is Microsoft 365 (`features.mail` off).
4. **A second factor.** The university has one for those who turn it on;
   none is set in tonAPI's settings.

## Paul-Valéry Montpellier 3

Paul-Valéry (`univ-montp3`) was written in tonAPI first (tonAPI's
`docs/rapports/univ-montp3.md`): an Apereo CAS under `/cas/`, a uPortal
under `/uPortal/` without `v5-1/userinfo`, ADE MyPlanning, Moodle through
its CAS login. Its id is in `routes::UNIVERSITIES` since 2026-12-13, with
its own list for the launch relay (`univ-montp3.fr`, and `umpv.fr` for
its webmail's host).

1. **Sign-in and session check.** The session's `user` is the portal's
   name for the student (uPortal): tonAPI reads it from `session.json`
   there, not from `userinfo`.
2. **Applications.** uPortal's layout has technical portlets too (logo,
   sign-out, preferences), which tonAPI lists: the ones to hide go in the
   page's settings (`services.isUnavailableApplication`).
3. **The planning.** The student's own timetable only: the tree and the
   resources answer tonAPI's `not_implemented`, and the page has no
   « Salles et personnels » there (`planning.directory`).
4. **Moodle's deadlines**, and the « Moodle » link through the relay.
5. **Not answered there.** The mail is BlueMind (the gateway's mail is
   Zimbra's: `features.mail` is off); the grades are the scolarité
   application's (`features.grades` off); the school certificate is a
   page of the portal, not a file.
6. **A second factor.** None is set in tonAPI's settings.

## The apps

The desktop app and the iOS app run the gateway in their own process, with
no Node at all since 27 November 2026 (`src-tauri/src/bridge.rs`): every
request of their window goes to the gateway (the page's API) or to its
`Site` (the page and its files). They ran Node before, beside the app on
the desktop (`desktop/sidecar.mjs`), inside it on iOS (nodejs-mobile). What
that Node did, and where it is now:

| What the apps' Node did | Now |
|---|---|
| the routes the gateway left it: nobody signed in, no route, `/__ent_proxy/*` | the gateway, as on tafac.fr alone (`gateway/nobody.rs`, `gateway/portal_proxy.rs`) |
| the list of universities and their logos, every one served (`MULTI_UNIVERSITY=1`) | `own/universities.rs`, `Served::every` |
| the remote settings: asked of tafac.fr, kept in the app's data folder, laid over each university's settings as it started (`REMOTE_SETTINGS_*`, `TAFAC_APP*`) | `own/settings/remote.rs`, started by the app (`src-tauri/src/remote_settings.rs`); the page's part only (below) |
| the statistics, with the key CI builds in (`POSTHOG_PROJECT_KEY`) | `own/analytics.rs`, the same key (`bridge.rs`: `statistics_key`) |
| the applications' icons, in `DATA_DIR` (the app's data folder's `server/`) | `own/icons.rs`, in the same folder: the icons kept stay |
| the page and its files (`dist/` in its copy of the server), and Express's 404 | `own/site.rs`, from `dist/` among the app's resources |
| told when a session ended | nothing: nobody to tell |
| iOS: the phone's time zone (`TAFAC_TIME_ZONE`), for its `Intl` | nothing: Rust needs none |

The session's cookie and its secret are the ones the apps' Node read
(`PRODUCTION_COOKIE`, the secret of `src-tauri/src/secret.rs`): a student
signed in stays signed in across the update.

**Remote settings**: a patch's `client` and `features` are laid over the
page's settings, as before. Its `server`, laid over Node's own settings of
a university, has nothing left to change: the university is asked through
tonAPI, whose settings are in the app. It is still checked, against the
university's domains the gateway asks at (`launch/targets.rs`), so a
patch that names another domain is refused whole, as before
(`docs/REMOTE_SETTINGS.md`).

## Alone

With the page's build and no Node at all, as tafac.fr will run it:

```sh
npm run build
cd back && SESSION_SECRET="$(openssl rand -hex 32)" TAFAC_GATEWAY_DIST=../dist \
  TAFAC_GATEWAY_LISTEN=127.0.0.1:3297 cargo run -p tafac-gateway
```

It says « no Node behind » as it starts. Without `SESSION_SECRET` and
without Node it doesn't start. The applications' icons are kept in
`./data` (Node's `DATA_DIR`, by default the folder it runs in).

## To see it work

The development server starts it: `npm run dev` runs Vite (the page, its hot
reload) and, with `cargo run`, the gateway behind it on :3100; Vite's proxy
sends it `/__ent_auth` and `/__ent_proxy` (vite.config.js). Its first start
builds it, a few minutes.

```sh
npm run dev                                                   # the page on :5173, the gateway on :3100
TAFAC_DEV_GATEWAY_PORT=3107 npm run dev -- --port 5177        # a second one beside it
TAFAC_DEV_GATEWAY=off npm run dev                             # ask a gateway already running on :3100
```

Open http://localhost:5173 and sign in there: the gateway makes the session.
In development the page outlines each widget and page by who answered its
route (orange: the gateway, through tonAPI) and lists every
route asked, with its time (`src/dev/BackendMarks.jsx`). The gateway's own
log says each moved route that failed, and why; the page gets the reason
too, as from the development server. The statistics are off there unless
`POSTHOG_IN_DEV=1` and `POSTHOG_PROJECT_KEY` are given (the shell, or
`.env.local`: Vite hands the gateway what it reads there, `POSTHOG_HOST` and
`ANALYTICS_EXCLUDED_USERS` too).
