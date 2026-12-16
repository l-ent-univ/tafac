// The tafac:// scheme: every request the window makes (the page, its files,
// /__ent_auth, /__ent_proxy) is answered here, in the app itself, and its
// answer handed back. No TCP port, and no other program: other programs and
// browser tabs on the device can't reach any of it.
//
// Who answers:
//
//   the gateway    the page's API (back/crates/tafac-gateway, the same code
//                  as tafac.fr's server): it signs the student in through
//                  tonAPI, holds the session, and answers every route, for
//                  a session it holds and for nobody, its errors too; the
//                  list of universities with the remote settings
//                  (remote_settings.rs), the statistics, the icons
//   the site       everything else: the page and its built files, from the
//                  build the app carries (the gateway's Site, as tafac.fr's
//                  server answers them)
//
// The bridge also holds the session's cookie (jar.rs: the window never sees
// it), and keeps the student signed in (signin.rs). The university's
// session ends on its own, often; the app holds the login it was made with,
// so the page is never told a session is over while that login stands:
//
//   signed in again   an answer says the session is gone: the bridge signs
//                     in with the kept login, asks again, and the page gets
//                     the second answer
//   later             the sign-in can't be made now (no network, the CAS or
//                     the portal down, the phone locked): the page's session
//                     check is answered with the last one that said who is
//                     signed in (signed_in_as.rs), the list of universities
//                     with that session's, and any other question « not
//                     now » (503, no word of a session). The sign-in is
//                     tried again by itself (keep_signed_in), and the page
//                     told to ask again once it is made
//   signed out        the student signed out, or the university refused the
//                     login or asks for a code: only then does a signed-out
//                     answer reach the page
//
// A session check the university couldn't answer (500: no network as the
// app opens) is answered with the last one too, while a login or a
// session's cookie is held.
//
// The page's built files (/assets/…) are read once and answered from
// memory after that (assets.rs): WebKit keeps nothing from this scheme, and
// reads a video a few bytes at a time.
//
// The iOS app also gives the page a head start (head_start.rs): its first
// session check answered with the last one while it is made again behind,
// and the questions it asked last time as it opened asked as the app
// starts.

use std::path::Path;
use std::sync::Arc;
#[cfg(debug_assertions)]
use std::time::Instant;

use bytes::Bytes;
use http::header::{CACHE_CONTROL, CONTENT_LENGTH, CONTENT_TYPE, HOST, IF_MODIFIED_SINCE, IF_NONE_MATCH, IF_RANGE, RANGE, RETRY_AFTER, SET_COOKIE, TRANSFER_ENCODING};
use http::{HeaderMap, HeaderValue, Method};

use tafac_gateway::own::universities::Served;
use tafac_gateway::own::{RemoteSettings, Site};
use tafac_gateway::session::cookie::clears_cookie;
use tafac_gateway::{Asked, Gateway, NodeAnswer, Statistics};

use crate::assets::{self, Assets};
use crate::head_start::HeadStart;
#[cfg(test)]
use crate::head_start;
#[cfg(any(target_os = "ios", test))]
use crate::head_start::Question;
use crate::jar::CookieJar;
use crate::signed_in_as::SignedInAs;
use crate::signin::{self, AcceptedLogin, Again, Holds, KeptLogin, Outcome, SignIn};

pub struct Bridge {
    pub jar: CookieJar,
    pub signin: SignIn,
    // Who the last session check said is signed in (signed_in_as.rs).
    pub signed_in_as: SignedInAs,
    pub assets: Assets,
    // What signs in and answers the page's API, in the app itself.
    pub gateway: Gateway,
    // The page and its built files.
    pub site: Site,
    // The iOS app's (head_start.rs); none on the desktop.
    pub head_start: Option<HeadStart>,
    // The iOS app's: a login the university accepted, offered to the
    // system to save (ios.rs). None on the desktop, where the page offers
    // it itself (src/desktopPasswords.js).
    offer_login: Option<Box<dyn Fn(AcceptedLogin) + Send + Sync>>,
}

impl Bridge {
    pub fn new(gateway: Gateway, site: Site, jar: CookieJar, signin: SignIn) -> Self {
        Self { jar, signin, signed_in_as: SignedInAs::for_the_run(), assets: Assets::default(), gateway, site, head_start: None, offer_login: None }
    }

    // The last session check, kept in `data_dir` from one launch to the
    // next.
    pub fn remembering_who(mut self, data_dir: &Path) -> Self {
        self.signed_in_as = SignedInAs::load(data_dir);
        self
    }

    // Each login of the page's the university accepts, handed to `offer`
    // as it is answered. Not the ones the app makes again with the kept
    // login: the student saw those once already.
    #[cfg(any(target_os = "ios", test))]
    pub fn offering_logins(mut self, offer: impl Fn(AcceptedLogin) + Send + Sync + 'static) -> Self {
        self.offer_login = Some(Box::new(offer));
        self
    }

    // The head start, its last session and questions saved in `data_dir`.
    #[cfg(any(target_os = "ios", test))]
    pub fn with_head_start(mut self, data_dir: &Path) -> Self {
        self.head_start = Some(HeadStart::load(data_dir, self.session_cookie().is_some()));
        self
    }

    // The session's cookie, as the jar holds it now.
    fn session_cookie(&self) -> Option<String> {
        self.jar.get(self.gateway.cookie_name())
    }
}

// The gateway as the app has it, set up as the Node the app ran before was
// (started with NODE_ENV=production and MULTI_UNIVERSITY=1):
//
//   `session_secret`  what the session's cookie is sealed with (secret.rs)
//   the cookie        production's name: the app's server always ran so
//   the universities  every one (Served::every), Tafac's own text
//   no Node behind    nobody to tell a session ended
//   the statistics    on with the key CI builds in, sent from this device
//                     to PostHog, as that Node sent them (statistics_key)
//   the icons         in `data_dir`/server, the folder that Node kept them
//                     in (its DATA_DIR)
//   `remote_settings` what their patches lay over the page's settings, in
//                     the list of universities
pub fn gateway(session_secret: &str, data_dir: &Path, remote_settings: RemoteSettings) -> Gateway {
    let key = statistics_key();
    // MULTI_UNIVERSITY=1, as that Node was started: every university, for
    // the university a visitor's events are tagged with. PostHog's own
    // address (POSTHOG_HOST unset), nobody kept out.
    let setting = |name: &str| (name == "MULTI_UNIVERSITY").then(|| "1".to_string());
    Gateway::new(session_secret, tafac_gateway::PRODUCTION_COOKIE)
        .without_node()
        .serving(Served::every())
        .with_statistics(key.as_deref())
        .sending_statistics(Statistics::read(key.as_deref(), setting))
        .with_icons_in(data_dir.join("server"))
        .with_remote_settings(remote_settings)
}

// The page and its files: the build the app carries among its resources
// (tauri.bundle.conf.json, tauri.ios.conf.json: dist/). A debug build of
// the desktop app without one (`npm run desktop:dev`, tauri.conf.json
// alone) reads the repository's own, which `tauri dev` builds first.
pub fn site(resource_dir: &Path) -> Site {
    let dist = resource_dir.join("dist");
    #[cfg(all(debug_assertions, desktop))]
    let dist = if dist.join("index.html").is_file() { dist } else { std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("dist") };
    Site::new(dist, Served::every())
}

