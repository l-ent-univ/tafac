// The database: one SQLite file in tafac.fr's data folder (DATA_DIR,
// tafac.db), its tables made or brought up to date when it opens
// (PRAGMA user_version counts the steps taken).
//
//   associations   a bureau des étudiants: its university, the
//                  establishment it is for (none: the whole university),
//                  the formation in it (none: the whole establishment),
//                  its name and its logo (the image itself, small: the page
//                  sends it shrunk); for its page (« Vie étudiante »), a
//                  short bio, a wallpaper (the image, shrunk too) and its
//                  title's font (a Google Fonts family, the file itself:
//                  served from tafac.fr, never asked of Google by the
//                  students' browsers). One per place. A formation is the
//                  planning's (its tree's second level, « BUT MMI »): its
//                  slug, as the page makes it (src/formationSlug.js), and
//                  its name as the tree says it.
//   roles          who may do what in the admin panel: `admin` everything;
//                  in one association (its team), `bde_manager` (« responsable »)
//                  its page, its events and its team's secretaries and
//                  members, `bde_secretary` its events, `bde_member` its
//                  internal events to see (since step 12; one role per
//                  person and association). A person is a university's id
//                  and the login the gateway's session holds for them,
//                  lower case.
//   events         a BDE's events (« Vie étudiante », its students'
//                  planning): a title, a start and an end (UTC
//                  milliseconds; a day's from its midnight UTC to the next
//                  one's when it is `all_day`), a place and a short
//                  description, and who made it. Gone with their BDE.
//                  Since step 11, `internal`: for the BDE's team only
//                  (their planning), never its students. Since step 14,
//                  `ticket_url`: where its tickets are sold (https only).
//   invitations    a link to join a BDE's team in a role (since step 13):
//                  its secret part (`token`, random, the link itself: kept
//                  as it is, so its BDE can copy it again), who made it, when
//                  it ends, how many joined. One per BDE and role, a new one
//                  in place of the last. A member's is for anyone of the
//                  BDE's university; a secretary's or a manager's for one
//                  person, gone once used. Gone with their BDE.
//   attendances    « J'y vais »: a student going to an event, kept as an
//                  HMAC of the event and who they are (lib.rs: attendee),
//                  never their login; since step 9, the day they said it
//                  (no time) and, for an event for the whole establishment,
//                  the formation they said they are of. Read as the
//                  student's own state, and as counts for the BDE
//                  (attendance.rs). Gone with their event, and once it is
//                  over.
//
// The statements asked at every request are kept ready (prepare_cached):
// one connection serves everyone, behind lib.rs's lock.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::types::Value;
use rusqlite::{params, params_from_iter, Connection, OptionalExtension};
use serde::Serialize;

