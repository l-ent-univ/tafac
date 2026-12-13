// The bureaux des étudiants, and Tafac's admin panel: Tafac's own data,
// kept on tafac.fr (store.rs). The gateway answers every path under
// /__ent_auth/bde for a session it holds with Bde::answer, the person
// being the session's university and login; nobody signed in is refused
// before (the gateway's nobody.rs).
//
// For any signed-in student:
//
//   GET    /me                          who they are here, what they may do:
//                                        { university, login, admin, manages,
//                                        secretaryOf, memberOf }: the BDEs they
//                                        are responsable, secretary or member
//                                        of (Rights)
//   GET    /association?establishment=&formation=
//                                        their BDE: their formation's, else
//                                        their establishment's, else their
//                                        university's: { association, posts,
//                                        events }, or { association: null }.
//                                        The university is the session's;
//                                        the establishment and the formation
//                                        are the page's word, not checked
//                                        (docs/BDE.md, « Security »).
//                                        `events`: its events not over, and
//                                        those over within RECENT_DAYS (the
//                                        planning's past weeks), in order,
//                                        MAX_FOR_STUDENTS at most (events.rs),
//                                        each with `going` (whether the
//                                        student said « J'y vais »; how many
//                                        did is the BDE's, not theirs)
//   PUT    /association/events/<id>/going?establishment=&formation=
//                                        « J'y vais »: { going: bool }, for an
//                                        event of the BDE the student resolves
//                                        to (as above; 404 otherwise), not
//                                        over when marked (409 `event_over`):
//                                        { going }. Never who goes: each one
//                                        is kept as an HMAC of the event and
//                                        the person (attendee), with the day
//                                        and, for an event for the whole
//                                        establishment, the formation sent
//                                        (taken as said), for the BDE's
//                                        numbers (attendance.rs)
//   GET    /invitations/<token>         an invitation to a BDE's team (its
//                                        link, /bde/rejoindre/<token>): { role,
//                                        expiresAt, association, current }, the
//                                        role it gives, its BDE, and the one
//                                        the student already has there (or
//                                        null). 404 when unknown or over; 403
//                                        `other_university` for a BDE of
//                                        another university than theirs
//   POST   /invitations/<token>         joining by it: 201 { role, joined:
//                                        true, associationId }, the role given
//                                        by whoever made the link; already in
//                                        its team: 200 { role (their own),
//                                        joined: false }, nothing changed. A
//                                        secretary's or a manager's link is
//                                        gone once used
//   GET    /associations/<id>/logo      its logo (PNG, JPEG or WebP)
//   GET    /associations/<id>/wallpaper its page's wallpaper (JPEG or WebP)
//   GET    /associations/<id>/title-font its title's font (WOFF2)
//
// The panel's (/admin):
//
//   GET    /admin/associations          admin: every one; manager or
//                                        secretary: theirs
//   POST   /admin/associations          admin: { university, establishment,
//                                        formation?, formationLabel?, name }
//   PATCH  /admin/associations/<id>     admin or its manager: { name?, logo?,
//                                        instagram?, bio?, wallpaper? },
//                                        admin only: its place again, whole:
//                                        { establishment, formation?,
//                                        formationLabel? }. `logo`: a data:
//                                        URL, null to remove it. `instagram`:
//                                        a username, « @name » or the
//                                        profile's address; null or "" to
//                                        remove it. `bio`: 200 characters at
//                                        most, null or "" to remove it.
//                                        `wallpaper`: a data: URL (JPEG or
//                                        WebP, MAX_WALLPAPER_BYTES), null to
//                                        remove it
//   PUT    /admin/associations/<id>/title-font
//                                        admin or its manager: { family }, a
//                                        Google Fonts family: the gateway
//                                        fetches the file (title_font_asked,
//                                        then title_font_fetched); `titleFont:
//                                        null` in a PATCH removes it
//   GET    /admin/font-preview?family=&text=
//                                        admin or any BDE's manager: `text`
//                                        in a Google Fonts family, a few
//                                        letters' file (WOFF2), for the
//                                        panel's list of fonts; answered by
//                                        the gateway (bde_fonts.rs), who may
//                                        ask it said here (may_preview_fonts)
//   DELETE /admin/associations/<id>     admin
//   GET    /admin/associations/<id>/events
//                                        admin, its manager or its secretary
//                                        (so for the three below): { events }, its
//                                        events not over yet, in order, each
//                                        with `goingCount` (« J'y vais »: how
//                                        many, never who) and, once some go,
//                                        `attendance` (by formation, by day,
//                                        in groups of 3 or more:
//                                        attendance.rs); `goingCount` with
//                                        the event a POST or a PUT answers
//   POST   /admin/associations/<id>/events
//                                        an event
//                                        (events.rs): 201 { event }; 409
//                                        `too_many_events` past MAX_UPCOMING
//                                        not over yet
//   PUT    /admin/associations/<id>/events/<event>
//                                        the event again, whole: { event }
//   DELETE /admin/associations/<id>/events/<event>
//   GET    /admin/associations/<id>/team admin or its manager: { team }, its
//                                        managers, secretaries and members
//   POST   /admin/associations/<id>/team admin or its manager: { login, role },
//                                        a person of the BDE's university:
//                                        `bde_secretary` or `bde_member`;
//                                        `bde_manager` from an admin only (403
//                                        otherwise). 409 `duplicate`: they
//                                        already have a role in it
//   PATCH  /admin/associations/<id>/team/<role>
//                                        admin or its manager: { role }, the
//                                        person's role in it changed; to or
//                                        from `bde_manager`, an admin only:
//                                        { role }
//   DELETE /admin/associations/<id>/team/<role>
//                                        admin or its manager; a manager's
//                                        role, an admin only
//   GET    /admin/associations/<id>/invitations
//                                        admin or its manager: { invitations },
//                                        the links still open, a manager's to
//                                        an admin only
//   PUT    /admin/associations/<id>/invitations/<role>
//                                        admin or its manager: a new link for
//                                        `role` (`bde_manager`: an admin only),
//                                        in place of the last, open
//                                        INVITATION_DAYS: { invitation }
//   DELETE /admin/associations/<id>/invitations/<role>
//                                        admin or its manager: the link closed
//   GET    /admin/roles                 admin: { roles }, those of TAFAC_ADMINS first
//   POST   /admin/roles                 admin: { university, login, role, associationId? }
//                                        (a BDE's for every role but `admin`)
//   DELETE /admin/roles/<id>             admin
//
// Refusals: { error } with a code, the page says it in words: 400
// `invalid` (what was sent), 400 `event_dates` (an event's dates), 403
// `forbidden` or `other_university`, 404 `not_found`, 409
// `too_many_managers` (MAX_MANAGERS), 409 `duplicate`, `too_many_events` or
// `event_over`, 413
// `logo_too_large` or `wallpaper_too_large`, 404
// `font_not_found` (no such Google Fonts family), 502 `font_unavailable`
// (Google didn't answer), 500 `storage`.

