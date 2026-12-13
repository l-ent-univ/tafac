# iOS app (Tauri)

The iOS app is the desktop app's code (`src-tauri`, `docs/DESKTOP.md`) built
for a phone: the same page, in its phone layout, with the server running on
the phone, inside the app: the gateway (`back/crates/tafac-gateway`, Rust,
tafac.fr's own). No Node, no JavaScript but the page's. The login and every
request to the university go from the phone straight to the university:
credentials never pass through tafac.fr.

It runs in the simulator and on iPhones: the owner uses TestFlight builds
on their own iPhone (« Checked » and « Not done yet », below).

## How it fits together

```
web view (tafac://localhost/)        src-tauri/src/ios.rs
   │  every request: page, /__ent_auth, /__ent_proxy
   ▼
bridge (Rust), as on the desktop     src-tauri/src/bridge.rs
   │  session cookie (jar.rs), kept login (signin.rs)
   ├─ the page's API: the gateway, in the app's own process
   │    signs in, holds the session, answers every route
   │    through tonAPI                    back/crates/tafac-gateway
   ├─ anything else: the page and its built files, from the app's
   │    resources (dist/), as tafac.fr's server sends them
   ▼
the university (CAS, portal, Moodle, ScoDoc, ADE, webmail…)
```

What is shared with the desktop app: the bridge, the cookie jar, the kept
login, the session secret, the rules for where a link goes (`links.rs`),
« Moodle » (`moodle.rs`). `src-tauri/src/lib.rs` is the app; `app.rs` is the
desktop's (what `main.rs` was), `ios.rs` the phone's. What else the desktop
adds around the page is not built for iOS: menu bar, updater, the sheet
of saved passwords, window state.

## No Node

Until 27 November 2026 the app ran Node inside itself: nodejs-mobile's
Node 18 (no JIT, no ICU), on a thread of the app's process, with a copy of
`server.js` rewritten for it and a compatibility layer (`fetch`, `Intl`…),
behind a Unix socket in the app's folder. The gateway now answers every
route of the page's API, and the page's files too: that Node, its framework
(55 MB on a phone), the server's copy, `scripts/ios-prepare.mjs` and
`desktop/ios.mjs`/`iosRuntime.mjs` are gone. What the server did there and
where it is now (`back/README.md`, « The apps »):

| What Node did | Now |
|---|---|
| the page's API | the gateway (`Gateway::answer`), as on tafac.fr |
| the page and its files (`dist/`) | the gateway's `Site` (`own/site.rs`), from `dist/` among the app's resources (`tauri.ios.conf.json`) |
| the list of universities, with the remote settings | the gateway (`own/universities.rs`, `own/settings/remote.rs`) |
| the anonymous statistics | the gateway (`own/analytics.rs`), sent from the phone to PostHog |
| the applications' icons (`DATA_DIR`) | the gateway (`own/icons.rs`), in the same folder (`server/` of the app's data) |
| the phone's time zone (`TAFAC_TIME_ZONE`), for its `Intl` | nothing: Rust needs none |

## tonAPI

The gateway (`back/crates/tafac-gateway`, `back/README.md`) is the app's
server, the same code as tafac.fr's: tonAPI's providers ask the
university, in the app's own process.

- **Every route of the page's API**, for every university the app lists
  (`routes.rs`: Rennes, Rennes 2, the Sorbonne Nouvelle): the sign-in at
  the CAS (its second factor too), the session and its cookie, the session
  check, the account, the portal's applications, Moodle's deadlines, the
  grades, the planning, the mail, the launch relay, Moodle's view, the
  photo, the school certificate, the sign-out; for nobody signed in, what
  Node said; a path that is no route, a 404.
- **The demo account** is not the gateway's: the page serves it by itself,
  with no session (`src/demoServer.js`, `docs/DESKTOP.md`).
- **One session**, in one cookie the bridge's jar holds.
- **Asked as the app starts**: the session check is the page's first
  question, and it can only ask once the page has started. The app asks
  the portal as it starts instead (`bridge::start_ahead`), so the answer is
  there when the page asks.