pub(crate) const STEPS: &[&str] = &[
    // 1: the associations and the roles.
    "CREATE TABLE associations (
        id INTEGER PRIMARY KEY,
        university TEXT NOT NULL,
        establishment TEXT,
        name TEXT NOT NULL,
        logo BLOB,
        logo_type TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX associations_place ON associations (university, IFNULL(establishment, ''));
    CREATE TABLE roles (
        id INTEGER PRIMARY KEY,
        university TEXT NOT NULL,
        login TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'bde_manager')),
        association_id INTEGER REFERENCES associations (id) ON DELETE CASCADE,
        granted_by TEXT NOT NULL,
        granted_at INTEGER NOT NULL,
        CHECK ((role = 'bde_manager') = (association_id IS NOT NULL))
    );
    CREATE UNIQUE INDEX roles_once ON roles (university, login, role, IFNULL(association_id, 0));",
    // 2: a BDE for one formation of an establishment.
    "ALTER TABLE associations ADD COLUMN formation TEXT;
    ALTER TABLE associations ADD COLUMN formation_label TEXT;
    DROP INDEX associations_place;
    CREATE UNIQUE INDEX associations_place ON associations (university, IFNULL(establishment, ''), IFNULL(formation, ''));",
    // 3: the BDE's Instagram account (its username).
    "ALTER TABLE associations ADD COLUMN instagram TEXT;",
    // 4: its page: a short bio, a wallpaper.
    "ALTER TABLE associations ADD COLUMN bio TEXT;
    ALTER TABLE associations ADD COLUMN wallpaper BLOB;
    ALTER TABLE associations ADD COLUMN wallpaper_type TEXT;",
    // 5: its page's title font: the family's name, its file (WOFF2).
    "ALTER TABLE associations ADD COLUMN title_font TEXT;
    ALTER TABLE associations ADD COLUMN title_font_data BLOB;",
    // 6: its events. A table of its own: the rows already there are left
    // as they are.
    "CREATE TABLE events (
        id INTEGER PRIMARY KEY,
        association_id INTEGER NOT NULL REFERENCES associations (id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        all_day INTEGER NOT NULL CHECK (all_day IN (0, 1)),
        start_ms INTEGER NOT NULL,
        end_ms INTEGER NOT NULL,
        place TEXT,
        description TEXT,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        CHECK (end_ms > start_ms)
    );
    CREATE INDEX events_by_association ON events (association_id, end_ms);",
    // 7: its theme colour (#rrggbb), the one it picked; None: worked out
    // from its logo by the app.
    "ALTER TABLE associations ADD COLUMN theme_color TEXT;",
    // 8: « J'y vais »: who goes to an event, as a key that gives no login
    // back without the server's secret (lib.rs: attendee).
    "CREATE TABLE attendances (
        event_id INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
        attendee BLOB NOT NULL,
        PRIMARY KEY (event_id, attendee)
    ) WITHOUT ROWID;",
    // 9: for the BDE's numbers (« Participants », in groups of at least
    // attendance::FEWEST): the formation the student came from (as they
    // resolve their BDE) and the day they said it (UTC days since 1970).
    // Still no login, nor anything to link two of a student's marks.
    "ALTER TABLE attendances ADD COLUMN formation TEXT;
    ALTER TABLE attendances ADD COLUMN day INTEGER;",
    // 10: an event for its BDE's whole establishment (`wide`): every
    // student of it sees it, whatever BDE they have (the whole university
    // for a BDE of none).
    "ALTER TABLE events ADD COLUMN wide INTEGER NOT NULL DEFAULT 0;",
    // 11: an event internal to its BDE (`internal`): only its managers
    // see it, in their planning. Never `wide` too (events.rs refuses it).
    "ALTER TABLE events ADD COLUMN internal INTEGER NOT NULL DEFAULT 0;",
    // 12: a BDE's team: its secretaries (its events) and its members (its
    // internal events, to see), beside its managers. SQLite can't change a
    // table's checks: the table made again, its rows kept as they are.
    // One role per person and BDE (an admin's: one per person).
    "CREATE TABLE roles_new (
        id INTEGER PRIMARY KEY,
        university TEXT NOT NULL,
        login TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'bde_manager', 'bde_secretary', 'bde_member')),
        association_id INTEGER REFERENCES associations (id) ON DELETE CASCADE,
        granted_by TEXT NOT NULL,
        granted_at INTEGER NOT NULL,
        CHECK ((role = 'admin') = (association_id IS NULL))
    );
    INSERT INTO roles_new (id, university, login, role, association_id, granted_by, granted_at)
        SELECT id, university, login, role, association_id, granted_by, granted_at FROM roles;
    DROP TABLE roles;
    ALTER TABLE roles_new RENAME TO roles;
    CREATE UNIQUE INDEX roles_once ON roles (university, login, IFNULL(association_id, 0));
    CREATE INDEX roles_by_association ON roles (association_id);",
    // 13: invitations to a BDE's team, by a link (lib.rs: the routes).
    "CREATE TABLE invitations (
        id INTEGER PRIMARY KEY,
        association_id INTEGER NOT NULL REFERENCES associations (id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('bde_manager', 'bde_secretary', 'bde_member')),
        token TEXT NOT NULL UNIQUE,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        joined INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX invitations_once ON invitations (association_id, role);",
    // 14: an event's ticket link (« Billetterie »), an https address.
    "ALTER TABLE events ADD COLUMN ticket_url TEXT;",
];

pub(crate) fn open(path: &Path) -> rusqlite::Result<Connection> {
    if let Some(folder) = path.parent() {
        let _ = std::fs::create_dir_all(folder);
    }
    prepared(Connection::open(path)?)
}

pub(crate) fn in_memory() -> rusqlite::Result<Connection> {
    prepared(Connection::open_in_memory()?)
}