mod attendance;
pub mod events;
mod instagram;
mod store;

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Mutex;

use base64::Engine;
use hmac::{Hmac, Mac};
use http::{Method, Response, StatusCode};
use rusqlite::Connection;
use serde::Deserialize;
use serde_json::{json, Value};

pub use store::{Association, Event, Invitation, Role, TitleFont};

// A BDE's responsables at most (409 `too_many_managers` past them).
pub const MAX_MANAGERS: i64 = 2;

// How long an invitation link is open.
pub const INVITATION_DAYS: i64 = 7;

// The logo as stored: the page sends it shrunk (256 pixels, WebP), well
// under this.
pub const MAX_LOGO_BYTES: usize = 64 * 1024;
// The page's wallpaper as stored: the page sends it shrunk (1920 pixels
// wide at most, WebP), under this. The gateway reads a BDE request of up
// to MAX_REQUEST_BYTES for it.
pub const MAX_WALLPAPER_BYTES: usize = 512 * 1024;
pub const MAX_REQUEST_BYTES: u64 = 768 * 1024;
// A bio's length, in characters.
pub const MAX_BIO_CHARS: usize = 200;
// A title font's file (WOFF2, one weight, Latin): far under this.
pub const MAX_FONT_BYTES: usize = 512 * 1024;

// A title font asked for (Bde::title_font_asked): the BDE's id and the
// family's name, or the refusal to answer.
pub type FontAsked = Result<(i64, String), Response<Vec<u8>>>;

// Why a title font couldn't be had (the gateway's fetch).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FontRefusal {
    // Google Fonts has no such family.
    NotFound,
    // Google didn't answer, or not with a font.
    Unavailable,
}

// A Google Fonts family's name as an admin typed it: its spaces collapsed;
// letters, digits and spaces only (Google's names are), 60 at most.
pub fn font_family(given: &str) -> Option<String> {
    let name = given.split_whitespace().collect::<Vec<_>>().join(" ");
    let valid = (1..=60).contains(&name.len()) && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b' ');
    valid.then_some(name)
}
pub const ROLES: &[&str] = &["admin", "bde_manager", "bde_secretary", "bde_member"];
// The roles in one BDE (its team), the one that may most first.
const TEAM_ROLES: &[&str] = &["bde_manager", "bde_secretary", "bde_member"];

// Who asks: their university and their login there.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Person {
    pub university: String,
    pub login: String,
}

impl Person {
    pub fn new(university: &str, login: &str) -> Self {
        Self { university: university.trim().to_lowercase(), login: login.trim().to_lowercase() }
    }
}

pub struct Bde {
    db: Mutex<Connection>,
    // TAFAC_ADMINS: the panel's first admins, whom it can't remove.
    admins: Vec<Person>,
    // Where deploy/instagram/fetch.py writes the posts: instagram/ beside
    // the database. None: no posts (the tests' database in memory).
    instagram: Option<PathBuf>,
    // The key « J'y vais » is kept under (with_attendance_secret): never in
    // the database, so a copy of it alone says no one's login (whoever
    // holds both can work out a given login's marks). None: no « J'y
    // vais » (the route answers 404, every `going` is false).
    attendance_key: Option<[u8; 32]>,
    // When the attendances of the events over were last forgotten (UTC
    // milliseconds): once an hour at most.
    forgotten_at: AtomicI64,
}

// The secret « J'y vais » is kept under: its own (`own`, the server's
// BDE_ATTENDANCE_SECRET), so the sessions' can change without the marks
// kept becoming no one's; unset, the sessions' (`sessions`,
// SESSION_SECRET), as before it had its own: nothing changes for the marks
// already kept. Err, in words: its own is too short to keep anything
// secret (the server doesn't start, as with a SESSION_SECRET too short).
pub const MIN_ATTENDANCE_SECRET_BYTES: usize = 32;
pub fn attendance_secret<'a>(own: &'a str, sessions: &'a str) -> Result<&'a str, String> {
    match own.trim() {
        "" => Ok(sessions),
        own if own.len() < MIN_ATTENDANCE_SECRET_BYTES => {
            Err(format!("BDE_ATTENDANCE_SECRET is too short ({} bytes, {MIN_ATTENDANCE_SECRET_BYTES} required). Generate one with: openssl rand -base64 32", own.len()))
        }
        own => Ok(own),
    }
}

// "univ-rennes:jdoe, univ-rennes-2:other": the admins TAFAC_ADMINS names.
// An entry without its university, or empty, is left out.
pub fn read_admins(setting: &str) -> Vec<Person> {
    setting
        .split([',', ' ', '\n'])
        .filter_map(|entry| entry.split_once(':'))
        .map(|(university, login)| Person::new(university, login))
        .filter(|person| is_id(&person.university) && is_login(&person.login))
        .collect()
}

impl Bde {
    // The database at `path`, made if there is none.
    pub fn open(path: &Path, admins: Vec<Person>) -> rusqlite::Result<Self> {
        let instagram = path.parent().map(|dir| dir.join("instagram"));
        Ok(Self { db: Mutex::new(store::open(path)?), admins, instagram, attendance_key: None, forgotten_at: AtomicI64::new(0) })
    }

    pub fn in_memory(admins: Vec<Person>) -> Self {
        Self { db: Mutex::new(store::in_memory().expect("an in-memory database")), admins, instagram: None, attendance_key: None, forgotten_at: AtomicI64::new(0) }
    }

    // The Instagram posts read from `dir` rather than beside the database.
    pub fn with_instagram_dir(self, dir: PathBuf) -> Self {
        Self { instagram: Some(dir), ..self }
    }

    // « J'y vais », its key made from `secret` (attendance_secret: the
    // server's BDE_ATTENDANCE_SECRET, else its SESSION_SECRET): another
    // secret, and the marks already kept are no one's (each student's own
    // shows off, the counts stay until their event is over).
    pub fn with_attendance_secret(self, secret: &[u8]) -> Self {
        let key = hmac_sha256(secret, b"tafac-bde attendance");
        Self { attendance_key: Some(key), ..self }
    }

    // Who goes to `event`, as kept: an HMAC of the event and the person,
    // so the same student is another key at each event (nothing links two
    // of their marks) and none gives their login back. With the key, a
    // login's own mark can be worked out again: that is how a student's
    // state is read, and what whoever holds the key and the database
    // could do for a list of logins.
    fn attendee(&self, event: i64, person: &Person) -> Option<[u8; 32]> {
        let key = self.attendance_key.as_ref()?;
        Some(hmac_sha256(key, format!("{event}\n{}:{}", person.university, person.login).as_bytes()))
    }

    // The attendances of the events over, forgotten (an hour apart at
    // most): « J'y vais » is only read before.
    fn forget_attendances_over(&self, db: &Connection, now: i64) -> rusqlite::Result<()> {
        let last = self.forgotten_at.load(Ordering::Relaxed);
        if now - last < 60 * 60 * 1000 || self.forgotten_at.compare_exchange(last, now, Ordering::Relaxed, Ordering::Relaxed).is_err() {
            return Ok(());
        }
        store::forget_attendances_over(db, now).map(|_| ())
    }