- **Nothing to ship**: tonAPI's settings for each university are in the
  crate (taken from tonAPI's own repository as it builds). tonAPI is a git
  dependency at one commit, fetched from its public repository with no
  account or token.

Measured on a real Rennes account, iPhone 17 simulator, debug build, when
the gateway answered the session check and the account only and Node the
rest, on sessions Node made (`TAFAC_NO_TONAPI=1`, gone with Node, was the
same build with every route left to Node). Not measured since:

| Cold launch | `/__ent_auth/session` | `/__ent_auth/account` |
|---|---|---|
| Node, the portal's session alive | 89 to 306 ms | 11 to 37 ms |
| tonAPI, the portal's session alive | 0 to 3 ms | 0 to 1 ms |
| Node, the portal's session lapsed | 497 to 1069 ms | 16 to 34 ms |
| tonAPI's turn, the portal's session lapsed | 402 to 807 ms, Node's | 11 to 18 ms |

## The window

- **Behind the status bar**, on a phone (`src-tauri/src/ios_chrome.rs`;
  `src/overrides.css`, « iOS app · status bar »): the web view covers the
  whole screen and never changes size, and each screen draws its own top
  behind the bar, as an app does: « Accueil »'s photo, a page's tinted
  band, the sign-in screen's colour. `--status-bar` is the bar's height (0
  anywhere else), `--app-h` the screen's height below it.
  - The pages start below the bar; what sticks to the top sticks below it
    in its own colour (the planning's top, the mail list's header).
  - What scrolls up passes behind the bar under a frosted veil of the
    page's colour (`.ios-status-veil`), which comes with the scroll.
  - Sheets and dialogs size themselves on `--app-h` and keep below the
    bar; their backdrop covers it.
  - A web view that stopped below the bar left a plain strip over every
    page; one that moved its edge between « Accueil » and the other pages
    showed a step at each switch. Neither is done.
  - On a tablet (the sidebar's layout, not made for the bar yet) the web
    view stays below the status bar, which takes the page's `theme-color`.
  The bottom runs to the screen's edge, as in the web app
  (`env(safe-area-inset-bottom)`).
- **No logo in « Accueil »'s header** (`HomePhoneHeader`): the app is
  Tafac, its icon says so. The account button is alone at the top right.
- **Portrait only** (`UISupportedInterfaceOrientations` in `project.yml`):
  the phone layout, the tab bar and the glass are drawn for it. No iPad
  key: the app is iPhone only (`TARGETED_DEVICE_FAMILY` 1).
- **Taps as an app's** (`src/overrides.css`, after « No zoom »): no grey
  flash over what is tapped (`-webkit-tap-highlight-color`), no callout
  (open, copy, share) on a long press over a link or a picture
  (`-webkit-touch-callout`); fields and the text that can be selected
  (`select-text`) keep theirs. WebKit's preview of a link's page on a long
  press is off too (`setAllowsLinkPreview: false`, `ios_chrome::install`):
  a long press is the page's own (a mail's, a grade's menu).
- **No « Bêta »** beside Tafac's name (the login page, À propos): an App
  Store app isn't a beta. The site and the desktop app keep it.
- **Scrolling bounces** past the page's ends, as on iOS everywhere (Tauri
  turns it off; `ios_chrome.rs` turns it back on).
- **A page switch** is a short fade with a touch of scale
  (`:root[data-ios-app] .page-enter`, `src/overrides.css`), as the system's
  tab bar makes one, where the web's rises.
- **A page visited stays alive** behind the others, as a native tab's does:
  back on it, it is as it was left, at its scroll, with nothing built or
  asked again (`src/keptPages.js`, `src/useKeptPages.js`,
  `src/components/KeptPage.jsx`). The website and the desktop app mount a
  page as it's shown and unmount it as it's left, as before.
  - Kept: « Accueil », « Mes notes », the Planning, « Assiduité », the
    Messagerie. Not « Moodle »: its native view keeps Moodle's own state.
  - **Scroll**: each page's is saved as it's left and put back as it shows
    again (the document's on a phone, the column's on a wide screen). A
    first visit starts at the top, the selected tab pressed again still
    goes to the top (« The page's top »), a day opened from « Prochains cours » shows the
    planning from its top.
  - **A hidden page is quiet**: out of the layout (`hidden`), so nothing in
    it is drawn or animated; its clocks and refreshes stop and « Accueil »'s
    clips too (`usePageShown`, `usePageInterval`, `src/pageVisit.js`); what
    watches a size keeps its state, as everything measures 0 there
    (`isInHiddenPage`). A sheet, a menu or a note it had open over the app
    closes with it (`useClosedWithPage`); a mail being written is hidden
    and comes back with the Messagerie.
  - **An arrival is a visit, not a mount** (`usePageVisit`,
    `usePageReturn`): `page_viewed` and `dashboard_viewed` are sent again,
    with their source; what a mount asks is asked again behind what is
    shown, the cache while fresh (grades 5 min, next classes 10 min, mail
    and deadlines at their own pace; the Messagerie looks at its folders);
    a mail, a grade or a day asked from « Accueil » opens in the page
    already there; the planning left on another day opens on today.
  - **A return** plays the page's switch effect and nothing else: the CSS
    animations that start over inside it (it comes out of `display: none`)
    are ended as it shows (`settleAnimations`), so no card or icon arrives
    twice. Reduced motion: no effect at all, as before.
  - **Dropped**: every page on sign-out; the hidden ones when the account
    or the pages there are change. Nothing of a session is kept into
    another.
- **The colour around the web view** is the page's `theme-color`, and the window's
  appearance the app's theme (« Clair », « Sombre »; « Automatique » leaves
  it to the system): the page says both through `POST /__ios/chrome`
  (`src/iosApp.js`).
- **The page knows** it is the iOS app (`isIosApp()`, `src/desktopApp.js`;
  `<html data-ios-app>`): `isNativeApp()` is either app (the server is the
  device's), `isDesktopApp()` the desktop one only. It opens on the login
  page, never offers to install the web app, and says `client: ios` in the
  anonymous statistics.
- **No command for the page**: the capability (`capabilities/default.json`)
  is the desktop's only. What the page says to the app goes through the
  app's own routes (`/__ios/*`, `ios_chrome.rs`), as on the desktop.

## The tab bar

The bar at the bottom is the system's (`UITabBar`: its glass, its selection,
VoiceOver), not the page's: a small Tauri plugin of the repository's, in
Swift (`src-tauri/plugins/tabbar`).

- **The page stays in charge** (`src/iosTabBar.js`,
  `src/components/MobileTabBar.jsx`): it says its tabs, the selected one and
  whether the bar may show, through `POST /__ios/tabbar`. A tab pressed
  comes back as a `tafac:tab` event on window, and the page does what its
  own bar did (go to a page, back to its top, open a link, say why a tab is
  greyed).
- **Tafac's icons**, not SF Symbols: the page draws each of its Phosphor
  icons as a picture (22 pt, as its own bar) and hands them over; the bar
  colours them, the selected one in the brand's colour. SF Symbols only
  stand in for an icon that couldn't be drawn.
- **It hides under what the page opens**: the bar is native, above
  everything the page draws. While a sheet, a dialog or a menu of the
  page's is where the bar is, the page says so and the bar goes (the rule
  Moodle's view has on the desktop, `isSlotCovered`).
- A link tab (the webmail, where mail isn't a page) is never selected: it
  opens over the app.
- **Full labels** (« Messagerie »): the system's bar has room for them,
  where the page's own bar on the site says « Mail ».
- **It goes as the page loads again** (`ios_chrome::page_reloaded`, on the
  window's page load): a reload, an update's, a university picked, iOS's
  own. The page hides it as its tabs go away, but a page that is replaced
  never gets to say so: the bar stayed over the new page's sign-in form.
  The new page shows it again once its tabs are there.
- **The page keeps the bar's place** (`[data-native-bar]`,
  `MobileTabBar`) where the bar is: along the screen's bottom edge, lower
  than the page's own bar was. Higher, it took the presses meant for what
  the page puts just over the bar (the mail reader's toolbar).

## Quick actions

A long press on the app's icon on the home screen offers « Planning »,
« Messagerie » and « Mes notes » (`UIApplicationShortcutItem`), each opening
its tab (`src-tauri/src/ios_quick_actions.rs`, `quick_actions.rs`).

- **The page says which** (`src/iosQuickActions.js`, from `MobileTabBar`),
  from the tabs it shows this student, through `POST /__ios/quickactions`:
  only tabs that are pages of the app (`src/iosQuickActionItems.js`), so a
  university without grades never offers « Mes notes », a greyed « Mes
  notes » isn't offered, and the webmail where mail isn't a page neither.
  The full label (« Messagerie »), as the tab bar.
- **None while nobody is signed in**: the app starts without any, until the
  page says them, and the page takes them away as its tab bar goes (signing
  out).
- **The tab bar's icons** (Phosphor's), in the asset catalog
  (`Assets.xcassets/QuickAction*.imageset`, template SVGs), the tab bar's SF
  Symbols should one be missing.
- **Picked, it is a press on that tab of the system's bar**
  (`TabBar::press`), as a finger's. The app open: at once, what it shows
  over the page (the browser sheet, the share sheet) closed first; the tab
  already shown, nothing. Opening the app: the tab waits for the bar's tabs,
  and Tafac's splash stays over the page until it is pressed (two seconds
  at most past the page's first view: a page with no tabs is on its
  sign-in, and the action is dropped), so « Accueil » never shows on the
  way.
- **How UIKit hands it over**: to the app's delegate, or to the scene's on
  the scene lifecycle (which iOS may run the app on without its Info.plist
  asking). Both are tao's, made at run time, and know nothing of quick
  actions; Tauri's iOS plugins hear of the web view only. So the app adds
  the two methods UIKit asks for (`performActionForShortcutItem`, on each
  delegate: added, nothing replaced) before UIApplicationMain, and wraps one
  of tao's, the scene's `scene:willConnectToSession:options:`, where an
  action that opened the app on the scene lifecycle comes and nowhere else:
  it reads it, then calls tao's.

## Settings from the website

A student who used Tafac as the iPhone's home-screen web app (tafac.fr)
can bring its settings into the app, whose web view keeps its own local
storage. The web app's « Tafac a son app iPhone » screen
(`src/components/IphoneAppTakeover.jsx`) has, under the download, « J’ai
l’app : transférer mes réglages », when it has settings to carry.

- **A link to the app's own scheme**, `fr.tafac.ios://import/#import=…`,
  the settings in the fragment, as the old l'ent address did for tafac.fr
  (`src/settingsTransfer.js`): the same keys, each in the shape its reader
  takes, no session, no custom background or profile photo (whole images).
  The scheme is declared in `project.yml`'s `info` (`CFBundleURLTypes`).
  Not a tafac.fr link: iOS never opens an app for a link of the domain the
  page tapping it is on, and the home-screen web app is tafac.fr. Not
  `tafac:` either: the page is served on it inside the app (`links.rs` keeps
  any `tafac:` address in the window), and a word that short could be
  another app's; the bundle id's form is Tafac's alone.
- **How the app gets it** (`src-tauri/src/ios_settings_link.rs`,
  `settings_link.rs`): the app running, from tao's delegates, which hand
  it on as Tauri's `RunEvent::Opened` (`ios.rs`); the link opening the app,
  on the scene lifecycle, only in the options of the scene's
  `scene:willConnectToSession:options:` (its `URLContexts`), which tao
  reads nothing of: the method `ios_quick_actions.rs` wraps already reads
  them too. Only that link, base64url after `#import=`, at most the page's
  cap, is kept; anything else of the scheme is left alone.
- **The page takes it once** (`src/iosSettingsLink.js`): the app tells it
  by a `tafac:settings-link` event (what shows over the page, the browser
  sheet, the share sheet, goes first), and the page asks
  `POST /__ios/settingslink`: 200 `{ settings }` or 204. It asks as it
  starts too: a link that opened the app came before the page could hear
  of it.
- **The student says yes first** (`src/components/IosSettingsImport.jsx`):
  any page can open such a link, so where the old address was checked by
  the referrer, the app asks « Importer vos réglages du site ? » in the
  system's alert (« Menus », the alert), with what would come over
  (« Établissement, Favoris et Couleurs »): only the settings the app
  doesn't have yet, since one set in the app is kept. « Importer » (the
  preferred button) stores them and the page loads again with them; then
  the student signs in, as usual. Nothing left to bring: « Rien à
  importer », one « OK ». Where the system's alert can't show, the page's
  own dialog asks the same.
