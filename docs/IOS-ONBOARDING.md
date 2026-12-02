# iOS app — first launch

The first time the iOS app is opened, before anyone is signed in, it shows
what Tafac does as a story, then takes the student through picking their
university, signing in, picking their group (where the planning has one to
pick and none was found) and switching notifications on. Once, in the iOS
app only (`isIosApp()`): never on the website, the desktop app or Android.
`docs/IOS.md` says how the app itself works.

Sizes below are in points on a 390 × 844 screen. `S` is the status bar's
height (`--status-bar`), `B` the home indicator's
(`env(safe-area-inset-bottom)`).

| | |
|---|---|
| `src/iosOnboarding.js` | its logic, pure: which step shows, what a touch on the story does, what the notifications' step offers (`tests/iosOnboarding.test.js`) |
| `src/useIosOnboarding.js` | the page's side: the step, what is stored, the screens' chunk, development's preview |
| `src/iosOnboardingScenes.js` | the story's pages (their words, their scene, their icon) |
| `src/components/IosOnboarding.jsx` | the screens: the scene, then `IosOnboardingStory` (`IosOnboardingStages`: each page's cards) or `IosOnboardingSteps` (the sheet and its four steps) |
| `src/iosOnboarding.css` | their look and motion, loaded with them |
| `src/components/LoginForm.jsx`, `UniversityPicker.jsx` | the login page's form and picker, taken out of `LoginPage` for both to use |
| `src/components/GroupFields.jsx`, `src/useGroupPicker.js` | the group's dropdowns and the TP picked, the web page's first screen's (`GroupSetupPage`) for both to use |

## The flow

```
first launch ─ story (6 pages) ─┬─ university ─ [page reloads] ─ sign-in ─ group ─ notifications ─ the app
                                └─ (one university only: straight to sign-in)       └─ (a group found, or none to pick: skipped)
```

| Step | Shown when | Leaves for |
|---|---|---|
| `story` | nothing stored, nobody signed in | the next step: last page over, « Passer », a swipe down |
| `university` | the page runs for no university (the neutral config) | `signin`, through a reload: a university's settings are read as the page loads (`src/university.js`) |
| `signin` | the page runs for a university, nobody signed in | `group` once the session is there (`notifications` when a group is kept or found); `university` by the way back |
| `group` | signed in, no group for the planning yet (`needsGroup`: none kept on this device, none found for the student yet) | `notifications`: a group kept (« Continuer », « Passer »), or one found for the student meanwhile |
| `notifications` | signed in, a group kept (or none to pick), the first launch not over | the app: « Continuer » or « Plus tard » |

What is stored: one key, `l-ent:ios-onboarding`: nothing while the story is
still to see, `started` once it is over, `done` for good, `replay` when
asked again (« Revoir la présentation », below). The step itself
isn't stored: it is worked out from that and from what the page knows
(`resolveOnboardingStep`), so a reload or a relaunch lands on the right
one:

- **The reload after a university is picked** (`openUniversityLogin`: the
  choice written, the page loaded again on `/login`): `started`, a
  university, nobody signed in: `signin`, the sheet already up.
- **Signed in to another university than the page's** (the demo account
  from the picker): the page reloads signed in (`reloadForOtherUniversity`),
  `started`: `notifications`.
- **The app closed half-way**: it opens on the step its state gives (the
  story is not a step to come back to: seen once, or skipped, it is over).
- **An install from before this**: signed in at the first check, or with a
  university already picked and nothing stored: `done` at once, nothing
  shown.
- **The session lost during `notifications`**: back on `signin`, with the
  form's own note (« Session expirée… »).
