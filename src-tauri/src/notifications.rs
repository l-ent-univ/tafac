// What the iOS app's notifications tell, and what was seen already
// (ios_notifications.rs is the system's side: the wake-ups, the permission,
// the page's route).
//
// The student picks what is told in Réglages › Notifications: « Nouvelles
// notes », « Nouveaux mails », « Absences et retards », « Travaux Moodle »,
// « Planning ». The choices and what was seen are kept in the app's
// data folder (notifications.json), for one student: the kept login's
// (university and login). Another student signed in finds them off; the
// student's own sign-out forgets them.
//
// What is new is what wasn't seen:
//
//   a grade     an evaluation of the current semester with a grade given
//               (ScoDoc's report as the page reads it, translate/grades/
//               report.rs: anything but "~", not given yet, and "")
//   an absence  an absence or a lateness of that same report (its
//               `absences`, by day), not a presence
//   a mail      an unread message of the inbox's newest (/mail/recent) not
//               listed before
//   a work      a Moodle assignment, quiz or other work of the upcoming
//               ones (/moodle/deadlines), neither handed in nor late
//   a change    a class of the student's next TIMETABLE_DAYS days (their own
//               groups, as the page last said them) moved, cancelled, added
//               or in another room since the last look
//
// Seen: what the background check found, and what the page was answered
// while the app was on screen (« Accueil »'s cards, « Mes notes », the
// Messagerie, the planning). Not what it was answered while the system had
// woken the app in the background: the page starts then too, and asks for
// the same.
//
// A choice switched on starts from what there is: the first look notes it
// all as seen, and tells nothing. So a grade given while the choice was off
// isn't told once it is on.
//
// What is said, short and in French: « Nouvelle note en R5.07 », the
// evaluation's name under it; never the grade itself, which would show on
// the lock screen. A mail: who sent it, its subject. An absence: the
// subject and when. A work: its course, its name and when it's due. A
// change: the class and what changed. More than three at a time: one
// notification that counts them.
#![cfg_attr(not(target_os = "ios"), allow(dead_code))]

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::{DateTime, Datelike, FixedOffset, NaiveDate, TimeZone, Timelike, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::bridge::{self, Bridge};
use crate::jar::write_private;
use crate::signin::{Holds, KeptLogin};

pub const GRADES_PATH: &str = "/__ent_auth/grades";
pub const MAIL_PATH: &str = "/__ent_auth/mail/recent";
pub const MOODLE_PATH: &str = "/__ent_auth/moodle/deadlines";
pub const TIMETABLE_PATH: &str = "/__ent_auth/timetable";
const FILE: &str = "notifications.json";
// What is kept of what was seen, at most (the oldest go first).
const MOST_SEEN: usize = 2000;
// Past this, one notification for all.
const MOST_NOTICES: usize = 3;
// The timetable's days looked at, today's included.
const TIMETABLE_DAYS: i64 = 14;
// The time the dates are said in: the universities served are all in
// metropolitan France.
const LOCAL: chrono_tz::Tz = chrono_tz::Europe::Paris;

// A notification to post (plugins/notifications): `id` posted again
// replaces it; `target`, the page a press opens.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Notice {
    pub id: String,
    pub title: String,
    pub body: String,
    pub target: String,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Grades,
    Absences,
    Mail,
    Moodle,
    Planning,
}

impl Kind {
    pub const ALL: [Kind; 5] = [Kind::Grades, Kind::Absences, Kind::Mail, Kind::Moodle, Kind::Planning];

    // What a question of the page's (its path and query) is about, when it
    // is one the notifications read: the current semester's report (its
    // grades and its absences), the inbox's newest mails (not another
    // folder, a search or an older page), the upcoming Moodle work. `fresh`
    // (past the cache) and `ts` change nothing. The timetable's is
    // `timetable_question`'s.
    pub fn of_question(path_and_query: &str) -> &'static [Kind] {
        let (path, query) = path_and_query.split_once('?').unwrap_or((path_and_query, ""));
        let other = query.split('&').filter(|pair| !pair.is_empty()).any(|pair| {
            let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
            !matches!((name, value), ("fresh", _) | ("ts", _) | ("offset", "0"))
        });
        match path {
            _ if other => &[],
            GRADES_PATH => &[Kind::Grades, Kind::Absences],
            MAIL_PATH => &[Kind::Mail],
            MOODLE_PATH => &[Kind::Moodle],
            _ => &[],
        }
    }
}

// The page's question for the classes of `from` to `to` of `resources`
// (the ids, sorted; none: the student's own).
pub fn timetable_question(path_and_query: &str) -> Option<(NaiveDate, NaiveDate, Vec<String>)> {
    let (path, query) = path_and_query.split_once('?')?;
    if path != TIMETABLE_PATH {
        return None;
    }
    let (mut from, mut to, mut resources) = (None, None, Vec::new());
    for pair in query.split('&') {
        let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
        let value = value.replace("%2C", ",").replace("%2c", ",");
        match name {
            "from" => from = NaiveDate::parse_from_str(&value, "%Y-%m-%d").ok(),
            "to" => to = NaiveDate::parse_from_str(&value, "%Y-%m-%d").ok(),
            "resources" => resources = value.split(',').filter(|id| !id.is_empty()).map(str::to_string).collect(),
            _ => {}
        }
    }
    resources.sort();
    Some((from?, to?, resources))
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub struct Choices {
    pub grades: bool,
    pub absences: bool,
    pub mail: bool,
    pub moodle: bool,
    pub planning: bool,
}

impl Choices {
    pub fn any(&self) -> bool {
        Kind::ALL.iter().any(|kind| self.on(*kind))
    }

    pub fn on(&self, kind: Kind) -> bool {
        match kind {
            Kind::Grades => self.grades,
            Kind::Absences => self.absences,
            Kind::Mail => self.mail,
            Kind::Moodle => self.moodle,
            Kind::Planning => self.planning,
        }
    }
}

// A choice of the page's: each switched on or off, or left (None).
#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(default)]
pub struct Chosen {
    pub grades: Option<bool>,
    pub absences: Option<bool>,
    pub mail: Option<bool>,
    pub moodle: Option<bool>,
    pub planning: Option<bool>,
}

impl Chosen {
    fn of(&self, kind: Kind) -> Option<bool> {
        match kind {
            Kind::Grades => self.grades,
            Kind::Absences => self.absences,
            Kind::Mail => self.mail,
            Kind::Moodle => self.moodle,
            Kind::Planning => self.planning,
        }
    }

    pub fn any(&self) -> bool {
        Kind::ALL.iter().any(|kind| self.of(*kind).is_some())
    }

    pub fn switches_on(&self) -> bool {
        Kind::ALL.iter().any(|kind| self.of(*kind) == Some(true))
    }

    // Each choice switched on only when `allowed`.
    pub fn allowed(self, allowed: bool) -> Chosen {
        let keep = |choice: Option<bool>| choice.map(|on| on && allowed);
        Chosen { grades: keep(self.grades), absences: keep(self.absences), mail: keep(self.mail), moodle: keep(self.moodle), planning: keep(self.planning) }
    }
}

// A class as it was seen: what a change is told by.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Planned {
    id: String,
    title: String,
    start: DateTime<FixedOffset>,
    end: DateTime<FixedOffset>,
    #[serde(default)]
    rooms: Vec<String>,
}