- **Never over the first launch's story**: the question waits for the
  first session check and, on a first launch, for the story's end (or
  « Passer »), which stores that it is over (`isSettingsLinkHeld`,
  `src/iosSettingsLink.js`). The page loading again after « Importer »
  goes on to the university's step, never through the story again.
- **Moodle's view** leaves the screen under the question, by the page's
  own rule (`isSlotCovered`, `src/desktopMoodle.js`: the body's
  `native-alert-open` while the alert is up, as under the page's dialogs),
  and comes back after « Annuler »; « Importer » reloads the page, which
  hides it anyway.
- Safari asks before opening the app (« Ouvrir dans « Tafac » ? »). The app
  not installed, the link opens nothing: the action says « J’ai l’app ».

## The page's top

As in every app of the system's (`src/pageTop.js`, `src/iosPageTop.js`,
`src-tauri/plugins/scrolltop`):

- **The selected tab pressed again** goes back to that tab's first screen
  (the Messagerie: from a mail open, or several picked, to the list); there,
  to its top; at its top, nothing. The bar tells it apart from another tab
  (`tafac:tab-again`). The website's own bar still only scrolls to the top.
- **The status bar tapped** takes what is shown to its top: the content of
  the sheet or dialog open over the page (never the page under it), else
  the page.
- **The page says what its first screen and its parts are**, while it is
  the one shown (`usePageRoot`, `usePageScroller`, `src/usePageTop.js`): a
  way back while it is elsewhere; what scrolls by itself where the document
  doesn't (the column on a wide screen, the mail's reader beside the list).
  A sheet says nothing: what scrolls in it is found as the bar is tapped.
  On a phone every page scrolls the document.
- **UIKit's own move**: WebKit gives the status bar's tap to the document
  alone. The plugin takes it from the web view's scroll view (its
  delegate's `scrollViewShouldScrollToTop`) and tells the page
  (`tafac:status-bar`); the page picks the part, the first of them not at
  its top (a part inside another first, the document last), and says its
  box (`POST /__ios/top`). Each part of the page that scrolls by itself is
  a scroll view of WebKit's in the app: the plugin finds it by that box and
  its content's height and takes it up as UIKit takes a list
  (`setContentOffset`, animated). Where none is found the page scrolls it
  itself (`behavior: smooth`).
- No haptic: the system gives none for either.

## Menus

The page's context menu (`ContextMenu`: a long press on a grade, a mail, an
app's tile; the menus opened from a button) and its dropdowns (`Dropdown`:
the semester, the planning's view, the settings' choices) are the system's
menu (`UIMenu`: its glass, its haptics, its place next to the finger), by a
second small plugin (`src-tauri/plugins/menu`).

- **The page stays in charge** (`src/iosMenu.js`): it says where the menu
  opens and what is in it through `POST /__ios/menu`; the item picked comes
  back as a `tafac:menu` event on window (nothing picked: `id: null`), and
  the page does what its own menu did.
- **Tafac's icons** again, drawn by the page (`src/iosIcons.js`); a colour
  to pick is its dot, a ticked item is ticked, a destructive one is red, a
  separator starts a new group, a count goes after the label in brackets.
- **A dropdown** keeps the page's own button; the menu hangs from it, the
  choice in force ticked, the dropdown's actions past a line. A label in
  two parts (« Semestre 5 · 2026/2027 ») is a line and a smaller one under
  it.
- **UIKit opens a menu from a control**, not at a point: the plugin puts a
  button with nothing to see where the page says (one point for a context
  menu, the box of the page's button for a dropdown), and opens its menu
  (`performPrimaryAction`, iOS 17.4). That button must stay a working
  control until the menu has closed: UIKit sends the pick through it.
- **Where it can't be the system's, it is the page's own**, as on the web:
  before iOS 17.4 (the app's route answers 501, once), and a list the
  system couldn't draw (each label in its own font).

**The alert** is the same plugin's (`alert`, `POST /__ios/alert`,
`src/iosAlert.js`): a `UIAlertController` with a title, a line and its
buttons (one in the cancel style at most, the preferred one in bold),
presented over whatever is over the page. The button pressed comes back
as a `tafac:alert` event, `{ token, id }`; a second alert replaces the
first, which answers `null`. 501 where it can't show: the page asks in its
own dialog. Used for the website's settings (« Settings from the
website »).

## Glass

The controls of the page's own chrome (the pills and round buttons of a
page's header, of a bar floating over it) are of the system's glass
(`UIGlassEffect`, iOS 26: it bends and lights what passes behind it, and
gives under a finger), by a third small plugin (`src-tauri/plugins/glass`).
A page's element can't be of that glass: only a native view can.

- **The page stays in charge** (`src/iosGlass.js`): it says which controls
  there are, where each is, how it moves with the scroll and what it shows,
  through `POST /__ios/glass`. Nothing comes back.
- **Which controls**: `data-ios-glass`, on a pill (a button, a link, a
  `.button-group`) or on a header's row or a bar, whose pills it then takes
  (what the page draws a surface for); `data-ios-glass="off"` keeps one
  out. A `.lent-button`'s glass is tinted with its fill. Marked today:
  « Accueil »'s account button; the title rows of « Mes notes » and
  « Assiduité » (the semester, « Simuler », the PDF); the planning's first
  row (the day, « Aujourd’hui », the view, the actions); the mail list's
  « Actualiser » and « Nouveau message »; the mail reader's way back and
  its toolbar. Glass is for the controls floating over a page, not for
  what a page is made of: no card, no row, no widget, nothing in a sheet,
  a dialog or a menu, no text field.
- **The glass is in the web view**, in the view that holds the page's
  content (WebKit's own, found by its class's name: not found, the page
  keeps its own drawing), not over it:
  - there it scrolls with the page by itself, bounce included. What the
    page holds to the screen or sticks to its top is put back in place at
    each step of the scroll, in the same frame, by three rules (`fixed`,
    `sticky`, `page`: `controlTop`, `src/iosGlassModel.js`, as WebKit was
    seen to place the page's own elements, pulled past both ends). Nothing
    runs in the page while it scrolls, and nothing is sent;
  - a finger on the glass is a finger on the page too (WebKit's gesture
    recognizers are that view's): the glass gives under it, and the press,
    a long press or a scroll started there are the page's own, on its own
    element, still there under the glass. The glass has no action, and
    VoiceOver is left the page's element.
- **What a control shows** is a picture the page paints of it
  (`src/iosGlassPaint.js`: its text, its icons, its photo, in the page's
  own colours), which the app lays in the glass; the glass wears the page's
  theme, whatever is behind it. An icon that turns for good (« Actualiser »
  at work) is turned by the app; the app's spinner is the system's.
- **The page's own drawing is off** under a glass (`data-ios-glass-on`: a
  filter, the element still there and pressed). Glass and drawing are never
  both seen, nor neither: a new control's drawing is off before it was ever
  painted, and its glass is there with the frame that has it; one whose
  drawing shows (a sheet just closed over it) keeps it until its glass has
  faded in over it; a sheet opening, the drawing is back at once and the
  glass fades out over it.
- **Frame for frame with the page**: the app shows a change at once, where
  a page's frame takes its time to the screen (a page coming in: up to
  0.2 s in the simulator). So the page marks the frame that carries a
  change (its `theme-color`, the two last bits of each channel, nothing to
  the eye: WebKit hands the app that colour with the frame itself) and the
  app waits for that mark, a quarter of a second at most. A control comes
  in with what animates its page in (the switch's scale and fade, a mail's
  slide), from where that animation is by then; several animations at once
  are played as one, on the clock of the last to end.
