// The student's sign-in, kept so that the app stays signed in.
//
// The university's session dies on its own (the Rennes CAS ends it 30 to 47
// minutes after the login, whatever the student does), and no university
// gives the app a longer one. So in the app, being signed in isn't having a
// session: it is holding a login the university hasn't refused. The app
// keeps the login, password and university of the last sign-in made in its
// window, and the session is made again from them whenever it is gone
// (bridge.rs). The page sees the login form again for two reasons only:
// the student signed out, or the university no longer takes the login.
//
//   kept       after a login the page sent went through (POST
//              /__ent_auth/login, 200): not one that needed a one-time code
//              (it can't be signed in again without the student). The demo
//              account's login never comes here: the page signs in to the
//              demo by itself (src/demoSession.js), after a sign-out of its
//              own, which forgets what is kept
//   forgotten  on the student's own sign-out (POST /__ent_auth/logout without
//              `X-Tafac-Logout: expired`), when the university refuses it
//              (`code: 'login_refused'`: a password changed, an account
//              locked) or asks for a code, and when another login replaces
//              it. Never because it couldn't be read or tried
//   later      when the sign-in couldn't be made: no network, the CAS or the
//              portal down or slow, too many attempts, the credential store
//              not readable yet. The page isn't told the session is over:
//              its session check is answered with the last one, its other
//              questions « not now » (bridge.rs), and the sign-in is tried
//              again by itself (RETRY_AFTER; at once when the app comes to
//              the front, `nudge`). Once it goes through, the page is told
//              to ask again (`telling_the_page`)
//
// A session that doesn't hold (signed in, and gone again within SETTLE) is
// no reason to sign in at each of the page's questions: it counts as a
// sign-in that couldn't be made, and waits like one.
//
// Where: a packaged app keeps it in the system's credential store (the
// Keychain on macOS and iOS), one entry beside the session secret's
// (secret.rs). On iOS the entry is readable while the phone is locked, once
// it has been unlocked since it started (keychain.rs): the app is also
// started in the background, the phone in a pocket (ios_notifications.rs).
// A store that can't be read now (`Holds::Unknown`) is asked again the next
// time: nothing read isn't nothing kept. A debug build keeps the login in
// memory only, for the run: an unsigned build would have macOS ask for the
// keychain at each rebuild, and the password goes in no file.
//
// The password is sent nowhere but the gateway's login route, in the app
// (and from there to the university's CAS), and never logged.

use std::future::Future;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};

pub const LOGIN_PATH: &str = "/__ent_auth/login";
pub const LOGOUT_PATH: &str = "/__ent_auth/logout";
pub const SESSION_PATH: &str = "/__ent_auth/session";
pub const UNIVERSITIES_PATH: &str = "/__ent_auth/universities";
pub const UNIVERSITY_HEADER: &str = "x-tafac-university";
pub const SESSION_HEADER: &str = "x-tafac-session";
// The page's sign-out when the session expired (src/entApi.js logoutFromEnt).
pub const LOGOUT_REASON_HEADER: &str = "x-tafac-logout";

// After a sign-in that couldn't be made, how long before the next one, by
// how many failed in a row: tried by itself (bridge.rs: keep_signed_in),
// whatever the page asks meanwhile.
const RETRY_AFTER: [Duration; 7] = [
    Duration::from_secs(5),
    Duration::from_secs(15),
    Duration::from_secs(30),
    Duration::from_secs(60),
    Duration::from_secs(2 * 60),
    Duration::from_secs(5 * 60),
    Duration::from_secs(15 * 60),
];
// A question of the page's doesn't wait longer than this for the next try
// (the student asking again, a pull to refresh), unless the last session
// didn't hold: a burst of questions still makes one sign-in.
const REQUEST_WAIT: Duration = Duration::from_secs(30);
// A session gone again this soon after its sign-in didn't hold.
const SETTLE: Duration = Duration::from_secs(60);

#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct KeptLogin {
    pub username: String,
    pub password: String,
    // The university's id, as the page chose it (multi-university server).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub university: Option<String>,
}

// Never the password, even in a debug print.
impl std::fmt::Debug for KeptLogin {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.debug_struct("KeptLogin").field("university", &self.university).finish_non_exhaustive()
    }
}

// ---------------------------------------------------------------------------
// The decisions, without effects (tested below)
// ---------------------------------------------------------------------------

// What a login the page sent means for the kept one.
#[derive(Debug, PartialEq)]
pub enum Capture {
    Keep(KeptLogin),
    Forget,
    // It didn't go through: what is kept stays.
    Leave,
}

#[derive(Deserialize)]
struct LoginBody {
    #[serde(default)]
    username: String,
    #[serde(default)]
    password: String,
    #[serde(default)]
    otp: Option<String>,
    #[serde(default)]
    university: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct LoginAnswer {
    authenticated: bool,
    code: Option<String>,
    university: Option<String>,
}

// A login the page sent that the university accepted, as the student typed
// it or AutoFill filled it in: what the iOS app offers the system to save
// for tafac.fr (ios.rs, plugins/passwords). The code step's too, unlike
// what is kept: the password was right all the same. Handed over, never
// kept here.
#[derive(Clone, PartialEq)]
pub struct AcceptedLogin {
    pub username: String,
    pub password: String,
    pub university: Option<String>,
}

impl std::fmt::Debug for AcceptedLogin {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.debug_struct("AcceptedLogin").field("university", &self.university).finish_non_exhaustive()
    }
}

pub fn accepted(request_body: &[u8], university_header: Option<&str>, status: u16, response_body: &[u8]) -> Option<AcceptedLogin> {
    let answer: LoginAnswer = serde_json::from_slice(response_body).unwrap_or_default();
    if status != 200 || !answer.authenticated {
        return None;
    }
    let body = serde_json::from_slice::<LoginBody>(request_body).ok()?;
    let username = body.username.trim();
    if username.is_empty() || body.password.is_empty() {
        return None;
    }
    let university = [body.university, university_header.map(str::to_string), answer.university]
        .into_iter()
        .flatten()
        .map(|id| id.trim().to_string())
        .find(|id| !id.is_empty());
    Some(AcceptedLogin { username: username.to_string(), password: body.password, university })
}

// Whether a login the page sent carried a one-time code.
pub fn sent_a_code(request_body: &[u8]) -> bool {
    serde_json::from_slice::<LoginBody>(request_body).is_ok_and(|body| body.otp.as_deref().is_some_and(|otp| !otp.trim().is_empty()))
}