fn prepared(mut connection: Connection) -> rusqlite::Result<Connection> {
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.busy_timeout(std::time::Duration::from_secs(5))?;
    // Room for every statement kept ready (prepare_cached), and for the
    // one of « J'y vais » (going_among), written anew for each number of
    // events a student sees.
    connection.set_prepared_statement_cache_capacity(64);
    let done: i64 = connection.pragma_query_value(None, "user_version", |row| row.get(0))?;
    for (index, step) in STEPS.iter().enumerate().skip(done as usize) {
        let transaction = connection.transaction()?;
        transaction.execute_batch(step)?;
        transaction.pragma_update(None, "user_version", index as i64 + 1)?;
        transaction.commit()?;
    }
    Ok(connection)
}

pub(crate) fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as i64)
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Association {
    pub id: i64,
    pub university: String,
    pub establishment: Option<String>,
    pub formation: Option<String>,
    pub formation_label: Option<String>,
    // Its Instagram account's username, without the @.
    pub instagram: Option<String>,
    pub name: String,
    // Where the page gets the logo, its version in the address (the image
    // is kept a year by the browser); None: no logo.
    pub logo: Option<String>,
    // Its page's: a short bio (None: none), its wallpaper's address as the
    // logo's (None: none, the page shows no photo).
    pub bio: Option<String>,
    pub wallpaper: Option<String>,
    // Its title's font: the family's name and where the page gets the file
    // (from tafac.fr). None: the app's own.
    pub title_font: Option<TitleFont>,
    // Its theme colour (#rrggbb, lower case) as it picked it; None: the app
    // works one out from its logo (src/bdeTheme.js).
    pub theme_color: Option<String>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct TitleFont {
    pub family: String,
    pub url: String,
}

const ASSOCIATION_COLUMNS: &str = "id, university, establishment, name, logo_type IS NOT NULL, updated_at, formation, formation_label, instagram, bio, wallpaper_type IS NOT NULL, title_font, title_font_data IS NOT NULL, theme_color";

fn association(row: &rusqlite::Row<'_>) -> rusqlite::Result<Association> {
    let id: i64 = row.get(0)?;
    let has_logo: bool = row.get(4)?;
    let updated: i64 = row.get(5)?;
    let has_wallpaper: bool = row.get(10)?;
    let title_font: Option<String> = row.get(11)?;
    let has_title_font: bool = row.get(12)?;
    Ok(Association {
        id,
        university: row.get(1)?,
        establishment: row.get(2)?,
        formation: row.get(6)?,
        formation_label: row.get(7)?,
        instagram: row.get(8)?,
        name: row.get(3)?,
        logo: has_logo.then(|| format!("/__ent_auth/bde/associations/{id}/logo?v={updated}")),
        bio: row.get(9)?,
        wallpaper: has_wallpaper.then(|| format!("/__ent_auth/bde/associations/{id}/wallpaper?v={updated}")),
        title_font: title_font.filter(|_| has_title_font).map(|family| TitleFont { family, url: format!("/__ent_auth/bde/associations/{id}/title-font?v={updated}") }),
        theme_color: row.get(13)?,
    })
}

pub(crate) fn associations(db: &Connection) -> rusqlite::Result<Vec<Association>> {
    let mut statement = db.prepare(&format!("SELECT {ASSOCIATION_COLUMNS} FROM associations ORDER BY university, establishment, formation IS NOT NULL, formation_label, name"))?;
    let rows = statement.query_map([], association)?;
    rows.collect()
}

pub(crate) fn association_by_id(db: &Connection, id: i64) -> rusqlite::Result<Option<Association>> {
    db.prepare_cached(&format!("SELECT {ASSOCIATION_COLUMNS} FROM associations WHERE id = ?1"))?.query_row([id], association).optional()
}

// The student's: their formation's, else their establishment's, else their
// university's own.
pub(crate) fn association_for(db: &Connection, university: &str, establishment: Option<&str>, formation: Option<&str>) -> rusqlite::Result<Option<Association>> {
    db.prepare_cached(&format!(
        "SELECT {ASSOCIATION_COLUMNS} FROM associations
         WHERE university = ?1 AND (
             (IFNULL(establishment, '') = IFNULL(?2, '') AND (formation = ?3 OR formation IS NULL))
             OR (establishment IS NULL AND formation IS NULL)
         )
         ORDER BY formation IS NULL, establishment IS NULL LIMIT 1"
    ))?
    .query_row(params![university, establishment, formation], association)
    .optional()
}

pub(crate) fn logo(db: &Connection, id: i64) -> rusqlite::Result<Option<(Vec<u8>, String)>> {
    db.prepare_cached("SELECT logo, logo_type FROM associations WHERE id = ?1 AND logo IS NOT NULL")?.query_row([id], |row| Ok((row.get(0)?, row.get(1)?))).optional()
}

// Where a BDE is: its establishment, and the formation in it (its slug and
// its name).
pub(crate) struct Place {
    pub establishment: Option<String>,
    pub formation: Option<(String, String)>,
}

pub(crate) fn add_association(db: &Connection, university: &str, place: &Place, name: &str) -> rusqlite::Result<i64> {
    let now = now_ms();
    let (formation, label) = place.formation.as_ref().map_or((None, None), |(slug, label)| (Some(slug), Some(label)));
    db.execute(
        "INSERT INTO associations (university, establishment, formation, formation_label, name, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params![university, place.establishment, formation, label, name, now],
    )?;
    Ok(db.last_insert_rowid())
}

pub(crate) fn rename(db: &Connection, id: i64, name: &str) -> rusqlite::Result<bool> {
    Ok(db.execute("UPDATE associations SET name = ?2, updated_at = ?3 WHERE id = ?1", params![id, name, now_ms()])? == 1)
}

pub(crate) fn move_to(db: &Connection, id: i64, place: &Place) -> rusqlite::Result<bool> {
    let (formation, label) = place.formation.as_ref().map_or((None, None), |(slug, label)| (Some(slug), Some(label)));
    Ok(db.execute(
        "UPDATE associations SET establishment = ?2, formation = ?3, formation_label = ?4, updated_at = ?5 WHERE id = ?1",
        params![id, place.establishment, formation, label, now_ms()],
    )? == 1)
}

pub(crate) fn set_instagram(db: &Connection, id: i64, username: Option<&str>) -> rusqlite::Result<bool> {
    Ok(db.execute("UPDATE associations SET instagram = ?2, updated_at = ?3 WHERE id = ?1", params![id, username, now_ms()])? == 1)
}

pub(crate) fn set_logo(db: &Connection, id: i64, logo: Option<(&[u8], &str)>) -> rusqlite::Result<bool> {
    let (bytes, kind) = logo.map_or((None, None), |(bytes, kind)| (Some(bytes), Some(kind)));
    Ok(db.execute("UPDATE associations SET logo = ?2, logo_type = ?3, updated_at = ?4 WHERE id = ?1", params![id, bytes, kind, now_ms()])? == 1)
}

pub(crate) fn set_bio(db: &Connection, id: i64, bio: Option<&str>) -> rusqlite::Result<bool> {
    Ok(db.execute("UPDATE associations SET bio = ?2, updated_at = ?3 WHERE id = ?1", params![id, bio, now_ms()])? == 1)
}

pub(crate) fn set_theme_color(db: &Connection, id: i64, color: Option<&str>) -> rusqlite::Result<bool> {
    Ok(db.execute("UPDATE associations SET theme_color = ?2, updated_at = ?3 WHERE id = ?1", params![id, color, now_ms()])? == 1)
}

pub(crate) fn set_wallpaper(db: &Connection, id: i64, wallpaper: Option<(&[u8], &str)>) -> rusqlite::Result<bool> {
    let (bytes, kind) = wallpaper.map_or((None, None), |(bytes, kind)| (Some(bytes), Some(kind)));
    Ok(db.execute("UPDATE associations SET wallpaper = ?2, wallpaper_type = ?3, updated_at = ?4 WHERE id = ?1", params![id, bytes, kind, now_ms()])? == 1)
}

pub(crate) fn wallpaper(db: &Connection, id: i64) -> rusqlite::Result<Option<(Vec<u8>, String)>> {
    db.prepare_cached("SELECT wallpaper, wallpaper_type FROM associations WHERE id = ?1 AND wallpaper IS NOT NULL")?.query_row([id], |row| Ok((row.get(0)?, row.get(1)?))).optional()
}

pub(crate) fn set_title_font(db: &Connection, id: i64, font: Option<(&str, &[u8])>) -> rusqlite::Result<bool> {
    let (family, bytes) = font.map_or((None, None), |(family, bytes)| (Some(family), Some(bytes)));
    Ok(db.execute("UPDATE associations SET title_font = ?2, title_font_data = ?3, updated_at = ?4 WHERE id = ?1", params![id, family, bytes, now_ms()])? == 1)
}

pub(crate) fn title_font(db: &Connection, id: i64) -> rusqlite::Result<Option<Vec<u8>>> {
    db.prepare_cached("SELECT title_font_data FROM associations WHERE id = ?1 AND title_font_data IS NOT NULL")?.query_row([id], |row| row.get(0)).optional()
}

pub(crate) fn remove_association(db: &Connection, id: i64) -> rusqlite::Result<bool> {
    Ok(db.execute("DELETE FROM associations WHERE id = ?1", [id])? == 1)
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Role {
    // None: an admin named in TAFAC_ADMINS, not in the database (the panel
    // can't take it away).
    pub id: Option<i64>,
    pub university: String,
    pub login: String,
    pub role: String,
    pub association_id: Option<i64>,
    pub granted_by: Option<String>,
    pub granted_at: Option<i64>,
}

pub(crate) fn roles(db: &Connection) -> rusqlite::Result<Vec<Role>> {
    let mut statement = db.prepare("SELECT id, university, login, role, association_id, granted_by, granted_at FROM roles ORDER BY university, login, role")?;
    let rows = statement.query_map([], role_row)?;
    rows.collect()
}

fn role_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Role> {
    Ok(Role {
        id: Some(row.get(0)?),
        university: row.get(1)?,
        login: row.get(2)?,
        role: row.get(3)?,
        association_id: row.get(4)?,
        granted_by: Some(row.get(5)?),
        granted_at: Some(row.get(6)?),
    })
}

// A BDE's team: its managers, then its secretaries, then its members, each
// by login.
pub(crate) fn team_of(db: &Connection, association: i64) -> rusqlite::Result<Vec<Role>> {
    let mut statement = db.prepare_cached(
        "SELECT id, university, login, role, association_id, granted_by, granted_at FROM roles WHERE association_id = ?1
         ORDER BY CASE role WHEN 'bde_manager' THEN 0 WHEN 'bde_secretary' THEN 1 ELSE 2 END, login",
    )?;
    let rows = statement.query_map([association], role_row)?;
    rows.collect()
}

pub(crate) fn role_by_id(db: &Connection, id: i64) -> rusqlite::Result<Option<Role>> {
    db.query_row("SELECT id, university, login, role, association_id, granted_by, granted_at FROM roles WHERE id = ?1", [id], role_row).optional()
}

pub(crate) fn roles_of(db: &Connection, university: &str, login: &str) -> rusqlite::Result<Vec<(String, Option<i64>)>> {
    let mut statement = db.prepare_cached("SELECT role, association_id FROM roles WHERE university = ?1 AND login = ?2")?;
    let rows = statement.query_map(params![university, login], |row| Ok((row.get(0)?, row.get(1)?)))?;
    rows.collect()
}

pub(crate) fn grant(db: &Connection, university: &str, login: &str, role: &str, association: Option<i64>, by: &str) -> rusqlite::Result<i64> {
    db.execute(
        "INSERT INTO roles (university, login, role, association_id, granted_by, granted_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![university, login, role, association, by, now_ms()],
    )?;
    Ok(db.last_insert_rowid())
}

// An invitation to a BDE's team (step 13).
#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Invitation {
    #[serde(skip)]
    pub id: i64,
    pub association_id: i64,
    pub role: String,
    pub token: String,
    #[serde(skip)]
    pub created_by: String,
    pub expires_at: i64,
    pub joined: i64,
}

const INVITATION_COLUMNS: &str = "id, association_id, role, token, created_by, expires_at, joined";

fn invitation_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Invitation> {
    Ok(Invitation { id: row.get(0)?, association_id: row.get(1)?, role: row.get(2)?, token: row.get(3)?, created_by: row.get(4)?, expires_at: row.get(5)?, joined: row.get(6)? })
}

// A BDE's invitations still open at `now`, by role.
pub(crate) fn invitations_of(db: &Connection, association: i64, now: i64) -> rusqlite::Result<Vec<Invitation>> {
    let mut statement = db.prepare_cached(&format!("SELECT {INVITATION_COLUMNS} FROM invitations WHERE association_id = ?1 AND expires_at > ?2 ORDER BY role"))?;
    let rows = statement.query_map(params![association, now], invitation_row)?;
    rows.collect()
}

// The invitation a link names, if still open at `now`.
pub(crate) fn invitation_by_token(db: &Connection, token: &str, now: i64) -> rusqlite::Result<Option<Invitation>> {
    db.query_row(&format!("SELECT {INVITATION_COLUMNS} FROM invitations WHERE token = ?1 AND expires_at > ?2"), params![token, now], invitation_row).optional()
}

// A new link for `role` in a BDE, in place of the one before.
pub(crate) fn replace_invitation(db: &Connection, association: i64, role: &str, token: &str, by: &str, now: i64, expires_at: i64) -> rusqlite::Result<()> {
    db.execute("DELETE FROM invitations WHERE association_id = ?1 AND role = ?2", params![association, role])?;
    db.execute(
        "INSERT INTO invitations (association_id, role, token, created_by, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![association, role, token, by, now, expires_at],
    )?;
    Ok(())
}

pub(crate) fn remove_invitation(db: &Connection, association: i64, role: &str) -> rusqlite::Result<bool> {
    Ok(db.execute("DELETE FROM invitations WHERE association_id = ?1 AND role = ?2", params![association, role])? == 1)
}

// Someone joined by it: counted, or, for one person only, gone.
pub(crate) fn invitation_used(db: &Connection, id: i64, once: bool) -> rusqlite::Result<()> {
    if once {
        db.execute("DELETE FROM invitations WHERE id = ?1", [id])?;
    } else {
        db.execute("UPDATE invitations SET joined = joined + 1 WHERE id = ?1", [id])?;
    }
    Ok(())
}

// The invitations over, forgotten.
pub(crate) fn forget_invitations_over(db: &Connection, now: i64) -> rusqlite::Result<usize> {
    db.execute("DELETE FROM invitations WHERE expires_at <= ?1", [now])
}

// How many hold `role` in a BDE.
pub(crate) fn count_role(db: &Connection, association: i64, role: &str) -> rusqlite::Result<i64> {
    db.query_row("SELECT COUNT(*) FROM roles WHERE association_id = ?1 AND role = ?2", params![association, role], |row| row.get(0))
}

// A role given again as another in the same BDE (its team's).
pub(crate) fn set_role(db: &Connection, id: i64, role: &str) -> rusqlite::Result<bool> {
    Ok(db.execute("UPDATE roles SET role = ?2 WHERE id = ?1 AND association_id IS NOT NULL", params![id, role])? == 1)
}

pub(crate) fn revoke(db: &Connection, id: i64) -> rusqlite::Result<bool> {
    Ok(db.execute("DELETE FROM roles WHERE id = ?1", [id])? == 1)
}

// An event as kept: `start_ms` and `end_ms` in UTC milliseconds; for a
// whole day (`all_day`), from its first day's midnight UTC to the midnight
// after its last day (events.rs turns them back into days).
#[derive(Clone, Debug, PartialEq)]
pub struct Event {
    pub id: i64,
    pub title: String,
    pub all_day: bool,
    pub start_ms: i64,
    pub end_ms: i64,
    pub place: Option<String>,
    pub description: Option<String>,
    // For its BDE's whole establishment, not only its own students.
    pub wide: bool,
    // For its BDE's managers only, not its students.
    pub internal: bool,
    // Where its tickets are sold: an https address (events.rs).
    pub ticket_url: Option<String>,
}

const EVENT_COLUMNS: &str = "events.id, events.title, events.all_day, events.start_ms, events.end_ms, events.place, events.description, events.wide, events.internal, events.ticket_url";

fn event(row: &rusqlite::Row<'_>) -> rusqlite::Result<Event> {
    event_from(row, 0)
}

// The events for a whole establishment (`wide`) of the other BDEs a
// student of `establishment` sees (those of it, and the university's own),
// ending after `after`, in order, `limit` at most: each with its BDE's id.
pub(crate) fn wide_events_for(db: &Connection, university: &str, establishment: Option<&str>, besides: Option<i64>, after: i64, limit: i64) -> rusqlite::Result<Vec<(i64, Event)>> {
    let mut statement = db.prepare_cached(&format!(
        "SELECT events.association_id, {EVENT_COLUMNS} FROM events JOIN associations ON associations.id = events.association_id
         WHERE events.wide = 1 AND events.internal = 0 AND associations.university = ?1
           AND (IFNULL(associations.establishment, '') = IFNULL(?2, '') OR associations.establishment IS NULL)
           AND associations.id != IFNULL(?3, 0) AND events.end_ms > ?4
         ORDER BY events.start_ms DESC, events.id DESC LIMIT ?5"
    ))?;
    let rows = statement.query_map(params![university, establishment, besides, after, limit], |row| {
        Ok((row.get(0)?, event_from(row, 1)?))
    })?;
    let mut found = rows.collect::<rusqlite::Result<Vec<_>>>()?;
    found.reverse();
    Ok(found)
}

fn event_from(row: &rusqlite::Row<'_>, at: usize) -> rusqlite::Result<Event> {
    Ok(Event {
        id: row.get(at)?,
        title: row.get(at + 1)?,
        all_day: row.get(at + 2)?,
        start_ms: row.get(at + 3)?,
        end_ms: row.get(at + 4)?,
        place: row.get(at + 5)?,
        description: row.get(at + 6)?,
        wide: row.get(at + 7)?,
        internal: row.get(at + 8)?,
        ticket_url: row.get(at + 9)?,
    })
}

// Which of a BDE's events: all of them (its editor), those for its
// students, or those internal to it (its managers').
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Kind {
    All,
    ForStudents,
    Internal,
}

// A BDE's events of `kind` ending after `after`, in order. At most
// `limit`: the latest ones (so the upcoming are kept over the past).
pub(crate) fn events_of(db: &Connection, association: i64, after: i64, limit: i64, kind: Kind) -> rusqlite::Result<Vec<Event>> {
    let internal = match kind {
        Kind::All => None,
        Kind::ForStudents => Some(false),
        Kind::Internal => Some(true),
    };
    let mut statement = db.prepare_cached(&format!(
        "SELECT {EVENT_COLUMNS} FROM events WHERE association_id = ?1 AND end_ms > ?2 AND (?4 IS NULL OR internal = ?4) ORDER BY start_ms DESC, id DESC LIMIT ?3"
    ))?;
    let mut events = statement.query_map(params![association, after, limit, internal], event)?.collect::<rusqlite::Result<Vec<_>>>()?;
    events.reverse();
    Ok(events)
}

pub(crate) fn event_by_id(db: &Connection, association: i64, id: i64) -> rusqlite::Result<Option<Event>> {
    db.query_row(&format!("SELECT {EVENT_COLUMNS} FROM events WHERE association_id = ?1 AND id = ?2"), params![association, id], event).optional()
}

// How many of a BDE's events end after `after`.
pub(crate) fn events_ending_after(db: &Connection, association: i64, after: i64) -> rusqlite::Result<i64> {
    db.query_row("SELECT COUNT(*) FROM events WHERE association_id = ?1 AND end_ms > ?2", params![association, after], |row| row.get(0))
}

pub(crate) fn add_event(db: &Connection, association: i64, given: &Event, by: &str) -> rusqlite::Result<i64> {
    let now = now_ms();
    db.execute(
        "INSERT INTO events (association_id, title, all_day, start_ms, end_ms, place, description, created_by, created_at, updated_at, wide, internal, ticket_url)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11, ?12)",
        params![association, given.title, given.all_day, given.start_ms, given.end_ms, given.place, given.description, by, now, given.wide, given.internal, given.ticket_url],
    )?;
    Ok(db.last_insert_rowid())
}

pub(crate) fn update_event(db: &Connection, association: i64, id: i64, given: &Event) -> rusqlite::Result<bool> {
    Ok(db.execute(
        "UPDATE events SET title = ?3, all_day = ?4, start_ms = ?5, end_ms = ?6, place = ?7, description = ?8, updated_at = ?9, wide = ?10, internal = ?11, ticket_url = ?12
         WHERE association_id = ?1 AND id = ?2",
        params![association, id, given.title, given.all_day, given.start_ms, given.end_ms, given.place, given.description, now_ms(), given.wide, given.internal, given.ticket_url],
    )? == 1)
}

pub(crate) fn remove_event(db: &Connection, association: i64, id: i64) -> rusqlite::Result<bool> {
    Ok(db.execute("DELETE FROM events WHERE association_id = ?1 AND id = ?2", params![association, id])? == 1)
}

// An event wherever it is, with its BDE's id (« J'y vais »).
pub(crate) fn event_anywhere(db: &Connection, id: i64) -> rusqlite::Result<Option<(i64, Event)>> {
    db.query_row(&format!("SELECT events.association_id, {EVENT_COLUMNS} FROM events WHERE events.id = ?1"), [id], |row| Ok((row.get(0)?, event_from(row, 1)?)))
        .optional()
}

// « J'y vais » marked (`going`) or taken back, for the attendee's key;
// marked, with the formation they came from and the day (kept from the
// first time).
pub(crate) fn set_going(db: &Connection, event: i64, attendee: &[u8], going: bool, formation: Option<&str>, day: i64) -> rusqlite::Result<()> {
    if going {
        db.execute("INSERT OR IGNORE INTO attendances (event_id, attendee, formation, day) VALUES (?1, ?2, ?3, ?4)", params![event, attendee, formation, day])?;
    } else {
        db.execute("DELETE FROM attendances WHERE event_id = ?1 AND attendee = ?2", params![event, attendee])?;
    }
    Ok(())
}

// Which of `marks` (an event and the attendee's key for it, each) are
// kept: the events a student said « J'y vais » to, asked in one query
// however many events they see.
pub(crate) fn going_among(db: &Connection, marks: &[(i64, [u8; 32])]) -> rusqlite::Result<HashSet<i64>> {
    if marks.is_empty() {
        return Ok(HashSet::new());
    }
    let pairs = vec!["(?, ?)"; marks.len()].join(", ");
    let mut statement = db.prepare_cached(&format!("SELECT event_id FROM attendances WHERE (event_id, attendee) IN (VALUES {pairs})"))?;
    let values = marks.iter().flat_map(|(event, attendee)| [Value::Integer(*event), Value::Blob(attendee.to_vec())]);
    let rows = statement.query_map(params_from_iter(values), |row| row.get(0))?;
    rows.collect()
}

// Per event, its attendances counted by something said or not (None): the
// formation, the day.
pub(crate) type CountedBy<Said> = HashMap<i64, Vec<(Option<Said>, i64)>>;

// The attendances of a BDE's events ending after `after`, counted by
// formation and by day (None: not said, or marked before step 9), per
// event: the events no one goes to are left out. One query each, however
// many events.
pub(crate) fn going_by_formation(db: &Connection, association: i64, after: i64) -> rusqlite::Result<CountedBy<String>> {
    let mut statement = db.prepare_cached(
        "SELECT attendances.event_id, attendances.formation, COUNT(*) FROM attendances JOIN events ON events.id = attendances.event_id
         WHERE events.association_id = ?1 AND events.end_ms > ?2 GROUP BY attendances.event_id, attendances.formation",
    )?;
    let mut found: CountedBy<_> = HashMap::new();
    for row in statement.query_map(params![association, after], |row| Ok((row.get::<_, i64>(0)?, row.get(1)?, row.get(2)?)))? {
        let (event, formation, count) = row?;
        found.entry(event).or_default().push((formation, count));
    }
    Ok(found)
}

pub(crate) fn going_by_day(db: &Connection, association: i64, after: i64) -> rusqlite::Result<CountedBy<i64>> {
    let mut statement = db.prepare_cached(
        "SELECT attendances.event_id, attendances.day, COUNT(*) FROM attendances JOIN events ON events.id = attendances.event_id
         WHERE events.association_id = ?1 AND events.end_ms > ?2 GROUP BY attendances.event_id, attendances.day ORDER BY attendances.day",
    )?;
    let mut found: CountedBy<_> = HashMap::new();
    for row in statement.query_map(params![association, after], |row| Ok((row.get::<_, i64>(0)?, row.get(1)?, row.get(2)?)))? {
        let (event, day, count) = row?;
        found.entry(event).or_default().push((day, count));
    }
    Ok(found)
}

pub(crate) fn going_count(db: &Connection, event: i64) -> rusqlite::Result<i64> {
    db.query_row("SELECT COUNT(*) FROM attendances WHERE event_id = ?1", [event], |row| row.get(0))
}

// The attendances of the events over at `now`: no one reads them again.
pub(crate) fn forget_attendances_over(db: &Connection, now: i64) -> rusqlite::Result<usize> {
    db.execute("DELETE FROM attendances WHERE event_id IN (SELECT id FROM events WHERE end_ms <= ?1)", [now])
}

// A row the table refuses as a second one (the same establishment, the
// same role twice).
pub(crate) fn is_duplicate(error: &rusqlite::Error) -> bool {
    matches!(error, rusqlite::Error::SqliteFailure(failure, _) if failure.code == rusqlite::ErrorCode::ConstraintViolation)
}