- **Kept the page's own**, rather than a glass that would lag or show
  through: a control under a sheet, a dialog or a menu (the glass is over
  all of the page), in a part of the page that scrolls on its own, moved
  by a script (the planning's week strip, swiped), turned, or under an
  animation the app can't play along (anything but moves, scales and
  fades). The mail's folder pills too (they change width as one is
  picked), and Moodle's toolbar (on a phone it lies behind the status bar
  today: its place first).
- **Under the status bar** a control fades as the page's own veil covers
  it (`.ios-status-veil`): a mask the app moves with the scroll.
- **Where it isn't**: before iOS 26 and on a tablet the app's route answers
  501, once, and the page keeps its own drawing.

## Swipe back

A swipe from the screen's left edge leaves a view for the one it was opened
from, following the finger, as a navigation controller's does: the view
slides off with a shadow along its edge, the one it came from slides in
under it from a third of the way behind, in a light shade that lifts as it
comes; let go past the middle or with speed it goes, otherwise it springs
back. A small plugin of the repository's (`src-tauri/plugins/swipeback`),
the page in charge (`src/swipeBack.js`, `src/iosSwipeBack.js`,
`src/useSwipeBack.js`).

- **Where**: a mail open on a phone (back to the list it came from, its row
  in the middle), a UE opened full page (back to « Toutes les UE », its tile
  where it was). Nowhere else: a tab's own page has no back (the swipe
  isn't there at all), a sheet goes down as sheets do (a grade's, the
  composer), « Réglages » is a sheet with its sections side by side.
- **Not WebKit's swipe** (`allowsBackForwardNavigationGestures`, Moodle's
  view has it), for what it is made of rather than for what was seen (it
  wasn't tried in the app): it goes through the history, and here every
  page switch is an entry (`src/appHistory.js`), so on a tab's page it
  would go back to the previous tab; what it shows coming in is a picture
  WebKit took of the entry as it was left, so the list would come in as it
  was before the mail was read (its row unread, elsewhere in the list
  than where the step back puts it) and change once the finger lets go;
  and the page's own slide back to the list (`mail-pop-in`) would play
  after WebKit's.
- **How it is drawn**: one web view can't show two views live. As the finger
  starts, the app takes a picture of the view shown (`snapshotView`, at
  once) and lays it over the page; the page shows in its place, live, what
  the view came from, as it will be once back, the view itself kept as it
  is out of sight. The motion is the app's, on the finger's own frames;
  the page changes what it shows once as the swipe starts, and once as it
  ends (the history's step back, which changes nothing on screen, or the
  view again at its scroll, under its picture until it is drawn).
- **Frame for frame**: the page marks the frame that shows the view it came
  from (its `theme-color`, `src/iosFrameMark.js`, the glass's mark); until
  that frame is on screen, what is uncovered is the page's colour, not the
  view's own frame.
- **Nothing in the page is fought**: the swipe starts on the edge only, and
  what scrolls in the page waits for it to fail (a touch elsewhere fails it
  at once); once it has started the page's own touches are cancelled. The
  system's tab bar stays where it is, over both views.
- **Reduced motion**: the swipe still follows the finger (it is the finger's
  own motion, as in every app).

## Moodle

« Moodle » is a page of the app, as on the desktop (`docs/DESKTOP.md`):
Moodle itself, signed in through the launch relay, under the page's toolbar
and down to the screen's edge: it shows through the system's tab bar and
scrolls clear of it (the view's bottom margin is what lies over it; what a
Moodle page pins to its bottom stays above the bar).

- **One logic for both apps** (`src-tauri/src/moodle.rs`): what the view may
  load, how it signs in and signs in again, what the toolbar says, the
  page's routes (`/__desktop/moodle/*`, the same on iOS). Only the view
  under it differs.
- **The view** is a `WKWebView` of the app's own
  (`src-tauri/plugins/moodle`, in Swift; `moodle_ios.rs` for `moodle.rs`):
  Tauri gives a window a second web view on the desktop only. As the
  desktop's: its cookies in memory only, gone with the view (closed when the
  student signs out or in); a configuration without the app's scheme, so
  nothing in a course page can ask the app's server anything; Moodle's own
  pages in Tafac's look (`moodle_style.rs`); Safari's name in its user
  agent; a swipe from the edge goes back.
- **What it may load**: WebKit wants its answer at once, so the view
  decides by itself what stays in it, from the university's addresses the
  server lists (`MoodlePlugin.stays`, the « stays » half of `moodle.rs`'
  `classify`: keep the two in step). Any other address is not loaded and
  goes to `moodle.rs`, which opens it over the app or refuses it.
- **Files**: what Moodle sends as a file, or what the view can't show, is
  downloaded and handed to the share sheet (save to Files, open in another
  app, print).
- A link to Moodle anywhere in the app (a deadline, its tile, a link in a
  mail) opens in « Moodle », as on the desktop.
- **Not for the demo account.** The view opens on what the server says of
  the session's university, and the demo has no session: its « Moodle » is
  a link to Moodle's own address (`src/navItems.js`), which opens over the
  app as any web address does.

## Links

Tauri's web view tells an app about `window.open` and `target="_blank"` on
the desktop only: on iOS WebKit's request went unanswered and nothing
opened. `src-tauri/src/ios_windows.rs` gives the web view's delegate the
method WebKit asks for, which hands the address to the app's rule
(`ios::open_new_window`). A window asked without a press in the page (a tab
of the system's bar is pressed outside it) is allowed too.

- A web address (a link in a mail, a university service through the launch
  relay with its CAS ticket, Moodle) opens **over the app**, in the system's
  browser sheet (`SFSafariViewController`): « OK » comes back to the app.
- `mailto:` and `tel:` open in the app iOS has for them.
- An app page asked in a new tab loads in the window, the only one.
- Anything else is refused, by the same rule as on the desktop
  (`links::classify_navigation`).

**Files**: what the page downloads (a mail's attachment, « Certificat de
scolarité », the grades PDF, the planning's .ics, any file the page makes)
goes to the system's **share sheet** (`UIActivityViewController`: save to
Files, open in another app, AirDrop, print), as Moodle's files do, where the
desktop opens its Save panel. A mail's attachment was downloaded this way
on an iPhone (TestFlight, December 2026).

- **The page makes a blob of it**: what it builds itself (the .ics, the
  certificate and the grades PDF it fetched), or a file of the app's (an
  attachment), which it fetches first with its own session and saves from
  a blob (`src/desktopDownloads.js`, as on the desktop: the web view can't
  download the app's own address). Nothing new in the page but that.
- **WebKit downloads the blob** (wry's download delegate, Tauri's
  `on_download`; `src-tauri/src/ios_downloads.rs`) into a folder of its own
  in the app's temporary folder, under a cleaned name (no folder in it, not
  hidden, « Tafac » for none). The address goes by the window's rule: a
  blob, a data link or the app's own downloads; a web file opens over the
  app, as a link; anything else is refused. Nothing is sent anywhere else.
- **Then the share sheet takes it** (`src-tauri/plugins/share`, another
  small plugin), over whatever is shown over the app. Its folder goes once
  the sheet is closed; what a closed app left there goes as it starts.
- A mail's PDF (« Enregistrer en PDF ») tries the page's own share first
  (`navigator.share`, WebKit's sheet), as in an iPhone's browser; where the
  web view has none or refuses it, it downloads as above. The week's
  picture has both: « Partager » (`navigator.share`) and its download.

**Sending a file** (the mail composer's attachments, `uploadMailAttachment`
in `src/entApi.js`): WebKit hands the app's own address (`tafac://`, on iOS
and on the Mac) no body at all for a request whose body is a `File` or a
`Blob`, only for bytes. A file is read first (`arrayBuffer()`) and its bytes
sent; the browser still sends the file itself. Sent as a file, every
attachment came back « Échec de l'envoi ». WebKit tells no upload progress
for the app's address either: the file's row is full once the server has
it.

## Permissions

What iOS asks the student before the app gets it, in `project.yml`'s
`info` (and `Info.plist`, which xcodegen writes from it). Without its text,
iOS closes the app at the first tap that needs it. Impersonal, the same for
every university:

- `NSCameraUsageDescription`: the file pickers (profile photo, « Mes
  images », a mail's attachments, an absence's proof) offer to take a
  photo;
- `NSMicrophoneUsageDescription`: and a video, with its sound;
- `NSPhotoLibraryAddUsageDescription`: the share sheet's « Enregistrer
  l'image » (the week's picture, a downloaded file).