pub fn capture(request_body: &[u8], university_header: Option<&str>, status: u16, response_body: &[u8]) -> Capture {
    let answer: LoginAnswer = serde_json::from_slice(response_body).unwrap_or_default();
    if status != 200 || !answer.authenticated {
        return Capture::Leave;
    }
    let Ok(body) = serde_json::from_slice::<LoginBody>(request_body) else { return Capture::Forget };
    let needed_code = body.otp.as_deref().is_some_and(|otp| !otp.trim().is_empty());
    if needed_code || body.username.trim().is_empty() || body.password.is_empty() {
        return Capture::Forget;
    }
    let university = body
        .university
        .or_else(|| university_header.map(str::to_string))
        .map(|id| id.trim().to_string())
        .filter(|id| !id.is_empty());
    Capture::Keep(KeptLogin { username: body.username.trim().to_string(), password: body.password, university })
}

// What the server answered a sign-in made with the kept login.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Outcome {
    SignedIn,
    // The university refused the login: it is forgotten.
    Refused,
    // The account asks for a one-time code: only the student can sign in.
    SecondFactor,
    // Not tried through: no network, the CAS down, too many attempts. Kept
    // for later.
    NotNow,
}

pub fn outcome(status: u16, response_body: &[u8]) -> Outcome {
    let answer: LoginAnswer = serde_json::from_slice(response_body).unwrap_or_default();
    match (status, answer.code.as_deref()) {
        (200, _) if answer.authenticated => Outcome::SignedIn,
        (401, Some("login_refused")) => Outcome::Refused,
        (401, Some(code)) if code.starts_with("mfa_") => Outcome::SecondFactor,
        _ => Outcome::NotNow,
    }
}

// Whether an answer says the student isn't signed in (any more): the
// server's expiry header on any answer, or, for the page's first questions
// at launch, a signed-out session (`/session`: authenticated false;
// `/universities`: no session's university).
pub fn says_signed_out(path: &str, status: u16, session_header: Option<&str>, response_body: &[u8]) -> bool {
    if path == LOGIN_PATH || path == LOGOUT_PATH {
        return false;
    }
    if session_header == Some("expired") {
        return true;
    }
    if status != 200 {
        return false;
    }
    let Ok(answer) = serde_json::from_slice::<serde_json::Value>(response_body) else { return false };
    match path {
        SESSION_PATH => answer.get("authenticated").and_then(|value| value.as_bool()) == Some(false),
        UNIVERSITIES_PATH => answer.get("universities").is_some() && answer.get("session").is_some_and(|value| value.is_null()),
        _ => false,
    }
}

// The student's own sign-out forgets the login; the page's, after an expiry
// the app couldn't get past, doesn't.
pub fn logout_forgets(reason_header: Option<&str>) -> bool {
    reason_header != Some("expired")
}

// What the app holds to sign in again with.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Holds {
    Login,
    Nothing,
    // The credential store couldn't be read now (iOS: the phone locked
    // since it started; a keychain that refuses): asked again later.
    Unknown,
}

#[derive(Debug, PartialEq)]
pub enum Step {
    // Another request's sign-in went through since this one left: ask again.
    Retry,
    // Nothing to sign in with: the answer goes to the page as it is.
    GiveUp,
    // A login is held, and signing in isn't possible now.
    Later,
    SignIn,
}

// For a request that left after `sent_round` sign-ins and came back signed
// out. `last_ok`: whether the last sign-in went through; `too_soon`: one
// couldn't be made, or didn't hold, a moment ago.
pub fn next_step(sent_round: u64, round: u64, last_ok: bool, too_soon: bool, holds: Holds) -> Step {
    if holds == Holds::Nothing {
        return Step::GiveUp;
    }
    if round != sent_round {
        return if last_ok { Step::Retry } else { Step::Later };
    }
    if holds == Holds::Unknown || too_soon {
        return Step::Later;
    }
    Step::SignIn
}

// How long after a sign-in that couldn't be made the next one waits.
// `failures`: how many in a row; `unheld`: the last one was a session that
// didn't hold; `for_the_page`: the wait of a question of the page's.
pub fn retry_wait(schedule: &[Duration], failures: u32, unheld: bool, for_the_page: bool) -> Duration {
    let step = (failures.max(1) as usize - 1).min(schedule.len().saturating_sub(1));
    let scheduled = schedule.get(step).copied().unwrap_or_default();
    if for_the_page && !unheld {
        scheduled.min(REQUEST_WAIT)
    } else {
        scheduled
    }
}

// What a request that came back signed out does next (SignIn::again).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Again {
    // Signed in (now, or by another request since): the request is asked
    // again.
    Retry,
    // Still signed in as far as the app goes, the session to be made
    // later: the page isn't told it is over.
    Later,
    // Nobody to sign in: the answer goes to the page as it is.
    GiveUp,
}

// ---------------------------------------------------------------------------
// Where the login is kept
// ---------------------------------------------------------------------------

// The system's credential store, as far as the login needs it.
pub trait LoginStore: Send + Sync {
    // Ok(None): the store works and holds nothing.
    fn read(&self) -> Result<Option<String>, String>;
    fn write(&self, value: &str) -> Result<(), String>;
    fn delete(&self) -> Result<(), String>;
}

#[derive(Default)]
struct Turn {
    // Whether the last sign-in went through, and when.
    last_ok: bool,
    signed_in_at: Option<Instant>,
    // The sign-ins that couldn't be made (or whose session didn't hold) in
    // a row, when the last one was, and whether it was a session that
    // didn't hold.
    failures: u32,
    failed_at: Option<Instant>,
    unheld: bool,
    // A sign-in is owed: the page was answered « later », or signed out on
    // an expiry while a login is held. Made by itself (owed, catch_up), and
    // the page told once it is.
    owed: bool,
}

impl Turn {
    // A sign-in that couldn't be made, or a session that didn't hold.
    fn failed(&mut self, unheld: bool) {
        self.last_ok = false;
        self.failures += 1;
        self.failed_at = Some(Instant::now());
        self.unheld = unheld;
        self.owed = true;
    }

    // A session gone: one that held long enough clears the failures before
    // it; one that didn't is a failure more. Whether it held.
    fn session_gone(&mut self) -> bool {
        let held = !self.signed_in_at.is_some_and(|at| at.elapsed() < SETTLE);
        if held {
            self.failures = 0;
            self.failed_at = None;
            self.unheld = false;
        } else if self.last_ok {
            self.failed(true);
        }
        held
    }
}

pub struct SignIn {
    store: Option<Box<dyn LoginStore>>,
    // The kept login; None until read from the store (a store that can't
    // be read leaves it None: read again the next time).
    kept: Mutex<Option<Option<KeptLogin>>>,
    // One sign-in at a time: the requests that came back signed out wait
    // for it, then are asked again.
    turn: tokio::sync::Mutex<Turn>,
    // Sign-ins done (tried, or a login of the page's that went through).
    round: AtomicU64,
    // What wakes the sign-in owed (owed): one became owed, or its wait
    // changed.
    wake: tokio::sync::Notify,
    // The app came to the front: a sign-in that waits is tried now.
    nudged: AtomicBool,
    // The waits between two tries (RETRY_AFTER; the tests' own).
    schedule: Vec<Duration>,
    // Tells the page that what it was answered « later » can be asked
    // again, or that it is signed out after all.
    tell_the_page: Option<Box<dyn Fn() + Send + Sync>>,
    // Whether the session was made with a one-time code, so that nothing
    // is kept to sign in again (the iOS app's background check can't:
    // ios_notifications.rs). Known at the next launch too by a file of its
    // own (`with_code_mark`), the password being in no file.
    code_mark: Option<PathBuf>,
    with_code: Mutex<Option<bool>>,
}