// The classes seen, to `to` (its last day).
#[derive(Clone, Debug, Serialize, Deserialize)]
struct PlanningSeen {
    to: NaiveDate,
    classes: Vec<Planned>,
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
    owner: String,
    #[serde(default)]
    grades: bool,
    #[serde(default)]
    absences: bool,
    #[serde(default)]
    mail: bool,
    #[serde(default)]
    moodle: bool,
    #[serde(default)]
    planning: bool,
    // None: not looked at since the choice was switched on.
    #[serde(default)]
    seen_grades: Option<Vec<String>>,
    #[serde(default)]
    seen_absences: Option<Vec<String>>,
    #[serde(default)]
    seen_mail: Option<Vec<String>>,
    #[serde(default)]
    seen_moodle: Option<Vec<String>>,
    #[serde(default)]
    seen_planning: Option<PlanningSeen>,
    // The student's groups, as the page last said them (sorted; empty: the
    // student's own). None: not said yet, the timetable isn't looked at.
    #[serde(default)]
    planning_resources: Option<Vec<String>>,
}

impl Saved {
    fn seen(&mut self, kind: Kind) -> &mut Option<Vec<String>> {
        match kind {
            Kind::Grades => &mut self.seen_grades,
            Kind::Absences => &mut self.seen_absences,
            Kind::Mail => &mut self.seen_mail,
            Kind::Moodle => &mut self.seen_moodle,
            Kind::Planning => unreachable!("the timetable's is seen_planning"),
        }
    }

    fn choices(&self) -> Choices {
        Choices { grades: self.grades, absences: self.absences, mail: self.mail, moodle: self.moodle, planning: self.planning }
    }

    fn set(&mut self, kind: Kind, on: bool) {
        match kind {
            Kind::Grades => self.grades = on,
            Kind::Absences => self.absences = on,
            Kind::Mail => self.mail = on,
            Kind::Moodle => self.moodle = on,
            Kind::Planning => self.planning = on,
        }
    }

    // Another student: nothing of the last one's stays.
    fn for_owner(&mut self, owner: &str) {
        if self.owner != owner {
            *self = Saved { owner: owner.to_string(), ..Saved::default() };
        }
    }
}

// The student the choices are for.
pub fn owner(login: &KeptLogin) -> String {
    format!("{}/{}", login.university.as_deref().unwrap_or_default(), login.username.to_lowercase())
}

pub struct Notifications {
    file: PathBuf,
    saved: Mutex<Saved>,
}

impl Notifications {
    pub fn load(dir: &Path) -> Self {
        let file = dir.join(FILE);
        let saved = std::fs::read(&file).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default();
        Self { file, saved: Mutex::new(saved) }
    }

    pub fn choices(&self, owner: Option<&str>) -> Choices {
        let saved = self.saved.lock().unwrap();
        match owner {
            Some(owner) if saved.owner == owner => saved.choices(),
            _ => Choices::default(),
        }
    }

    // A choice changed: switched on, it starts from what there is.
    pub fn choose(&self, owner: &str, chosen: Chosen) -> Choices {
        let mut saved = self.saved.lock().unwrap();
        saved.for_owner(owner);
        for kind in Kind::ALL {
            let Some(on) = chosen.of(kind) else { continue };
            if on != saved.choices().on(kind) {
                match kind {
                    Kind::Planning => saved.seen_planning = None,
                    _ => *saved.seen(kind) = None,
                }
            }
            saved.set(kind, on);
        }
        self.save(&saved);
        saved.choices()
    }

    // The student's groups, as the page says them: other ones than before
    // start the timetable's look again.
    pub fn planning_resources(&self, owner: &str, mut resources: Vec<String>) {
        resources.sort();
        let mut saved = self.saved.lock().unwrap();
        saved.for_owner(owner);
        if saved.planning_resources.as_ref() == Some(&resources) {
            return;
        }
        saved.planning_resources = Some(resources);
        saved.seen_planning = None;
        self.save(&saved);
    }

    // The student signed out: nothing of theirs stays.
    pub fn forget(&self) {
        *self.saved.lock().unwrap() = Saved::default();
        let _ = std::fs::remove_file(&self.file);
    }

    // An answer of the university's (`body`, the route's JSON) for `owner`:
    // what in it wasn't seen, now seen. None when the choice is off, or the
    // answer isn't one to read (an error, nobody signed in). Not for the
    // timetable (`timetable_found`).
    pub fn found(&self, owner: &str, kind: Kind, body: &[u8]) -> Option<Vec<Found>> {
        let mut saved = self.saved.lock().unwrap();
        if saved.owner != owner || !saved.choices().on(kind) {
            return None;
        }
        let there = match kind {
            Kind::Grades => grades_in(body)?,
            Kind::Absences => absences_in(body)?,
            Kind::Mail => mails_in(body)?,
            Kind::Moodle => works_in(body)?,
            Kind::Planning => return None,
        };
        let seen = saved.seen(kind);
        let new: Vec<Found> = match seen {
            None => Vec::new(),
            Some(seen) => there.iter().filter(|found| found.is_new() && !seen.iter().any(|key| key == found.key())).cloned().collect(),
        };
        let mut keys = seen.take().unwrap_or_default();
        for found in &there {
            if !keys.iter().any(|key| key == found.key()) {
                keys.push(found.key().to_string());
            }
        }
        if keys.len() > MOST_SEEN {
            keys.drain(..keys.len() - MOST_SEEN);
        }
        *seen = Some(keys);
        self.save(&saved);
        Some(new)
    }

    // The timetable of `from` to `to` for `resources`, as answered (`body`,
    // tonAPI's { data: Course[] }), at `now`: what changed in it since the
    // last look, now seen. `look`: the check's own look, from today, which
    // starts what is seen and tells; the page's (the planning shown on
    // screen) only notes, within what was seen, what it shows. None when
    // the choice is off, the groups aren't the student's, or the answer
    // isn't one to read.
    pub fn timetable_found(&self, owner: &str, (from, to, resources): (NaiveDate, NaiveDate, &[String]), body: &[u8], now: DateTime<Utc>, look: bool) -> Option<Vec<Change>> {
        let mut saved = self.saved.lock().unwrap();
        if saved.owner != owner || !saved.planning || saved.planning_resources.as_deref() != Some(resources) {
            return None;
        }
        let classes: Vec<Planned> = classes_in(body)?.into_iter().filter(|class| within(class, from, to)).collect();
        let changes = match (&saved.seen_planning, look) {
            (None, false) => return Some(Vec::new()),
            (None, true) => Vec::new(),
            (Some(seen), true) => changes(seen, &classes, from, to, now),
            (Some(_), false) => Vec::new(),
        };
        let seen = match saved.seen_planning.take() {
            Some(seen) if !look => {
                // Within what was seen: the page's classes in place of those.
                let last = to.min(seen.to);
                let mut kept: Vec<Planned> = seen.classes.into_iter().filter(|class| !within(class, from, last)).collect();
                kept.extend(classes.into_iter().filter(|class| within(class, from, last)));
                PlanningSeen { to: seen.to, classes: kept }
            }
            _ => PlanningSeen { to, classes },
        };
        saved.seen_planning = Some(seen);
        self.save(&saved);
        Some(changes)
    }