## Staying signed in

As on the desktop (`signin.rs`, docs/DESKTOP.md « Staying signed in »): a
release build keeps the login in the Keychain and makes the session again
whenever the university's dies; the login form comes back only when the
student signs out or the university refuses the login. A debug build keeps
the login in memory for the run. The session secret goes to the Keychain
too (`secret.rs`).

Both entries are readable while the iPhone is locked, once it has been
unlocked since it started (`keychain.rs`:
`kSecAttrAccessibleAfterFirstUnlock`). The app is also started in the
background, the phone in a pocket (Notifications, below). An entry written
without saying so (what the keyring crate did, until 0.35.0) is readable
only with the phone unlocked: such a start read nothing, took it for no
login kept for as long as it ran, and the student who opened the app later
found the login form. An entry from then is changed the first time it is
read, the phone unlocked. A Keychain that can't be read is asked again
later, and never taken for an empty one.

The app coming back on screen tries at once a sign-in that waited for the
network (`ios_notifications.rs`, the plugin's « active »).

What the page says about it is the iOS app's own (`src/iosSignInNote.js`),
where the site and the desktop app say the password is never kept: under
the sign-in form (the login page, the first launch), that the password goes
only to the university and stays in the iPhone's Keychain until the student
signs out; in À propos, the university's disclaimer with that sentence in
place of « jamais stockés ». Réglages › Confidentialité says the app sends
the statistics itself (PostHog set not to keep the IP address), reads the
mails, and keeps the last list in its data until sign-out (`head_start.rs`),
as the public policy's « Dans les applis ».

## Saved passwords

The sign-in's fields (`autocomplete="username"`, `"current-password"`,
`LoginPage.jsx`) get the logins saved for tafac.fr in the QuickType bar,
and a login the university accepts is offered to be saved for tafac.fr
(Passwords, iCloud Keychain), as Safari does for tafac.fr itself: one
saved login does for the app, tafac.fr in Safari and the desktop app.

- **Apple lets it only when both sides name each other**: the app's
  entitlement lists `webcredentials:tafac.fr`
  (`tafac-desktop_iOS.entitlements`), and tafac.fr's
  `/.well-known/apple-app-site-association` lists the app (`APPLE_APP_IDS`
  in the server's environment: `own/statics.rs`). iOS reads that file
  through Apple's own cache as the app is installed, and again now and
  then. Without it, the QuickType bar offers nothing of tafac.fr's and the
  system refuses to save.
- **Saving is the app's**: iOS offers to save nothing typed in a web view
  (Apple, WWDC 2018 « Automatic Strong Passwords and Security Code
  AutoFill »). Once the university accepted a login the page sent, the
  bridge hands it over (`signin::accepted`, `bridge.rs`) and the app asks
  the system to offer it (`ios.rs`, `src-tauri/plugins/passwords`, in
  Swift): `ASCredentialDataManager` from iOS 26.2, before it
  `SecAddSharedWebCredential` (deprecated since). The system asks the
  student. A login with a one-time code is offered too, once the code went
  through; a sign-in the app makes again with the kept login is not.
- **One login per university, all for tafac.fr**, as the web saves them:
  the login is the university's own (no prefix: it would be filled into the
  field as it is), and each is named after its university (« Tafac ·
  Rennes 2 », the title iOS 26.2 takes, where a password manager shows
  one). The university picked on the sign-in screen is where the login
  goes.
- **The password** goes from the bridge to the system and nowhere else: it
  is kept nowhere new (the kept login is `signin.rs`' own, as before), and
  only an error's domain and code are logged.
- **To switch it on, once**: on tafac.fr's server,
  `APPLE_APP_IDS=P8XRQT7Z4K.fr.tafac.desktop,P8XRQT7Z4K.fr.tafac.ios` and a
  restart, checked at `https://tafac.fr/.well-known/apple-app-site-association`
  and at Apple's cache (`https://app-site-association.cdn-apple.com/a/v1/tafac.fr`,
  kept there up to 6 hours); the Associated Domains capability on the App
  ID `fr.tafac.ios` (Certificates, Identifiers & Profiles), which the
  provisioning profiles then carry. Before both, a build with the
  entitlement installs and runs, with nothing to offer.
- The desktop app does the same through the page (`src/desktopPasswords.js`,
  `docs/DESKTOP.md`); the iOS app doesn't open the desktop's sheet of saved
  passwords: the QuickType bar is where iOS offers them.

## First launch

The first time the app is opened, before anyone is signed in: a story of
what Tafac does (a page per feature, the app's own cards over Tafac's
renders), then, in a sheet, the university, the sign-in (the login page's
own form) and the notifications. Once, in the iOS app only; an install
from before it never sees it. Its frames, its motion, its states and how
to see it in a browser: `docs/IOS-ONBOARDING.md`
(`src/iosOnboarding.js`, `src/useIosOnboarding.js`,
`src/components/IosOnboarding.jsx`).

## Notifications

A notification when the student gets a new grade, a new absence, a new
mail or new Moodle work, or when a class of their next two weeks changes,
while the app is closed: a small plugin of the repository's
(`src-tauri/plugins/notifications`, Swift) for the system's side, the app's
Rust for the rest (`src-tauri/src/ios_notifications.rs`,
`src-tauri/src/notifications.rs`).

- **Réglages › Notifications** (`src/components/NotificationsSettings.jsx`,
  `src/iosNotifications.js`), in the iOS app (and, simulated, in a
  development build outside it): « Nouvelles notes », « Absences et
  retards », « Planning », « Travaux Moodle », « Nouveaux mails »,
  each where the university has it, under a lock screen showing what each
  says. Switched on, the
  system's permission is asked (its sheet, once); refused, the choice stays
  off. The app keeps the choices and says what it can do through
  `POST /__ios/notifications`; the page only shows it.
- **The BDE's events** (« Événements du BDE »: a new event, a reminder
  before one the student said « J'y vais » to): not in the app yet, which
  has no BDE data (`docs/BDE.md`, « Notifications »: what's missing and
  how). The page is ready: the row shows only once the app's answer
  carries `bde` (`iosNotificationKinds.js`, `fromApp`), and what is said
  and when is `src/bdeNotifications.js`. The app's answer doesn't carry it
  today, so nothing shows.