    // `listed` (events::list_json of `association`'s events ending after
    // `after`) as the BDE reads them: how many go to each (`goingCount`)
    // and, once some do, their detail (`attendance`, attendance.rs). How
    // many go is the BDE's to read, not the students'. Two queries,
    // however many events.
    fn with_counts(&self, db: &Connection, association: i64, after: i64, listed: Value) -> rusqlite::Result<Value> {
        let by_formation = store::going_by_formation(db, association, after)?;
        let by_day = store::going_by_day(db, association, after)?;
        let Value::Array(mut events) = listed else { return Ok(listed) };
        for event in &mut events {
            let Some(id) = event.get("id").and_then(Value::as_i64) else { continue };
            let formations = by_formation.get(&id).map(Vec::as_slice).unwrap_or_default();
            event["goingCount"] = json!(formations.iter().map(|(_, count)| count).sum::<i64>());
            if !formations.is_empty() {
                let wide = event.get("wide").and_then(Value::as_bool).unwrap_or(false);
                event["attendance"] = attendance::detail(formations, by_day.get(&id).map(Vec::as_slice).unwrap_or_default(), wide);
            }
        }
        Ok(Value::Array(events))
    }

    // `events` (events::to_json's, of any BDE) with, for each, whether
    // `person` said « J'y vais » (`going`): they only learn whether they
    // go themselves. None for an internal event: no « J'y vais » there.
    // One query, however many events.
    fn with_own_going(&self, db: &Connection, events: &mut [Value], person: &Person) -> rusqlite::Result<()> {
        let id_of = |event: &Value| event.get("id").and_then(Value::as_i64).filter(|_| event.get("internal") != Some(&Value::Bool(true)));
        let marks: Vec<(i64, [u8; 32])> = events.iter().filter_map(id_of).filter_map(|id| Some((id, self.attendee(id, person)?))).collect();
        let going = store::going_among(db, &marks)?;
        for event in events {
            if let Some(id) = id_of(event) {
                event["going"] = json!(going.contains(&id));
            }
        }
        Ok(())
    }