    fn save(&self, saved: &Saved) {
        if let Ok(bytes) = serde_json::to_vec(saved) {
            if let Err(error) = write_private(&self.file, &bytes) {
                eprintln!("[tafac] notifications: not saved: {error}");
            }
        }
    }
}

// A grade, an absence, a mail or a Moodle work in an answer.
#[derive(Clone, Debug, PartialEq)]
pub enum Found {
    // `module`: its code (« R5.07 »); `name`: the evaluation's.
    Grade { key: String, module: String, name: String },
    // `start`, `end`: hours as decimals (8.25: 8h15); `late`: a lateness.
    Absence { key: String, subject: String, day: Option<NaiveDate>, start: f64, end: f64, late: bool },
    Mail { key: String, from: String, subject: String, unread: bool },
    // `kind`: Moodle's (assign, quiz, forum, other); `due`: when.
    Work { key: String, kind: String, course: String, name: String, due: Option<DateTime<FixedOffset>>, done: bool },
}

impl Found {
    fn key(&self) -> &str {
        match self {
            Found::Grade { key, .. } | Found::Absence { key, .. } | Found::Mail { key, .. } | Found::Work { key, .. } => key,
        }
    }

    // Worth telling once new: a mail already read elsewhere isn't, nor a
    // work handed in or already late.
    fn is_new(&self) -> bool {
        !matches!(self, Found::Mail { unread: false, .. } | Found::Work { done: true, .. })
    }
}

// The answer's JSON, when it is one signed in.
fn signed_in_answer(body: &[u8]) -> Option<Value> {
    let answer: Value = serde_json::from_slice(body).ok()?;
    (answer.get("authenticated")?.as_bool()? == true).then_some(answer)
}

fn text(value: Option<&Value>) -> String {
    match value {
        Some(Value::String(text)) => text.trim().to_string(),
        Some(Value::Number(number)) => number.to_string(),
        _ => String::new(),
    }
}

// A number as ScoDoc writes it: 8.25, "8.25" or "8,25".
fn number(value: Option<&Value>) -> Option<f64> {
    match value? {
        Value::Number(number) => number.as_f64(),
        Value::String(text) => text.trim().replace(',', ".").parse().ok(),
        _ => None,
    }
}

// The evaluations with a grade given, in ScoDoc's report (GET /grades).
fn grades_in(body: &[u8]) -> Option<Vec<Found>> {
    let answer = signed_in_answer(body)?;
    let releve = answer.get("grades")?.get("relevé")?;
    let semester = text(releve.get("formsemestre_id"));
    let mut found = Vec::new();
    for list in ["ressources", "saes"] {
        let Some(modules) = releve.get(list).and_then(Value::as_object) else { continue };
        for (code, module) in modules {
            for evaluation in module.get("evaluations").and_then(Value::as_array).into_iter().flatten() {
                let value = text(evaluation.get("note").and_then(|note| note.get("value")));
                if value.is_empty() || value == "~" {
                    continue;
                }
                let name = text(evaluation.get("description"));
                let name = if name.is_empty() { text(module.get("titre")) } else { name };
                let key = format!("{semester}/{}", text(evaluation.get("id")));
                found.push(Found::Grade { key, module: code.clone(), name });
            }
        }
    }
    Some(found)
}

// The absences and latenesses of that same report (its `absences`: by day,
// each with its hours, its status and its subject), as the page's
// Assiduité reads them (src/gradesReport.js: buildAbsenceReport).
fn absences_in(body: &[u8]) -> Option<Vec<Found>> {
    let answer = signed_in_answer(body)?;
    let grades = answer.get("grades")?;
    let semester = text(grades.get("relevé").and_then(|releve| releve.get("formsemestre_id")));
    let Some(days) = grades.get("absences").and_then(Value::as_object) else { return Some(Vec::new()) };
    let mut found = Vec::new();
    for (date, list) in days {
        for absence in list.as_array().into_iter().flatten() {
            let status = text(absence.get("statut"));
            if status == "present" {
                continue;
            }
            let start = number(absence.get("debut")).unwrap_or(0.0);
            let end = number(absence.get("fin")).unwrap_or(start);
            let subject = text(absence.get("matiereComplet"));
            let key = format!("{semester}/{date}/{start}/{subject}");
            let day = NaiveDate::parse_from_str(date.get(..10).unwrap_or(date), "%Y-%m-%d").ok();
            found.push(Found::Absence { key, subject, day, start, end, late: status == "retard" });
        }
    }
    Some(found)
}

// The inbox's newest messages (GET /mail/recent).
fn mails_in(body: &[u8]) -> Option<Vec<Found>> {
    let answer = signed_in_answer(body)?;
    let messages = answer.get("mail")?.get("messages")?.as_array()?;
    Some(
        messages
            .iter()
            .filter_map(|message| {
                let key = text(message.get("id"));
                if key.is_empty() {
                    return None;
                }
                let sender = message.get("from");
                let name = text(sender.and_then(|from| from.get("name")));
                let from = if name.is_empty() { text(sender.and_then(|from| from.get("email"))) } else { name };
                let unread = message.get("unread").and_then(Value::as_bool).unwrap_or(false);
                Some(Found::Mail { key, from, subject: text(message.get("subject")), unread })
            })
            .collect(),
    )
}

// Moodle's upcoming work (GET /moodle/deadlines).
fn works_in(body: &[u8]) -> Option<Vec<Found>> {
    let answer = signed_in_answer(body)?;
    let items = answer.get("deadlines")?.get("items")?.as_array()?;
    Some(
        items
            .iter()
            .filter_map(|item| {
                let key = text(item.get("id"));
                if key.is_empty() {
                    return None;
                }
                let due = DateTime::parse_from_rfc3339(&text(item.get("dueAt"))).ok();
                let done = item.get("submitted").and_then(Value::as_bool) == Some(true) || item.get("overdue").and_then(Value::as_bool) == Some(true);
                Some(Found::Work { key, kind: text(item.get("type")), course: text(item.get("courseName")), name: text(item.get("title")), due, done })
            })
            .collect(),
    )
}

// The classes of a timetable's answer (tonAPI's { data: Course[] }).
fn classes_in(body: &[u8]) -> Option<Vec<Planned>> {
    let answer: Value = serde_json::from_slice(body).ok()?;
    let courses = answer.get("data")?.as_array()?;
    Some(
        courses
            .iter()
            .filter_map(|course| {
                let id = text(course.get("id"));
                let start = DateTime::parse_from_rfc3339(&text(course.get("start"))).ok()?;
                let end = DateTime::parse_from_rfc3339(&text(course.get("end"))).ok().unwrap_or(start);
                if id.is_empty() {
                    return None;
                }
                let mut rooms: Vec<String> = course.get("rooms").and_then(Value::as_array).into_iter().flatten().map(|room| text(Some(room))).filter(|room| !room.is_empty()).collect();
                rooms.sort();
                let title = text(course.get("title"));
                Some(Planned { id, title: if title.is_empty() { "Cours".to_string() } else { title }, start, end, rooms })
            })
            .collect(),
    )
}

fn local_day(time: &DateTime<FixedOffset>) -> NaiveDate {
    time.with_timezone(&LOCAL).date_naive()
}

fn within(class: &Planned, from: NaiveDate, to: NaiveDate) -> bool {
    let day = local_day(&class.start);
    day >= from && day <= to
}

