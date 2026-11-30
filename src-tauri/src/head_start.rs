// The app's start, ahead of the page (the iOS app: ios.rs, bridge.rs).
//
// « Accueil » waited on the university as the app opened: for the session
// check before it showed anything (half a second to a second on Rennes'
// portal), then for each of its cards. Instead, while the session's cookie
// is in the jar:
//
//   the last answers  the page's first session check and account, the
//                     student's photo, and its first question for each of
//                     the home page's cards that show an old answer while a
//                     new one comes (the applications, Moodle's deadlines,
//                     the grades, the mail), are answered at once with what
//                     the page was last answered (saved in the app's data
//                     folder). The cards' answers are marked old
//                     (`X-Tafac-Refreshing`, as the gateway marks its own,
//                     gateway/behind.rs): the page shows them and asks
//                     again with `?fresh=1`, and gets the answer asked
//                     ahead below. The photo is asked again all the same,
//                     for the next launch: a new one shows from then
//   the questions     the ones the page asked in its first seconds signed
//                     in, last time, asked as the app starts: the session
//                     check and the account first, then the others; the
//                     page's same question takes that answer
//
// The session check is asked before any other question goes to the
// university, as the page asks it: the others wait for it, the page's own
// too. Two questions that each open a session with the portal at once undo
// one another (the applications' and the check's).
//
// A check that finds the session over forgets the saved answers: the
// gateway says it is over to every route after it, and the page signs out
// as it does on any of them, having shown the last answers meanwhile. A
// sign-in or a sign-out forgets everything: it was another session's.
//
// The desktop app has none (its bridge's is None): what only starts one is
// the iOS app's.
#![cfg_attr(not(any(target_os = "ios", test)), allow(dead_code))]

use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use http::header::CONTENT_TYPE;
use http::{HeaderMap, HeaderValue};
use serde::{Deserialize, Serialize};
use tokio::sync::{oneshot, watch};

use crate::jar::write_private;
use crate::signin;

pub const SESSION_PATH: &str = "/__ent_auth/session";
pub const ACCOUNT_PATH: &str = "/__ent_auth/account";
// The cards' answers given old at once: the page asks again for them with
// `?fresh=1` (src/entApi.js: getApps, getMoodleDeadlines, requestGrades,
// getRecentMail).
const GIVEN_OLD: [&str; 4] = ["/__ent_auth/apps", "/__ent_auth/moodle/deadlines", "/__ent_auth/grades", "/__ent_auth/mail/recent"];
// Answered at once as they were last, not asked again by the page: the
// photo (src/profilePhoto.js) and what says whether there is one.
const GIVEN_AS_IS: [&str; 2] = ["/__ent_auth/student-pic?meta=1", "/__ent_auth/student-pic"];
// The header an old answer carries (gateway/behind.rs).
pub const REFRESHING_HEADER: &str = "x-tafac-refreshing";

const SAVED_FILE: &str = "last-session.json";
const QUESTIONS_FILE: &str = "launch-questions.json";

// How long after the page is first answered signed in its questions are
// the launch's.
const LAUNCH_QUESTIONS: Duration = Duration::from_secs(10);
// How long an answer asked ahead waits for the page's question.
const AHEAD_KEPT: Duration = Duration::from_secs(30);
// How long a question waits for the launch's session check, at most.
const CHECK_WAITED: Duration = Duration::from_secs(15);
const MOST_QUESTIONS: usize = 16;
// An answer larger than this (a file) isn't one to ask ahead.
const LARGEST_AHEAD: usize = 512 * 1024;

// An answer as saved: its status, its type and its body, as text, or in
// base64 when it is none (the photo).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Kept {
    status: u16,
    content_type: Option<String>,
    body: String,
    #[serde(default)]
    base64: bool,
}

impl Kept {
    fn of(response: &http::Response<Vec<u8>>) -> Self {
        let (body, base64) = match String::from_utf8(response.body().clone()) {
            Ok(text) => (text, false),
            Err(_) => (BASE64.encode(response.body()), true),
        };
        Self {
            status: response.status().as_u16(),
            content_type: response.headers().get(CONTENT_TYPE).and_then(|value| value.to_str().ok()).map(str::to_string),
            body,
            base64,
        }
    }