impl SignIn {
    pub fn new(store: Option<Box<dyn LoginStore>>) -> Self {
        Self {
            store,
            kept: Mutex::new(None),
            turn: tokio::sync::Mutex::new(Turn::default()),
            round: AtomicU64::new(0),
            wake: tokio::sync::Notify::new(),
            nudged: AtomicBool::new(false),
            schedule: RETRY_AFTER.to_vec(),
            tell_the_page: None,
            code_mark: None,
            with_code: Mutex::new(None),
        }
    }

    // `tell`: called once a sign-in owed is made, and when the login is
    // forgotten while the page still thinks it is signed in.
    pub fn telling_the_page(mut self, tell: impl Fn() + Send + Sync + 'static) -> Self {
        self.tell_the_page = Some(Box::new(tell));
        self
    }

    // The tests' own waits between two tries.
    #[cfg(test)]
    pub fn retrying_after(mut self, schedule: &[Duration]) -> Self {
        self.schedule = schedule.to_vec();
        self
    }

    // The tests': the session of the last sign-in was made long enough ago
    // to have held (SETTLE).
    #[cfg(test)]
    pub fn held_a_while(&self) {
        let mut turn = tauri::async_runtime::block_on(self.turn.lock());
        turn.signed_in_at = Some(Instant::now() - SETTLE - Duration::from_secs(1));
    }

    // Whether the session was made with a code, kept in `path` (a file
    // there: it was).
    // The iOS app's only (ios.rs).
    #[cfg_attr(not(any(target_os = "ios", test)), allow(dead_code))]
    pub fn with_code_mark(mut self, path: PathBuf) -> Self {
        self.code_mark = Some(path);
        self
    }

    // The iOS app's only (ios.rs).
    #[cfg_attr(not(any(target_os = "ios", test)), allow(dead_code))]
    pub fn signed_in_with_code(&self) -> bool {
        let mut with_code = self.with_code.lock().unwrap();
        *with_code.get_or_insert_with(|| self.code_mark.as_ref().is_some_and(|path| path.is_file()))
    }

    fn mark_code(&self, with_code: bool) {
        if let Some(path) = &self.code_mark {
            let marked = if with_code { std::fs::write(path, b"") } else { std::fs::remove_file(path).or_else(|error| if error.kind() == std::io::ErrorKind::NotFound { Ok(()) } else { Err(error) }) };
            if let Err(error) = marked {
                eprintln!("[tafac] sign-in: the code's mark not saved: {error}");
            }
        }
        *self.with_code.lock().unwrap() = Some(with_code);
    }

    // The packaged app's store; memory only in a debug build.
    pub fn for_this_build() -> Self {
        Self::new(system_store())
    }

    pub fn round(&self) -> u64 {
        self.round.load(Ordering::SeqCst)
    }

    // The kept login, read from the store the first time it can be. None
    // also while the store can't be read: `holds` tells which.
    pub fn kept(&self) -> Option<KeptLogin> {
        self.read().ok().flatten()
    }

    pub fn has_kept(&self) -> bool {
        self.kept().is_some()
    }

    pub fn holds(&self) -> Holds {
        match self.read() {
            Ok(Some(_)) => Holds::Login,
            Ok(None) => Holds::Nothing,
            Err(()) => Holds::Unknown,
        }
    }

    // Err: the store couldn't be read, and nothing is known for this run
    // yet.
    fn read(&self) -> Result<Option<KeptLogin>, ()> {
        let mut kept = self.kept.lock().unwrap();
        if let Some(known) = &*kept {
            return Ok(known.clone());
        }
        let read = self.read_store()?;
        *kept = Some(read.clone());
        Ok(read)
    }

    fn read_store(&self) -> Result<Option<KeptLogin>, ()> {
        let Some(store) = self.store.as_ref() else { return Ok(None) };
        match store.read() {
            Ok(Some(value)) => Ok(serde_json::from_str(&value).ok().or_else(|| {
                // Not one of ours: nothing kept.
                let _ = store.delete();
                None
            })),
            Ok(None) => Ok(None),
            Err(error) => {
                eprintln!("[tafac] sign-in: credential store not readable now: {error}");
                Err(())
            }
        }
    }

    fn keep(&self, login: KeptLogin) {
        if let Some(store) = &self.store {
            let stored = serde_json::to_string(&login).map_err(|error| error.to_string()).and_then(|value| store.write(&value));
            // Refused: kept for this run only.
            if let Err(error) = stored {
                eprintln!("[tafac] sign-in: kept for this run only, the credential store refused it: {error}");
            }
        }
        *self.kept.lock().unwrap() = Some(Some(login));
    }

    fn forget(&self) {
        if let Some(store) = &self.store {
            if let Err(error) = store.delete() {
                eprintln!("[tafac] sign-in: not removed from the credential store: {error}");
            }
        }
        *self.kept.lock().unwrap() = Some(None);
    }

    fn tell_page(&self) {
        if let Some(tell) = &self.tell_the_page {
            tell();
        }
    }

    // A login the page sent, and its answer.
    pub async fn after_login(&self, request_body: &[u8], university_header: Option<&str>, status: u16, response_body: &[u8]) {
        let capture = capture(request_body, university_header, status, response_body);
        if capture == Capture::Leave {
            return;
        }
        let mut turn = self.turn.lock().await;
        match capture {
            Capture::Keep(login) => {
                self.keep(login);
                self.mark_code(false);
                eprintln!("[tafac] sign-in: kept");
            }
            Capture::Forget => {
                if self.has_kept() {
                    eprintln!("[tafac] sign-in: forgotten (another login)");
                }
                self.forget();
                self.mark_code(sent_a_code(request_body));
            }
            Capture::Leave => {}
        }
        // A new session: requests that left before it are asked again, and
        // nothing from before is owed.
        *turn = Turn { last_ok: true, signed_in_at: Some(Instant::now()), ..Turn::default() };
        self.round.fetch_add(1, Ordering::SeqCst);
    }