- **Checked in the background**, by the system's background refresh
  (`BGAppRefreshTask`, `fr.tafac.ios.check` in `Info.plist` with the
  `fetch` background mode). Its handler is registered as the plugin is
  made, while Tauri builds the app, before `UIApplicationMain` (iOS wants
  it before the app has finished launching). The app asks for a wake-up not before half an hour; iOS
  decides when, from how often the student opens the app, the battery, the
  network: often hours later, never with « Actualisation en arrière-plan »
  off or in Low Power Mode, not once the app has been swiped away. So a
  notification may come late, never at the minute. Each wake-up asks for
  the next one.
- **A check** asks the report (its grades and its absences), the mail,
  Moodle's upcoming work and the next 14 days of the timetable as the page
  would, through the
  bridge, signed in again with the kept login when the CAS ended the
  session (`signin.rs`), and ends after 25 s whatever it got (iOS gives
  about 30). A Keychain that can't be read then checks nothing and keeps
  the next wake-up. What wasn't seen is posted. The timetable is the student's own
  groups', as the page says them (`{ planningResources }`, from the group
  picked in Réglages › Planning); a class moved, in another room,
  cancelled, or added on a day already looked at is a change.
- **Seen**: what a check found, and what the page was answered while the
  app was on screen (the page's own grades and inbox, not another folder,
  a search or another semester; Moodle's cards; the planning's week of the
  student's groups, not a room's or a teacher's). A wake-up starts the page too, in the
  background: its answers then don't count, or the check would find
  nothing new. A choice switched on starts from what there is: nothing
  given before is told.
- **What is said**, short and in French: « Nouvelle note en R5.07 », the
  evaluation's name under it, never the grade (it would show on the lock
  screen); an absence, its subject and when; a mail, its sender and its
  subject; a Moodle work, its course, its name and when it's due; a change,
  the class and what changed (« Cours déplacé : R5.07 »). More than three
  of a kind at once: one notification that counts them. Pressed, it opens
  its page (« Mes notes », « Assiduité », the Messagerie, « Moodle », the
  planning: `tafac:open-page`), in the tab bar or not.
- **Double authentication**: an account that signs in with a one-time code
  has no login kept, and only the student can sign in again, so it can't
  be checked. `signin.rs` marks a session made with a code (a file of the
  app's data, `signed-in-with-code`, to be known at the next launch); the
  section says « Incompatible avec la double authentification » and its
  switches stay still. The demo account: « Indisponible avec le compte de
  démonstration ».
- **Refused in the iPhone's Réglages** (the notifications, or the
  background refresh): the section and the first launch say so, with
  « Ouvrir les Réglages », which opens the app's page there
  (`{ openSettings: true }` to `POST /__ios/notifications`; the plugin's
  `openSettings`, `UIApplication.openSettingsURLString`). Read again as the
  app comes back.
- **Per student**: the choices and what was seen (`notifications.json` in
  the app's data) are the kept login's; another student finds them off.
  The student's own sign-out forgets them and stops the wake-ups; an
  expiry doesn't.
- **In the simulator** there is no background refresh (the request is
  refused). Debug builds: `SIMCTL_CHILD_TAFAC_NOTIFICATIONS_CHECK=1` runs a
  check ten seconds in, as a wake-up would;
  `SIMCTL_CHILD_TAFAC_NOTIFICATIONS_SAMPLE=1` asks the permission and posts
  two made-up notifications the way a check posts its own. On a phone, a
  wake-up can be asked from Xcode's debugger, the app paused:
  `e -l objc -- (void)[[BGTaskScheduler sharedScheduler] _simulateLaunchForTaskWithIdentifier:@"fr.tafac.ios.check"]`.

## Remote settings

An update takes the App Store's review. Meanwhile the app reads a small
signed file from tafac.fr, patches over its universities' settings for the
page: a feature switched off, a setting of the page's. Data only, never
code, never a new domain: `docs/REMOTE_SETTINGS.md`.

## Widget

« Prochains cours » on the home screen (small, medium) and the lock screen
(rectangular, inline): a WidgetKit extension of the app's
(`src-tauri/gen/apple/TafacWidget`, in Swift), the sibling of « Accueil »'s
card (`WidgetNextClasses`).

- **What it shows**: the card's day (today while a class of it isn't over,
  else the next day with classes), in the card's notation (« 8h30 »,
  « Aujourd’hui », « Demain », « Lun. 7 déc. »). Small: the next class,
  its hour large (SN Pro), its title, its room, the card washed in its
  course's colour. Medium: the card itself, its title row then two
  classes, each its hours beside a tile of its colour; a day with one
  class left shows the next day's first under it, or, with none after it,
  grows its tile as the card's blocks grow. Lock screen: hour,
  title, room, in the system's font and ink.
- **States**: a class under way (« En cours »); no class in the window the
  page asked (« Aucun cours à venir », « Rien de prévu jusqu’au 19 déc. »);
  nothing saved, signed out or never loaded (« Aucun cours enregistré »,
  « Disponibles après la connexion à Tafac »); past that window (« Cours
  à actualiser », « Mis à jour à l’ouverture de Tafac »); classes saved
  more than a day ago (« Mis à jour hier », « le 27 nov. »).
- **Tinted and clear home screens**: no wash, the tiles in the system's
  ink, the bars and the icon (an SF Symbol there) in its tint.