    fn bytes(&self) -> Option<Vec<u8>> {
        if self.base64 {
            BASE64.decode(&self.body).ok()
        } else {
            Some(self.body.clone().into_bytes())
        }
    }

    fn response(&self, old: bool) -> http::Response<Vec<u8>> {
        let mut builder = http::Response::builder().status(self.status);
        if let Some(value) = self.content_type.as_deref().and_then(|value| HeaderValue::from_str(value).ok()) {
            builder = builder.header(CONTENT_TYPE, value);
        }
        if old {
            builder = builder.header(REFRESHING_HEADER, "1");
        }
        builder.body(self.bytes().unwrap_or_default()).unwrap()
    }
}

// A question of the page's: its path and query (keys below), the headers
// that went with it that the gateway reads.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Question {
    pub path: String,
    pub headers: Vec<(String, String)>,
}

impl Question {
    pub fn request(&self) -> http::Request<Vec<u8>> {
        let mut builder = http::Request::builder().method("GET").uri(format!("tafac://localhost{}", self.path));
        for (name, value) in &self.headers {
            builder = builder.header(name.as_str(), value.as_str());
        }
        builder.body(Vec::new()).unwrap()
    }

    fn is_check(&self) -> bool {
        self.path == SESSION_PATH || self.path == ACCOUNT_PATH
    }
}

// An answer asked ahead, until the page's question takes it.
struct Ahead {
    asked_at: Instant,
    answer: oneshot::Receiver<http::Response<Vec<u8>>>,
}

pub struct HeadStart {
    dir: PathBuf,
    // The last answers (by key), given at once each once a launch while
    // they are asked again ahead (`ahead` holds them).
    saved: Mutex<BTreeMap<String, Kept>>,
    given: Mutex<HashSet<String>>,
    // The last launch's questions, asked by ask_ahead.
    previous: Vec<Question>,
    ahead: Mutex<HashMap<String, Ahead>>,
    // Whether the launch's session check was answered (or none is asked
    // ahead): until then, the other questions wait.
    checked: watch::Sender<bool>,
    // This launch's questions, from when the page is first answered signed
    // in.
    window_from: Mutex<Option<Instant>>,
    asked: Mutex<Vec<Question>>,
    // Each sign-in or sign-out: an answer asked before it is another
    // session's, and isn't saved.
    generation: AtomicU64,
}

impl HeadStart {
    // `signed_in`: whether the jar holds a session's cookie. Without one,
    // there is no session to answer for, and what was saved goes.
    pub fn load(dir: &Path, signed_in: bool) -> Self {
        let read = |name: &str| std::fs::read(dir.join(name)).ok();
        let saved = if signed_in {
            read(SAVED_FILE).and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default()
        } else {
            let _ = std::fs::remove_file(dir.join(SAVED_FILE));
            BTreeMap::new()
        };
        let previous = if signed_in {
            read(QUESTIONS_FILE).and_then(|bytes| serde_json::from_slice::<Vec<Question>>(&bytes).ok()).unwrap_or_default()
        } else {
            Vec::new()
        };
        let asks_check = previous.iter().any(|question| question.path == SESSION_PATH);
        Self {
            dir: dir.to_path_buf(),
            saved: Mutex::new(saved),
            given: Mutex::new(HashSet::new()),
            previous,
            ahead: Mutex::new(HashMap::new()),
            checked: watch::Sender::new(!asks_check),
            window_from: Mutex::new(None),
            asked: Mutex::new(Vec::new()),
            generation: AtomicU64::new(0),
        }
    }