    // The page's sign-out, before it goes to the server: after any sign-in
    // under way, so that none signs the student in again behind it.
    pub async fn before_logout(&self, reason_header: Option<&str>) {
        let mut turn = self.turn.lock().await;
        if logout_forgets(reason_header) {
            if self.has_kept() {
                eprintln!("[tafac] sign-in: forgotten (signed out)");
            }
            self.forget();
            self.mark_code(false);
            *turn = Turn::default();
        } else if self.holds() != Holds::Nothing {
            // The page signed out on an expiry it found by itself, or one
            // the app had no session to answer with. With a login still
            // held, the session is made again and the page told: it doesn't
            // stay on its login form.
            if turn.last_ok {
                eprintln!("[tafac] sign-in: the page signed out on an expiry, the session is made again");
                turn.session_gone();
            }
            turn.last_ok = false;
            turn.owed = true;
            self.wake.notify_one();
        } else {
            turn.last_ok = false;
        }
        self.round.fetch_add(1, Ordering::SeqCst);
    }

    // How long the next sign-in still waits; None: it can be made now.
    fn wait_left(&self, turn: &Turn, for_the_page: bool) -> Option<Duration> {
        let failed_at = turn.failed_at?;
        if !turn.unheld && self.nudged.load(Ordering::SeqCst) {
            return None;
        }
        retry_wait(&self.schedule, turn.failures, turn.unheld, for_the_page).checked_sub(failed_at.elapsed()).filter(|left| !left.is_zero())
    }

    // The app came to the front (or its window): a sign-in that waits for
    // the network is tried now.
    pub fn nudge(&self) {
        // Nothing owed: nothing to hurry. (A sign-in under way holds the
        // turn: it may end owing one.)
        if self.turn.try_lock().is_ok_and(|turn| !turn.owed) {
            return;
        }
        self.nudged.store(true, Ordering::SeqCst);
        self.wake.notify_one();
    }

    // A request that left after `sent_round` sign-ins came back signed out:
    // what to do with it. Signs in with the kept login when it is the first
    // to come back since the last sign-in; `attempt` sends it.
    pub async fn again<F, Fut>(&self, sent_round: u64, attempt: F) -> Again
    where
        F: FnOnce(KeptLogin) -> Fut,
        Fut: Future<Output = Outcome>,
    {
        let mut turn = self.turn.lock().await;
        let holds = self.holds();
        let round = self.round();
        // The session of the last sign-in is the one gone: whether it held.
        if round == sent_round && turn.last_ok && holds != Holds::Nothing && !turn.session_gone() {
            eprintln!("[tafac] sign-in: the session didn't hold, signed in again later");
            self.round.fetch_add(1, Ordering::SeqCst);
            self.wake.notify_one();
            return Again::Later;
        }
        let too_soon = self.wait_left(&turn, true).is_some();
        match next_step(sent_round, round, turn.last_ok, too_soon, holds) {
            Step::Retry => Again::Retry,
            Step::GiveUp => Again::GiveUp,
            Step::Later => {
                turn.owed = true;
                self.wake.notify_one();
                Again::Later
            }
            Step::SignIn => match self.kept() {
                Some(login) => self.sign_in(&mut turn, login, attempt).await,
                None => Again::GiveUp,
            },
        }
    }

    // One sign-in with the kept login, the turn held.
    async fn sign_in<F, Fut>(&self, turn: &mut Turn, login: KeptLogin, attempt: F) -> Again
    where
        F: FnOnce(KeptLogin) -> Fut,
        Fut: Future<Output = Outcome>,
    {
        self.nudged.store(false, Ordering::SeqCst);
        let outcome = attempt(login).await;
        let was_owed = turn.owed;
        let again = match outcome {
            Outcome::SignedIn => {
                eprintln!("[tafac] sign-in: signed in again");
                turn.last_ok = true;
                turn.signed_in_at = Some(Instant::now());
                turn.owed = false;
                Again::Retry
            }
            Outcome::Refused | Outcome::SecondFactor => {
                if outcome == Outcome::Refused {
                    eprintln!("[tafac] sign-in: refused by the university, forgotten");
                } else {
                    eprintln!("[tafac] sign-in: the account asks for a code, forgotten");
                    self.mark_code(true);
                }
                self.forget();
                *turn = Turn::default();
                Again::GiveUp
            }
            Outcome::NotNow => {
                eprintln!("[tafac] sign-in: not possible now, tried again later");
                turn.failed(false);
                Again::Later
            }
        };
        self.round.fetch_add(1, Ordering::SeqCst);
        self.wake.notify_one();
        // The page was waiting: its questions can be asked again, or get
        // the sign-out they are owed.
        if was_owed && again != Again::Later {
            self.tell_page();
        }
        again
    }

    // Waits until a sign-in is owed and its time has come (bridge.rs:
    // keep_signed_in).
    pub async fn owed(&self) {
        loop {
            let mut woken = std::pin::pin!(self.wake.notified());
            // Registered before the turn is read: a change between the two
            // isn't missed.
            woken.as_mut().enable();
            let wait = {
                let turn = self.turn.lock().await;
                turn.owed.then(|| self.wait_left(&turn, false).unwrap_or_default())
            };
            match wait {
                Some(wait) if wait.is_zero() => return,
                Some(wait) => {
                    let _ = tokio::time::timeout(wait, woken).await;
                }
                None => woken.await,
            }
        }
    }

    // The sign-in owed, made if its time has come: the page asked nothing
    // meanwhile, or was answered « later ».
    pub async fn catch_up<F, Fut>(&self, attempt: F)
    where
        F: FnOnce(KeptLogin) -> Fut,
        Fut: Future<Output = Outcome>,
    {
        let mut turn = self.turn.lock().await;
        if !turn.owed || self.wait_left(&turn, false).is_some() {
            return;
        }
        match self.read() {
            Ok(Some(login)) => {
                self.sign_in(&mut turn, login, attempt).await;
            }
            // Nothing to sign in with after all.
            Ok(None) => turn.owed = false,
            // The store still can't be read: asked again like a sign-in
            // that couldn't be made.
            Err(()) => {
                self.nudged.store(false, Ordering::SeqCst);
                turn.failed(false);
            }
        }
    }
}

// The body of the sign-in made with the kept login. `quiet`: the server
// sends no one-time code unasked for it (server/entAuthApp.js).
pub fn login_request_body(login: &KeptLogin) -> Vec<u8> {
    let mut body = serde_json::json!({ "username": login.username, "password": login.password, "quiet": true });
    if let Some(university) = &login.university {
        body["university"] = serde_json::Value::String(university.clone());
    }
    serde_json::to_vec(&body).unwrap_or_default()
}

// Packaged builds, on the systems with a credential store.
#[cfg(all(not(debug_assertions), any(target_os = "macos", target_os = "ios", target_os = "linux", windows)))]
fn system_store() -> Option<Box<dyn LoginStore>> {
    Some(Box::new(system::Keychain))
}

#[cfg(not(all(not(debug_assertions), any(target_os = "macos", target_os = "ios", target_os = "linux", windows))))]
fn system_store() -> Option<Box<dyn LoginStore>> {
    None
}