- **Where the classes come from**: the page, each time it has fresh ones
  from the planning (`persistNextClassCache`, `src/upcomingClasses.js`):
  those to come of the window it asked (21 days), each with its course's
  colour (`src/planningAccents.js`, the planning's), and the window's end
  (`src/iosWidgetPayload.js`), through `POST /__ios/widget`
  (`src/iosWidget.js`). The page has what the widget needs, the colours
  above all, which the bridge, seeing only the timetable's answer, hasn't.
- **The app** checks and trims what the page says (`src-tauri/src/ios_widget.rs`:
  48 classes at most, the window two months at most, colours `#rrggbb`),
  and a small plugin (`src-tauri/plugins/widget`) writes it into the App
  Group's folder (`group.fr.tafac.ios`, `next-classes.json`) and asks
  WidgetKit to draw again.
- **Without the app**: the timeline is that file seen at each time what it
  shows changes by itself (a class starting or ending, midnight, the
  classes growing old, the window's end), so « next » moves on as classes
  pass.
- **Forgotten** on sign-out (the page's `clearNextClassCache`), and when the
  app sees a sign-in or a sign-out (`ios.rs`).
- **The faces** are the page's, converted from its `.woff2` (Collab Sans
  Medium and SemiBold, cut to Latin; SN Pro SemiBold and Bold), in
  `TafacWidget/Fonts` with their licences. Text follows the reader's size
  up to « xxLarge » on the home screen (a card of a fixed size).
- **Its version** is the app's, copied as it builds (a script of the
  extension's target in `project.yml`): Tauri writes the app's only.
- **iOS 17** at least (the widget's own background); the app still opens
  on iOS 15.

**On the Apple Developer account**, before a build for a phone or
TestFlight (team `P8XRQT7Z4K`):

1. An App Group `group.fr.tafac.ios` (Identifiers › App Groups).
2. The App ID `fr.tafac.ios`: the App Groups capability, with that group.
3. A new App ID `fr.tafac.ios.widget`: the App Groups capability, with the
   same group.
4. Profiles: Xcode's automatic signing makes them (the TestFlight
   workflow's key too, with its role); made by hand, one for each App ID.

A simulator needs none of it.

**Seen so far** (29 November 2026, iPhone 18 Pro simulator, iOS 27): the
widget's views drawn by SwiftUI (`ImageRenderer`) in a small app of their
own, every state at the small, medium and lock screen sizes, both themes,
and at « xxxLarge » (before the review's last fixes: the statuses'
titles, the tinted home screens, the lone class's tile, the lock screen's
fallbacks at large text sizes, not drawn); a debug build of the app with the extension, stopped
once the extension was compiled, signed and the gateway's Rust built. Not
seen: the widget on a home screen (WidgetKit drawing it, its timeline, the
system's margins and corners, the tinted and clear home screens), the App
Group in the simulator or on a phone, the plugin writing the file, the
lock screen's accessories in the system's ink, VoiceOver.

## Commands

| | |
|---|---|
| `npm run ios:dev -- "iPhone 17" --no-dev-server` | Builds the page (`npm run build`, before Tauri starts: Tauri copies the app's resources, `dist/` among them, as it starts), then the app, and opens it in that simulator |
| `npm run ios:build -- --export-method debugging` | The app for a phone, a release build signed for development (team `P8XRQT7Z4K` in `tauri.ios.conf.json`, an Apple Development certificate in the keychain): `src-tauri/gen/apple/build/arm64/Tafac.ipa`. Onto a phone plugged in and unlocked: `xcrun devicectl device install app --device <its id, from devicectl list devices> <the .ipa>` |
| `npx tauri ios build --debug --target aarch64-sim` | A debug build for the simulator, without opening it (`npm run build` first): `src-tauri/gen/apple/build/arm64-sim/Tafac.app`, installed with `xcrun simctl install booted <it>` |

Needs Xcode, Rust with the iOS targets (`rustup target add aarch64-apple-ios
aarch64-apple-ios-sim`) and `rustup component add llvm-tools` (the Swift
plugins' symbols, in a release build), and what `tauri ios init` asks for
(Homebrew's xcodegen, libimobiledevice, cocoapods).

The Xcode project (`src-tauri/gen/apple`) is in the repository:
`project.yml` holds what was added by hand (French, the plugins' files).
After a change there: `xcodegen generate` in that folder.

**In the simulator**, without rebuilding the app, after a change to the
page:

```sh
npm run build
APP=$(xcrun simctl get_app_container booted fr.tafac.ios app)
rsync -a --delete dist/ "$APP/assets/dist/"
xcrun simctl terminate booted fr.tafac.ios; xcrun simctl launch booted fr.tafac.ios
```

A change to the gateway or the app's Rust is a new build.

The app's log:
`xcrun simctl spawn booted log show --last 1m --predicate 'subsystem == "fr.tafac.ios"'`.
`SIMCTL_CHILD_TAFAC_LOG_REQUESTS=1` logs each request of the page's, with
its answer's status, time and size, and `tonapi` after the ones the
gateway answered (debug builds).
`SIMCTL_CHILD_TAFAC_START_PATH=/rennes` before `simctl launch` opens on that
page, and `SIMCTL_CHILD_TAFAC_PRESS_TAB=moodle,planning` presses those tabs
one after the other, a few seconds apart, by the way a finger does (debug
builds: nothing taps a simulator from a script).

**Signed in without tapping**: there is no socket to sign in over any more
(the app answers its own scheme only). The page's own sign-in, typed, or a
UI test's (« Not done yet », Taps).

## Releases

A release's iOS app goes to **TestFlight** by itself
(`.github/workflows/ios.yml`): built with the tag's version, signed for
distribution, uploaded to App Store Connect. The internal testers' group
there gets it once Apple has processed it (some minutes), with no review.

- **When**: with each release, called by `ci.yml` as the desktop app is,
  once the repository variable `IOS_RELEASE` is `true`; or by hand
  (Actions › iOS app › Run workflow) for a tag already pushed.
- **A test build**, the iOS app alone: by hand with no tag, a branch and a
  version (`gh workflow run ios.yml -f ref=main -f version=0.29.0`). No
  tag, no release, no image, no desktop app. Give it the next release's
  version: that release's build then follows it in TestFlight.
- **The key**: the App Store Connect API key the desktop app's notarization
  already uses (`APPLE_API_KEY_ID`, `APPLE_API_ISSUER`,
  `APPLE_API_PRIVATE_KEY`). It signs (Xcode asks Apple for the distribution
  certificate and profile itself: none is kept in the secrets) and uploads,
  so its role must be Admin, or App Manager with access to certificates.
- **The statistics' key** (`POSTHOG_PROJECT_KEY`, PostHog's public project
  key, as tafac.fr's) is built into the app. With it the app sends the
  anonymous statistics and the page shows Réglages › Confidentialité;
  without it, neither. It reaches the build by a file, not by the
  environment: the app's Rust is compiled inside Xcode (`tauri ios
  xcode-script`), and the Tauri CLI hands that build only the variables it
  knows (`TAURI*`, `WRY*`, `CARGO_*`, `RUST_*`). Every build until 0.35.0
  was given the key in `TAFAC_POSTHOG_PROJECT_KEY` and left without it. So
  the workflow writes `src-tauri/posthog-project-key` before the build,
  `src-tauri/build.rs` reads it (release builds only), and a step checks
  the key is in the `.ipa` before anything is uploaded: a build without it
  fails. The build says which it is (`Tafac: anonymous statistics built
  in`, or `NO anonymous statistics in this build`).
- **A build made on a Mac** for the App Store needs the file too, written
  once (git ignores it): `printf '%s' '<the key>' >
  src-tauri/posthog-project-key`. A development build (`npm run ios:dev`)
  leaves it out, as the development server sends no statistics.
- **The version** is the tag's; **the build number** is the time of the
  build (`YYYYMMDDHHMM`), so a version built again always passes.
- **The runner** needs an Xcode with the iOS 26 SDK (the glass controls);
  the workflow takes the runner's newest and stops with a clear error
  otherwise.
- **What Apple asks of every app**, in the Xcode project
  (`src-tauri/gen/apple`): no alpha channel in the icons; the encryption
  declaration (`ITSAppUsesNonExemptEncryption: false`: HTTPS only); a
  privacy manifest (`tafac-desktop_iOS/PrivacyInfo.xcprivacy`: no tracking,
  the anonymous statistics as three kinds of data, each not linked to the
  student and for analytics only: product interaction (pages and actions),
  performance data (load times, in ranges) and other diagnostic data (an
  error's kind, `docs/ANALYTICS.md`), and the system APIs the app's binary
  uses that need a reason). `project.yml` is the project's source: after a
  change there, `xcodegen generate` in that folder.
- **iPhone only** (`TARGETED_DEVICE_FAMILY: "1"`, the app and the widget):
  no iPad version on the App Store, so no iPad screenshots. An iPad can
  still run it at an iPhone's size, where it reads as a phone; the code's
  tablet paths stay for the web app's layout.
- **In App Store Connect, by hand, once**: the app (`fr.tafac.ios`), the
  internal testers' group, and the App Privacy answers, which must say the
  same as the manifest (usage data: product interaction; diagnostics:
  performance data and other diagnostic data; none linked to the student,
  no tracking, analytics only; no crash data).
- **Run since v0.32.0**: its builds reach TestFlight and install on a
  phone. GitHub's macOS runners sometimes have no room: the job is then
  cancelled with no step run, and `gh run rerun <id> --failed` sends it
  again.
- **Testers outside the team** need Apple's beta review of the first
  build: a login for the reviewer (the demo account), and the glass
  plugin's lookup of WebKit's content view by its class name may be
  questioned.

## Checked

Without Node (27 November 2026), in a new iPhone 18 Pro simulator (iOS
27), debug build (`npx tauri ios build --debug --target aarch64-sim`): the
app starts with no Node in it (no NodeMobile framework, nothing loaded but
the app's own binary and the system's), the page and its files come from
`dist/` in the app's resources, the sign-in screen lists the universities
(Rennes, Rennes 2), and the session check and the list are the gateway's
(`tonapi` in the log). The first request (`/login`) came about 5 s after
the process started, in a simulator booted for it a moment before. Nothing
signed in, nothing tapped.

Before that, with Node inside the app, in the iPhone 17 simulator (iOS
27), debug build:

- the app starts, Node starts in it (about half a second) and serves the
  page; the university picker and the demo account's dashboard show in the
  phone layout;
- behind the status bar: « Accueil »'s photo, the cream band of « Mes
  notes », the planning and the mail; no step between two tabs (a
  recording, frame by frame); scrolled, the veil over the bar on
  « Accueil » and « Mes notes », the planning's top and the mail's header
  stuck below it in their colour; « Réglages » opens below the bar, its
  backdrop over it;
- a grade's menu (opened from a script, where a long press would) is the
  system's, with the page's three items and their icons; the semester's
  dropdown is the system's menu over its button, the semester shown ticked;
- asked through the app's socket: the demo account signs in; a made-up login
  goes to the real CAS of Rennes and of Rennes 2 and comes back refused, as
  it should (`login_refused`): the HTTP client that replaces Node's does the
  CAS exchange;
- the server still answers after the app went to the background and came
  back;
- remote settings: a file served from this computer, signed with a test
  key, is checked by the Node inside the app and applied (the planning
  switched off: no « Planning » tab), and its patch to another domain is
  refused (a debug build; a release's address and key are the app's own);
- the system's tab bar shows the page's tabs with Tafac's icons; pressed
  (`TAFAC_PRESS_TAB`), « Planning » opens the planning and is selected;
- « Moodle » opens Moodle in the app, under its toolbar (the demo account
  has no session of the university's: Moodle's own sign-in page, with its
  title in the toolbar); another tab hides the view, « Moodle » again shows
  it where it was;
- pages kept (`TAFAC_PRESS_TAB=planning,home,grades,home,planning,home`,
  `TAFAC_LOG_REQUESTS=1`): each page is whole on its return, no placeholder;
  `/mail/recent` and `/moodle/deadlines` are asked once (4 times each
  before), « Accueil »'s clips about 720 times (2 789 before: some 700 as
  the page mounts, then 6 at each return); « Moodle » between two pages
  shows and hides as before.

The kept pages, in a headless Chromium: the built page from `node
server.js` at `http://tafac.localhost:<port>` with an iPhone's user agent
is the iOS app's for the page (`isIosApp()`), a tab pressed is a
`tafac:tab` event on window, the demo account signs in. Seen there: each
page's scroll back where it was left (the document's and, at 1180 px, the
column's), a first visit at the top, the selected tab to the top; no data
request on a return but the Messagerie's folders; `page_viewed` and
`dashboard_viewed` at each arrival with their source, no `*_loaded`; a
mail, a grade and « Afficher plus » from « Accueil » opening in pages
already alive; a grade's sheet and an open menu closing with their page,
the composer hidden and back; no interval left running by a hidden page;
only the switch effect playing on a return, none under reduced motion; no
page left after signing out; and the website (`http://127.0.0.1:<port>`)
unmounting its pages as before.

The glass, in the iPhone 18 Pro simulator (iOS 27), debug build, the demo
account, with a finger: a UI test's (XCUITest, on that simulator only: it
taps, drags, holds and flicks as a finger does), each run recorded and
read frame by frame:

- scrolled by flicks on « Accueil », « Mes notes », the planning and the
  mail: nothing sent to the app and no script of the glass's in the page
  while it scrolls (a look a second at most, about 1 ms); the app moves
  the controls in about 0.02 ms a frame. Before: the tab bar's script ran
  at every frame for good (9 ms of each, its colour reading woke its own
  watch of the page), the glass read the page again every 120 ms of a
  scroll (6 to 9 ms) and sent up to 7 messages a second (77 KB): the page
  drew 23 to 28 frames a second while scrolling, 60 now;
- pulled past both ends and held: a ring drawn around each page element
  under glass, the glass sits in its ring in every frame, for the three
  rules: « Accueil »'s account button down with the page, the planning's
  header down with the page past its top and held past its end, the mail
  reader's toolbar held to the screen at both ends while its way back goes
  down with the page;
- under the status bar: « Accueil »'s account button fades as the veil
  covers it, nothing crisp is left over the bar;
- a tab pressed: the page and its controls change in the same frame, a
  page seen before or not (told without the frame's mark, the glass was
  there 4 to 6 frames ahead of its page); a first visit shows what the
  page shows, a pill before its icon;
- a sheet (« Simuler ») opened from its glass button and closed: the
  page's own pills under the sheet's backdrop, no glass left over it, and
  a dissolve from the page's pill to the glass as it closes, no frame with
  neither;
- a mail opened and left: the list's controls go with the list, the
  reader's way back and toolbar come in with the mail's slide, the list's
  come back with its own; the toolbar's buttons take a press over their
  whole height (the tab bar's place took their lower half);
- pressed: the glass grows and lights under the finger, and the page's own
  button is what is pressed (a trusted click on it): the semester's menu
  opens from its glass, « Actualiser » turns its icon, a mail's flag turns
  orange in the glass; a long press on glass laid over a grade opened that
  grade's menu; a flick started on a glass control scrolls the page;
- the dark theme (set by a script): dark glass, the page's light ink, the
  tinted button in the dark theme's own colour;
- « Assiduité » (opened from « Accueil »): its semester's pill in glass.

On an iPhone 15 Pro, a release build (51 MB to install): it installs, starts
and stays running. Since then, the owner has used TestFlight builds on their
own iPhone: signed in to a real account, Moodle in its view, a mail's
attachment downloaded (« Not done yet », below).

## Not done yet

Tried by the owner on their iPhone through TestFlight (December 2026): the
app as a whole, signed in to a real account through the gateway, Moodle
signed in in its view, a mail's attachment downloaded to the share sheet.
What is left:

- **Sending an attachment** from the composer: fixed by sending its bytes
  (« Links », Sending a file), checked in WebKit on a Mac with a page of
  its own, not yet in the app with a real mailbox.
- **Settings from the website** (« Settings from the website »): the
  takeover's link, the wait for the story, the question and the import
  checked in a browser with the app's address and its routes answered by
  hand; the alert's Swift compiled on its own (`swift build` of the menu
  plugin for the iOS SDKs), never shown; the scheme opening the app,
  closed and running, not yet on an iPhone.
- **The tab bar over the sign-in form**, sometimes: the bar now goes as
  the page loads again (« The tab bar »). Not reproduced: if it shows
  again, it is another way to the form than a page replaced.
- **Glass, known**: a control's picture is in the page's colours and
  doesn't change with what is behind it (the glass keeps the page's
  theme, so it reads); the page's own press effect (it gives a little) is
  replaced by the glass's; several animations at once over a control are
  played as one (a few points off for a third of a second, as a mail
  comes in).
- **Moodle's toolbar on a phone** lies behind the status bar (the page is
  held to the screen's top edge): its buttons are under the clock. Not
  glass until it has its place.
- **The planning pulled past its end**: what scrolls shows over the status
  bar, above the header held below it (the header's band doesn't reach up
  there while the page bounces).
- **Updates**: the App Store's. Remote settings mend what settings can
  (above); nothing locks an old version out (`minimum`).
- **Size**: the page's files are 27 MB; Node (55 MB on a phone) is gone. A
  debug build for the simulator is 162 MB, its unoptimized binary 134 MB.
- **The icon** is the web app's 512 px picture, enlarged (its alpha
  channel taken off for the App Store); it still reads « l'ent ».
- **CI**: nothing builds the iOS app on a pull request; TestFlight only
  with a release (« Releases »).
- **Android**: Tauri builds for it, and nothing in the gateway is iOS's;
  nothing here was written for it.
