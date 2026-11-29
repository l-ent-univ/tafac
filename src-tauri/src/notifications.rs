// What the iOS app's notifications tell, and what was seen already
// (ios_notifications.rs is the system's side: the wake-ups, the permission,
// the page's route).
//
// The student picks what is told in Réglages › Notifications: « Nouvelles
// notes », « Nouveaux mails ». The choices and what was seen are kept in the
// app's data folder (notifications.json), for one student: the kept login's
// (university and login). Another student signed in finds them off; the
// student's own sign-out forgets them.
//
// What is new is what wasn't seen:
//
//   a grade   an evaluation of the current semester with a grade given
//             (ScoDoc's report as the page reads it, translate/grades/
//             report.rs: anything but "~", not given yet, and "")
//   a mail    an unread message of the inbox's newest (/mail/recent) not
//             listed before
//
// Seen: what the background check found, and what the page was answered
// while the app was on screen (« Accueil »'s cards, « Mes notes », the
// Messagerie). Not what it was answered while the system had woken the app
// in the background: the page starts then too, and asks for the same.
//
// A choice switched on starts from what there is: the first look notes it
// all as seen, and tells nothing. So a grade given while the choice was off
// isn't told once it is on.
//
// What is said, short and in French: « Nouvelle note en R5.07 », the
// evaluation's name under it; never the grade itself, which would show on
// the lock screen. A mail: who sent it, its subject. More than three at a
// time: one notification that counts them.
#![cfg_attr(not(target_os = "ios"), allow(dead_code))]

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::bridge::{self, Bridge};
use crate::jar::write_private;
use crate::signin::KeptLogin;

pub const GRADES_PATH: &str = "/__ent_auth/grades";
pub const MAIL_PATH: &str = "/__ent_auth/mail/recent";
const FILE: &str = "notifications.json";
// What is kept of what was seen, at most (the oldest go first).
const MOST_SEEN: usize = 2000;
// Past this, one notification for all.
const MOST_NOTICES: usize = 3;

// A notification to post (plugins/notifications): `id` posted again
// replaces it; `target`, the tab a press opens.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Notice {
    pub id: String,
    pub title: String,
    pub body: String,
    pub target: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
pub struct Choices {
    pub grades: bool,
    pub mail: bool,
}

impl Choices {
    pub fn any(&self) -> bool {
        self.grades || self.mail
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Grades,
    Mail,
}

impl Kind {
    // What a question of the page's (its path and query) is about, when it
    // is one the notifications read: the current semester's grades, the
    // inbox's newest mails (not another folder, a search or an older page).
    // `fresh` (past the cache) and `ts` change nothing.
    pub fn of_question(path_and_query: &str) -> Option<Kind> {
        let (path, query) = path_and_query.split_once('?').unwrap_or((path_and_query, ""));
        let other = query.split('&').filter(|pair| !pair.is_empty()).any(|pair| {
            let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
            !matches!((name, value), ("fresh", _) | ("ts", _) | ("offset", "0"))
        });
        match path {
            _ if other => None,
            GRADES_PATH => Some(Kind::Grades),
            MAIL_PATH => Some(Kind::Mail),
            _ => None,
        }
    }
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
    owner: String,
    #[serde(default)]
    grades: bool,
    #[serde(default)]
    mail: bool,
    // None: not looked at since the choice was switched on.
    #[serde(default)]
    seen_grades: Option<Vec<String>>,
    #[serde(default)]
    seen_mail: Option<Vec<String>>,
}

impl Saved {
    fn seen(&mut self, kind: Kind) -> &mut Option<Vec<String>> {
        match kind {
            Kind::Grades => &mut self.seen_grades,
            Kind::Mail => &mut self.seen_mail,
        }
    }

    fn on(&self, kind: Kind) -> bool {
        match kind {
            Kind::Grades => self.grades,
            Kind::Mail => self.mail,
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
            Some(owner) if saved.owner == owner => Choices { grades: saved.grades, mail: saved.mail },
            _ => Choices::default(),
        }
    }