// The entry's name in the store: the app's identifier (tauri.conf.json) and
// what it holds.
#[cfg(not(debug_assertions))]
const SERVICE: &str = "fr.tafac.desktop";
#[cfg(not(debug_assertions))]
const ACCOUNT: &str = "sign-in";

// macOS, Windows, Linux: the keyring crate's entry.
#[cfg(all(not(debug_assertions), any(target_os = "macos", target_os = "linux", windows)))]
mod system {
    use super::{LoginStore, ACCOUNT, SERVICE};

    pub struct Keychain;

    fn entry() -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, ACCOUNT).map_err(|error| error.to_string())
    }

    impl LoginStore for Keychain {
        fn read(&self) -> Result<Option<String>, String> {
            match entry()?.get_password() {
                Ok(value) => Ok(Some(value)),
                Err(keyring::Error::NoEntry) => Ok(None),
                Err(error) => Err(error.to_string()),
            }
        }

        fn write(&self, value: &str) -> Result<(), String> {
            entry()?.set_password(value).map_err(|error| error.to_string())
        }

        fn delete(&self) -> Result<(), String> {
            match entry()?.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                Err(error) => Err(error.to_string()),
            }
        }
    }
}

// iOS: the same entry (the one the keyring crate wrote until now), written
// readable while the phone is locked (keychain.rs).
#[cfg(all(not(debug_assertions), target_os = "ios"))]
mod system {
    use super::{LoginStore, ACCOUNT, SERVICE};
    use crate::keychain;

    pub struct Keychain;

    impl LoginStore for Keychain {
        fn read(&self) -> Result<Option<String>, String> {
            match keychain::read(SERVICE, ACCOUNT) {
                // What isn't text isn't one of ours: read as such, and
                // deleted by who reads it (read_store).
                Ok(Some(value)) => Ok(Some(String::from_utf8_lossy(&value).into_owned())),
                Ok(None) => Ok(None),
                Err(refusal) => Err(refusal.to_string()),
            }
        }

        fn write(&self, value: &str) -> Result<(), String> {
            keychain::write(SERVICE, ACCOUNT, value.as_bytes()).map_err(|refusal| refusal.to_string())
        }