// PostHog's project key (POSTHOG_PROJECT_KEY): the one CI builds in, else
// the one of the environment the app runs in. Without one the app sends no
// statistics. Sent from this device to PostHog, not through tafac.fr, and
// only while the student leaves « Statistiques anonymes » on.
fn statistics_key() -> Option<String> {
    let built_in = option_env!("TAFAC_POSTHOG_PROJECT_KEY").filter(|key| !key.is_empty());
    built_in.map(str::to_string).or_else(|| std::env::var("POSTHOG_PROJECT_KEY").ok())
}

// The address the window opens: Tauri serves custom schemes as
// <scheme>://localhost, except on Windows (WebView2) where it is
// http://<scheme>.localhost. On /login, not /: the app goes on to / by
// itself once signed in (src/desktopApp.js, App.jsx).
pub fn app_url() -> &'static str {
    if cfg!(windows) {
        "http://tafac.localhost/login"
    } else {
        "tafac://localhost/login"
    }
}

// A request as it was made, kept whole to be asked again.
struct Outgoing {
    method: Method,
    // The path and its query.
    path: String,
    headers: HeaderMap,
    body: Bytes,
}

pub async fn forward(bridge: &Bridge, request: http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    // Development: TAFAC_LOG_REQUESTS=1 says what the page asks, how long
    // each answer took, and which ones tonAPI gave.
    #[cfg(debug_assertions)]
    let asked = std::env::var_os("TAFAC_LOG_REQUESTS").map(|_| (format!("{} {}", request.method(), request.uri().path()), Instant::now()));
    let response = answer(bridge, request).await;
    #[cfg(debug_assertions)]
    if let Some((what, since)) = asked {
        let by = if response.headers().contains_key(tafac_gateway::ANSWERED_BY) { " tonapi" } else { "" };
        // Written at once: the system's log cuts a line that comes in pieces.
        let line = format!("[tafac] {what} {} {}ms {}b{by}", response.status().as_u16(), since.elapsed().as_millis(), response.body().len());
        eprintln!("{line}");
    }
    response
}

// The page's request, given its head start first when the app has one.
async fn answer(bridge: &Bridge, request: http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Some(head_start) = &bridge.head_start else {
        return answer_live(bridge, request).await;
    };
    let path_and_query = request.uri().path_and_query().map(|value| value.as_str()).unwrap_or("/").to_string();
    let path = request.uri().path();
    if request.method() != Method::GET {
        if request.method() == Method::POST && (path == signin::LOGIN_PATH || path == signin::LOGOUT_PATH) {
            head_start.forget();
        }
        return answer_live(bridge, request).await;
    }
    let headers = request.headers().clone();
    let given = match bridge.session_cookie() {
        Some(_) => head_start.answer(&path_and_query).await,
        None => None,
    };
    let response = match given {
        Some(response) => response,
        None => {
            // After the launch's session check, as the page asked before
            // it had one at once (head_start.rs).
            if HeadStart::waits_for_the_check(&path_and_query) {
                head_start.after_the_check().await;
            }
            let generation = head_start.generation();
            let response = answer_live(bridge, request).await;
            head_start.answered(&path_and_query, generation, &response);
            response
        }
    };
    head_start.page_asked(&path_and_query, &headers, &response);
    response
}

// As the app starts, with the session's cookie in the jar: the questions
// the page asked last time as it opened, asked now (head_start.rs), the
// session check and the account first, the others once they are answered;
// without a session check to ask, the gateway's own early one. The tasks
// asking, for the tests to wait on.
#[cfg(any(target_os = "ios", test))]
pub fn ask_ahead(bridge: &Arc<Bridge>) -> Vec<tauri::async_runtime::JoinHandle<()>> {
    let Some(head_start) = bridge.head_start.as_ref().filter(|_| bridge.session_cookie().is_some()) else {
        let bridge = bridge.clone();
        return vec![tauri::async_runtime::spawn(async move { start_ahead(&bridge).await })];
    };
    let (check, others) = head_start.previous_questions();
    let mut tasks = Vec::new();
    if check.is_empty() {
        let early = bridge.clone();
        tasks.push(tauri::async_runtime::spawn(async move { start_ahead(&early).await }));
    }
    // The check and the account one after the other, as the page asks
    // them: the account reads the profile the check got.
    let mut chained = Vec::new();
    for question in check {
        let (sender, receiver) = tokio::sync::oneshot::channel();
        head_start.asking(&question, receiver);
        chained.push((question, sender));
    }
    if !chained.is_empty() {
        let bridge = bridge.clone();
        tasks.push(tauri::async_runtime::spawn(async move {
            for (question, sender) in chained {
                let _ = sender.send(asked_ahead(&bridge, &question).await);
            }
            if let Some(head_start) = &bridge.head_start {
                head_start.check_answered();
            }
        }));
    }
    for question in others {
        let (sender, receiver) = tokio::sync::oneshot::channel();
        head_start.asking(&question, receiver);
        let bridge = bridge.clone();
        tasks.push(tauri::async_runtime::spawn(async move {
            if let Some(head_start) = &bridge.head_start {
                head_start.after_the_check().await;
            }
            let _ = sender.send(asked_ahead(&bridge, &question).await);
        }));
    }
    tasks
}

// One question asked ahead, as the page would ask it.
#[cfg(any(target_os = "ios", test))]
async fn asked_ahead(bridge: &Bridge, question: &Question) -> http::Response<Vec<u8>> {
    let head_start = bridge.head_start.as_ref().expect("asked ahead with a head start");
    let generation = head_start.generation();
    let response = answer_live(bridge, question.request()).await;
    head_start.answered(&question.path, generation, &response);
    response
}

// A question the app asks for itself, not the page's (the iOS app's
// background check, ios_notifications.rs): answered as the page's, signed
// in again with the kept login when the session is gone, but past the head
// start, which is the page's.
#[cfg(any(target_os = "ios", test))]
pub async fn ask_for_the_app(bridge: &Bridge, path_and_query: &str) -> http::Response<Vec<u8>> {
    let request = http::Request::builder().method(Method::GET).uri(format!("tafac://localhost{path_and_query}")).body(Vec::new()).unwrap();
    answer_live(bridge, request).await
}