- **Seen again**: Mon compte › Compte › « Revoir la présentation » (in the
  app only, and in development's preview) stores `replay`: the story shows
  again, signed in; once it is over (`started`), the steps a signed-in
  student has left: the group if none is kept, the notifications (none for
  the demo account), then the app.
- **The demo account** in the app has no notifications
  (`describeIosNotifications`): that step is skipped, `done` (after the
  group's, if one is to pick).

The group to pick for the planning is one of the steps here: the web
page's own first screen (`GroupSetupPage`, then « Super ! Tout est
prêt ! ») never shows in the app's first launch, which takes the page's
place while it lasts (`App.jsx`); the student's profile loads behind it
meanwhile, and a group kept there goes on to the notifications without
« Tout est prêt ». Neither the system's tab bar nor its glass is there before
the app itself shows.

## The look

Tafac's own: the page's colours and faces (`src/tokens.css`), its glass
(`.glass`, the widgets' cards), its primary button, its switch, and
« Accueil »'s top: a photo that melts into the page's colour, the text
under it on the page.

- **The scene**: one of Tafac's renders (`src/assets/wallpapers/tafac`)
  from the top of the screen, behind the status bar, down to where a
  page's icon and text begin (`100dvh − B − 216`, 594 pt here). Sharp over
  its top half; from 46 % of its height it leaves focus (a blur masked to
  come on gradually) and melts into the page's colour, whole at its end.
  The feature's cards lie over that half: their glass has the photo to
  frost, their text a calm ground.
- **Under the status bar**: a haze of the page's colour (90 % at the top,
  none 112 pt lower), so the clock, the bars and « Passer » read on any
  photo, in both themes, and what a render has there recedes.
- **Light and dark** follow the app's theme: the bars and the text are the
  page's ink, the cards the theme's glass.
- **No logo but the story's own**: the mark and wordmark, small, on the
  left of the story's header, as a story names whose it is. None on the
  steps after it.

## The story

Six pages, each one feature the app really has, shown by the app's own
cards and rows filled with the demo account's data (the landing's
previews, `src/landingPreview.js`, `src/landingShowcasePreview.js`):
nothing is asked of any server. They are pictures, in an inert frame.

| # | Title | Line (« tu » / « vous », `src/register.js`) | Scene | Icon's clip | What is shown |
|---|---|---|---|---|---|
| 1 | Accueil | Ce qui t’attend aujourd’hui / Ce qui vous attend aujourd’hui | `aerial`, closer (×1.2): the four dots of « Applications » in the meadow | `apps` | « Prochain cours » and « Dernière note », side by side |
| 2 | Planning | Tes cours, leurs salles et leurs enseignants / Vos cours… | `lake`, left: the calendar on its hill | `calendar` | two classes, as the planning's list draws them |
| 3 | Messagerie | Tes mails de la fac, à lire et à écrire / Vos mails… | `lake`, middle: the envelope | `mail` | « Réception »: two mails, unread |
| 4 | Mes notes | Tes notes et tes moyennes par UE / Vos notes… — under it, « Pour les BUT qui utilisent ScoDoc » | `lake`, right: the pie chart | `grades` | « Moyenne » and « UE validées » |
| 5 | Moodle | Tes devoirs à rendre et leurs échéances / Vos devoirs… | `planet`, closer (×1.3): its right side down behind the cards, the bench at its edge | `homework` | « Échéances », two of them |
| 6 | Widget | Tes prochains cours sur l’écran d’accueil / Vos prochains cours… | `lanterns` (×1.1): the calendar up in the sky | `calendar` | the medium widget at its own size (338 × 158), two classes, each its course and its room |

Each page lasts 5 s (`STORY_PAGE_MS`). Before a university is picked the
register is « vous ». A scene is a frame of its render
(`src/iosOnboardingScenes.js`): how far along it (`x`), how close (`z`:
the renders are 1080 px tall, closer is softer) and how far down (`y`),
so that the page's own icon is in the sharp part, nothing sits behind the
logo, and the render runs behind the cards.

### A page, top to bottom

```
S + 6      ▬▬▬ ▬▬▬ ▬▬▬ ▬▬▬ ▬▬▬ ▬▬▬      6 bars, 3 pt tall, 4 pt apart, 12 pt from the edges
S + 13     [mark] tafac            Passer   the header, 44 pt tall
           the scene (sharp down to about 270)
           ┌──────────────────────────────┐
           │  the feature's cards (glass)  │   16 pt from the edges, over the melting scene
           └──────────────────────────────┘
           [3D icon, 56 pt]                     24 pt from the left edge, 22 pt under the cards
           Title                                 SN Pro 700, 38 pt
           Line                                  Collab Sans 500, 17 pt, 70 % ink
B + 36     ─ bottom of the text block
```