        fn delete(&self) -> Result<(), String> {
            keychain::delete(SERVICE, ACCOUNT).map_err(|refusal| refusal.to_string())
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;

    const SIGNED_IN: &[u8] = br#"{"authenticated":true,"user":"jdoe","sessionMode":null,"university":"univ-rennes"}"#;

    fn login(university: Option<&str>) -> KeptLogin {
        KeptLogin { username: "jdoe".into(), password: "right horse".into(), university: university.map(str::to_string) }
    }

    #[test]
    fn a_login_that_went_through_is_kept_with_its_university() {
        let body = br#"{"username":" jdoe ","password":"right horse","university":"univ-rennes"}"#;
        assert_eq!(capture(body, None, 200, SIGNED_IN), Capture::Keep(login(Some("univ-rennes"))));
        // The header names it when the body doesn't.
        let body = br#"{"username":"jdoe","password":"right horse"}"#;
        assert_eq!(capture(body, Some("univ-rennes-2"), 200, SIGNED_IN), Capture::Keep(login(Some("univ-rennes-2"))));
        assert_eq!(capture(body, None, 200, SIGNED_IN), Capture::Keep(login(None)));
    }

    #[test]
    fn a_login_with_a_code_replaces_what_is_kept_with_nothing() {
        let with_code = br#"{"username":"jdoe","password":"right horse","otp":"123456"}"#;
        assert_eq!(capture(with_code, None, 200, SIGNED_IN), Capture::Forget);
    }

    #[test]
    fn a_login_that_failed_leaves_what_is_kept() {
        let body = br#"{"username":"jdoe","password":"wrong"}"#;
        assert_eq!(capture(body, None, 401, br#"{"error":"x","code":"login_refused"}"#), Capture::Leave);
        assert_eq!(capture(body, None, 401, br#"{"error":"MFA required.","code":"mfa_required"}"#), Capture::Leave);
        assert_eq!(capture(body, None, 429, br#"{"error":"Too many"}"#), Capture::Leave);
        assert_eq!(capture(body, None, 502, b"Le serveur local de Tafac ne repond pas"), Capture::Leave);
    }

    #[test]
    fn a_login_accepted_is_handed_over_with_its_university_the_code_step_too() {
        let accepted_login = |username: &str, university: Option<&str>| AcceptedLogin { username: username.into(), password: "right horse".into(), university: university.map(str::to_string) };
        let body = br#"{"username":" jdoe ","password":"right horse","university":"univ-rennes-2"}"#;
        assert_eq!(accepted(body, None, 200, SIGNED_IN), Some(accepted_login("jdoe", Some("univ-rennes-2"))));
        // The header, then the answer, name it when the body doesn't.
        let body = br#"{"username":"jdoe","password":"right horse"}"#;
        assert_eq!(accepted(body, Some("univ-sorbonne-nouvelle"), 200, SIGNED_IN), Some(accepted_login("jdoe", Some("univ-sorbonne-nouvelle"))));
        assert_eq!(accepted(body, None, 200, SIGNED_IN), Some(accepted_login("jdoe", Some("univ-rennes"))));
        assert_eq!(accepted(body, None, 200, br#"{"authenticated":true}"#), Some(accepted_login("jdoe", None)));
        let with_code = br#"{"username":"jdoe","password":"right horse","otp":"123456"}"#;
        assert_eq!(accepted(with_code, None, 200, SIGNED_IN), Some(accepted_login("jdoe", Some("univ-rennes"))));
    }

    #[test]
    fn a_login_refused_or_without_a_password_is_handed_over_to_nobody() {
        let body = br#"{"username":"jdoe","password":"wrong"}"#;
        assert_eq!(accepted(body, None, 401, br#"{"error":"x","code":"login_refused"}"#), None);
        assert_eq!(accepted(body, None, 401, br#"{"error":"MFA required.","code":"mfa_required"}"#), None);
        assert_eq!(accepted(body, None, 200, br#"{"authenticated":false}"#), None);
        assert_eq!(accepted(br#"{"username":" ","password":"x"}"#, None, 200, SIGNED_IN), None);
        assert_eq!(accepted(br#"{"username":"jdoe","password":""}"#, None, 200, SIGNED_IN), None);
        assert_eq!(accepted(b"not json", None, 200, SIGNED_IN), None);
    }

    #[test]
    fn an_accepted_login_never_shows_its_password_in_a_debug_print() {
        let login = accepted(LOGIN_BODY, None, 200, SIGNED_IN).unwrap();
        assert!(!format!("{login:?}").contains("right horse"));
    }

    #[test]
    fn what_a_sign_in_gave() {
        assert_eq!(outcome(200, SIGNED_IN), Outcome::SignedIn);
        assert_eq!(outcome(401, br#"{"error":"Identifiants incorrects","code":"login_refused"}"#), Outcome::Refused);
        assert_eq!(outcome(401, br#"{"error":"MFA required.","code":"mfa_required","mfa":{}}"#), Outcome::SecondFactor);
        // No network, the CAS down, too many attempts, the server down: later.
        assert_eq!(outcome(401, br#"{"error":"fetch failed"}"#), Outcome::NotNow);
        assert_eq!(outcome(401, br#"{"error":"Could not extract the CAS login form."}"#), Outcome::NotNow);
        assert_eq!(outcome(429, br#"{"error":"Too many login attempts. Please try again later."}"#), Outcome::NotNow);
        assert_eq!(outcome(500, b""), Outcome::NotNow);
        assert_eq!(outcome(502, b"Le serveur local"), Outcome::NotNow);
    }

    #[test]
    fn signed_out_answers() {
        // The expiry header, on any answer.
        assert!(says_signed_out("/__ent_auth/mail/recent", 401, Some("expired"), br#"{"error":"session_expired"}"#));
        assert!(says_signed_out("/__ent_auth/launch", 302, Some("expired"), b""));
        assert!(!says_signed_out("/__ent_auth/mail/recent", 502, None, b""));
        assert!(!says_signed_out("/__ent_auth/mail/recent", 401, None, br#"{"error":"session_expired"}"#));
        // At launch: no session yet.
        assert!(says_signed_out("/__ent_auth/session", 200, None, br#"{"authenticated":false,"user":null}"#));
        assert!(!says_signed_out("/__ent_auth/session", 200, None, br#"{"authenticated":true}"#));
        assert!(says_signed_out("/__ent_auth/universities", 200, None, br#"{"mode":"multi","session":null,"universities":[]}"#));
        assert!(!says_signed_out("/__ent_auth/universities", 200, None, br#"{"mode":"multi","session":"univ-rennes","universities":[]}"#));
        // Signing in and out are never asked again.
        assert!(!says_signed_out("/__ent_auth/login", 401, Some("expired"), b""));
        assert!(!says_signed_out("/__ent_auth/logout", 200, Some("expired"), b""));
    }

    #[test]
    fn only_the_students_own_sign_out_forgets() {
        assert!(logout_forgets(None));
        assert!(logout_forgets(Some("")));
        assert!(!logout_forgets(Some("expired")));
    }

    #[test]
    fn the_first_request_back_signs_in_the_others_wait_and_ask_again() {
        assert_eq!(next_step(3, 3, true, false, Holds::Login), Step::SignIn);
        assert_eq!(next_step(3, 4, true, false, Holds::Login), Step::Retry);
        // The sign-in since couldn't be made: later, never signed out.
        assert_eq!(next_step(3, 4, false, false, Holds::Login), Step::Later);
        // Tried a moment ago without a network.
        assert_eq!(next_step(3, 3, false, true, Holds::Login), Step::Later);
    }

    #[test]
    fn only_nothing_kept_lets_a_signed_out_answer_through() {
        for (sent, round, last_ok, too_soon) in [(3, 3, true, false), (3, 4, true, false), (3, 4, false, false), (3, 3, false, true)] {
            assert_eq!(next_step(sent, round, last_ok, too_soon, Holds::Nothing), Step::GiveUp);
        }
    }

    #[test]
    fn a_store_that_cant_be_read_is_later_not_nobody() {
        assert_eq!(next_step(3, 3, false, false, Holds::Unknown), Step::Later);
        assert_eq!(next_step(3, 4, false, false, Holds::Unknown), Step::Later);
        // Another request's sign-in went through meanwhile.
        assert_eq!(next_step(3, 4, true, false, Holds::Unknown), Step::Retry);
    }

    #[test]
    fn each_sign_in_that_couldnt_be_made_waits_longer_up_to_the_last_wait() {
        let schedule = &RETRY_AFTER;
        let waits: Vec<u64> = (1..=9).map(|failures| retry_wait(schedule, failures, false, false).as_secs()).collect();
        assert_eq!(waits, [5, 15, 30, 60, 120, 300, 900, 900, 900]);
        // A question of the page's waits half a minute at most.
        assert_eq!(retry_wait(schedule, 1, false, true), Duration::from_secs(5));
        assert_eq!(retry_wait(schedule, 7, false, true), REQUEST_WAIT);
        // Unless the session didn't hold: no sign-in at each question.
        assert_eq!(retry_wait(schedule, 7, true, true), Duration::from_secs(900));
    }

    // A store for the tests: `kept` is what it holds.
    #[derive(Default)]
    struct FakeStore {
        kept: Mutex<Option<String>>,
        write_fails: bool,
        // The phone locked: nothing can be read.
        locked: AtomicBool,
        reads: AtomicU64,
    }

    impl LoginStore for Arc<FakeStore> {
        fn read(&self) -> Result<Option<String>, String> {
            self.reads.fetch_add(1, Ordering::SeqCst);
            if self.locked.load(Ordering::SeqCst) {
                return Err("the phone is locked (-25308)".into());
            }
            Ok(self.kept.lock().unwrap().clone())
        }
        fn write(&self, value: &str) -> Result<(), String> {
            if self.write_fails {
                return Err("denied".into());
            }
            *self.kept.lock().unwrap() = Some(value.to_string());
            Ok(())
        }
        fn delete(&self) -> Result<(), String> {
            *self.kept.lock().unwrap() = None;
            Ok(())
        }
    }

    fn sign_in_with(store: &Arc<FakeStore>) -> SignIn {
        SignIn::new(Some(Box::new(store.clone())))
    }

    fn block_on<F: Future>(future: F) -> F::Output {
        tauri::async_runtime::block_on(future)
    }

    const LOGIN_BODY: &[u8] = br#"{"username":"jdoe","password":"right horse","university":"univ-rennes"}"#;

    #[test]
    fn kept_in_the_store_and_read_back_at_the_next_launch() {
        let store = Arc::new(FakeStore::default());
        block_on(sign_in_with(&store).after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        assert!(store.kept.lock().unwrap().as_deref().is_some_and(|value| value.contains("univ-rennes")));
        assert_eq!(sign_in_with(&store).kept(), Some(login(Some("univ-rennes"))));
    }

    #[test]
    fn a_store_that_refuses_keeps_it_for_the_run() {
        let store = Arc::new(FakeStore { write_fails: true, ..Default::default() });
        let sign_in = sign_in_with(&store);
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        assert!(sign_in.has_kept());
        assert_eq!(*store.kept.lock().unwrap(), None);
    }

    #[test]
    fn signing_out_forgets_an_expiry_does_not() {
        let store = Arc::new(FakeStore::default());
        let sign_in = sign_in_with(&store);
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        block_on(sign_in.before_logout(Some("expired")));
        assert!(sign_in.has_kept());
        block_on(sign_in.before_logout(None));
        assert!(!sign_in.has_kept());
        assert_eq!(*store.kept.lock().unwrap(), None);
    }

    #[test]
    fn something_else_in_the_store_counts_for_nothing() {
        let store = Arc::new(FakeStore { kept: Mutex::new(Some("not json".into())), ..Default::default() });
        assert!(!sign_in_with(&store).has_kept());
        assert_eq!(*store.kept.lock().unwrap(), None);
    }

    // Signed in, long enough ago for the session to have held.
    fn signed_in_store() -> (Arc<FakeStore>, SignIn) {
        let store = Arc::new(FakeStore::default());
        let sign_in = sign_in_with(&store);
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        sign_in.held_a_while();
        (store, sign_in)
    }

    #[test]
    fn signed_in_again_then_asked_again() {
        let (_, sign_in) = signed_in_store();
        let sent = sign_in.round();
        let tried = std::cell::Cell::new(0);
        let again = block_on(sign_in.again(sent, |login| {
            tried.set(tried.get() + 1);
            assert_eq!(login.university.as_deref(), Some("univ-rennes"));
            async { Outcome::SignedIn }
        }));
        assert_eq!(again, Again::Retry);
        // A request that left before it: asked again, no second sign-in.
        assert_eq!(block_on(sign_in.again(sent, |_| async { unreachable!() })), Again::Retry);
        assert_eq!(tried.get(), 1);
        assert!(sign_in.has_kept());
    }

    #[test]
    fn requests_back_together_make_one_sign_in() {
        let (_, sign_in) = signed_in_store();
        let sign_in = Arc::new(sign_in);
        let tried = Arc::new(AtomicU64::new(0));
        let sent = sign_in.round();
        let answers = block_on(async {
            let tasks: Vec<_> = (0..5)
                .map(|_| {
                    let (sign_in, tried) = (sign_in.clone(), tried.clone());
                    tauri::async_runtime::spawn(async move {
                        sign_in
                            .again(sent, |_| async move {
                                tried.fetch_add(1, Ordering::SeqCst);
                                tokio::time::sleep(Duration::from_millis(20)).await;
                                Outcome::SignedIn
                            })
                            .await
                    })
                })
                .collect();
            let mut answers = Vec::new();
            for task in tasks {
                answers.push(task.await.unwrap());
            }
            answers
        });
        assert_eq!(answers, vec![Again::Retry; 5]);
        assert_eq!(tried.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_refused_login_or_a_code_is_forgotten() {
        for refusal in [Outcome::Refused, Outcome::SecondFactor] {
            let (store, sign_in) = signed_in_store();
            let sent = sign_in.round();
            assert_eq!(block_on(sign_in.again(sent, |_| async move { refusal })), Again::GiveUp);
            assert!(!sign_in.has_kept());
            assert_eq!(*store.kept.lock().unwrap(), None);
            // Nothing more is tried: the page gets its signed-out answers.
            assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::GiveUp);
            assert_eq!(block_on(sign_in.again(sent, |_| async { unreachable!() })), Again::GiveUp);
        }
    }

    #[test]
    fn no_network_keeps_the_student_signed_in_and_waits_before_trying_again() {
        let (store, sign_in) = signed_in_store();
        let sent = sign_in.round();
        assert_eq!(block_on(sign_in.again(sent, |_| async { Outcome::NotNow })), Again::Later);
        assert!(sign_in.has_kept());
        assert!(store.kept.lock().unwrap().is_some());
        // The requests of the same burst, and the next ones for a while:
        // later too, nothing is tried, and nobody is signed out.
        assert_eq!(block_on(sign_in.again(sent, |_| async { unreachable!() })), Again::Later);
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::Later);
    }

    // The sign-in owed, as bridge.rs' keep_signed_in makes it: waited for,
    // then tried. `outcomes`: what each try gives.
    fn kept_signed_in(sign_in: &SignIn, outcomes: &[Outcome]) -> u32 {
        let mut tried = 0;
        for outcome in outcomes {
            block_on(async { tokio::time::timeout(Duration::from_secs(5), sign_in.owed()).await.expect("a sign-in owed in time") });
            block_on(sign_in.catch_up(|_| {
                tried += 1;
                async move { *outcome }
            }));
        }
        tried
    }

    // Whether a sign-in is owed and its time has come, within a moment.
    fn owes_one(sign_in: &SignIn) -> bool {
        block_on(async { tokio::time::timeout(Duration::from_millis(50), sign_in.owed()).await.is_ok() })
    }

    fn telling(sign_in: SignIn) -> (SignIn, Arc<AtomicU64>) {
        let told = Arc::new(AtomicU64::new(0));
        let counted = told.clone();
        (sign_in.telling_the_page(move || {
            counted.fetch_add(1, Ordering::SeqCst);
        }), told)
    }

    const QUICK: &[Duration] = &[Duration::from_millis(5), Duration::from_millis(10)];

    #[test]
    fn a_sign_in_that_couldnt_be_made_is_tried_again_by_itself_and_the_page_told() {
        let store = Arc::new(FakeStore::default());
        let (sign_in, told) = telling(sign_in_with(&store).retrying_after(QUICK));
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        sign_in.held_a_while();
        // Nothing is owed while the session lives.
        assert!(!owes_one(&sign_in));
        let sent = sign_in.round();
        assert_eq!(block_on(sign_in.again(sent, |_| async { Outcome::NotNow })), Again::Later);
        // Twice more without a network, then it goes through.
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::NotNow, Outcome::NotNow, Outcome::SignedIn]), 3);
        assert_eq!(told.load(Ordering::SeqCst), 1);
        assert!(!owes_one(&sign_in));
        // A request that left before it is asked again.
        assert_eq!(block_on(sign_in.again(sent, |_| async { unreachable!() })), Again::Retry);
        assert!(sign_in.has_kept());
    }

    #[test]
    fn a_login_refused_while_the_page_waits_is_forgotten_and_the_page_told() {
        let store = Arc::new(FakeStore::default());
        let (sign_in, told) = telling(sign_in_with(&store).retrying_after(QUICK));
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        sign_in.held_a_while();
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { Outcome::NotNow })), Again::Later);
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::Refused]), 1);
        assert!(!sign_in.has_kept());
        // The page asks again, and gets the signed-out answer it is owed.
        assert_eq!(told.load(Ordering::SeqCst), 1);
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::GiveUp);
        assert!(!owes_one(&sign_in));
    }

    #[test]
    fn a_sign_in_that_waits_is_tried_at_once_when_the_app_comes_to_the_front() {
        let store = Arc::new(FakeStore::default());
        let sign_in = sign_in_with(&store).retrying_after(&[Duration::from_secs(3600)]);
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        sign_in.held_a_while();
        // Nothing owed: nothing to hurry.
        sign_in.nudge();
        assert!(!owes_one(&sign_in));
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { Outcome::NotNow })), Again::Later);
        // An hour to wait.
        assert!(!owes_one(&sign_in));
        sign_in.nudge();
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::NotNow]), 1);
        // The nudge was for that try: the next waits again.
        assert!(!owes_one(&sign_in));
    }

    #[test]
    fn a_session_that_doesnt_hold_isnt_signed_in_to_at_each_question() {
        let store = Arc::new(FakeStore::default());
        let (sign_in, told) = telling(sign_in_with(&store).retrying_after(&[Duration::from_millis(5), Duration::from_secs(3600)]));
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        // Signed in a moment ago, and an answer already says signed out.
        let sent = sign_in.round();
        assert_eq!(block_on(sign_in.again(sent, |_| async { unreachable!() })), Again::Later);
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::Later);
        // Signed in again by itself after the first wait, and the page told.
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::SignedIn]), 1);
        assert_eq!(told.load(Ordering::SeqCst), 1);
        // Gone again at once: the second wait, an hour here, whatever the
        // page asks and however the app is brought to the front.
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::Later);
        sign_in.nudge();
        assert!(!owes_one(&sign_in));
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::Later);
        assert!(sign_in.has_kept());
    }

    #[test]
    fn a_session_that_held_is_signed_in_to_again_at_once_whatever_failed_before() {
        let (_, sign_in) = signed_in_store();
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { Outcome::NotNow })), Again::Later);
        {
            // Half a minute later the page asks again, and it goes through.
            let mut turn = block_on(sign_in.turn.lock());
            turn.failed_at = Some(Instant::now() - REQUEST_WAIT);
        }
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { Outcome::SignedIn })), Again::Retry);
        // The session lives its half hour, then ends: signed in at once.
        sign_in.held_a_while();
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { Outcome::SignedIn })), Again::Retry);
    }

    #[test]
    fn a_store_that_cant_be_read_is_read_again_and_nothing_is_forgotten() {
        let store = Arc::new(FakeStore::default());
        block_on(sign_in_with(&store).after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        // The app started in the background, the phone locked.
        store.locked.store(true, Ordering::SeqCst);
        let (sign_in, told) = telling(sign_in_with(&store).retrying_after(QUICK));
        assert_eq!(sign_in.holds(), Holds::Unknown);
        assert_eq!(sign_in.kept(), None);
        // A signed-out answer meanwhile isn't the page's to see.
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::Later);
        // Asked again as a sign-in owed is, without one being made.
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::SignedIn]), 0);
        assert!(store.kept.lock().unwrap().is_some());
        // The phone unlocked: the same app reads its login and signs in.
        store.locked.store(false, Ordering::SeqCst);
        assert_eq!(sign_in.holds(), Holds::Login);
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::SignedIn]), 1);
        assert_eq!(told.load(Ordering::SeqCst), 1);
        // Read once it could be, and no more.
        let reads = store.reads.load(Ordering::SeqCst);
        assert!(sign_in.has_kept());
        assert_eq!(store.reads.load(Ordering::SeqCst), reads);
    }

    #[test]
    fn the_pages_sign_out_on_an_expiry_with_a_login_held_is_made_good() {
        let store = Arc::new(FakeStore::default());
        let (sign_in, told) = telling(sign_in_with(&store).retrying_after(QUICK));
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        sign_in.held_a_while();
        block_on(sign_in.before_logout(Some("expired")));
        assert_eq!(kept_signed_in(&sign_in, &[Outcome::SignedIn]), 1);
        assert_eq!(told.load(Ordering::SeqCst), 1);
        // The student's own sign-out owes nothing.
        block_on(sign_in.before_logout(None));
        assert!(!owes_one(&sign_in));
        assert_eq!(block_on(sign_in.again(sign_in.round(), |_| async { unreachable!() })), Again::GiveUp);
    }

    #[test]
    fn nothing_kept_nothing_tried() {
        let sign_in = SignIn::new(None);
        assert_eq!(block_on(sign_in.again(0, |_| async { unreachable!() })), Again::GiveUp);
        // An expiry the page signs out on owes nothing either.
        block_on(sign_in.before_logout(Some("expired")));
        assert!(!owes_one(&sign_in));
    }

    #[test]
    fn debug_builds_keep_it_in_memory_for_the_run() {
        let sign_in = SignIn::new(None);
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        assert!(sign_in.has_kept());
        assert!(!SignIn::new(None).has_kept());
    }

    #[test]
    fn the_sign_in_asks_for_no_code_and_names_the_university() {
        let body: serde_json::Value = serde_json::from_slice(&login_request_body(&login(Some("univ-rennes")))).unwrap();
        assert_eq!(body, serde_json::json!({ "username": "jdoe", "password": "right horse", "quiet": true, "university": "univ-rennes" }));
        let body: serde_json::Value = serde_json::from_slice(&login_request_body(&login(None))).unwrap();
        assert!(body.get("university").is_none());
    }

    #[test]
    fn a_session_made_with_a_code_is_known_at_the_next_launch() {
        let mark = std::env::temp_dir().join(format!("tafac-signin-code-{}", std::process::id()));
        let _ = std::fs::remove_file(&mark);
        let sign_in = SignIn::new(None).with_code_mark(mark.clone());
        assert!(!sign_in.signed_in_with_code());
        let with_code = br#"{"username":"jdoe","password":"right horse","otp":"123456"}"#;
        assert!(sent_a_code(with_code));
        assert!(!sent_a_code(LOGIN_BODY));
        block_on(sign_in.after_login(with_code, None, 200, SIGNED_IN));
        assert!(sign_in.signed_in_with_code());
        assert!(SignIn::new(None).with_code_mark(mark.clone()).signed_in_with_code());
        // An expiry keeps it, the student's own sign-out doesn't.
        block_on(sign_in.before_logout(Some("expired")));
        assert!(sign_in.signed_in_with_code());
        block_on(sign_in.before_logout(None));
        assert!(!sign_in.signed_in_with_code());
        assert!(!mark.exists());
        // A login without a code, kept: no mark either.
        block_on(sign_in.after_login(with_code, None, 200, SIGNED_IN));
        block_on(sign_in.after_login(LOGIN_BODY, None, 200, SIGNED_IN));
        assert!(!sign_in.signed_in_with_code());
        assert!(!mark.exists());
    }

    #[test]
    fn an_account_that_starts_asking_for_a_code_is_marked() {
        let (_, sign_in) = signed_in_store();
        let sent = sign_in.round();
        assert_eq!(block_on(sign_in.again(sent, |_| async { Outcome::SecondFactor })), Again::GiveUp);
        assert!(sign_in.signed_in_with_code());
    }

    #[test]
    fn the_password_never_shows_in_a_debug_print() {
        assert!(!format!("{:?}", login(None)).contains("right horse"));
    }
}