    // The last launch's questions: the session check and the account, in
    // that order, and the others.
    pub fn previous_questions(&self) -> (Vec<Question>, Vec<Question>) {
        let check: Vec<Question> = [SESSION_PATH, ACCOUNT_PATH].iter().filter_map(|path| self.previous.iter().find(|question| question.path == *path).cloned()).collect();
        let others = self.previous.iter().filter(|question| !question.is_check()).cloned().collect();
        (check, others)
    }

    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::SeqCst)
    }

    // A question about to be asked ahead: the page's same question waits
    // for `answer`.
    pub fn asking(&self, question: &Question, answer: oneshot::Receiver<http::Response<Vec<u8>>>) {
        self.ahead.lock().unwrap().insert(question.path.clone(), Ahead { asked_at: Instant::now(), answer });
    }

    // The launch's session check was answered: the other questions go.
    pub fn check_answered(&self) {
        self.checked.send_replace(true);
    }

    // Waits, when the launch's session check isn't answered yet, for it
    // (CHECK_WAITED at most).
    pub async fn after_the_check(&self) {
        let mut checked = self.checked.subscribe();
        let _ = tokio::time::timeout(CHECK_WAITED, checked.wait_for(|answered| *answered)).await;
    }

    // Whether the page's question waits for the launch's session check
    // before it goes to the university.
    pub fn waits_for_the_check(path_and_query: &str) -> bool {
        let key = key(path_and_query);
        let path = key.split('?').next().unwrap_or_default();
        worth_asking_ahead(path) && path != SESSION_PATH && path != ACCOUNT_PATH
    }

    // The page's question, answered here when it can be: at once with the
    // last answer while it is asked again ahead, or with the answer asked
    // ahead (`?fresh=1`: the one of the question answered old). None: it
    // goes to the gateway.
    pub async fn answer(&self, path_and_query: &str) -> Option<http::Response<Vec<u8>>> {
        let key = key(path_and_query);
        let unrefreshed = without_fresh(&key);
        if unrefreshed == key {
            if let Some(response) = self.at_once(&key) {
                return Some(response);
            }
        }
        let asked_for = if unrefreshed != key && self.given.lock().unwrap().contains(&unrefreshed) { unrefreshed } else { key };
        let ahead = self.ahead.lock().unwrap().remove(&asked_for)?;
        if ahead.asked_at.elapsed() > AHEAD_KEPT {
            return None;
        }
        ahead.answer.await.ok()
    }

    fn at_once(&self, key: &str) -> Option<http::Response<Vec<u8>>> {
        let old = GIVEN_OLD.contains(&key);
        if !old && key != SESSION_PATH && key != ACCOUNT_PATH && !GIVEN_AS_IS.contains(&key) {
            return None;
        }
        // Only while it is asked again ahead.
        if !self.ahead.lock().unwrap().contains_key(key) {
            return None;
        }
        let kept = self.saved.lock().unwrap().get(key).cloned().filter(|kept| kept.bytes().is_some())?;
        if !self.given.lock().unwrap().insert(key.to_string()) {
            return None;
        }
        if key == SESSION_PATH {
            // Signed in, as far as the page knows: its questions from now
            // on are the launch's.
            self.window_from.lock().unwrap().get_or_insert_with(Instant::now);
        }
        Some(kept.response(old))
    }

    // An answer the gateway gave, to the page or asked ahead before
    // `generation` changed: the session check, the account and the cards'
    // saved while signed in; all forgotten when the session is over.
    pub fn answered(&self, path_and_query: &str, generation: u64, response: &http::Response<Vec<u8>>) {
        if generation != self.generation() {
            return;
        }
        let key = without_fresh(&key(path_and_query));
        let path = key.as_str();
        let check = path == SESSION_PATH || path == ACCOUNT_PATH;
        if !check && !GIVEN_OLD.contains(&path) && !GIVEN_AS_IS.contains(&path) {
            return;
        }
        let status = response.status().as_u16();
        let session_header = response.headers().get(signin::SESSION_HEADER).and_then(|value| value.to_str().ok());
        if signin::says_signed_out(path, status, session_header, response.body()) {
            self.forget_answers();
            return;
        }
        // The gateway's own old answer isn't one to save as the last.
        if status != 200 || response.headers().contains_key(REFRESHING_HEADER) {
            return;
        }
        let authenticated = serde_json::from_slice::<serde_json::Value>(response.body()).ok().and_then(|answer| answer.get("authenticated")?.as_bool());
        if (check && authenticated != Some(true)) || authenticated == Some(false) {
            return;
        }
        let kept = Kept::of(response);
        if path == SESSION_PATH {
            self.window_from.lock().unwrap().get_or_insert_with(Instant::now);
        }
        let mut saved = self.saved.lock().unwrap();
        saved.insert(key.clone(), kept);
        if let Ok(bytes) = serde_json::to_vec(&*saved) {
            if let Err(error) = write_private(&self.dir.join(SAVED_FILE), &bytes) {
                eprintln!("[tafac] last answers not saved: {error}");
            }
        }
    }

    // A question the page asked and its answer: one of this launch's, in
    // its first seconds signed in, when it is one to ask ahead.
    pub fn page_asked(&self, path_and_query: &str, headers: &HeaderMap, response: &http::Response<Vec<u8>>) {
        let in_window = self.window_from.lock().unwrap().is_some_and(|from| from.elapsed() < LAUNCH_QUESTIONS);
        let key = without_fresh(&key(path_and_query));
        if !in_window || !worth_asking_ahead(&key) || about_given_days(&key) || response.status() != http::StatusCode::OK || response.body().len() > LARGEST_AHEAD {
            return;
        }
        let mut asked = self.asked.lock().unwrap();
        if asked.len() >= MOST_QUESTIONS || asked.iter().any(|question| question.path == key) {
            return;
        }
        asked.push(Question { path: key, headers: sent_headers(headers) });
        // Saved once the launch asked a card's question: a launch that got
        // none (no network) leaves the last one's.
        if asked.iter().any(|question| !question.is_check()) {
            if let Ok(bytes) = serde_json::to_vec(&*asked) {
                if let Err(error) = write_private(&self.dir.join(QUESTIONS_FILE), &bytes) {
                    eprintln!("[tafac] launch questions not saved: {error}");
                }
            }
        }
    }

    // A sign-in, or a sign-out: nothing from before stands.
    pub fn forget(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        self.ahead.lock().unwrap().clear();
        self.check_answered();
        *self.window_from.lock().unwrap() = None;
        self.asked.lock().unwrap().clear();
        self.forget_answers();
    }

    fn forget_answers(&self) {
        self.saved.lock().unwrap().clear();
        let _ = std::fs::remove_file(self.dir.join(SAVED_FILE));
    }

    #[cfg(test)]
    pub fn saved(&self) -> Vec<String> {
        let saved: Option<BTreeMap<String, Kept>> = std::fs::read(self.dir.join(SAVED_FILE)).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok());
        saved.map(|saved| saved.into_keys().collect()).unwrap_or_default()
    }
}