// What changed in a timetable.
#[derive(Clone, Debug, PartialEq)]
pub enum Change {
    Moved { id: String, title: String, was: DateTime<FixedOffset>, start: DateTime<FixedOffset>, end: DateTime<FixedOffset> },
    Room { id: String, title: String, start: DateTime<FixedOffset>, rooms: Vec<String> },
    Cancelled { id: String, title: String, start: DateTime<FixedOffset> },
    Added { id: String, title: String, start: DateTime<FixedOffset>, rooms: Vec<String> },
}

// The classes yet to come of `from` to `to` against those seen: moved (its
// start or end), in another room, gone, or new on a day that was seen.
fn changes(seen: &PlanningSeen, classes: &[Planned], from: NaiveDate, to: NaiveDate, now: DateTime<Utc>) -> Vec<Change> {
    let coming = |class: &&Planned| class.start.with_timezone(&Utc) > now;
    let mut changes = Vec::new();
    for class in classes.iter().filter(coming) {
        match seen.classes.iter().find(|before| before.id == class.id) {
            Some(before) if before.start != class.start || before.end != class.end => {
                changes.push(Change::Moved { id: class.id.clone(), title: class.title.clone(), was: before.start, start: class.start, end: class.end });
            }
            Some(before) if before.rooms != class.rooms => {
                changes.push(Change::Room { id: class.id.clone(), title: class.title.clone(), start: class.start, rooms: class.rooms.clone() });
            }
            Some(_) => {}
            None if local_day(&class.start) <= seen.to => {
                changes.push(Change::Added { id: class.id.clone(), title: class.title.clone(), start: class.start, rooms: class.rooms.clone() });
            }
            None => {}
        }
    }
    for before in seen.classes.iter().filter(coming).filter(|before| within(before, from, to)) {
        if !classes.iter().any(|class| class.id == before.id) {
            changes.push(Change::Cancelled { id: before.id.clone(), title: before.title.clone(), start: before.start });
        }
    }
    changes
}

// « A, B, C et 2 autres »
fn listed(names: &[String]) -> String {
    let mut unique: Vec<&str> = Vec::new();
    for name in names {
        if !name.is_empty() && !unique.contains(&name.as_str()) {
            unique.push(name);
        }
    }
    match unique.len() {
        0 => String::new(),
        1 => unique[0].to_string(),
        2 | 3 => format!("{} et {}", unique[..unique.len() - 1].join(", "), unique[unique.len() - 1]),
        more => format!("{} et {} autres", unique[..2].join(", "), more - 2),
    }
}

// Short notification ids: the same one posted again replaces it.
fn notice_id(prefix: &str, key: &str) -> String {
    format!("{prefix}-{key}")
}

const WEEKDAYS: [&str; 7] = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const MONTHS: [&str; 12] = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

// « mar. 2 déc. »
fn day_said(day: NaiveDate) -> String {
    format!("{} {} {}", WEEKDAYS[day.weekday().num_days_from_monday() as usize], day.day(), MONTHS[day.month0() as usize])
}

// « 8h15 »
fn hour_said(hour: u32, minute: u32) -> String {
    format!("{hour}h{minute:02}")
}

// Decimal hours (8.25) said: « 8h15 ».
fn hours_said(hours: f64) -> String {
    let minutes = (hours * 60.0).round().max(0.0) as u32;
    hour_said(minutes / 60, minutes % 60)
}

// « mar. 2 déc., 10h15 », in the university's time.
fn when_said(time: &DateTime<FixedOffset>) -> String {
    let local = LOCAL.from_utc_datetime(&time.naive_utc());
    format!("{}, {}", day_said(local.date_naive()), hour_said(local.hour(), local.minute()))
}

fn time_said(time: &DateTime<FixedOffset>) -> String {
    let local = LOCAL.from_utc_datetime(&time.naive_utc());
    hour_said(local.hour(), local.minute())
}

// The new grades, by module: one notification each, or one for all past
// MOST_NOTICES modules.
pub fn grade_notices(found: &[Found]) -> Vec<Notice> {
    let mut modules: Vec<(String, Vec<(String, String)>)> = Vec::new();
    for item in found {
        let Found::Grade { key, module, name } = item else { continue };
        match modules.iter_mut().find(|(code, _)| code == module) {
            Some((_, grades)) => grades.push((key.clone(), name.clone())),
            None => modules.push((module.clone(), vec![(key.clone(), name.clone())])),
        }
    }
    if modules.is_empty() {
        return Vec::new();
    }
    let target = "grades".to_string();
    if modules.len() > MOST_NOTICES {
        let count: usize = modules.iter().map(|(_, grades)| grades.len()).sum();
        let codes: Vec<String> = modules.iter().map(|(code, _)| code.clone()).collect();
        return vec![Notice { id: notice_id("grades", &modules[0].1[0].0), title: format!("{count} nouvelles notes"), body: listed(&codes), target }];
    }
    modules
        .into_iter()
        .map(|(code, grades)| {
            let names: Vec<String> = grades.iter().map(|(_, name)| name.clone()).collect();
            let title = if grades.len() == 1 { format!("Nouvelle note en {code}") } else { format!("{} nouvelles notes en {code}", grades.len()) };
            Notice { id: notice_id("grade", &grades[0].0), title, body: listed(&names), target: target.clone() }
        })
        .collect()
}

// The new absences: one notification each (its subject, when), or one for
// all past MOST_NOTICES.
pub fn absence_notices(found: &[Found]) -> Vec<Notice> {
    let absences: Vec<&Found> = found.iter().filter(|item| matches!(item, Found::Absence { .. })).collect();
    let target = "assiduity".to_string();
    if absences.len() > MOST_NOTICES {
        let subjects: Vec<String> = absences.iter().filter_map(|item| if let Found::Absence { subject, .. } = item { Some(subject.clone()) } else { None }).collect();
        return vec![Notice { id: notice_id("absences", absences[0].key()), title: format!("{} nouvelles absences", absences.len()), body: listed(&subjects), target }];
    }
    absences
        .into_iter()
        .filter_map(|item| {
            let Found::Absence { key, subject, day, start, end, late } = item else { return None };
            let when = match (day, late) {
                (Some(day), true) => format!("{}, {}", day_said(*day), hours_said(*start)),
                (Some(day), false) => format!("{}, {}–{}", day_said(*day), hours_said(*start), hours_said(*end)),
                (None, _) => String::new(),
            };
            let body = [subject.as_str(), when.as_str()].into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" · ");
            Some(Notice { id: notice_id("absence", key), title: if *late { "Retard enregistré" } else { "Absence enregistrée" }.to_string(), body, target: target.clone() })
        })
        .collect()
}

// The new mails: one notification each (who sent it, its subject), or one
// for all past MOST_NOTICES.
pub fn mail_notices(found: &[Found]) -> Vec<Notice> {
    let mails: Vec<(&String, &String, &String)> = found
        .iter()
        .filter_map(|item| match item {
            Found::Mail { key, from, subject, .. } => Some((key, from, subject)),
            _ => None,
        })
        .collect();
    let target = "mail".to_string();
    if mails.len() > MOST_NOTICES {
        let senders: Vec<String> = mails.iter().map(|(_, from, _)| (*from).clone()).collect();
        return vec![Notice { id: notice_id("mails", mails[0].0), title: format!("{} nouveaux mails", mails.len()), body: listed(&senders), target }];
    }
    mails
        .into_iter()
        .map(|(key, from, subject)| Notice {
            id: notice_id("mail", key),
            title: if from.is_empty() { "Nouveau mail".to_string() } else { from.clone() },
            body: if subject.is_empty() { "(Sans objet)".to_string() } else { subject.clone() },
            target: target.clone(),
        })
        .collect()
}