    // The database, for the time of `ask`'s queries: one connection
    // behind a lock, held no longer. None: the lock is lost.
    fn asking<T>(&self, ask: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Option<rusqlite::Result<T>> {
        let db = self.db.lock().ok()?;
        Some(ask(&db))
    }

    // GET /association: the student's BDE, its latest posts, and the
    // events they see: its own, the other BDEs' for the whole
    // establishment, and those internal to the BDEs they are of (a
    // manager, a secretary, a member: Rights::teams); each
    // one of another BDE with it (`from`: its name, logo and colour), all
    // in order. The posts are read from the disk once the database is let
    // go.
    fn student_association(&self, person: &Person, query: &str) -> Option<rusqlite::Result<Response<Vec<u8>>>> {
        let establishment = query_value(query, "establishment").filter(|value| is_id(value));
        let formation = query_value(query, "formation").filter(|value| is_id(value));
        let found = self.asking(|db| {
            let association = store::association_for(db, &person.university, establishment.as_deref(), formation.as_deref())?;
            let now = store::now_ms();
            self.forget_attendances_over(db, now)?;
            let since = now - events::RECENT_DAYS * events::DAY_MS;
            let mut shown: Vec<Value> = match &association {
                Some(association) => store::events_of(db, association.id, since, events::MAX_FOR_STUDENTS, store::Kind::ForStudents)?.iter().map(events::to_json).collect(),
                None => Vec::new(),
            };
            let own = association.as_ref().map(|found| found.id);
            let mut others = store::wide_events_for(db, &person.university, establishment.as_deref(), own, since, events::MAX_FOR_STUDENTS)?;
            for team in self.rights(db, person)?.teams() {
                let internal = store::events_of(db, team, since, events::MAX_FOR_STUDENTS, store::Kind::Internal)?;
                if Some(team) == own {
                    shown.extend(internal.iter().map(events::to_json));
                } else {
                    others.extend(internal.into_iter().map(|event| (team, event)));
                }
            }
            let mut froms: std::collections::HashMap<i64, Value> = std::collections::HashMap::new();
            for (from, event) in &others {
                if !froms.contains_key(from) {
                    let found = store::association_by_id(db, *from)?;
                    froms.insert(*from, found.map_or(Value::Null, |found| json!({ "id": found.id, "name": found.name, "logo": found.logo, "themeColor": found.theme_color })));
                }
                let mut one = events::to_json(event);
                one["from"] = froms[from].clone();
                shown.push(one);
            }
            let key = |event: &Value| event.get("start").and_then(Value::as_i64).or_else(|| event.get("startDay").and_then(Value::as_str).and_then(events::day_number).map(|day| day * events::DAY_MS)).unwrap_or(0);
            shown.sort_by_key(key);
            self.with_own_going(db, &mut shown, person)?;
            Ok((association, shown))
        })?;
        Some(found.map(|(association, events)| {
            let posts = match (&self.instagram, &association) {
                (Some(dir), Some(Association { id, instagram: Some(username), .. })) => instagram::posts(dir, *id, username),
                _ => Vec::new(),
            };
            ok(json!({ "association": association, "posts": posts, "events": events }))
        }))
    }

    // GET /associations/<id>/instagram/<shortcode>: a post's image, read
    // from the disk once the database said whose account it is.
    fn instagram_image(&self, which: &str, shortcode: &str) -> Option<rusqlite::Result<Response<Vec<u8>>>> {
        let found = self.asking(|db| Ok(id_of(which).map(|id| store::association_by_id(db, id)).transpose()?.flatten()))?;
        Some(found.map(|association| {
            let image = match (&self.instagram, association.and_then(|association| association.instagram)) {
                (Some(dir), Some(username)) => instagram::image(dir, &username, shortcode),
                _ => None,
            };
            match image {
                Some(bytes) => Response::builder()
                    .header("content-type", "image/jpeg")
                    .header("cache-control", "private, max-age=86400")
                    .header("x-content-type-options", "nosniff")
                    .body(bytes)
                    .unwrap_or_else(|_| refused(500, "storage")),
                None => refused(404, "not_found"),
            }
        }))
    }

    // A title font asked for (PUT /admin/associations/<id>/title-font
    // { family }): Some(Ok((id, family))) when `person` may change that BDE
    // and the family is a name, for the gateway to fetch it; Some(Err(refusal))
    // otherwise; None for any other request.
    pub fn title_font_asked(&self, person: &Person, method: &Method, path: &str, body: &[u8]) -> Option<FontAsked> {
        let parts: Vec<&str> = path.trim_matches('/').split('/').filter(|part| !part.is_empty()).collect();
        let ("PUT", ["admin", "associations", which, "title-font"]) = (method.as_str(), parts.as_slice()) else { return None };
        let Some(id) = which.parse::<i64>().ok().filter(|id| *id > 0) else { return Some(Err(refused(404, "not_found"))) };
        let Ok(db) = self.db.lock() else { return Some(Err(refused(500, "storage"))) };
        let allowed = match (self.rights(&db, person), store::association_by_id(&db, id)) {
            (Ok(rights), Ok(Some(_))) => rights.edits_page(id),
            (Ok(_), Ok(None)) => return Some(Err(refused(404, "not_found"))),
            _ => return Some(Err(refused(500, "storage"))),
        };
        if !allowed {
            return Some(Err(refused(403, "forbidden")));
        }
        let family = read::<Value>(body).and_then(|body| body.get("family").and_then(Value::as_str).and_then(font_family));
        Some(family.map(|family| (id, family)).ok_or_else(|| refused(400, "invalid")))
    }

    // The font the gateway fetched for `id` (after title_font_asked): kept
    // if it is a WOFF2 file, the BDE answered as after a PATCH.
    pub fn title_font_fetched(&self, id: i64, family: &str, fetched: Result<Vec<u8>, FontRefusal>) -> Response<Vec<u8>> {
        let bytes = match fetched {
            Ok(bytes) if bytes.len() <= MAX_FONT_BYTES && bytes.starts_with(b"wOF2") => bytes,
            Ok(_) | Err(FontRefusal::Unavailable) => return refused(502, "font_unavailable"),
            Err(FontRefusal::NotFound) => return refused(404, "font_not_found"),
        };
        let Ok(db) = self.db.lock() else { return refused(500, "storage") };
        let stored = store::set_title_font(&db, id, Some((family, &bytes))).and_then(|_| store::association_by_id(&db, id));
        match stored {
            Ok(Some(association)) => ok(json!({ "association": association })),
            Ok(None) => refused(404, "not_found"),
            Err(error) => {
                eprintln!("[tafac] bde: {error}");
                refused(500, "storage")
            }
        }
    }

    // Whether `person` may see fonts' previews: the panel's people (an
    // admin, a BDE's manager), no one else.
    pub fn may_preview_fonts(&self, person: &Person) -> bool {
        let Ok(db) = self.db.lock() else { return false };
        self.rights(&db, person).is_ok_and(|rights| rights.admin || !rights.manages.is_empty())
    }

    fn rights(&self, db: &Connection, person: &Person) -> rusqlite::Result<Rights> {
        let held = store::roles_of(db, &person.university, &person.login)?;
        let admin = self.admins.contains(person) || held.iter().any(|(role, _)| role == "admin");
        let of = |which: &str| held.iter().filter(|(role, _)| role == which).filter_map(|(_, id)| *id).collect::<Vec<i64>>();
        Ok(Rights { admin, manages: of("bde_manager"), secretary_of: of("bde_secretary"), member_of: of("bde_member") })
    }

    // The answer to `method` on `path`, what follows /__ent_auth/bde. It
    // blocks while the database answers: the gateway asks it off its async
    // workers.
    pub fn answer(&self, person: &Person, method: &Method, path: &str, query: &str, body: &[u8]) -> Response<Vec<u8>> {
        let parts: Vec<&str> = path.trim_matches('/').split('/').filter(|part| !part.is_empty()).collect();
        // The two that read the disk (the Instagram posts, their images)
        // let the database go first: every request waits on its lock.
        let answered = match (method.as_str(), parts.as_slice()) {
            ("GET" | "HEAD", ["association"]) => self.student_association(person, query),
            ("GET" | "HEAD", ["associations", which, "instagram", shortcode]) => self.instagram_image(which, shortcode),
            _ => self.asking(|db| self.answered(db, person, method, &parts, query, body)),
        };
        match answered {
            None => refused(500, "storage"),
            Some(Ok(response)) => response,
            Some(Err(error)) if store::is_duplicate(&error) => refused(409, "duplicate"),
            Some(Err(error)) => {
                eprintln!("[tafac] bde: {error}");
                refused(500, "storage")
            }
        }
    }

    fn answered(&self, db: &Connection, person: &Person, method: &Method, parts: &[&str], query: &str, body: &[u8]) -> rusqlite::Result<Response<Vec<u8>>> {
        // What they may do, asked only where it is read: /me and the
        // panel's routes, not a logo or a « J'y vais ».
        let rights = match parts.first() {
            Some(&("me" | "admin")) => self.rights(db, person)?,
            _ => Rights::default(),
        };
        let id = id_of;
        Ok(match (method.as_str(), parts) {
            ("GET" | "HEAD", ["me"]) => ok(json!({
                "university": person.university,
                "login": person.login,
                "admin": rights.admin,
                "manages": rights.manages,
                "secretaryOf": rights.secretary_of,
                "memberOf": rights.member_of,
            })),
            // « J'y vais »: only for an event of the BDE the student
            // resolves to, as its events are read (404 for any other, so
            // an event's number says nothing of another BDE's).
            ("PUT", ["association", "events", which, "going"]) => {
                let Some(event_id) = id(which) else { return Ok(refused(404, "not_found")) };
                let Some(attendee) = self.attendee(event_id, person) else { return Ok(refused(404, "not_found")) };
                let Some(going) = read::<Value>(body).and_then(|body| body.get("going").and_then(Value::as_bool)) else {
                    return Ok(refused(400, "invalid"));
                };
                // None for an internal event (its team's only).
                let Some((association_id, event)) = store::event_anywhere(db, event_id)?.filter(|(_, event)| !event.internal) else { return Ok(refused(404, "not_found")) };
                let establishment = query_value(query, "establishment").filter(|value| is_id(value));
                let formation = query_value(query, "formation").filter(|value| is_id(value));
                let theirs = store::association_for(db, &person.university, establishment.as_deref(), formation.as_deref())?;
                // Their BDE's, or another's for the whole establishment
                // they're in (as GET /association lists them).
                let reaches = theirs.as_ref().map(|association| association.id) == Some(association_id)
                    || (event.wide
                        && store::wide_events_for(db, &person.university, establishment.as_deref(), theirs.as_ref().map(|association| association.id), store::now_ms() - events::RECENT_DAYS * events::DAY_MS, i64::MAX)?
                            .iter()
                            .any(|(_, found)| found.id == event_id));
                if !reaches {
                    return Ok(refused(404, "not_found"));
                }
                let now = store::now_ms();
                self.forget_attendances_over(db, now)?;
                // Taken back at any time; marked only before its end.
                if going && event.end_ms <= now {
                    return Ok(refused(409, "event_over"));
                }
                // Their formation kept only where the BDE reads it: an event
                // for the whole establishment (attendance.rs).
                store::set_going(db, event_id, &attendee, going, formation.as_deref().filter(|_| event.wide), attendance::day_of(now))?;
                ok(json!({ "going": going }))
            }
            // An invitation link, read then used, by any student of its
            // BDE's university.
            (_, ["invitations", token]) => {
                let Some(invitation) = Some(*token).filter(|token| is_token(token)).map(|token| store::invitation_by_token(db, token, store::now_ms())).transpose()?.flatten() else {
                    return Ok(refused(404, "not_found"));
                };
                let Some(association) = store::association_by_id(db, invitation.association_id)? else { return Ok(refused(404, "not_found")) };
                if association.university != person.university {
                    return Ok(refused(403, "other_university"));
                }
                let current = store::roles_of(db, &person.university, &person.login)?.into_iter().find(|(_, id)| *id == Some(association.id)).map(|(role, _)| role);
                match method.as_str() {
                    "GET" | "HEAD" => ok(json!({ "role": invitation.role, "expiresAt": invitation.expires_at, "association": association, "current": current })),
                    "POST" => match current {
                        Some(role) => ok(json!({ "role": role, "joined": false })),
                        None if invitation.role == "bde_manager" && managers_full(db, association.id)? => refused(409, "too_many_managers"),
                        None => {
                            let transaction = db.unchecked_transaction()?;
                            store::grant(&transaction, &person.university, &person.login, &invitation.role, Some(association.id), &invitation.created_by)?;
                            store::invitation_used(&transaction, invitation.id, invitation.role != "bde_member")?;
                            transaction.commit()?;
                            created(json!({ "role": invitation.role, "joined": true, "associationId": association.id }))
                        }
                    },
                    _ => refused(404, "not_found"),
                }
            }
            ("GET" | "HEAD", ["associations", which, "wallpaper"]) => match id(which).map(|id| store::wallpaper(db, id)).transpose()?.flatten() {
                Some((bytes, kind)) => Response::builder()
                    .header("content-type", kind)
                    .header("cache-control", "private, max-age=31536000, immutable")
                    .header("x-content-type-options", "nosniff")
                    .body(bytes)
                    .unwrap_or_else(|_| refused(500, "storage")),
                None => refused(404, "not_found"),
            },
            ("GET" | "HEAD", ["associations", which, "title-font"]) => match id(which).map(|id| store::title_font(db, id)).transpose()?.flatten() {
                Some(bytes) => Response::builder()
                    .header("content-type", "font/woff2")
                    .header("cache-control", "private, max-age=31536000, immutable")
                    .header("x-content-type-options", "nosniff")
                    .body(bytes)
                    .unwrap_or_else(|_| refused(500, "storage")),
                None => refused(404, "not_found"),
            },
            ("GET" | "HEAD", ["associations", which, "logo"]) => match id(which).map(|id| store::logo(db, id)).transpose()?.flatten() {
                Some((bytes, kind)) => Response::builder()
                    .header("content-type", kind)
                    .header("cache-control", "private, max-age=31536000, immutable")
                    .header("x-content-type-options", "nosniff")
                    .body(bytes)
                    .unwrap_or_else(|_| refused(500, "storage")),
                None => refused(404, "not_found"),
            },
            (_, ["admin", ..]) if !rights.in_panel() => refused(403, "forbidden"),
            ("GET" | "HEAD", ["admin", "associations"]) => {
                let all = store::associations(db)?;
                let shown: Vec<_> = all.into_iter().filter(|association| rights.edits_events(association.id)).collect();
                ok(json!({ "associations": shown }))
            }
            ("POST", ["admin", "associations"]) => {
                if !rights.admin {
                    return Ok(refused(403, "forbidden"));
                }
                let Some(new) = read::<NewAssociation>(body) else { return Ok(refused(400, "invalid")) };
                let university = new.university.trim().to_lowercase();
                let (Some(place), Some(name)) = (read_place(new.establishment, new.formation, new.formation_label), clean_name(&new.name)) else {
                    return Ok(refused(400, "invalid"));
                };
                if !is_id(&university) {
                    return Ok(refused(400, "invalid"));
                }
                let id = store::add_association(db, &university, &place, &name)?;
                created(json!({ "association": store::association_by_id(db, id)? }))
            }
            ("PATCH", ["admin", "associations", which]) => {
                let Some(id) = id(which) else { return Ok(refused(404, "not_found")) };
                if !rights.edits_page(id) {
                    return Ok(refused(403, "forbidden"));
                }
                if store::association_by_id(db, id)?.is_none() {
                    return Ok(refused(404, "not_found"));
                }
                let Some(Value::Object(changes)) = read::<Value>(body) else { return Ok(refused(400, "invalid")) };
                // Each change checked before any is made.
                let name = match changes.get("name") {
                    None => None,
                    Some(Value::String(name)) => match clean_name(name) {
                        Some(name) => Some(name),
                        None => return Ok(refused(400, "invalid")),
                    },
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                let moved = ["establishment", "formation", "formationLabel"].iter().any(|key| changes.contains_key(*key));
                let place = match moved {
                    false => None,
                    true if !rights.admin => return Ok(refused(403, "forbidden")),
                    true => {
                        let text = |key: &str| match changes.get(key) {
                            None | Some(Value::Null) => Ok(None),
                            Some(Value::String(value)) => Ok(Some(value.clone())),
                            Some(_) => Err(()),
                        };
                        let (Ok(establishment), Ok(formation), Ok(label)) = (text("establishment"), text("formation"), text("formationLabel")) else {
                            return Ok(refused(400, "invalid"));
                        };
                        match read_place(establishment, formation, label) {
                            Some(place) => Some(place),
                            None => return Ok(refused(400, "invalid")),
                        }
                    }
                };
                let logo = match changes.get("logo") {
                    None => None,
                    Some(Value::Null) => Some(None),
                    Some(Value::String(url)) => match read_image(url, MAX_LOGO_BYTES, "logo_too_large", &["image/png", "image/jpeg", "image/webp"]) {
                        Ok(logo) => Some(Some(logo)),
                        Err(refusal) => return Ok(*refusal),
                    },
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                let wallpaper = match changes.get("wallpaper") {
                    None => None,
                    Some(Value::Null) => Some(None),
                    Some(Value::String(url)) => match read_image(url, MAX_WALLPAPER_BYTES, "wallpaper_too_large", &["image/jpeg", "image/webp"]) {
                        Ok(wallpaper) => Some(Some(wallpaper)),
                        Err(refusal) => return Ok(*refusal),
                    },
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                // The title font is set through PUT …/title-font (fetched
                // first), only removed here.
                let remove_title_font = match changes.get("titleFont") {
                    None => false,
                    Some(Value::Null) => true,
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                let bio = match changes.get("bio") {
                    None => None,
                    Some(Value::Null) => Some(None),
                    Some(Value::String(given)) => match clean_bio(given) {
                        Ok(bio) => Some(bio),
                        Err(()) => return Ok(refused(400, "invalid")),
                    },
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                // Its theme colour: "#rrggbb", or null for the one worked
                // out from its logo.
                let theme_color = match changes.get("themeColor") {
                    None => None,
                    Some(Value::Null) => Some(None),
                    Some(Value::String(given)) => match theme_color(given) {
                        Some(color) => Some(Some(color)),
                        None => return Ok(refused(400, "invalid")),
                    },
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                let instagram = match changes.get("instagram") {
                    None => None,
                    Some(Value::Null) => Some(None),
                    Some(Value::String(given)) if given.trim().is_empty() => Some(None),
                    Some(Value::String(given)) => match instagram_username(given) {
                        Some(username) => Some(Some(username)),
                        None => return Ok(refused(400, "invalid")),
                    },
                    Some(_) => return Ok(refused(400, "invalid")),
                };
                let transaction = db.unchecked_transaction()?;
                if let Some(instagram) = &instagram {
                    store::set_instagram(&transaction, id, instagram.as_deref())?;
                }
                if let Some(name) = name {
                    store::rename(&transaction, id, &name)?;
                }
                if let Some(place) = place {
                    store::move_to(&transaction, id, &place)?;
                }
                if let Some(logo) = logo {
                    store::set_logo(&transaction, id, logo.as_ref().map(|(bytes, kind)| (bytes.as_slice(), *kind)))?;
                }
                if let Some(wallpaper) = wallpaper {
                    store::set_wallpaper(&transaction, id, wallpaper.as_ref().map(|(bytes, kind)| (bytes.as_slice(), *kind)))?;
                }
                if let Some(bio) = bio {
                    store::set_bio(&transaction, id, bio.as_deref())?;
                }
                if remove_title_font {
                    store::set_title_font(&transaction, id, None)?;
                }
                if let Some(color) = &theme_color {
                    store::set_theme_color(&transaction, id, color.as_deref())?;
                }
                transaction.commit()?;
                // A new account: its posts fetched now (instagram.rs).
                if let (Some(dir), Some(Some(username))) = (&self.instagram, &instagram) {
                    if let Err(error) = instagram::want(dir, username) {
                        eprintln!("[tafac] bde: instagram request for {username}: {error}");
                    }
                }
                ok(json!({ "association": store::association_by_id(db, id)? }))
            }
            (_, ["admin", "associations", which, "events", rest @ ..]) if rest.len() <= 1 => {
                let Some(id) = id(which) else { return Ok(refused(404, "not_found")) };
                if !rights.edits_events(id) {
                    return Ok(refused(403, "forbidden"));
                }
                if store::association_by_id(db, id)?.is_none() {
                    return Ok(refused(404, "not_found"));
                }
                let now = store::now_ms();
                let by = format!("{}:{}", person.university, person.login);
                match (method.as_str(), rest) {
                    ("GET" | "HEAD", []) => {
                        let listed = events::list_json(&store::events_of(db, id, now, events::MAX_UPCOMING * 2, store::Kind::All)?);
                        ok(json!({ "events": self.with_counts(db, id, now, listed)? }))
                    }
                    ("POST", []) => {
                        let given = match read::<Value>(body).ok_or(events::Refusal::Invalid).and_then(|body| events::read(&body, now)) {
                            Ok(given) => given,
                            Err(refusal) => return Ok(event_refused(refusal)),
                        };
                        if store::events_ending_after(db, id, now)? >= events::MAX_UPCOMING {
                            return Ok(refused(409, "too_many_events"));
                        }
                        let made = store::add_event(db, id, &given, &by)?;
                        match store::event_by_id(db, id, made)? {
                            Some(event) => created(json!({ "event": counted(events::to_json(&event), 0) })),
                            None => refused(500, "storage"),
                        }
                    }
                    ("PUT", [which_event]) => {
                        let Some(event_id) = id_of(which_event) else { return Ok(refused(404, "not_found")) };
                        let given = match read::<Value>(body).ok_or(events::Refusal::Invalid).and_then(|body| events::read(&body, now)) {
                            Ok(given) => given,
                            Err(refusal) => return Ok(event_refused(refusal)),
                        };
                        if !store::update_event(db, id, event_id, &given)? {
                            return Ok(refused(404, "not_found"));
                        }
                        match store::event_by_id(db, id, event_id)? {
                            Some(event) => ok(json!({ "event": counted(events::to_json(&event), store::going_count(db, event_id)?) })),
                            None => refused(404, "not_found"),
                        }
                    }
                    ("DELETE", [which_event]) => match id_of(which_event) {
                        Some(event_id) if store::remove_event(db, id, event_id)? => ok(json!({ "ok": true })),
                        _ => refused(404, "not_found"),
                    },
                    _ => refused(404, "not_found"),
                }
            }
            // Its team: its manager gives and takes away the secretaries and
            // the members; only an admin, the managers.
            (_, ["admin", "associations", which, "team", rest @ ..]) if rest.len() <= 1 => {
                let Some(id) = id(which) else { return Ok(refused(404, "not_found")) };
                if !rights.edits_page(id) {
                    return Ok(refused(403, "forbidden"));
                }
                let Some(association) = store::association_by_id(db, id)? else { return Ok(refused(404, "not_found")) };
                match (method.as_str(), rest) {
                    ("GET" | "HEAD", []) => ok(json!({ "team": store::team_of(db, id)? })),
                    ("POST", []) => {
                        let Some(new) = read::<NewTeamRole>(body) else { return Ok(refused(400, "invalid")) };
                        let given = Person::new(&association.university, &new.login);
                        if !is_login(&given.login) || !TEAM_ROLES.contains(&new.role.as_str()) {
                            return Ok(refused(400, "invalid"));
                        }
                        if new.role == "bde_manager" && !rights.admin {
                            return Ok(refused(403, "forbidden"));
                        }
                        if new.role == "bde_manager" && managers_full(db, id)? {
                            return Ok(refused(409, "too_many_managers"));
                        }
                        let by = format!("{}:{}", person.university, person.login);
                        let granted = store::grant(db, &given.university, &given.login, &new.role, Some(id), &by)?;
                        created(json!({ "role": store::role_by_id(db, granted)? }))
                    }
                    ("PATCH", [which_role]) => {
                        let Some(new) = read::<Value>(body).and_then(|body| body.get("role").and_then(Value::as_str).map(str::to_string)) else {
                            return Ok(refused(400, "invalid"));
                        };
                        let Some(role) = id_of(which_role).map(|role| store::role_by_id(db, role)).transpose()?.flatten().filter(|role| role.association_id == Some(id)) else {
                            return Ok(refused(404, "not_found"));
                        };
                        if !TEAM_ROLES.contains(&new.as_str()) {
                            return Ok(refused(400, "invalid"));
                        }
                        if (role.role == "bde_manager" || new == "bde_manager") && !rights.admin {
                            return Ok(refused(403, "forbidden"));
                        }
                        if new == "bde_manager" && role.role != "bde_manager" && managers_full(db, id)? {
                            return Ok(refused(409, "too_many_managers"));
                        }
                        let role_id = role.id.unwrap_or_default();
                        store::set_role(db, role_id, &new)?;
                        ok(json!({ "role": store::role_by_id(db, role_id)? }))
                    }
                    ("DELETE", [which_role]) => match id_of(which_role).map(|role| store::role_by_id(db, role)).transpose()?.flatten() {
                        Some(role) if role.association_id == Some(id) => {
                            if role.role == "bde_manager" && !rights.admin {
                                return Ok(refused(403, "forbidden"));
                            }
                            store::revoke(db, role.id.unwrap_or_default())?;
                            ok(json!({ "ok": true }))
                        }
                        _ => refused(404, "not_found"),
                    },
                    _ => refused(404, "not_found"),
                }
            }
            // Its invitation links: one per role, made, read and closed by
            // its manager (a manager's, by an admin).
            (_, ["admin", "associations", which, "invitations", rest @ ..]) if rest.len() <= 1 => {
                let Some(id) = id(which) else { return Ok(refused(404, "not_found")) };
                if !rights.edits_page(id) {
                    return Ok(refused(403, "forbidden"));
                }
                if store::association_by_id(db, id)?.is_none() {
                    return Ok(refused(404, "not_found"));
                }
                let now = store::now_ms();
                store::forget_invitations_over(db, now)?;
                match (method.as_str(), rest) {
                    ("GET" | "HEAD", []) => {
                        let open: Vec<_> = store::invitations_of(db, id, now)?.into_iter().filter(|invitation| rights.admin || invitation.role != "bde_manager").collect();
                        ok(json!({ "invitations": open }))
                    }
                    (method @ ("PUT" | "DELETE"), [role]) => {
                        if !TEAM_ROLES.contains(role) {
                            return Ok(refused(404, "not_found"));
                        }
                        if *role == "bde_manager" && !rights.admin {
                            return Ok(refused(403, "forbidden"));
                        }
                        if method == "DELETE" {
                            return Ok(if store::remove_invitation(db, id, role)? { ok(json!({ "ok": true })) } else { refused(404, "not_found") });
                        }
                        if *role == "bde_manager" && managers_full(db, id)? {
                            return Ok(refused(409, "too_many_managers"));
                        }
                        let Some(token) = new_token() else { return Ok(refused(500, "storage")) };
                        let by = format!("{}:{}", person.university, person.login);
                        store::replace_invitation(db, id, role, &token, &by, now, now + INVITATION_DAYS * events::DAY_MS)?;
                        ok(json!({ "invitation": store::invitation_by_token(db, &token, now)? }))
                    }
                    _ => refused(404, "not_found"),
                }
            }
            ("DELETE", ["admin", "associations", which]) => {
                if !rights.admin {
                    return Ok(refused(403, "forbidden"));
                }
                match id(which) {
                    Some(id) if store::remove_association(db, id)? => ok(json!({ "ok": true })),
                    _ => refused(404, "not_found"),
                }
            }
            (_, ["admin", "roles", ..]) if !rights.admin => refused(403, "forbidden"),
            ("GET" | "HEAD", ["admin", "roles"]) => {
                let named = self.admins.iter().map(|admin| Role {
                    id: None,
                    university: admin.university.clone(),
                    login: admin.login.clone(),
                    role: "admin".into(),
                    association_id: None,
                    granted_by: None,
                    granted_at: None,
                });
                let roles: Vec<Role> = named.chain(store::roles(db)?).collect();
                ok(json!({ "roles": roles }))
            }
            ("POST", ["admin", "roles"]) => {
                let Some(new) = read::<NewRole>(body) else { return Ok(refused(400, "invalid")) };
                let given = Person::new(&new.university, &new.login);
                if !is_id(&given.university) || !is_login(&given.login) || !ROLES.contains(&new.role.as_str()) {
                    return Ok(refused(400, "invalid"));
                }
                // A BDE's role is given in a BDE of its own university.
                let association = match (new.role.as_str(), new.association_id) {
                    ("admin", _) => None,
                    (_, Some(id)) if store::association_by_id(db, id)?.is_some_and(|found| found.university == given.university) => Some(id),
                    _ => return Ok(refused(400, "invalid")),
                };
                if let (Some(association), "bde_manager") = (association, new.role.as_str()) {
                    if managers_full(db, association)? {
                        return Ok(refused(409, "too_many_managers"));
                    }
                }
                let by = format!("{}:{}", person.university, person.login);
                let id = store::grant(db, &given.university, &given.login, &new.role, association, &by)?;
                created(json!({ "id": id }))
            }
            ("DELETE", ["admin", "roles", which]) => match id(which) {
                Some(id) if store::revoke(db, id)? => ok(json!({ "ok": true })),
                _ => refused(404, "not_found"),
            },
            _ => refused(404, "not_found"),
        })
    }
}

// What a person may do, from their roles: an admin everything; in a BDE,
// its manager (« responsable ») its page, its events and its team, its
// secretary its events; its manager, secretary and members see its
// internal events.
#[derive(Default)]
struct Rights {
    admin: bool,
    manages: Vec<i64>,
    secretary_of: Vec<i64>,
    member_of: Vec<i64>,
}

impl Rights {
    // Its page (name, logo, cover…) and its team.
    fn edits_page(&self, association: i64) -> bool {
        self.admin || self.manages.contains(&association)
    }

    // Its events: add, change, remove, and their numbers.
    fn edits_events(&self, association: i64) -> bool {
        self.edits_page(association) || self.secretary_of.contains(&association)
    }

    // The panel at all: an admin, a BDE's manager or secretary. A member
    // has nothing there.
    fn in_panel(&self) -> bool {
        self.admin || !self.manages.is_empty() || !self.secretary_of.is_empty()
    }

    // The BDEs they are of, whatever the role: whose internal events
    // they see. An admin who isn't of one doesn't.
    fn teams(&self) -> Vec<i64> {
        let mut all: Vec<i64> = self.manages.iter().chain(&self.secretary_of).chain(&self.member_of).copied().collect();
        all.sort_unstable();
        all.dedup();
        all
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewAssociation {
    university: String,
    #[serde(default)]
    establishment: Option<String>,
    #[serde(default)]
    formation: Option<String>,
    #[serde(default)]
    formation_label: Option<String>,
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewRole {
    university: String,
    login: String,
    role: String,
    #[serde(default)]
    association_id: Option<i64>,
}

#[derive(Deserialize)]
struct NewTeamRole {
    login: String,
    role: String,
}

// An event as the panel reads it: with how many go (« J'y vais »).
fn counted(mut event: Value, going: i64) -> Value {
    event["goingCount"] = json!(going);
    event
}

fn hmac_sha256(key: &[u8], message: &[u8]) -> [u8; 32] {
    let mut mac = <Hmac<sha2::Sha256> as Mac>::new_from_slice(key).expect("HMAC takes a key of any length");
    mac.update(message);
    mac.finalize().into_bytes().into()
}

fn read<T: for<'de> Deserialize<'de>>(body: &[u8]) -> Option<T> {
    serde_json::from_slice(body).ok()
}

// Whether a BDE has its MAX_MANAGERS responsables already.
fn managers_full(db: &Connection, association: i64) -> rusqlite::Result<bool> {
    Ok(store::count_role(db, association, "bde_manager")? >= MAX_MANAGERS)
}

// An invitation's secret part: 24 random bytes, base64url (32 letters).
fn new_token() -> Option<String> {
    let mut bytes = [0u8; 24];
    getrandom::getrandom(&mut bytes).ok()?;
    Some(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes))
}

// What a link's token may be: base64url, as new_token makes them.
fn is_token(value: &str) -> bool {
    (20..=64).contains(&value.len()) && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

// A row's number in a path: a positive integer.
fn id_of(part: &str) -> Option<i64> {
    part.parse::<i64>().ok().filter(|id| *id > 0)
}

fn event_refused(refusal: events::Refusal) -> Response<Vec<u8>> {
    match refusal {
        events::Refusal::Invalid => refused(400, "invalid"),
        events::Refusal::Dates => refused(400, "event_dates"),
    }
}

// A university's or an establishment's id, as Tafac names them.
fn is_id(value: &str) -> bool {
    (1..=60).contains(&value.len()) && value.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

fn is_login(value: &str) -> bool {
    (1..=100).contains(&value.chars().count()) && !value.chars().any(|character| character.is_whitespace() || character.is_control())
}

// An establishment given or not: Some(None) for none (the whole
// university), None for one that isn't an id.
fn optional_id(value: Option<String>) -> Option<Option<String>> {
    match value.map(|value| value.trim().to_lowercase()) {
        None => Some(None),
        Some(value) if value.is_empty() => Some(None),
        Some(value) if is_id(&value) => Some(Some(value)),
        Some(_) => None,
    }
}

// A BDE's place as sent: an establishment or none, a formation (its slug
// and its name, both) or none. None: one that isn't.
fn read_place(establishment: Option<String>, formation: Option<String>, label: Option<String>) -> Option<store::Place> {
    let establishment = optional_id(establishment)?;
    let formation = match (optional_id(formation)?, label.as_deref().map(clean_name)) {
        (None, _) => None,
        (Some(slug), Some(Some(label))) => Some((slug, label)),
        (Some(_), _) => return None,
    };
    Some(store::Place { establishment, formation })
}

// An Instagram username from what an admin pasted: « name », « @name », or
// the profile's address (instagram.com/name, with or without https://, www.,
// a / or a ?query after). Instagram's own rule: 1 to 30 letters, digits,
// « . » and « _ », no « . » first or last nor two in a row. Lower case:
// Instagram reads it so.
fn instagram_username(given: &str) -> Option<String> {
    let given = given.trim();
    let name = match given.to_lowercase().split_once("instagram.com/") {
        Some((before, after)) if before.is_empty() || ["https://", "http://", "www.", "https://www.", "http://www."].contains(&before) => {
            after.split(['/', '?', '#']).next().unwrap_or_default().to_string()
        }
        Some(_) => return None,
        None => given.trim_start_matches('@').to_lowercase(),
    };
    let valid = (1..=30).contains(&name.len())
        && name.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'.' || byte == b'_')
        && !name.starts_with('.')
        && !name.ends_with('.')
        && !name.contains("..");
    valid.then_some(name)
}

fn clean_name(name: &str) -> Option<String> {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    (1..=80).contains(&name.chars().count()).then_some(name)
}

// A bio as sent: trimmed, its lines' spaces collapsed, two blank lines at
// most in a row; None when empty, Err when longer than MAX_BIO_CHARS.
// A theme colour as the page sends it: "#" and six hex digits, kept in
// lower case. None for anything else.
pub(crate) fn theme_color(given: &str) -> Option<String> {
    let digits = given.strip_prefix('#')?;
    (digits.len() == 6 && digits.bytes().all(|byte| byte.is_ascii_hexdigit())).then(|| format!("#{}", digits.to_ascii_lowercase()))
}

fn clean_bio(given: &str) -> Result<Option<String>, ()> {
    clean_text(given, MAX_BIO_CHARS)
}

// A text of a few lines (a bio, an event's description), tidied as a bio
// is; Err when longer than `max` characters or holding a control
// character.
pub(crate) fn clean_text(given: &str, max: usize) -> Result<Option<String>, ()> {
    let lines: Vec<String> = given.trim().lines().map(|line| line.split_whitespace().collect::<Vec<_>>().join(" ")).collect();
    let mut bio = String::new();
    let mut blank = 0;
    for line in lines {
        if line.is_empty() {
            blank += 1;
            if blank > 1 {
                continue;
            }
        } else {
            blank = 0;
        }
        if !bio.is_empty() {
            bio.push('\n');
        }
        bio.push_str(&line);
    }
    if bio.chars().any(|character| character.is_control() && character != '\n') || bio.chars().count() > max {
        return Err(());
    }
    Ok((!bio.is_empty()).then_some(bio))
}

// An image as sent: its bytes and its type.
type Image = (Vec<u8>, &'static str);

// A data: URL of one of `kinds` (PNG, JPEG, WebP), its bytes checked to be
// one, `max` bytes at most (else 413 `too_large`). Err: the refusal to
// answer.
fn read_image(url: &str, max: usize, too_large: &str, kinds: &[&str]) -> Result<Image, Box<Response<Vec<u8>>>> {
    let invalid = || Box::new(refused(400, "invalid"));
    let (head, data) = url.split_once(',').ok_or_else(invalid)?;
    let kind = match head {
        "data:image/png;base64" => "image/png",
        "data:image/jpeg;base64" => "image/jpeg",
        "data:image/webp;base64" => "image/webp",
        _ => return Err(invalid()),
    };
    if !kinds.contains(&kind) {
        return Err(invalid());
    }
    if data.len() > max.div_ceil(3) * 4 + 4 {
        return Err(Box::new(refused(413, too_large)));
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| invalid())?;
    if bytes.len() > max {
        return Err(Box::new(refused(413, too_large)));
    }
    let looks_right = match kind {
        "image/png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg" => bytes.starts_with(&[0xFF, 0xD8, 0xFF]),
        _ => bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP",
    };
    if looks_right {
        Ok((bytes, kind))
    } else {
        Err(invalid())
    }
}

fn query_value(query: &str, name: &str) -> Option<String> {
    query.split('&').filter_map(|pair| pair.split_once('=')).find(|(key, _)| *key == name).map(|(_, value)| value.trim().to_lowercase())
}

fn ok(body: Value) -> Response<Vec<u8>> {
    respond(StatusCode::OK, &body)
}

fn created(body: Value) -> Response<Vec<u8>> {
    respond(StatusCode::CREATED, &body)
}

fn refused(status: u16, code: &str) -> Response<Vec<u8>> {
    respond(StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR), &json!({ "error": code }))
}

fn respond(status: StatusCode, body: &Value) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("content-type", "application/json; charset=utf-8")
        .header("cache-control", "no-store")
        .body(serde_json::to_vec(body).unwrap_or_default())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests;