// A question's path and query as the page's same question is known by:
// without `ts`, the time the page adds so that no cache answers (the
// photo's).
pub fn key(path_and_query: &str) -> String {
    leaving_out(path_and_query, |name, _| name == "ts")
}

// The question an old answer was given to, for its `?fresh=1`.
fn without_fresh(key: &str) -> String {
    leaving_out(key, |name, value| name == "fresh" && value == "1")
}

fn leaving_out(path_and_query: &str, left_out: impl Fn(&str, &str) -> bool) -> String {
    let (path, query) = path_and_query.split_once('?').unwrap_or((path_and_query, ""));
    let kept: Vec<&str> = query
        .split('&')
        .filter(|pair| {
            let (name, value) = pair.split_once('=').unwrap_or((pair, ""));
            !pair.is_empty() && !left_out(name, value)
        })
        .collect();
    if kept.is_empty() {
        path.to_string()
    } else {
        format!("{path}?{}", kept.join("&"))
    }
}

// The page's API, but what signs in or out, the launch relay (a ticket of
// the CAS each time) and the list of universities (answered in the app).
fn worth_asking_ahead(key: &str) -> bool {
    let path = key.split('?').next().unwrap_or_default();
    path.starts_with("/__ent_auth/")
        && path != signin::LOGIN_PATH
        && path != signin::LOGOUT_PATH
        && path != "/__ent_auth/universities"
        && !path.starts_with("/__ent_auth/launch")
}