// The new Moodle work: one notification each (what, in which course, when
// it's due), or one for all past MOST_NOTICES.
pub fn work_notices(found: &[Found]) -> Vec<Notice> {
    let works: Vec<&Found> = found.iter().filter(|item| matches!(item, Found::Work { .. })).collect();
    let target = "moodle".to_string();
    if works.len() > MOST_NOTICES {
        let courses: Vec<String> = works.iter().filter_map(|item| if let Found::Work { course, .. } = item { Some(course.clone()) } else { None }).collect();
        return vec![Notice { id: notice_id("works", works[0].key()), title: format!("{} travaux à rendre", works.len()), body: listed(&courses), target }];
    }
    works
        .into_iter()
        .filter_map(|item| {
            let Found::Work { key, kind, course, name, due, .. } = item else { return None };
            let what = match kind.as_str() {
                "assign" => "Devoir à rendre",
                "quiz" => "Test à faire",
                "forum" => "Discussion",
                _ => "À faire",
            };
            let title = if course.is_empty() { what.to_string() } else { format!("{what} en {course}") };
            let body = match due {
                Some(due) => format!("{name} · pour {}", when_said(due)),
                None => name.clone(),
            };
            Some(Notice { id: notice_id("work", key), title, body, target: target.clone() })
        })
        .collect()
}

// The timetable's changes: one notification each (the class, what
// changed), or one for all past MOST_NOTICES.
pub fn change_notices(changes: &[Change]) -> Vec<Notice> {
    let target = "planning".to_string();
    let title_of = |change: &Change| match change {
        Change::Moved { title, .. } | Change::Room { title, .. } | Change::Cancelled { title, .. } | Change::Added { title, .. } => title.clone(),
    };
    let id_of = |change: &Change| match change {
        Change::Moved { id, .. } | Change::Room { id, .. } | Change::Cancelled { id, .. } | Change::Added { id, .. } => id.clone(),
    };
    if changes.len() > MOST_NOTICES {
        let titles: Vec<String> = changes.iter().map(title_of).collect();
        return vec![Notice { id: notice_id("planning", &id_of(&changes[0])), title: format!("{} changements dans le planning", changes.len()), body: listed(&titles), target }];
    }
    changes
        .iter()
        .map(|change| {
            let (title, body) = match change {
                Change::Moved { title, was, start, end, .. } => {
                    let to = if local_day(was) == local_day(start) { time_said(start) } else { when_said(start) };
                    (format!("Cours déplacé : {title}"), format!("{} → {to}–{}", when_said(was), time_said(end)))
                }
                Change::Room { title, start, rooms, .. } => {
                    let rooms = if rooms.is_empty() { "sans salle".to_string() } else { rooms.join(", ") };
                    (format!("Changement de salle : {title}"), format!("{} · {rooms}", when_said(start)))
                }
                Change::Cancelled { title, start, .. } => (format!("Cours annulé : {title}"), when_said(start)),
                Change::Added { title, start, rooms, .. } => {
                    let body = if rooms.is_empty() { when_said(start) } else { format!("{} · {}", when_said(start), rooms.join(", ")) };
                    (format!("Cours ajouté : {title}"), body)
                }
            };
            Notice { id: notice_id("planning", &id_of(change)), title, body, target: target.clone() }
        })
        .collect()
}

// What a check found. `on`: whether there is still something to check
// (otherwise the next wake-up isn't asked for).
#[derive(Debug, Default, PartialEq)]
pub struct Checked {
    pub notices: Vec<Notice>,
    pub on: bool,
}

// The timetable's question of the check: the next TIMETABLE_DAYS days of
// the student's groups, from today (the university's).
fn timetable_look(resources: &[String], now: DateTime<Utc>) -> (NaiveDate, NaiveDate, String) {
    let from = now.with_timezone(&LOCAL).date_naive();
    let to = from + chrono::Duration::days(TIMETABLE_DAYS - 1);
    let mut path = format!("{TIMETABLE_PATH}?from={from}&to={to}");
    if !resources.is_empty() {
        path.push_str(&format!("&resources={}", resources.join(",")));
    }
    (from, to, path)
}

// The check: what is chosen asked of the university as the page asks it
// (signed in again with the kept login when the session is gone), and
// what is new in it. Nothing kept (an account that signs in with a code,
// nobody signed in): nothing can be checked. A credential store that can't
// be read now says nothing of what is kept: nothing checked this time, and
// the next wake-up stays.
pub async fn check(bridge: &Bridge, notifications: &Notifications) -> Checked {
    let Some(login) = bridge.signin.kept() else {
        return Checked { notices: Vec::new(), on: bridge.signin.holds() == Holds::Unknown };
    };
    let owner = owner(&login);
    let choices = notifications.choices(Some(&owner));
    if !choices.any() {
        return Checked::default();
    }
    let now = Utc::now();
    let resources = notifications.saved.lock().unwrap().planning_resources.clone();
    let look = resources.as_ref().filter(|_| choices.planning).map(|resources| (resources.clone(), timetable_look(resources, now)));
    // `fresh`: past the gateway's short cache, as the page's refresh.
    // Boxed: four of the bridge's answers side by side are too big for a
    // thread's stack otherwise.
    let ask = |on: bool, path: String| {
        Box::pin(async move {
            if on {
                let joiner = if path.contains('?') { '&' } else { '?' };
                Some(bridge::ask_for_the_app(bridge, &format!("{path}{joiner}fresh=1")).await)
            } else {
                None
            }
        })
    };
    let (report, mail, moodle, timetable) = tokio::join!(
        ask(choices.grades || choices.absences, GRADES_PATH.to_string()),
        ask(choices.mail, MAIL_PATH.to_string()),
        ask(choices.moodle, MOODLE_PATH.to_string()),
        ask(look.is_some(), look.as_ref().map(|(_, (_, _, path))| path.clone()).unwrap_or_default()),
    );
    let ok = |response: Option<http::Response<Vec<u8>>>| response.filter(|response| response.status() == http::StatusCode::OK);
    let mut notices = Vec::new();
    if let Some(report) = ok(report) {
        if let Some(found) = notifications.found(&owner, Kind::Grades, report.body()) {
            notices.extend(grade_notices(&found));
        }
        if let Some(found) = notifications.found(&owner, Kind::Absences, report.body()) {
            notices.extend(absence_notices(&found));
        }
    }
    if let Some(found) = ok(mail).and_then(|mail| notifications.found(&owner, Kind::Mail, mail.body())) {
        notices.extend(mail_notices(&found));
    }
    if let Some(found) = ok(moodle).and_then(|moodle| notifications.found(&owner, Kind::Moodle, moodle.body())) {
        notices.extend(work_notices(&found));
    }
    if let (Some(timetable), Some((resources, (from, to, _)))) = (ok(timetable), look.as_ref()) {
        if let Some(changes) = notifications.timetable_found(&owner, (*from, *to, resources), timetable.body(), now, true) {
            notices.extend(change_notices(&changes));
        }
    }
    Checked { notices, on: true }
}