    // A choice changed: switched on, it starts from what there is.
    pub fn choose(&self, owner: &str, grades: Option<bool>, mail: Option<bool>) -> Choices {
        let mut saved = self.saved.lock().unwrap();
        if saved.owner != owner {
            *saved = Saved { owner: owner.to_string(), ..Saved::default() };
        }
        for (kind, choice) in [(Kind::Grades, grades), (Kind::Mail, mail)] {
            let Some(on) = choice else { continue };
            if on != saved.on(kind) {
                *saved.seen(kind) = None;
            }
            match kind {
                Kind::Grades => saved.grades = on,
                Kind::Mail => saved.mail = on,
            }
        }
        self.save(&saved);
        Choices { grades: saved.grades, mail: saved.mail }
    }

    // The student signed out: nothing of theirs stays.
    pub fn forget(&self) {
        *self.saved.lock().unwrap() = Saved::default();
        let _ = std::fs::remove_file(&self.file);
    }

    // An answer of the university's (`body`, the route's JSON) for `owner`:
    // what in it wasn't seen, now seen. None when the choice is off, or the
    // answer isn't one to read (an error, nobody signed in).
    pub fn found(&self, owner: &str, kind: Kind, body: &[u8]) -> Option<Vec<Found>> {
        let mut saved = self.saved.lock().unwrap();
        if saved.owner != owner || !saved.on(kind) {
            return None;
        }
        let there = match kind {
            Kind::Grades => grades_in(body)?,
            Kind::Mail => mails_in(body)?,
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

    fn save(&self, saved: &Saved) {
        if let Ok(bytes) = serde_json::to_vec(saved) {
            if let Err(error) = write_private(&self.file, &bytes) {
                eprintln!("[tafac] notifications: not saved: {error}");
            }
        }
    }
}

// A grade or a mail in an answer.
#[derive(Clone, Debug, PartialEq)]
pub enum Found {
    // `module`: its code (« R5.07 »); `name`: the evaluation's.
    Grade { key: String, module: String, name: String },
    Mail { key: String, from: String, subject: String, unread: bool },
}

impl Found {
    fn key(&self) -> &str {
        match self {
            Found::Grade { key, .. } | Found::Mail { key, .. } => key,
        }
    }

    // Worth telling once new: a mail already read elsewhere isn't.
    fn is_new(&self) -> bool {
        !matches!(self, Found::Mail { unread: false, .. })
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

// The new mails: one notification each (who sent it, its subject), or one
// for all past MOST_NOTICES.
pub fn mail_notices(found: &[Found]) -> Vec<Notice> {
    let mails: Vec<(&String, &String, &String)> = found
        .iter()
        .filter_map(|item| match item {
            Found::Mail { key, from, subject, .. } => Some((key, from, subject)),
            Found::Grade { .. } => None,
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

// What a check found. `on`: whether there is still something to check
// (otherwise the next wake-up isn't asked for).
#[derive(Debug, Default, PartialEq)]
pub struct Checked {
    pub notices: Vec<Notice>,
    pub on: bool,
}

// The check: what is chosen asked of the university as the page asks it
// (signed in again with the kept login when the session is gone), and
// what is new in it. Nothing kept (an account that signs in with a code,
// nobody signed in): nothing can be checked.
pub async fn check(bridge: &Bridge, notifications: &Notifications) -> Checked {
    let Some(login) = bridge.signin.kept() else { return Checked::default() };
    let owner = owner(&login);
    let choices = notifications.choices(Some(&owner));
    if !choices.any() {
        return Checked::default();
    }
    // `fresh`: past the gateway's short cache, as the page's refresh.
    let ask = |on: bool, path: &'static str| async move {
        if on {
            Some(bridge::ask_for_the_app(bridge, &format!("{path}?fresh=1")).await)
        } else {
            None
        }
    };
    let (grades, mail) = tokio::join!(ask(choices.grades, GRADES_PATH), ask(choices.mail, MAIL_PATH));
    let mut notices = Vec::new();
    for (kind, response) in [(Kind::Grades, grades), (Kind::Mail, mail)] {
        let Some(response) = response.filter(|response| response.status() == http::StatusCode::OK) else { continue };
        let Some(found) = notifications.found(&owner, kind, response.body()) else { continue };
        notices.extend(match kind {
            Kind::Grades => grade_notices(&found),
            Kind::Mail => mail_notices(&found),
        });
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
        assert_eq!(Kind::of_question("/__ent_auth/grades"), Some(Kind::Grades));
        assert_eq!(Kind::of_question("/__ent_auth/grades?fresh=1"), Some(Kind::Grades));
        assert_eq!(Kind::of_question("/__ent_auth/mail/recent?fresh=1"), Some(Kind::Mail));
        for other in ["/__ent_auth/grades/semester/890", "/__ent_auth/mail/recent?folder=5", "/__ent_auth/mail/recent?q=jury", "/__ent_auth/mail/recent?offset=20", "/__ent_auth/session"] {
            assert_eq!(Kind::of_question(other), None, "{other}");
        }
    }

    #[test]
    fn a_choice_switched_on_starts_from_what_there_is() {
        let notifications = Notifications::load(&scratch());
        let first = grades(vec![("R5.07", evaluation(1, "Contrôle 1", "12.50")), ("R5.07", evaluation(2, "Contrôle 2", "~"))]);
        // Off: nothing read.
        assert_eq!(notifications.found(OWNER, Kind::Grades, &first), None);
        notifications.choose(OWNER, Some(true), None);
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
        assert_eq!(notifications.choose(OWNER, Some(true), Some(true)), Choices { grades: true, mail: true });
        // Kept for the next launch, for that student only.
        assert_eq!(Notifications::load(&dir).choices(Some(OWNER)), Choices { grades: true, mail: true });
        assert_eq!(notifications.choices(Some("univ-rennes/someone-else")), Choices::default());
        assert_eq!(notifications.choices(None), Choices::default());
        assert_eq!(notifications.found("univ-rennes/someone-else", Kind::Mail, &mail(vec![])), None);
        // Another student's choice replaces it all.
        notifications.choose("univ-rennes/someone-else", None, Some(true));
        assert_eq!(notifications.choices(Some(OWNER)), Choices::default());
        notifications.forget();
        assert_eq!(Notifications::load(&dir).choices(Some("univ-rennes/someone-else")), Choices::default());
        assert!(!dir.join(FILE).exists());
    }

    #[test]
    fn a_choice_switched_off_and_on_again_tells_nothing_of_the_meantime() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, None, Some(true));
        notifications.found(OWNER, Kind::Mail, &mail(vec![("1", "A", "a", true)]));
        notifications.choose(OWNER, None, Some(false));
        notifications.choose(OWNER, None, Some(true));
        assert_eq!(notifications.found(OWNER, Kind::Mail, &mail(vec![("2", "B", "b", true), ("1", "A", "a", true)])), Some(Vec::new()));
    }

    #[test]
    fn a_mail_read_elsewhere_isnt_told() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, None, Some(true));
        notifications.found(OWNER, Kind::Mail, &mail(vec![("1", "A", "a", true)]));
        let found = notifications.found(OWNER, Kind::Mail, &mail(vec![("3", "Scolarité", "Jury", true), ("2", "B", "b", false), ("1", "A", "a", true)])).unwrap();
        assert_eq!(found, vec![Found::Mail { key: "3".into(), from: "Scolarité".into(), subject: "Jury".into(), unread: true }]);
    }

    #[test]
    fn an_answer_that_isnt_one_changes_nothing() {
        let notifications = Notifications::load(&scratch());
        notifications.choose(OWNER, Some(true), Some(true));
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
    // as after their sign-in.
    fn signed_in(campus: &Campus) -> Bridge {
        let jar = CookieJar::load(scratch().join("cookies.json"));
        jar.store([format!("{}={}; Path=/; HttpOnly", tafac_gateway::testing::COOKIE_NAME, campus.alive()).as_str()].into_iter());
        let site_dir = scratch();
        std::fs::write(site_dir.join("index.html"), "<!doctype html>").unwrap();
        let bridge = Bridge::new(campus.gateway(), Site::new(site_dir, Served::every()), jar, SignIn::new(None));
        let kept = json!({ "username": STUDENT, "password": PASSWORD, "university": "univ-rennes" }).to_string();
        block_on(bridge.signin.after_login(kept.as_bytes(), None, 200, br#"{"authenticated":true}"#));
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

        notifications.choose(&owner, Some(true), Some(true));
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
        notifications.choose(OWNER, Some(true), Some(true));
        // The student signed in again, with a code: nothing kept.
        let with_code = json!({ "username": STUDENT, "password": PASSWORD, "otp": "123456" }).to_string();
        block_on(bridge.signin.after_login(with_code.as_bytes(), None, 200, br#"{"authenticated":true}"#));
        assert_eq!(block_on(check(&bridge, &notifications)), Checked::default());
        assert!(campus.paths().is_empty());
    }
}