async fn answer_live(bridge: &Bridge, request: http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let (parts, body) = request.into_parts();
    let mut headers = parts.headers;
    // The WebView hands a request's body over whole, without saying its
    // length: a browser sends `Content-Length` on the wire, and the
    // gateway reads a JSON body only when one is said (as express.json
    // did). Without it, every mail action, the composer's send and draft
    // and an upload were refused as having no body.
    if !matches!(parts.method, Method::GET | Method::HEAD) && !headers.contains_key(CONTENT_LENGTH) && !headers.contains_key(TRANSFER_ENCODING) {
        headers.insert(CONTENT_LENGTH, HeaderValue::from(body.len()));
    }
    let outgoing = Outgoing {
        path: parts.uri.path_and_query().map(|value| value.as_str()).unwrap_or("/").to_string(),
        method: parts.method,
        headers,
        body: Bytes::from(body),
    };
    let path = parts.uri.path();

    if assets::is_asset(&outgoing.method, path) {
        if let Some(response) = asset(bridge, &outgoing, path).await {
            return response;
        }
    }

    if outgoing.method == Method::POST && path == signin::LOGIN_PATH {
        let response = ask(bridge, &outgoing, true).await;
        let university = header(&outgoing.headers, signin::UNIVERSITY_HEADER);
        bridge.signin.after_login(&outgoing.body, university, response.status().as_u16(), response.body()).await;
        if let Some(login) = signin::accepted(&outgoing.body, university, response.status().as_u16(), response.body()) {
            // Another session: the last check was the one before's.
            bridge.signed_in_as.forget();
            if let Some(offer) = &bridge.offer_login {
                offer(login);
            }
        }
        return response;
    }
    if outgoing.method == Method::POST && path == signin::LOGOUT_PATH {
        let reason = header(&outgoing.headers, signin::LOGOUT_REASON_HEADER);
        bridge.signin.before_logout(reason).await;
        if signin::logout_forgets(reason) {
            bridge.signed_in_as.forget();
        }
        return ask(bridge, &outgoing, true).await;
    }

    let mut round = bridge.signin.round();
    let mut response = ask(bridge, &outgoing, true).await;
    // Asked again after each sign-in that went through; a session that is
    // gone again each time isn't signed in to for ever (signin.rs: SETTLE).
    for _ in 0..MOST_SIGN_INS_A_REQUEST {
        if !says_signed_out(path, &response) {
            return session_checked(bridge, path, response);
        }
        match bridge.signin.again(round, |login| sign_in_again(bridge, login)).await {
            Again::Retry => {
                round = bridge.signin.round();
                response = ask(bridge, &outgoing, true).await;
            }
            Again::Later => return later(bridge, path, response),
            Again::GiveUp => {
                bridge.signed_in_as.forget();
                return response;
            }
        }
    }
    if says_signed_out(path, &response) {
        return later(bridge, path, response);
    }
    session_checked(bridge, path, response)
}

// How many times one request is asked again after a sign-in.
const MOST_SIGN_INS_A_REQUEST: usize = 2;

fn says_signed_out(path: &str, response: &http::Response<Vec<u8>>) -> bool {
    signin::says_signed_out(path, response.status().as_u16(), header(response.headers(), signin::SESSION_HEADER), response.body())
}

fn json_answer(status: u16, body: Vec<u8>) -> http::Response<Vec<u8>> {
    http::Response::builder()
        .status(status)
        .header(CONTENT_TYPE, "application/json; charset=utf-8")
        .header(CACHE_CONTROL, "no-store")
        .body(body)
        .unwrap()
}

// An answer that isn't a signed-out one. The session check's: one that
// says who is signed in is kept as the last; one the university couldn't
// answer (5xx) is answered with the last, while there is still a login or
// a session's cookie to be that student with.
fn session_checked(bridge: &Bridge, path: &str, response: http::Response<Vec<u8>>) -> http::Response<Vec<u8>> {
    if path != signin::SESSION_PATH {
        return response;
    }
    if response.status() == http::StatusCode::OK {
        bridge.signed_in_as.checked(response.body());
        return response;
    }
    let still_someone = bridge.signin.holds() != Holds::Nothing || bridge.session_cookie().is_some();
    match bridge.signed_in_as.session().filter(|_| response.status().is_server_error() && still_someone) {
        Some(last) => {
            eprintln!("[tafac] session: the check couldn't be made, answered with the last one");
            json_answer(200, last)
        }
        None => response,
    }
}

// The page's answer while the session is to be made again later
// (Again::Later): never that it is over.
//
//   the session check      the last one that said who is signed in. Without
//                          one (the app never saw a check answered), the
//                          answer as it is: the page shows its login form,
//                          and is told once the session is made
//   the universities' list with the university of that session, as while
//                          signed in
//   anything else          « not now »: 503, no word of a session. The page
//                          shows it as any service that didn't answer
fn later(bridge: &Bridge, path: &str, response: http::Response<Vec<u8>>) -> http::Response<Vec<u8>> {
    match path {
        signin::SESSION_PATH => match bridge.signed_in_as.session() {
            Some(last) => json_answer(200, last),
            None => response,
        },
        signin::UNIVERSITIES_PATH => {
            let university = bridge.signed_in_as.university().or_else(|| bridge.signin.kept().and_then(|login| login.university));
            let patched = university.and_then(|university| {
                let mut list: serde_json::Value = serde_json::from_slice(response.body()).ok()?;
                *list.get_mut("session")? = university.into();
                serde_json::to_vec(&list).ok()
            });
            match patched {
                Some(body) => {
                    let (mut parts, _) = response.into_parts();
                    parts.headers.remove(CONTENT_LENGTH);
                    http::Response::from_parts(parts, body)
                }
                None => response,
            }
        }
        _ => {
            let mut answer = json_answer(503, NOT_NOW.to_vec());
            answer.headers_mut().insert(RETRY_AFTER, HeaderValue::from_static("5"));
            answer
        }
    }
}

// The gateway's words for a service that didn't answer, and what tells
// this answer from one of its own.
const NOT_NOW: &[u8] = br#"{"error":"Service indisponible pour le moment","code":"signing_in"}"#;

// What tells the page that the session changed behind it: made again after
// it was answered « not now », or signed out after all. It asks again
// (src/sessionChanged.js).
pub const SESSION_CHANGED_SCRIPT: &str = "window.dispatchEvent(new CustomEvent('tafac:session-changed'))";

// The session owed made by itself: when the sign-in couldn't be made, it is
// tried again as its time comes (signin.rs: RETRY_AFTER), whether or not
// the page asks anything meanwhile. For as long as the app runs.
pub fn keep_signed_in(bridge: Arc<Bridge>) -> tauri::async_runtime::JoinHandle<()> {
    tauri::async_runtime::spawn(async move {
        loop {
            bridge.signin.owed().await;
            bridge.signin.catch_up(|login| sign_in_again(&bridge, login)).await;
        }
    })
}

fn path_of(outgoing: &Outgoing) -> &str {
    outgoing.path.split('?').next().unwrap_or_default()
}

// A request answered: by the gateway for the page's API, the session's
// cookie it sets or takes away going to the jar, not to the window; by the
// site for any other address. `with_cookies`: whether it goes with the
// session's cookie.
async fn ask(bridge: &Bridge, outgoing: &Outgoing, with_cookies: bool) -> http::Response<Vec<u8>> {
    let session_cookie = || bridge.session_cookie().filter(|_| with_cookies);
    let sent_with = session_cookie();
    let asked = Asked {
        method: &outgoing.method,
        path: path_of(outgoing),
        query: outgoing.path.split_once('?').map(|(_, query)| query),
        headers: &outgoing.headers,
        body: &outgoing.body,
        // One student, one process: no address to count sign-ins by.
        peer: None,
    };
    // No Node behind: the gateway never asks one.
    let no_node = |_| std::future::ready(NodeAnswer::None);
    if let Some(response) = bridge.gateway.answer(&asked, session_cookie, no_node).await {
        let (mut parts, body) = response.into_parts();
        keep_cookies(bridge, &parts.headers, sent_with.as_deref());
        parts.headers.remove(SET_COOKIE);
        return http::Response::from_parts(parts, body);
    }
    site_answer(bridge, &outgoing.method, &outgoing.path, &outgoing.headers).await
}