#[cfg(test)]
mod tests {
    use std::future::Future;
    use std::sync::atomic::{AtomicU32, Ordering};

    use serde_json::json;
    use tafac_gateway::own::universities::Served;
    use tafac_gateway::own::Site;
    use tafac_gateway::testing::{campus, Campus, PASSWORD, STUDENT};

    use super::*;
    use crate::jar::CookieJar;
    use crate::signin::SignIn;

    fn block_on<F: Future>(future: F) -> F::Output {
        tauri::async_runtime::block_on(future)
    }

    fn scratch() -> PathBuf {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!("tafac-notifications-test-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::SeqCst)));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    const OWNER: &str = "univ-rennes/jdoe";

    fn evaluation(id: u32, name: &str, value: &str) -> Value {
        json!({ "id": id, "description": name, "note": { "value": value } })
    }

    fn grades(evaluations: Vec<(&str, Value)>) -> Vec<u8> {
        let mut ressources = serde_json::Map::new();
        for (code, evaluation) in evaluations {
            let module = ressources.entry(code.to_string()).or_insert_with(|| json!({ "titre": format!("Module {code}"), "evaluations": [] }));
            module["evaluations"].as_array_mut().unwrap().push(evaluation);
        }
        json!({ "authenticated": true, "grades": { "relevé": { "formsemestre_id": 901, "ressources": ressources, "saes": {} } } }).to_string().into_bytes()
    }

    fn mail(messages: Vec<(&str, &str, &str, bool)>) -> Vec<u8> {
        let messages: Vec<Value> = messages
            .into_iter()
            .map(|(id, from, subject, unread)| json!({ "id": id, "from": { "name": from, "email": "x@exemple.test" }, "subject": subject, "unread": unread }))
            .collect();
        json!({ "authenticated": true, "mail": { "messages": messages } }).to_string().into_bytes()
    }

    #[test]
    fn only_the_current_grades_and_the_inboxs_newest_count() {
        assert_eq!(Kind::of_question("/__ent_auth/grades"), &[Kind::Grades, Kind::Absences]);
        assert_eq!(Kind::of_question("/__ent_auth/grades?fresh=1"), &[Kind::Grades, Kind::Absences]);
        assert_eq!(Kind::of_question("/__ent_auth/moodle/deadlines?fresh=1"), &[Kind::Moodle]);
        assert_eq!(Kind::of_question("/__ent_auth/mail/recent?fresh=1"), &[Kind::Mail]);
        for other in ["/__ent_auth/grades/semester/890", "/__ent_auth/mail/recent?folder=5", "/__ent_auth/mail/recent?q=jury", "/__ent_auth/mail/recent?offset=20", "/__ent_auth/session"] {
            assert!(Kind::of_question(other).is_empty(), "{other}");
        }
    }

    #[test]
    fn a_choice_switched_on_starts_from_what_there_is() {
        let notifications = Notifications::load(&scratch());
        let first = grades(vec![("R5.07", evaluation(1, "Contrôle 1", "12.50")), ("R5.07", evaluation(2, "Contrôle 2", "~"))]);
        // Off: nothing read.
        assert_eq!(notifications.found(OWNER, Kind::Grades, &first), None);
        notifications.choose(OWNER, Chosen { grades: Some(true), ..Chosen::default() });
        assert_eq!(notifications.found(OWNER, Kind::Grades, &first), Some(Vec::new()));
        // The second evaluation is graded, and another module's.
        let second = grades(vec![
            ("R5.07", evaluation(1, "Contrôle 1", "12.50")),
            ("R5.07", evaluation(2, "Contrôle 2", "08.00")),
            ("R5.08", evaluation(3, "", "ABS")),
        ]);
        let found = notifications.found(OWNER, Kind::Grades, &second).unwrap();
        assert_eq!(
            found,
            vec![
                Found::Grade { key: "901/2".into(), module: "R5.07".into(), name: "Contrôle 2".into() },
                Found::Grade { key: "901/3".into(), module: "R5.08".into(), name: "Module R5.08".into() },
            ]
        );
        // Told once.
        assert_eq!(notifications.found(OWNER, Kind::Grades, &second), Some(Vec::new()));
    }

    #[test]
    fn what_is_seen_is_the_students_own_and_goes_with_the_sign_out() {
        let dir = scratch();
        let notifications = Notifications::load(&dir);
        assert_eq!(notifications.choose(OWNER, Chosen { grades: Some(true), mail: Some(true), ..Chosen::default() }), Choices { grades: true, mail: true, ..Choices::default() });
        // Kept for the next launch, for that student only.
        assert_eq!(Notifications::load(&dir).choices(Some(OWNER)), Choices { grades: true, mail: true, ..Choices::default() });
        assert_eq!(notifications.choices(Some("univ-rennes/someone-else")), Choices::default());
        assert_eq!(notifications.choices(None), Choices::default());
        assert_eq!(notifications.found("univ-rennes/someone-else", Kind::Mail, &mail(vec![])), None);
        // Another student's choice replaces it all.
        notifications.choose("univ-rennes/someone-else", Chosen { mail: Some(true), ..Chosen::default() });
        assert_eq!(notifications.choices(Some(OWNER)), Choices::default());
        notifications.forget();
        assert_eq!(Notifications::load(&dir).choices(Some("univ-rennes/someone-else")), Choices::default());
        assert!(!dir.join(FILE).exists());
    }

    #[test]
    fn a_choice_switched_off_and_on_again_tells_nothing_of_the_meantime() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Chosen { mail: Some(true), ..Chosen::default() });
        notifications.found(OWNER, Kind::Mail, &mail(vec![("1", "A", "a", true)]));
        notifications.choose(OWNER, Chosen { mail: Some(false), ..Chosen::default() });
        notifications.choose(OWNER, Chosen { mail: Some(true), ..Chosen::default() });
        assert_eq!(notifications.found(OWNER, Kind::Mail, &mail(vec![("2", "B", "b", true), ("1", "A", "a", true)])), Some(Vec::new()));
    }