The cards, the icon and the text are one column anchored to the bottom;
the scene has what is left above it. The text block is the same height on
every page (162 pt: the icon, the title and two lines), so the icon and
the title stay where they are from one page to the next. On a tablet the
column is 700 pt wide at most, centred: the app's cards take their wide
layout there. A phone on its side has no room for that column: the cards go
beside the text (the text on the left, in a glow of the page's colour),
and the scene runs the screen's height behind both.

### Mechanics

- **The bars**: one per page. Those of the pages seen are full, the page's
  own fills over its 5 s (a CSS animation of `transform: scaleX`, linear),
  the others are empty. Its end is the page's end: the next page, or the
  next step after the last.
- **A tap** on the right half goes to the next page, on the left half to
  the one before (on the first page: its bar starts over). The cut is at
  once: nothing of the page left stays.
- **Press and hold** (200 ms without moving, `STORY_HOLD_MS`) pauses: the
  bar stops where it is, the header and the bars fade out (180 ms) so the
  page shows whole; let go, they come back (220 ms) and the bar goes on. A
  hold is not a tap.
- **A swipe down** (12 pt down, more down than sideways) drags the story
  with the finger (`translateY`, 0.9 of the finger's move, fading, never
  under 25 %), its header and bars hidden, and the scene dims with it
  (down to 40 %), as a surface being left. Let go past 110 pt, or faster
  than 0.6 pt/ms: the story is skipped. Otherwise everything comes back
  (380 ms, `cubic-bezier(0.32, 0.72, 0, 1)`).
- **« Passer »** (top right, a glass pill 32 pt tall in a 44 pt target):
  skips to the next step.
- **Leaving** (the last page over, « Passer », the swipe): the story's
  content fades out (200 ms), then the next step.
- **Hidden** (the app in the background): the bar and the icon's clip
  stop; they go on when it is back.
- **Keys and VoiceOver**: « Page précédente » and « Page suivante » are
  real buttons (not seen), the arrow keys do the same, Space pauses, Escape
  skips; the page's place (« Page 2 sur 6 ») is said with its text.

### Motion

Easings: arrivals `cubic-bezier(0.16, 1, 0.3, 1)`, pushes
`cubic-bezier(0.22, 1, 0.36, 1)`, the scene's travel
`cubic-bezier(0.65, 0, 0.35, 1)`, sheets `cubic-bezier(0.32, 0.72, 0, 1)`.
Only `transform` (and `scale`), `opacity` and `filter` move.

**A page arrives**, from the tap (t = 0):

| t | What | How |
|---|---|---|
| 0 | the bars, the cut | at once |
| 0 | the scene, same render (pages 2 → 3 → 4, the lake) | the camera travels along the shore to the page's icon: a `translate`, 1050 ms, slow out and slow in, so the shore is seen passing while the cards rise |
| 0 | the scene, another render | fades in over the one before (360 ms), settling from `scale(1.06)` (900 ms, arrivals' easing) |
| 80 ms | the cards | from 22 pt lower and `scale(0.965)`, 640 ms, arrivals' easing; opaque by 240 ms; 70 ms between two cards |
| 200 ms | the icon | from `scale(0.6)`, 420 ms; its clip turns once (0.9 s) from 260 ms and stops facing front |
| 240 ms | the title | comes into focus: `blur(12px)` to none, 10 pt up, 560 ms |
| 320 ms | the line | the same from `blur(8px)`, 520 ms |

Going back plays the same, the lake's travel the other way.

**Where blur is used**, each for one thing:

- the scene's lower half (a `backdrop-filter` masked to come on
  gradually): the photo leaves focus where the cards and the text begin;
- the cards and « Passer »: the app's frosted glass over the photo;
- the title and the line: the focus pull as a page arrives, on text alone
  (never on the cards' glass, nor on the icon's clip: WebKit draws nothing
  of a video under a blur filter);
- the sheet of the steps that follow: the scene shows through it;
- the notification's banner over the scene, as the system frosts its own.

**Reduced motion** (`prefers-reduced-motion: reduce`): the bars still fill
and the pages still follow one another (the bar is the page's clock, not
an effect), a hold still pauses. Nothing travels, scales or blurs: a
page, a scene, the sheet, a step and the banner fade in (200 ms), the
icons are their still picture, the swipe down still follows the finger.

### What is loaded

The whole first launch is a chunk of its own, asked for only where it will
show (`src/useIosOnboarding.js`), with its style sheet; the page waits for
it under the splash, with the first scenes' photos decoded (0.7 s at
most). A photo is asked for when its page is the one shown or the next,
and three are kept at most (the one shown, the one before, the one to
come); a clip only for the page shown.