// The site's answer for an address outside the page's API, asked as the
// app's Node was: under the name localhost, the address the page is filled
// with (its links for previews, which the app never shows).
async fn site_answer(bridge: &Bridge, method: &Method, path: &str, headers: &HeaderMap) -> http::Response<Vec<u8>> {
    let mut headers = headers.clone();
    headers.insert(HOST, HeaderValue::from_static("localhost"));
    let Ok(uri) = path.parse::<http::Uri>() else {
        return http::Response::builder().status(400).body(Vec::new()).unwrap();
    };
    bridge.site.answer(method, &uri, &headers).await
}

// As the app starts: the session check the page is about to ask for, made
// while the page starts (the gateway's check_early).
pub async fn start_ahead(bridge: &Bridge) {
    bridge.gateway.check_early(bridge.session_cookie().as_deref()).await;
}

// An answer's cookies, kept in the jar. `sent_with`: the session cookie the
// request left with. An answer that takes the session's cookie away is
// about that session: when the jar holds another by now (the app signed in
// again meanwhile), that one stays.
fn keep_cookies(bridge: &Bridge, headers: &HeaderMap, sent_with: Option<&str>) {
    let name = bridge.gateway.cookie_name();
    let stale = |set_cookie: &&str| clears_cookie(set_cookie, name) && bridge.jar.get(name).as_deref() != sent_with;
    // Sorted out before the jar is opened: it is read to tell which.
    let kept: Vec<&str> = headers.get_all(SET_COOKIE).iter().filter_map(|value| value.to_str().ok()).filter(|set_cookie| !stale(set_cookie)).collect();
    bridge.jar.store(kept.into_iter());
}

// One of the page's built files, from memory; the first time, from the
// site, read whole whatever part the page wanted. None when the site has no
// such file to give whole: it answers the request itself.
async fn asset(bridge: &Bridge, outgoing: &Outgoing, path: &str) -> Option<http::Response<Vec<u8>>> {
    let range = header(&outgoing.headers, RANGE.as_str());
    if let Some(file) = bridge.assets.get(path) {
        return Some(assets::answer(&file, range));
    }
    let _one_at_a_time = bridge.assets.fetching.lock().await;
    if let Some(file) = bridge.assets.get(path) {
        return Some(assets::answer(&file, range));
    }
    let mut headers = outgoing.headers.clone();
    for name in [RANGE, IF_RANGE, IF_NONE_MATCH, IF_MODIFIED_SINCE] {
        headers.remove(name);
    }
    let response = site_answer(bridge, &Method::GET, &outgoing.path, &headers).await;
    if response.status() != http::StatusCode::OK {
        return None;
    }
    Some(assets::answer(&bridge.assets.keep(path, response), range))
}

fn header<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers.get(name).and_then(|value| value.to_str().ok())
}

// The kept login, sent as the page sends one, without the old session's
// cookie: tonAPI signs in, as for the page's own. Its answer's cookie goes
// to the jar: the session the retried requests then carry.
async fn sign_in_again(bridge: &Bridge, login: KeptLogin) -> Outcome {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    if let Some(value) = login.university.as_deref().and_then(|id| HeaderValue::from_str(id).ok()) {
        headers.insert(signin::UNIVERSITY_HEADER, value);
    }
    let outgoing = Outgoing {
        method: Method::POST,
        path: signin::LOGIN_PATH.to_string(),
        headers,
        body: Bytes::from(signin::login_request_body(&login)),
    };
    let response = ask(bridge, &outgoing, false).await;
    signin::outcome(response.status().as_u16(), response.body())
}