    #[test]
    fn a_mail_read_elsewhere_isnt_told() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Chosen { mail: Some(true), ..Chosen::default() });
        notifications.found(OWNER, Kind::Mail, &mail(vec![("1", "A", "a", true)]));
        let found = notifications.found(OWNER, Kind::Mail, &mail(vec![("3", "Scolarité", "Jury", true), ("2", "B", "b", false), ("1", "A", "a", true)])).unwrap();
        assert_eq!(found, vec![Found::Mail { key: "3".into(), from: "Scolarité".into(), subject: "Jury".into(), unread: true }]);
    }

    #[test]
    fn an_answer_that_isnt_one_changes_nothing() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Chosen { grades: Some(true), mail: Some(true), ..Chosen::default() });
        for body in [&b"not json"[..], br#"{"authenticated":false,"grades":null}"#, br#"{"error":"Service indisponible"}"#] {
            assert_eq!(notifications.found(OWNER, Kind::Grades, body), None);
            assert_eq!(notifications.found(OWNER, Kind::Mail, body), None);
        }
        // Still to start from what there is.
        assert_eq!(notifications.found(OWNER, Kind::Mail, &mail(vec![("1", "A", "a", true)])), Some(Vec::new()));
    }

    fn grade(key: &str, module: &str, name: &str) -> Found {
        Found::Grade { key: key.into(), module: module.into(), name: name.into() }
    }

    #[test]
    fn a_grade_is_told_by_its_module_never_its_value() {
        let notices = grade_notices(&[grade("901/2", "R5.07", "Contrôle 2")]);
        assert_eq!(notices, vec![Notice { id: "grade-901/2".into(), title: "Nouvelle note en R5.07".into(), body: "Contrôle 2".into(), target: "grades".into() }]);
        let notices = grade_notices(&[grade("901/2", "R5.07", "Contrôle 2"), grade("901/4", "R5.07", "TP noté"), grade("901/5", "SAÉ 5.01", "Soutenance")]);
        assert_eq!(notices.iter().map(|notice| (notice.title.as_str(), notice.body.as_str())).collect::<Vec<_>>(), vec![("2 nouvelles notes en R5.07", "Contrôle 2 et TP noté"), ("Nouvelle note en SAÉ 5.01", "Soutenance")]);
        // Many modules at once (a jury): one notification.
        let many: Vec<Found> = (1..=5).map(|index| grade(&format!("901/{index}"), &format!("R5.0{index}"), "Contrôle")).collect();
        let notices = grade_notices(&many);
        assert_eq!(notices.len(), 1);
        assert_eq!((notices[0].title.as_str(), notices[0].body.as_str()), ("5 nouvelles notes", "R5.01, R5.02 et 3 autres"));
        assert!(grade_notices(&[]).is_empty());
    }

    #[test]
    fn a_mail_is_told_by_its_sender_and_subject() {
        let mail = |key: &str, from: &str, subject: &str| Found::Mail { key: key.into(), from: from.into(), subject: subject.into(), unread: true };
        let notices = mail_notices(&[mail("3", "Scolarité", "Jury"), mail("4", "", "")]);
        assert_eq!(notices.iter().map(|notice| (notice.title.as_str(), notice.body.as_str())).collect::<Vec<_>>(), vec![("Scolarité", "Jury"), ("Nouveau mail", "(Sans objet)")]);
        let notices = mail_notices(&[mail("1", "A", "a"), mail("2", "B", "b"), mail("3", "A", "c"), mail("4", "C", "d")]);
        assert_eq!(notices.len(), 1);
        assert_eq!((notices[0].title.as_str(), notices[0].body.as_str(), notices[0].target.as_str()), ("4 nouveaux mails", "A, B et C", "mail"));
    }

    // The app with a session of the campus's, and the student's login kept
    // as after their sign-in, a while ago.
    fn signed_in(campus: &Campus) -> Bridge {
        let jar = CookieJar::load(scratch().join("cookies.json"));
        jar.store([format!("{}={}; Path=/; HttpOnly", tafac_gateway::testing::COOKIE_NAME, campus.alive()).as_str()].into_iter());
        let site_dir = scratch();
        std::fs::write(site_dir.join("index.html"), "<!doctype html>").unwrap();
        let bridge = Bridge::new(campus.gateway(), Site::new(site_dir, Served::every()), jar, SignIn::new(None));
        let kept = json!({ "username": STUDENT, "password": PASSWORD, "university": "univ-rennes" }).to_string();
        block_on(bridge.signin.after_login(kept.as_bytes(), None, 200, br#"{"authenticated":true}"#));
        bridge.signin.held_a_while();
        bridge
    }

    #[test]
    fn the_check_asks_the_campus_and_tells_what_is_new() {
        let campus = campus();
        let bridge = signed_in(&campus);
        let notifications = Notifications::load(&scratch());
        let owner = owner(&bridge.signin.kept().unwrap());
        assert_eq!(owner, OWNER);
        // Nothing chosen: nothing asked.
        assert_eq!(block_on(check(&bridge, &notifications)), Checked::default());
        assert!(campus.paths().is_empty());

        notifications.choose(&owner, Chosen { grades: Some(true), mail: Some(true), ..Chosen::default() });
        // The first look: what there is is seen.
        assert_eq!(block_on(check(&bridge, &notifications)), Checked { notices: Vec::new(), on: true });
        assert!(campus.paths().iter().any(|path| path.starts_with("/scodoc")), "{:?}", campus.paths());
        // As if the campus's graded evaluation and its newest mail had come
        // since: forgotten from what was seen.
        {
            let mut saved = notifications.saved.lock().unwrap();
            saved.seen_grades.as_mut().unwrap().retain(|key| key != "901/7301");
            let newest = saved.seen_mail.as_ref().unwrap().first().cloned().unwrap();
            saved.seen_mail.as_mut().unwrap().retain(|key| key != &newest);
        }
        // The CAS ended the session meanwhile, and the webmail its own: the
        // check signs in again.
        campus.cas_forgets();
        campus.webmail_forgets();
        let checked = block_on(check(&bridge, &notifications));
        assert!(checked.on);
        let titles: Vec<&str> = checked.notices.iter().map(|notice| notice.title.as_str()).collect();
        assert!(titles.contains(&"Nouvelle note en R1.01"), "{titles:?}");
        assert!(checked.notices.iter().any(|notice| notice.target == "mail"), "{:?}", checked.notices);
        assert!(checked.notices.iter().all(|notice| !notice.body.contains("12.50") && !notice.title.contains("12.50")));
        assert_eq!(campus.posted_to("/cas/login"), 1);
        // Told once.
        assert_eq!(block_on(check(&bridge, &notifications)).notices, Vec::new());
    }

    #[test]
    fn an_account_with_a_code_cant_be_checked() {
        let campus = campus();
        let bridge = signed_in(&campus);
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Chosen { grades: Some(true), mail: Some(true), ..Chosen::default() });
        // The student signed in again, with a code: nothing kept.
        let with_code = json!({ "username": STUDENT, "password": PASSWORD, "otp": "123456" }).to_string();
        block_on(bridge.signin.after_login(with_code.as_bytes(), None, 200, br#"{"authenticated":true}"#));
        assert_eq!(block_on(check(&bridge, &notifications)), Checked::default());
        assert!(campus.paths().is_empty());
    }

    fn report_with_absences(days: Value) -> Vec<u8> {
        json!({ "authenticated": true, "grades": { "relevé": { "formsemestre_id": 901, "ressources": {}, "saes": {} }, "absences": days } }).to_string().into_bytes()
    }

    #[test]
    fn an_absence_is_told_by_its_subject_and_when() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Chosen { absences: Some(true), ..Chosen::default() });
        let first = report_with_absences(json!({ "2026-10-06": [{ "debut": 8, "fin": 10, "statut": "absent", "matiereComplet": "R5.07" }] }));
        assert_eq!(notifications.found(OWNER, Kind::Absences, &first), Some(Vec::new()));
        // The grades' choice off: the same report reads nothing for them.
        assert_eq!(notifications.found(OWNER, Kind::Grades, &first), None);
        let second = report_with_absences(json!({
            "2026-10-06": [{ "debut": 8, "fin": 10, "statut": "absent", "matiereComplet": "R5.07" }],
            "2026-12-01": [
                { "debut": "8,25", "fin": "10.25", "statut": "absent", "matiereComplet": "R5.12" },
                { "debut": 14, "fin": 14, "statut": "retard", "matiereComplet": "SAÉ 5.01" },
                { "debut": 16, "fin": 18, "statut": "present", "matiereComplet": "R5.08" },
            ],
        }));
        let found = notifications.found(OWNER, Kind::Absences, &second).unwrap();
        let notices = absence_notices(&found);
        assert_eq!(
            notices.iter().map(|notice| (notice.title.as_str(), notice.body.as_str(), notice.target.as_str())).collect::<Vec<_>>(),
            vec![("Absence enregistrée", "R5.12 · mar. 1 déc., 8h15–10h15", "assiduity"), ("Retard enregistré", "SAÉ 5.01 · mar. 1 déc., 14h00", "assiduity")]
        );
        assert_eq!(notifications.found(OWNER, Kind::Absences, &second), Some(Vec::new()));
    }

    fn works(items: Value) -> Vec<u8> {
        json!({ "authenticated": true, "deadlines": { "moodleHref": null, "items": items } }).to_string().into_bytes()
    }

    #[test]
    fn a_moodle_work_is_told_until_it_is_handed_in() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Chosen { moodle: Some(true), ..Chosen::default() });
        assert_eq!(notifications.found(OWNER, Kind::Moodle, &works(json!([]))), Some(Vec::new()));
        let later = works(json!([
            { "id": "assign-12", "title": "Rapport de stage", "courseName": "Communication interne", "dueAt": "2026-12-04T22:59:00Z", "type": "assign", "overdue": false, "submitted": false },
            { "id": "quiz-3", "title": "QCM 2", "courseName": "Droit", "dueAt": "2026-12-05T10:00:00+01:00", "type": "quiz", "overdue": false, "submitted": true },
        ]));
        let notices = work_notices(&notifications.found(OWNER, Kind::Moodle, &later).unwrap());
        assert_eq!(
            notices.iter().map(|notice| (notice.title.as_str(), notice.body.as_str(), notice.target.as_str())).collect::<Vec<_>>(),
            vec![("Devoir à rendre en Communication interne", "Rapport de stage · pour ven. 4 déc., 23h59", "moodle")]
        );
    }

    fn class(id: &str, title: &str, start: &str, end: &str, rooms: &[&str]) -> Value {
        json!({ "id": id, "title": title, "start": start, "end": end, "rooms": rooms, "teachers": [], "groups": [] })
    }

    fn timetable(classes: Vec<Value>) -> Vec<u8> {
        json!({ "data": classes, "meta": {} }).to_string().into_bytes()
    }

    fn day(text: &str) -> NaiveDate {
        NaiveDate::parse_from_str(text, "%Y-%m-%d").unwrap()
    }

    #[test]
    fn a_change_in_the_timetable_is_told_by_its_class_and_what_changed() {
        let notifications = Notifications::load(&scratch());
        let groups = vec!["4512".to_string()];
        notifications.planning_resources(OWNER, groups.clone());
        notifications.choose(OWNER, Chosen { planning: Some(true), ..Chosen::default() });
        let now = DateTime::parse_from_rfc3339("2026-12-01T07:00:00Z").unwrap().with_timezone(&Utc);
        let window = (day("2026-12-01"), day("2026-12-14"), &groups[..]);
        let first = timetable(vec![
            class("a", "R5.07 Stratégie", "2026-12-02T10:15:00+01:00", "2026-12-02T12:15:00+01:00", &["B03"]),
            class("b", "R5.12 Communication", "2026-12-03T08:00:00+01:00", "2026-12-03T10:00:00+01:00", &["B04"]),
            class("c", "Anglais", "2026-12-04T14:00:00+01:00", "2026-12-04T16:00:00+01:00", &["A12"]),
        ]);
        // The first look: seen, nothing told.
        assert_eq!(notifications.timetable_found(OWNER, window, &first, now, true), Some(Vec::new()));
        let second = timetable(vec![
            class("a", "R5.07 Stratégie", "2026-12-02T14:00:00+01:00", "2026-12-02T16:00:00+01:00", &["B03"]),
            class("b", "R5.12 Communication", "2026-12-03T08:00:00+01:00", "2026-12-03T10:00:00+01:00", &["B104"]),
            class("d", "Soutenance", "2026-12-05T09:00:00+01:00", "2026-12-05T11:00:00+01:00", &[]),
            // A day past the first look's: not « added ».
            class("e", "Projet", "2026-12-20T09:00:00+01:00", "2026-12-20T11:00:00+01:00", &[]),
        ]);
        let changes = notifications.timetable_found(OWNER, (day("2026-12-01"), day("2026-12-21"), &groups[..]), &second, now, true).unwrap();
        let notices = change_notices(&changes);
        // Four at once: one notification counts them.
        assert_eq!(notices.len(), 1);
        assert_eq!(notices[0].title, "4 changements dans le planning");
        assert_eq!(notices[0].target, "planning");
        let each = change_notices(&changes[..3]);
        assert_eq!(
            each.iter().map(|notice| (notice.title.as_str(), notice.body.as_str())).collect::<Vec<_>>(),
            vec![
                ("Cours déplacé : R5.07 Stratégie", "mer. 2 déc., 10h15 → 14h00–16h00"),
                ("Changement de salle : R5.12 Communication", "jeu. 3 déc., 8h00 · B104"),
                ("Cours ajouté : Soutenance", "sam. 5 déc., 9h00"),
            ]
        );
        assert!(matches!(&changes[3], Change::Cancelled { title, .. } if title == "Anglais"));
        // Told once.
        assert_eq!(notifications.timetable_found(OWNER, (day("2026-12-01"), day("2026-12-21"), &groups[..]), &second, now, true), Some(Vec::new()));
    }

    #[test]
    fn what_the_planning_shows_on_screen_is_seen() {
        let notifications = Notifications::load(&scratch());
        let groups = vec!["4512".to_string()];
        notifications.planning_resources(OWNER, groups.clone());
        notifications.choose(OWNER, Chosen { planning: Some(true), ..Chosen::default() });
        let now = DateTime::parse_from_rfc3339("2026-12-01T07:00:00Z").unwrap().with_timezone(&Utc);
        let window = (day("2026-12-01"), day("2026-12-14"), &groups[..]);
        let before = timetable(vec![class("a", "R5.07", "2026-12-02T10:15:00+01:00", "2026-12-02T12:15:00+01:00", &["B03"])]);
        notifications.timetable_found(OWNER, window, &before, now, true);
        let moved = timetable(vec![class("a", "R5.07", "2026-12-02T14:00:00+01:00", "2026-12-02T16:00:00+01:00", &["B03"])]);
        // The page's week, shown on screen: nothing told, then or after.
        let question = timetable_question("/__ent_auth/timetable?from=2026-11-30&to=2026-12-06&resources=4512").unwrap();
        assert_eq!(notifications.timetable_found(OWNER, (question.0, question.1, &question.2), &moved, now, false), Some(Vec::new()));
        assert_eq!(notifications.timetable_found(OWNER, window, &moved, now, true), Some(Vec::new()));
        // Another group's (a room, a teacher looked at): not the student's.
        let other = timetable_question("/__ent_auth/timetable?from=2026-11-30&to=2026-12-06&resources=77").unwrap();
        assert_eq!(notifications.timetable_found(OWNER, (other.0, other.1, &other.2), &before, now, false), None);
        // Other groups said: the look starts again.
        notifications.planning_resources(OWNER, vec!["4513".to_string()]);
        assert!(notifications.saved.lock().unwrap().seen_planning.is_none());
    }
}