// A question about given days (the timetable's `from` and `to`): about the
// day it was asked, not the next launch's.
fn about_given_days(key: &str) -> bool {
    let query = key.split_once('?').map(|(_, query)| query).unwrap_or_default();
    query.split('&').filter_map(|pair| pair.split_once('=')).any(|(_, value)| {
        let bytes = value.as_bytes();
        bytes.len() == 10 && bytes[4] == b'-' && bytes[7] == b'-' && value.chars().filter(char::is_ascii_digit).count() == 8
    })
}

// The headers the gateway reads of a question: its `Accept`, and Tafac's
// own (the university the page is for).
fn sent_headers(headers: &HeaderMap) -> Vec<(String, String)> {
    headers
        .iter()
        .filter(|(name, _)| *name == http::header::ACCEPT || name.as_str().starts_with("x-"))
        .filter_map(|(name, value)| Some((name.as_str().to_string(), value.to_str().ok()?.to_string())))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_photos_time_is_left_out_of_a_question() {
        assert_eq!(key("/__ent_auth/student-pic?meta=1&ts=1795680000000"), "/__ent_auth/student-pic?meta=1");
        assert_eq!(key("/__ent_auth/student-pic?ts=1795680000000"), "/__ent_auth/student-pic");
        assert_eq!(key("/__ent_auth/mail/recent?offset=20"), "/__ent_auth/mail/recent?offset=20");
        assert_eq!(key("/__ent_auth/session"), "/__ent_auth/session");
    }

    #[test]
    fn a_fresh_question_is_the_one_answered_old() {
        assert_eq!(without_fresh("/__ent_auth/grades?fresh=1"), "/__ent_auth/grades");
        assert_eq!(without_fresh("/__ent_auth/mail/recent?folder=Sent&fresh=1"), "/__ent_auth/mail/recent?folder=Sent");
        assert_eq!(without_fresh("/__ent_auth/grades?fresh=0"), "/__ent_auth/grades?fresh=0");
    }

    #[test]
    fn what_signs_in_or_launches_is_never_asked_ahead() {
        for path in ["/__ent_auth/login", "/__ent_auth/logout", "/__ent_auth/launch?target=moodle", "/__ent_auth/universities", "/assets/index.js", "/__ent_proxy/f/welcome"] {
            assert!(!worth_asking_ahead(path), "{path}");
        }
        for path in ["/__ent_auth/session", "/__ent_auth/grades", "/__ent_auth/moodle/deadlines", "/__ent_auth/student-pic?meta=1"] {
            assert!(worth_asking_ahead(path), "{path}");
        }
    }

    #[test]
    fn an_image_is_saved_whole() {
        let jpeg = vec![0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, b'J', b'F', b'I', b'F', 0x00, 0xff, 0xd9];
        let response = http::Response::builder().status(200).header(CONTENT_TYPE, "image/jpeg").body(jpeg.clone()).unwrap();
        let kept = Kept::of(&response);
        assert!(kept.base64);
        let again: Kept = serde_json::from_slice(&serde_json::to_vec(&kept).unwrap()).unwrap();
        let given = again.response(false);
        assert_eq!((given.body(), given.headers()[CONTENT_TYPE].as_bytes()), (&jpeg, &b"image/jpeg"[..]));
        // Text stays text, and a file saved before base64 reads as text.
        assert!(!Kept::of(&http::Response::new(b"{}".to_vec())).base64);
        let before: Kept = serde_json::from_str(r#"{"status":200,"content_type":null,"body":"{}"}"#).unwrap();
        assert_eq!(before.response(false).body(), b"{}");
    }

    #[test]
    fn a_question_about_given_days_is_the_days_own() {
        assert!(about_given_days("/__ent_auth/timetable?from=2026-11-29&to=2026-12-19&resources=12777"));
        assert!(!about_given_days("/__ent_auth/grades/semester/517"));
        assert!(!about_given_days("/__ent_auth/mail/recent?offset=20"));
    }
}