## University

The steps after the story are a sheet over the scene (`planet`, rising
behind the sheet's top edge with its icons): from `S + 84` to the bottom,
34 pt corners at the top, frosted (`blur(30px) saturate(1.25)` under the
page's colour at 84 %: the scene only tints it),
560 pt wide at most. From the story it rises
(`translateY(100%)` to none, 620 ms, sheets' easing) as the scene fades to
the planet. After a reload it is already there. A step's content slides in
from 28 pt on the right (320 ms, pushes' easing), as a screen pushed.

- **Title**: « Choisis ton université » / « Choisissez votre université ».
- **The list**: the login page's own (`UniversityPicker`: each university
  the server lists, its logo, its name; a search field from six), and its
  line for a missing university. Without the web address the login page
  shows under each name: it is no place to go from the app.
- **Picked**: the picker's own link (`openUniversityLogin`).
- **No university listed** (the server didn't answer): the picker's own
  line, « Aucune université disponible pour le moment », and « Réessayer »,
  which loads the page again.
- **Top right**: « À propos » (the login page's button and sheet, with its
  « Accéder à la démo »).

## Sign-in

The login page's form, as it is (`LoginForm`): the two fields, the
password's eye, the button, the errors, the code step. Nothing of the
sign-in is rewritten: the form hands its fields to the app's own handler
(`handleLogin` in `App.jsx`, `loginToEnt`), which keeps nothing but what
it kept before.

- **Title**: « Connexion », and under it « Avec tes identifiants » and the
  university's logo, as on the login page.
- **The way back** (top left, a chevron): « Changer d’université », the
  picker's address (`/universites`), which forgets the choice; the page
  loads again on `university` (not shown where the server has one
  university). On the code step the same chevron is « Retour », to the
  identifiers: the form's own link under its button isn't shown here.
- **The fields sit in the sheet's top half**: with the keyboard up, both
  fields and the button stay above it. What an error pushes under it can
  be scrolled up: the step has the keyboard's height more to scroll
  (`--onb-keyboard`, from `visualViewport`).
- **Double authentication**: the form's second step folds in (« Vérification
  à double facteur », the six boxes, « Recevoir un code par SMS / par
  mail »), as on the login page; the note about the password goes, no
  password being asked there.
- **A refusal** (wrong login, too many attempts, no network: « Impossible de
  joindre le service de connexion… »): the form's own line, the student
  stays on the step.
- **A university's outage notice** (`ServiceNotice`) and the note after an
  expired session show over the form, as on the login page.
- **Signed in**: `notifications`, its content pushed in.

## Group

Where the planning has a group to pick (Rennes: not a personal timetable,
TEMPO's or the Sorbonne Nouvelle's), and the student has none yet: none
kept on this device, none found from ADE's groups or ScoDoc's.

- **While the profile loads** (the first moments after the sign-in, the
  groups found or not yet): the dots, alone in the sheet. A group found
  then moves the sheet on to the notifications, nothing to choose.
- **Title**: « Ton groupe » / « Votre groupe ». **Line**: the IUT and the
  course (« IUT Lannion / BUT MMI »), or « Pour trouver tes cours ».
- **The fields**: Mon compte's « Mon groupe », as the web page's first
  screen shows them (`GroupFields`): « Niveau », « Classe TD »,
  « Classe TP », each a dropdown (the system's menu in the app). A year
  loads its TDs, a TD its TPs; one with nothing under it is kept at once.
  Under them, « Modifiable ensuite dans Mon compte ». The TP read from
  ScoDoc is chosen in advance.
- **A list that didn't load**: its line in red under the fields, and
  « Réessayer ».
- **The buttons**, at the sheet's foot: « Continuer » (a TP chosen) and,
  once a year is, « Passer » (the year and the TD kept, without a TP).
- **No bar button**: signed in, there is no way back; « À propos » isn't
  there either.

## Notifications

- **Title**: « Notifications ». **Line**: « Une notification quand il y a du
  nouveau, sans ouvrir l’app ».
- **The kinds**, each a row with its picture and a switch, where the
  university has it (`NOTIFICATION_KINDS`, Réglages › Notifications' own):
  « Nouvelles notes », « Absences et retards », « Emploi du temps »,
  « Travaux Moodle », « Nouveaux mails ». The app keeps the choices
  (`askIosNotifications`); the first one switched on makes iOS show its
  permission sheet.
- **What one looks like**: once a kind is on, its notification as the
  system shows one (`NotificationBanner`, with what the app would say:
  « Nouvelle note en R5.07 », « Contrôle 2 », never the grade), marked
  « exemple » where a real one says when, over the scene just above the
  sheet, where a real one comes. It shows the kind last switched on,
  dropping in from 14 pt higher (420 ms, arrivals' easing). None while
  every kind is off.
- **The buttons**, at the sheet's foot: none on yet, « Tout activer »
  (every kind at once, one ask) and « Plus tard »; at least one on,
  « Continuer ».

States, as the app says them (`describeOnboardingNotifications`, over
`describeIosNotifications`):

| State | Shown |
|---|---|
| allowed | the line, the switches, « Tout activer » and « Plus tard », then « Continuer » |
| permission refused (now or before) | no switches: « Notifications refusées dans les réglages de l’iPhone » in the line's place, « Continuer » |
| double authentication (no login kept) | no switches: « Incompatible avec la double authentification » in the line's place, « Continuer » |
| background refresh off | the switches move; under them, « Actualisation en arrière-plan désactivée dans les réglages de l’iPhone » |
| the app doesn't answer, or can't check this sign-in | no switches: « Indisponible pour cette connexion » in the line's place, « Continuer » |
| the demo account | the step is skipped |

What can't be switched on is said where the step's line is, at its size,
rather than under a list of switches that wouldn't move. On a short
screen (under 700 pt) the line gives its room to the kinds.

**Leaving**: the first launch fades out (280 ms), the sheet 24 pt lower,
then the app shows as after any sign-in.

## In development

Outside the iOS app, in a development build only (`import.meta.env.DEV`):

- `?onboarding` in the address starts the first launch from the story, in
  any browser; `?onboarding=steps` opens past it, on the step the page's
  state gives; `?onboarding=off` ends the preview. Kept across the reloads
  in `localStorage['l-ent:debug-ios-onboarding']`; the address is cleaned
  once read.
- The steps follow the page's real state: signed out with no university
  picked (`/universites?onboarding`) to see them all; signed in,
  `?onboarding=steps` opens on the notifications.
- The notifications are the simulation's (`isSimulatedNotifications`;
  `localStorage['l-ent:debug-notifications']` for another state, e.g.
  `{"grades":false}`, `{"secondFactor":true,"available":false}` or
  `{"permission":"denied"}`). The demo account has the step there.
- A status bar's and a home indicator's room are kept, as on a phone.

## Not seen yet

Everything above was looked at in a browser (the preview), not in the
app: on a phone remain to see the status bar's clock over each scene, the
keyboard over the sign-in, the system's permission sheet and the
password's offer over the notifications' step, the clips (`.mov`) in
WebKit, how smooth the lake's travel and the sheet's rise are, and the
splash lifting onto the first page.