// What the app answers, through the bridge itself: the gateway's made-up
// campus, and a made-up build.
#[cfg(test)]
mod tests {
    use std::future::Future;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU32, Ordering};

    use tafac_gateway::testing::{campus, Campus, CODE, COOKIE_NAME, PASSWORD, STUDENT, STUDENT_WITH_CODE};
    use tafac_gateway::ANSWERED_BY;

    use super::*;

    const PAGE: &str = "<!doctype html><html><head><title>%LENT_APP_NAME%</title></head><body><div id=\"root\"></div></body></html>";
    const SCRIPT: &[u8] = b"console.log('the page')";

    fn block_on<F: Future>(future: F) -> F::Output {
        tauri::async_runtime::block_on(future)
    }

    fn scratch(name: &str) -> PathBuf {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        std::env::temp_dir().join(format!("tafac-bridge-test-{}-{}-{name}", std::process::id(), NEXT.fetch_add(1, Ordering::SeqCst)))
    }

    // A build as Vite writes it.
    fn build() -> PathBuf {
        let dist = scratch("dist");
        std::fs::create_dir_all(dist.join("assets")).unwrap();
        std::fs::write(dist.join("index.html"), PAGE).unwrap();
        std::fs::write(dist.join("assets").join("index-abc123.js"), SCRIPT).unwrap();
        dist
    }

    // A jar that holds the session cookie, as after a sign-in; an empty
    // one without.
    fn jar_with(session_cookie: Option<&str>) -> CookieJar {
        // No expiry: nothing is saved to the file.
        let jar = CookieJar::load(scratch("cookies.json"));
        if let Some(session_cookie) = session_cookie {
            jar.store([format!("{COOKIE_NAME}={session_cookie}; Path=/; HttpOnly").as_str()].into_iter());
        }
        jar
    }

    fn bridge_with(campus: &Campus, session_cookie: Option<&str>) -> Bridge {
        Bridge::new(campus.gateway(), Site::new(build(), Served::every()), jar_with(session_cookie), SignIn::new(None))
    }

    fn bridge(campus: &Campus, session_cookie: &str) -> Bridge {
        bridge_with(campus, Some(session_cookie))
    }

    // The app as it first opens: nobody signed in.
    fn signed_out_bridge(campus: &Campus) -> Bridge {
        bridge_with(campus, None)
    }

    fn ask(bridge: &Bridge, method: &str, path: &str) -> http::Response<Vec<u8>> {
        let request = http::Request::builder().method(method).uri(format!("tafac://localhost{path}")).body(Vec::new()).unwrap();
        block_on(forward(bridge, request))
    }

    // The page's sign-in, as src/entApi.js sends it.
    fn sign_in(bridge: &Bridge, username: &str, password: &str) -> http::Response<Vec<u8>> {
        sign_in_with(bridge, username, password, None)
    }

    // `code`: the one-time code of a sign-in with a second factor.
    fn sign_in_with(bridge: &Bridge, username: &str, password: &str, code: Option<&str>) -> http::Response<Vec<u8>> {
        let mut body = serde_json::json!({ "username": username, "password": password, "university": "univ-rennes" });
        if let Some(code) = code {
            body["otp"] = code.into();
        }
        let body = body.to_string();
        let request = http::Request::builder()
            .method("POST")
            .uri("tafac://localhost/__ent_auth/login")
            .header("content-type", "application/json")
            .body(body.into_bytes())
            .unwrap();
        block_on(forward(bridge, request))
    }

    // A mail action as the WebView hands it over: its JSON body whole, no
    // `Content-Length`. The gateway reads it all the same (the length said
    // here), and the webmail is asked.
    #[test]
    fn a_mail_action_with_a_body_the_webview_gave_no_length_is_read() {
        let campus = campus();
        let bridge = bridge(&campus, &campus.alive());
        let request = http::Request::builder()
            .method("POST")
            .uri("tafac://localhost/__ent_auth/mail/action")
            .header("content-type", "application/json")
            .body(br#"{"ids":["300"],"action":"read"}"#.to_vec())
            .unwrap();
        assert!(!request.headers().contains_key(CONTENT_LENGTH));
        let response = block_on(forward(&bridge, request));
        assert_eq!(response.status(), 200, "{}", String::from_utf8_lossy(response.body()));
        assert!(by_tonapi(&response));
        assert_eq!(campus.posted_to("/service/soap/MsgActionRequest"), 1);
    }

    fn by_tonapi(response: &http::Response<Vec<u8>>) -> bool {
        response.headers().contains_key(ANSWERED_BY)
    }

    fn json(response: &http::Response<Vec<u8>>) -> serde_json::Value {
        serde_json::from_slice(response.body()).unwrap()
    }

    #[test]
    fn a_sign_in_is_made_in_the_app_and_its_cookie_kept_from_the_window() {
        let campus = campus();
        let bridge = signed_out_bridge(&campus);
        let response = sign_in(&bridge, STUDENT, PASSWORD);
        assert_eq!(response.status(), 200);
        assert!(by_tonapi(&response));
        let answer = json(&response);
        assert_eq!((&answer["authenticated"], &answer["user"]), (&true.into(), &"jdoe".into()));
        // The cookie is the jar's: the window gets none.
        assert!(response.headers().get(SET_COOKIE).is_none());
        assert!(bridge.session_cookie().is_some_and(|cookie| cookie.starts_with("v1.")));
        // The login is kept to sign in again.
        assert!(bridge.signin.has_kept());
        // The password went from the app to the CAS.
        assert_eq!(campus.posted_to("/cas/login"), 1);

        // The session is one like any other, for every route.
        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/account")));
        // A route the page no longer asks: no route, the session kept.
        let gone = ask(&bridge, "GET", "/__ent_auth/planning");
        assert_eq!((gone.status().as_u16(), json(&gone)), (404, serde_json::json!({ "error": "Not found." })));
        assert!(bridge.session_cookie().is_some());
    }

    #[test]
    fn a_sign_in_the_cas_refuses_keeps_nothing() {
        let campus = campus();
        let bridge = signed_out_bridge(&campus);
        let response = sign_in(&bridge, STUDENT, "not-the-password");
        assert_eq!(response.status(), 401);
        assert_eq!(json(&response)["code"], "login_refused");
        assert_eq!(bridge.session_cookie(), None);
        assert!(!bridge.signin.has_kept());
    }

    #[test]
    fn a_second_factor_is_answered_in_the_app() {
        let campus = campus();
        let bridge = signed_out_bridge(&campus);
        // The CAS answers the password with its code page: a code is wanted,
        // and the student's only way to one left unasked. No session yet.
        let response = sign_in(&bridge, STUDENT_WITH_CODE, PASSWORD);
        assert!(by_tonapi(&response));
        assert_eq!(response.status(), 401);
        let answer = json(&response);
        assert_eq!((&answer["code"], &answer["mfa"]["sent"]), (&serde_json::json!("mfa_required"), &serde_json::json!("mail")));
        assert_eq!(bridge.session_cookie(), None);
        assert_eq!(campus.codes_sent().len(), 1);

        // The code: the session is made in the app, and a login that needed
        // a code isn't one the app keeps to sign in again by itself.
        let response = sign_in_with(&bridge, STUDENT_WITH_CODE, PASSWORD, Some(CODE));
        assert!(by_tonapi(&response));
        assert_eq!(response.status(), 200);
        assert!(bridge.session_cookie().is_some());
        assert!(!bridge.signin.has_kept());
    }

    #[test]
    fn a_session_found_expired_is_signed_in_again_without_the_page_seeing_it() {
        let campus = campus();
        let first = campus.alive();
        let bridge = bridge(&campus, &first);
        // The login the app kept at the student's sign-in.
        let kept = serde_json::json!({ "username": STUDENT, "password": PASSWORD, "university": "univ-rennes" }).to_string();
        block_on(bridge.signin.after_login(kept.as_bytes(), None, 200, br#"{"authenticated":true}"#));
        bridge.signin.held_a_while();
        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/grades")));

        // The CAS ended the session (Rennes' does, half an hour in).
        campus.cas_forgets();
        let deadlines = ask(&bridge, "GET", "/__ent_auth/moodle/deadlines");
        // The gateway found it expired, the bridge signed in again with the
        // kept login and asked again: the page gets the deadlines.
        assert_eq!(deadlines.status(), 200);
        assert!(by_tonapi(&deadlines));
        assert!(deadlines.headers().get(signin::SESSION_HEADER).is_none());
        let second = bridge.session_cookie().unwrap();
        assert_ne!(second, first);
        // Signed in again in the app: the password went to the CAS once.
        assert_eq!(campus.posted_to("/cas/login"), 1);
    }

    // A bridge that holds the student's login, kept at a sign-in made long
    // enough ago for its session to have held, and tries a sign-in owed
    // again within a few milliseconds. `password`: the one kept.
    fn bridge_keeping(campus: &Campus, session_cookie: Option<&str>, password: &str) -> Bridge {
        let signin = SignIn::new(None).retrying_after(&[std::time::Duration::from_millis(5)]);
        let bridge = Bridge::new(campus.gateway(), Site::new(build(), Served::every()), jar_with(session_cookie), signin);
        let kept = serde_json::json!({ "username": STUDENT, "password": password, "university": "univ-rennes" }).to_string();
        block_on(bridge.signin.after_login(kept.as_bytes(), None, 200, br#"{"authenticated":true}"#));
        bridge.signin.held_a_while();
        bridge
    }

    // The session is gone, as once the gateway found it expired: its
    // cookie taken from the jar.
    fn session_gone(bridge: &Bridge) {
        bridge.jar.store([format!("{COOKIE_NAME}=; Path=/; Max-Age=0").as_str()].into_iter());
        assert_eq!(bridge.session_cookie(), None);
    }

    // The sign-in owed, made as keep_signed_in makes it, once.
    fn catch_up(bridge: &Bridge) {
        block_on(async {
            tokio::time::timeout(std::time::Duration::from_secs(5), bridge.signin.owed()).await.expect("a sign-in owed");
            bridge.signin.catch_up(|login| sign_in_again(bridge, login)).await;
        });
    }

    #[test]
    fn a_session_that_cant_be_made_again_now_never_signs_the_page_out() {
        let campus = campus();
        let bridge = bridge_keeping(&campus, Some(&campus.alive()), PASSWORD);
        // The page's check, while all is well: who is signed in is kept.
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["user"], "jdoe");

        // The session ended, and the CAS doesn't answer (no network, the
        // university down): the sign-in can't be made.
        session_gone(&bridge);
        campus.cas_is_down(true);
        let grades = ask(&bridge, "GET", "/__ent_auth/grades");
        // « Not now », and no word of a session: the page stays as it is.
        assert_eq!(grades.status(), 503);
        assert_eq!(json(&grades)["code"], "signing_in");
        assert!(grades.headers().get(signin::SESSION_HEADER).is_none());
        // The page starting then (the app opened without a network) is
        // answered with the last check, and the university it was at.
        let session = ask(&bridge, "GET", "/__ent_auth/session");
        assert_eq!((session.status().as_u16(), &json(&session)["authenticated"], &json(&session)["user"]), (200, &true.into(), &"jdoe".into()));
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/universities"))["session"], "univ-rennes");
        // A change the page asks for isn't lost in a sign-out either.
        let request = http::Request::builder()
            .method("POST")
            .uri("tafac://localhost/__ent_auth/mail/action")
            .header("content-type", "application/json")
            .body(br#"{"ids":["300"],"action":"read"}"#.to_vec())
            .unwrap();
        assert_eq!(block_on(forward(&bridge, request)).status(), 503);
        // The login is still there, and nothing was posted to a CAS that
        // was down more than once in that burst.
        assert!(bridge.signin.has_kept());

        // The university answers again: signed in by itself, and the
        // page's next question is answered.
        campus.cas_is_down(false);
        catch_up(&bridge);
        assert!(bridge.session_cookie().is_some());
        let grades = ask(&bridge, "GET", "/__ent_auth/grades");
        assert_eq!(grades.status(), 200);
        assert!(by_tonapi(&grades));
    }

    #[test]
    fn the_sign_in_owed_is_made_by_itself_while_the_page_asks_nothing() {
        let campus = campus();
        let bridge = Arc::new(bridge_keeping(&campus, None, PASSWORD));
        campus.cas_is_down(true);
        assert_eq!(ask(&bridge, "GET", "/__ent_auth/account").status(), 503);
        let keeper = keep_signed_in(bridge.clone());
        campus.cas_is_down(false);
        // No question of the page's: the session is there a moment later.
        block_on(async {
            for _ in 0..200 {
                if bridge.session_cookie().is_some() {
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            }
        });
        keeper.abort();
        assert!(bridge.session_cookie().is_some());
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], true);
    }

    #[test]
    fn a_login_the_university_no_longer_takes_signs_the_page_out() {
        let campus = campus();
        // The password changed at the university since it was kept.
        let bridge = bridge_keeping(&campus, Some(&campus.alive()), "the-old-password");
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["user"], "jdoe");
        session_gone(&bridge);
        let account = ask(&bridge, "GET", "/__ent_auth/account");
        // Refused: forgotten, and the signed-out answer goes to the page.
        assert_eq!(account.headers()[signin::SESSION_HEADER], "expired");
        assert!(!bridge.signin.has_kept());
        assert_eq!(bridge.signed_in_as.session(), None);
        // The page's next start is on its login form.
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], false);
        assert_eq!(campus.posted_to("/cas/login"), 1);
    }

    #[test]
    fn a_session_check_the_university_cant_answer_is_answered_with_the_last_one() {
        let campus = campus();
        let cookie = campus.alive();
        let bridge = bridge(&campus, &cookie);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["user"], "jdoe");
        // The app opened without a network: the portal no longer knows its
        // cookies, the CAS doesn't answer. Not an end.
        campus.portal_forgets();
        campus.cas_is_down(true);
        let session = ask(&bridge, "GET", "/__ent_auth/session");
        assert_eq!((session.status().as_u16(), &json(&session)["authenticated"], &json(&session)["user"]), (200, &true.into(), &"jdoe".into()));
        assert_eq!(bridge.session_cookie().as_deref(), Some(cookie.as_str()));
        // Nobody to be: the check's own answer.
        session_gone(&bridge);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], false);
    }

    #[test]
    fn the_students_own_sign_out_forgets_who_was_signed_in() {
        let campus = campus();
        let bridge = bridge_keeping(&campus, Some(&campus.alive()), PASSWORD);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["user"], "jdoe");
        assert!(bridge.signed_in_as.session().is_some());
        assert!(by_tonapi(&ask(&bridge, "POST", "/__ent_auth/logout")));
        assert_eq!(bridge.signed_in_as.session(), None);
        assert!(!bridge.signin.has_kept());
        // Signed out for good, whatever the university says: nothing owed.
        campus.cas_is_down(true);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], false);
        assert_eq!(campus.posted_to("/cas/login"), 0);
    }

    // The iOS app's offer to save a login (ios.rs): what it is handed.
    fn offering_bridge(campus: &Campus, session_cookie: Option<&str>) -> (Bridge, Arc<std::sync::Mutex<Vec<AcceptedLogin>>>) {
        let offered = Arc::new(std::sync::Mutex::new(Vec::new()));
        let kept = offered.clone();
        let bridge = bridge_with(campus, session_cookie).offering_logins(move |login| kept.lock().unwrap().push(login));
        (bridge, offered)
    }

    #[test]
    fn a_login_the_university_accepts_is_offered_once_with_its_university() {
        let campus = campus();
        let (bridge, offered) = offering_bridge(&campus, None);
        assert_eq!(sign_in(&bridge, STUDENT, "not-the-password").status(), 401);
        assert!(offered.lock().unwrap().is_empty());
        assert_eq!(sign_in(&bridge, STUDENT, PASSWORD).status(), 200);
        let expected = AcceptedLogin { username: STUDENT.into(), password: PASSWORD.into(), university: Some("univ-rennes".into()) };
        assert_eq!(*offered.lock().unwrap(), [expected]);
        // Other requests offer nothing.
        ask(&bridge, "GET", "/__ent_auth/account");
        assert_eq!(offered.lock().unwrap().len(), 1);
    }

    #[test]
    fn a_login_with_a_code_is_offered_once_the_code_went_through() {
        let campus = campus();
        let (bridge, offered) = offering_bridge(&campus, None);
        assert_eq!(sign_in(&bridge, STUDENT_WITH_CODE, PASSWORD).status(), 401);
        assert!(offered.lock().unwrap().is_empty());
        assert_eq!(sign_in_with(&bridge, STUDENT_WITH_CODE, PASSWORD, Some(CODE)).status(), 200);
        assert_eq!(offered.lock().unwrap().iter().map(|login| login.username.as_str()).collect::<Vec<_>>(), [STUDENT_WITH_CODE]);
    }

    #[test]
    fn signing_in_again_with_the_kept_login_offers_nothing() {
        let campus = campus();
        let (bridge, offered) = offering_bridge(&campus, Some(&campus.alive()));
        let kept = serde_json::json!({ "username": STUDENT, "password": PASSWORD, "university": "univ-rennes" }).to_string();
        block_on(bridge.signin.after_login(kept.as_bytes(), None, 200, br#"{"authenticated":true}"#));
        bridge.signin.held_a_while();
        campus.cas_forgets();
        assert_eq!(ask(&bridge, "GET", "/__ent_auth/moodle/deadlines").status(), 200);
        assert_eq!(campus.posted_to("/cas/login"), 1);
        assert!(offered.lock().unwrap().is_empty());
    }

    #[test]
    fn an_answer_about_a_session_gone_since_leaves_the_new_ones_cookie() {
        let campus = campus();
        let current = campus.alive();
        let bridge = bridge(&campus, &current);
        // A request left with the old session's cookie; the app signed in
        // again before its answer came, and the answer takes « the »
        // session's cookie away.
        let mut headers = HeaderMap::new();
        headers.append(SET_COOKIE, HeaderValue::from_str(&format!("{COOKIE_NAME}=; Path=/; Max-Age=0")).unwrap());
        keep_cookies(&bridge, &headers, Some("v1.the.old.session"));
        assert_eq!(bridge.session_cookie().as_deref(), Some(current.as_str()));
        // The same answer to a request of the session there is.
        keep_cookies(&bridge, &headers, Some(&current));
        assert_eq!(bridge.session_cookie(), None);
    }

    #[test]
    fn a_session_is_answered_in_the_app() {
        let campus = campus();
        let bridge = bridge(&campus, &campus.alive());

        let session = ask(&bridge, "GET", "/__ent_auth/session");
        assert!(by_tonapi(&session));
        let answer = json(&session);
        assert_eq!((&answer["authenticated"], &answer["user"], &answer["sessionSource"]), (&true.into(), &"jdoe".into(), &"cookie".into()));
        // Whether the statistics are on is said here too (the campus's
        // gateway has no key for them).
        assert_eq!(answer["analyticsEnabled"], false);
        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/account")));
    }

    #[test]
    fn a_moved_routes_error_is_answered_in_the_app_too() {
        let campus = campus();
        // The portal answers for another name than the session's: nobody's
        // answer, and the route's error, worded in the app as Node worded
        // its own.
        let someone_else = campus.cookie(serde_json::json!({}), &[("JSESSIONID", "someone-else")]);
        let bridge = bridge(&campus, &someone_else);
        for path in ["/__ent_auth/session", "/__ent_auth/account"] {
            let response = ask(&bridge, "GET", path);
            assert!(by_tonapi(&response), "{path}");
            assert_eq!(response.status(), 500, "{path}");
            assert_eq!(response.body(), br#"{"error":"Service indisponible pour le moment"}"#, "{path}");
        }
        // A parameter Node's own route refused, in its words.
        let refused = ask(&bridge, "GET", "/__ent_auth/grades/semester/abc");
        assert!(by_tonapi(&refused));
        assert_eq!(refused.status(), 400);
        assert_eq!(refused.body(), br#"{"error":"Invalid semester id."}"#);

        // Nothing says the session is over: it is kept, nobody signs in
        // again.
        assert_eq!(bridge.session_cookie().as_deref(), Some(someone_else.as_str()));
        assert_eq!(campus.posted_to("/cas/login"), 0);
    }

    #[test]
    fn a_session_the_gateway_doesnt_hold_is_nobodys() {
        let campus = campus();
        // The demo account's session, from when Node served it: nobody's.
        let demo = campus.cookie(serde_json::json!({ "mode": "demo" }), &[]);
        let bridge = bridge(&campus, &demo);

        let session = ask(&bridge, "GET", "/__ent_auth/session");
        assert!(by_tonapi(&session));
        assert_eq!((&json(&session)["authenticated"], &json(&session)["university"]), (&false.into(), &"univ-rennes".into()));
        let account = ask(&bridge, "GET", "/__ent_auth/account");
        assert_eq!(json(&account), serde_json::json!({ "authenticated": false, "account": null, "sessionMode": null }));
        assert_eq!(account.headers()[signin::SESSION_HEADER], "expired");
        assert!(campus.seen.lock().unwrap().is_empty());
    }

    #[test]
    fn every_request_is_answered_in_the_app() {
        let campus = campus();
        let bridge = bridge(&campus, &campus.alive());
        // The page's API: no route, the portal proxy's refusal, the list of
        // universities, another method.
        for (method, path, status) in [
            ("POST", "/__ent_auth/ade/upcoming", 404),
            ("GET", "/__ent_proxy/api/v4-3/dlm/layout.json", 403),
            ("GET", "/__ent_auth/universities", 200),
            ("POST", "/__ent_auth/session", 404),
        ] {
            let response = ask(&bridge, method, path);
            assert!(by_tonapi(&response), "{method} {path}");
            assert_eq!(response.status().as_u16(), status, "{method} {path}");
        }
        let universities = json(&ask(&bridge, "GET", "/__ent_auth/universities"));
        assert_eq!((&universities["mode"], &universities["session"], universities["universities"].as_array().unwrap().len()), (&"multi".into(), &"univ-rennes".into(), 3));

        // The page itself, at the app's addresses, Tafac's own.
        for path in ["/login", "/"] {
            let page = ask(&bridge, "GET", path);
            assert_eq!(page.status(), 200, "{path}");
            assert_eq!(page.headers()["content-type"], "text/html; charset=utf-8", "{path}");
            assert!(String::from_utf8_lossy(page.body()).contains("<title>Tafac</title>"), "{path}");
        }
        // Anything else: Express's 404, as the app's Node said it.
        assert_eq!(ask(&bridge, "POST", "/").status(), 404);
        assert!(campus.seen.lock().unwrap().is_empty());
    }

    #[test]
    fn the_pages_files_are_read_once_and_kept() {
        let campus = campus();
        let bridge = signed_out_bridge(&campus);
        let whole = ask(&bridge, "GET", "/assets/index-abc123.js");
        assert_eq!((whole.status().as_u16(), whole.body().as_slice()), (200, SCRIPT));
        assert_eq!(whole.headers()["content-type"], "text/javascript; charset=utf-8");
        assert!(bridge.assets.get("/assets/index-abc123.js").is_some());
        // A part, from memory.
        let request = http::Request::builder().uri("tafac://localhost/assets/index-abc123.js").header("range", "bytes=0-6").body(Vec::new()).unwrap();
        let part = block_on(forward(&bridge, request));
        assert_eq!((part.status().as_u16(), part.body().as_slice()), (206, &b"console"[..]));
        // A file the build hasn't: the page, not kept.
        assert_eq!(ask(&bridge, "GET", "/assets/gone-123.js").headers()["content-type"], "text/html; charset=utf-8");
        assert!(bridge.assets.get("/assets/gone-123.js").is_none());
    }

    #[test]
    fn asked_ahead_as_the_app_starts_the_first_check_asks_nobody() {
        let campus = campus();
        let bridge = bridge(&campus, &campus.alive());
        block_on(start_ahead(&bridge));
        // The portal, once.
        let portal = campus.paths().len();
        assert_eq!(portal, 1);

        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/session")));
        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/account")));
        assert_eq!(campus.paths().len(), portal);
    }

    // The app's first launch with a head start, signed in: the page asks
    // its session check, its account and its grades, which are saved as
    // the launch's questions, the check and the account as the last
    // session. The folder they are saved in.
    fn first_launch(campus: &Campus, cookie: &str) -> PathBuf {
        let dir = scratch("head-start");
        std::fs::create_dir_all(&dir).unwrap();
        let bridge = Arc::new(bridge(campus, cookie).with_head_start(&dir));
        for task in ask_ahead(&bridge) {
            block_on(task).unwrap();
        }
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], true);
        assert_eq!(ask(&bridge, "GET", "/__ent_auth/account").status(), 200);
        assert_eq!(ask(&bridge, "GET", "/__ent_auth/grades").status(), 200);
        assert!(bridge.head_start.as_ref().unwrap().saved().contains(&"/__ent_auth/session".to_string()));
        dir
    }

    // The app opened again: a gateway that holds nothing yet.
    fn next_launch(campus: &Campus, cookie: &str, dir: &Path) -> (Arc<Bridge>, Vec<tauri::async_runtime::JoinHandle<()>>) {
        let bridge = Arc::new(bridge(campus, cookie).with_head_start(dir));
        let tasks = ask_ahead(&bridge);
        (bridge, tasks)
    }

    #[test]
    fn the_last_session_is_answered_at_once_while_it_is_checked_behind() {
        let campus = campus();
        let cookie = campus.alive();
        let dir = first_launch(&campus, &cookie);

        // The portal no longer knows its cookies and the CAS is down: the
        // check behind can't answer, the page is answered all the same.
        campus.portal_forgets();
        campus.cas_is_down(true);
        let (bridge, tasks) = next_launch(&campus, &cookie, &dir);
        let session = ask(&bridge, "GET", "/__ent_auth/session");
        assert_eq!((session.status(), json(&session)["authenticated"].clone(), json(&session)["user"].clone()), (http::StatusCode::OK, true.into(), "jdoe".into()));
        assert_eq!(ask(&bridge, "GET", "/__ent_auth/account").status(), 200);
        for task in tasks {
            block_on(task).unwrap();
        }
        // A check that couldn't be made isn't an end: the last session stays.
        assert!(bridge.head_start.as_ref().unwrap().saved().contains(&"/__ent_auth/session".to_string()));
        // Answered at once the first time only: the page's next check is the
        // one made behind.
        assert_ne!(ask(&bridge, "GET", "/__ent_auth/session").status(), 200);
    }

    #[test]
    fn the_questions_asked_last_time_are_asked_as_the_app_starts() {
        let campus = campus();
        let cookie = campus.alive();
        let dir = first_launch(&campus, &cookie);
        let before = campus.paths().len();

        let (bridge, tasks) = next_launch(&campus, &cookie, &dir);
        for task in tasks {
            block_on(task).unwrap();
        }
        // The check went to the portal before the grades went to ScoDoc.
        let asked: Vec<String> = campus.paths()[before..].to_vec();
        let check = asked.iter().position(|path| path == "/api/v5-1/userinfo").unwrap();
        let grades = asked.iter().position(|path| path.starts_with("/scodoc")).unwrap();
        assert!(check < grades, "{asked:?}");

        // All asked before the page asks anything: its questions are
        // answered without asking the university again.
        let asked = campus.paths().len();
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], true);
        assert_eq!(ask(&bridge, "GET", "/__ent_auth/account").status(), 200);
        // The grades: the last ones at once, marked old; the page's
        // `?fresh=1` gets the ones asked ahead.
        let old = ask(&bridge, "GET", "/__ent_auth/grades");
        assert_eq!((old.status(), old.headers().get(head_start::REFRESHING_HEADER).map(|value| value.as_bytes())), (http::StatusCode::OK, Some(&b"1"[..])));
        let fresh = ask(&bridge, "GET", "/__ent_auth/grades?fresh=1");
        assert_eq!(fresh.status(), 200);
        assert!(by_tonapi(&fresh));
        assert!(fresh.headers().get(head_start::REFRESHING_HEADER).is_none());
        assert_eq!(campus.paths().len(), asked);
        // Taken once: the page's next question goes to the gateway (which
        // has the grades just read, fresh).
        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/grades?fresh=1")));
    }

    #[test]
    fn the_students_photo_is_given_at_once_as_it_was_last() {
        let campus = campus();
        campus.scodoc_has_a_photo(true);
        let cookie = campus.alive();
        let dir = scratch("head-start");
        std::fs::create_dir_all(&dir).unwrap();
        let first = Arc::new(bridge(&campus, &cookie).with_head_start(&dir));
        for task in ask_ahead(&first) {
            block_on(task).unwrap();
        }
        assert_eq!(json(&ask(&first, "GET", "/__ent_auth/session"))["authenticated"], true);
        let meta = ask(&first, "GET", "/__ent_auth/student-pic?meta=1&ts=1795680000000");
        let photo = ask(&first, "GET", "/__ent_auth/student-pic?ts=1795680000001");
        assert_eq!((meta.status(), photo.status()), (http::StatusCode::OK, http::StatusCode::OK));

        // The next launch: the same photo and its type, before anything is
        // asked, whatever ScoDoc says by then.
        campus.scodoc_has_a_photo(false);
        let (bridge, tasks) = next_launch(&campus, &cookie, &dir);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], true);
        let given_meta = ask(&bridge, "GET", "/__ent_auth/student-pic?meta=1&ts=1795680009000");
        let given = ask(&bridge, "GET", "/__ent_auth/student-pic?ts=1795680009001");
        assert_eq!(given_meta.body(), meta.body());
        assert_eq!((given.body(), given.headers().get(CONTENT_TYPE)), (photo.body(), photo.headers().get(CONTENT_TYPE)));
        assert!(given.headers().get(head_start::REFRESHING_HEADER).is_none());
        for task in tasks {
            block_on(task).unwrap();
        }
    }

    #[test]
    fn a_check_behind_that_finds_the_session_over_forgets_the_last_one() {
        let campus = campus();
        let cookie = campus.alive();
        let dir = first_launch(&campus, &cookie);

        // The session ended at the CAS, and no login is kept to sign in
        // again: the page is first answered with the last session, then
        // with the end of it.
        campus.portal_forgets();
        campus.cas_forgets();
        let (bridge, tasks) = next_launch(&campus, &cookie, &dir);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], true);
        for task in tasks {
            block_on(task).unwrap();
        }
        assert!(bridge.head_start.as_ref().unwrap().saved().is_empty());
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], false);
        // The launch after it asks the university again.
        let (bridge, _) = next_launch(&campus, &cookie, &dir);
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], false);
    }

    #[test]
    fn a_sign_out_forgets_the_last_session() {
        let campus = campus();
        let cookie = campus.alive();
        let dir = first_launch(&campus, &cookie);
        let (bridge, tasks) = next_launch(&campus, &cookie, &dir);
        for task in tasks {
            block_on(task).unwrap();
        }
        assert!(by_tonapi(&ask(&bridge, "POST", "/__ent_auth/logout")));
        assert!(bridge.head_start.as_ref().unwrap().saved().is_empty());
        // Nothing is answered for a session gone: no cookie, nobody.
        assert_eq!(json(&ask(&bridge, "GET", "/__ent_auth/session"))["authenticated"], false);
    }

    #[test]
    fn a_sign_out_is_answered_in_the_app() {
        let campus = campus();
        let cookie = campus.alive();
        let bridge = bridge(&campus, &cookie);
        assert!(by_tonapi(&ask(&bridge, "GET", "/__ent_auth/session")));

        let response = ask(&bridge, "POST", "/__ent_auth/logout");
        assert!(by_tonapi(&response));
        assert_eq!(response.body(), br#"{"authenticated":false}"#);
        assert!(!campus.cas_knows_the_ticket());
        // The jar lost the cookie, and the gateway the session: even with
        // the cookie put back (a copy kept), nobody is signed in.
        assert_eq!(bridge.session_cookie(), None);
        bridge.jar.store([format!("{COOKIE_NAME}={cookie}; Path=/").as_str()].into_iter());
        let session = ask(&bridge, "GET", "/__ent_auth/session");
        assert!(by_tonapi(&session));
        assert_eq!(json(&session)["authenticated"], false);
    }
}
