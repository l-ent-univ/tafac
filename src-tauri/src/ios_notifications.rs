// The iOS app's notifications, the system's side: a new grade, absence,
// mail or Moodle work, or a change in the timetable, told while the app is
// closed (notifications.rs says what is told, and
// what was seen).
//
// The check runs in the background, when iOS wakes the app for it
// (plugins/notifications: BGAppRefreshTask). iOS decides when: never before
// the half hour the app asks for, often hours later, more for an app the
// student opens often, not at all with Réglages › Général › Actualisation
// en arrière-plan off, in Low Power Mode, or once the student has swiped
// the app away. So a notification may come late, never at the minute.
// Each wake-up gives the app about 30 s: the check asks the university as
// the page would (the bridge: signed in again with the kept login when the
// CAS ended the session), ends after CHECK_AT_MOST whatever it got, posts
// what is new, and asks for the next wake-up.
//
// An account that signs in with a one-time code (double authentication)
// can't be checked: its login isn't kept (signin.rs), and only the student
// can sign in again. The page says so from what the app tells it.
//
// The page's route (Réglages › Notifications, src/iosNotifications.js):
//
//   POST /__ios/notifications  {}: what there is
//                              { grades?, absences?, mail?, moodle?,
//                              planning?: bool }: a choice; switched on,
//                              the system's permission is asked first (its
//                              sheet, once), and the choice stays off
//                              without it
//                              { planningResources: [id] }: the student's
//                              groups, which the timetable is looked at for
//                              (the page says them as it has them)
//                              { openSettings: true }: the app's page in
//                              the iPhone's Réglages opens, where the
//                              notifications and the background refresh
//                              are switched back on (« Ouvrir les
//                              Réglages », where the system refused)
//   → 200 { available, secondFactor, permission, refresh, grades,
//           absences, mail, moodle, planning }
//
//   available     whether the app can check in the background: a login
//                 kept to sign in again
//   secondFactor  the session was made with a one-time code, so nothing
//                 is kept (signin.rs' mark)
//   permission    "granted" | "denied" | "undetermined"
//   refresh       the system's background refresh: "available" |
//                 "denied" | "restricted"
//   grades, …     the student's choices
//
// Like the app's other routes (ios_chrome.rs), it asks for a header no
// link, image or form can send.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use serde::Deserialize;
use serde_json::json;
use tauri::{AppHandle, Manager, Wry};

use crate::bridge::Bridge;
use crate::notifications::{self, Checked, Chosen, Kind, Notifications};
use crate::signin;

type Plugin = tauri_plugin_notifications::Notifications<Wry>;

pub const PATH: &str = "/__ios/notifications";
const REQUIRED_HEADER: &str = "x-tafac-ios";
// The system's time for a check is about 30 s.
const CHECK_AT_MOST: Duration = Duration::from_secs(25);
// The mark of a session made with a code, in the app's data folder.
pub const CODE_MARK: &str = "signed-in-with-code";

// Whether the app is on screen: the page's answers count as seen only then
// (notifications.rs). Off until the system says otherwise: a wake-up in
// the background starts the page too.
static ACTIVE: AtomicBool = AtomicBool::new(false);

// As the app starts: what was chosen, the plugin heard, the next wake-up
// asked for (or none).
pub fn start(app: &AppHandle, data_dir: &Path) {
    app.manage(Arc::new(Notifications::load(data_dir)));
    let handle = app.clone();
    // Not on the main thread: the plugin's answers are waited for.
    tauri::async_runtime::spawn_blocking(move || {
        let listening = handle.clone();
        if let Err(error) = handle.state::<Plugin>().listen(move |message| heard(&listening, message)) {
            eprintln!("[tafac] notifications: not listening: {error}");
        }
        // A credential store that can't be read now (the app started in
        // the background, the phone locked) says nothing of who is signed
        // in: the wake-ups asked for stay as they are.
        if bridge(&handle).signin.holds() != signin::Holds::Unknown {
            schedule(&handle, chosen(&handle).any());
        }

        // Development: TAFAC_NOTIFICATIONS_CHECK=1 checks a few seconds in,
        // as a wake-up would (the simulator has no background refresh), and
        // TAFAC_NOTIFICATIONS_SAMPLE=1 posts two made-up notifications the
        // way a check's are posted.
        #[cfg(debug_assertions)]
        {
            if std::env::var_os("TAFAC_NOTIFICATIONS_CHECK").is_some() {
                std::thread::sleep(Duration::from_secs(10));
                heard(&handle, json!({ "kind": "check", "task": 0 }));
            }
            if std::env::var_os("TAFAC_NOTIFICATIONS_SAMPLE").is_some() {
                std::thread::sleep(Duration::from_secs(10));
                sample(&handle);
            }
        }
    });
}

fn plugin(app: &AppHandle) -> tauri::State<'_, Plugin> {
    app.state::<Plugin>()
}

fn store(app: &AppHandle) -> Arc<Notifications> {
    app.state::<Arc<Notifications>>().inner().clone()
}

fn bridge(app: &AppHandle) -> Arc<Bridge> {
    app.state::<Arc<Bridge>>().inner().clone()
}

fn owner(app: &AppHandle) -> Option<String> {
    bridge(app).signin.kept().map(|login| notifications::owner(&login))
}

fn chosen(app: &AppHandle) -> notifications::Choices {
    store(app).choices(owner(app).as_deref())
}

// Blocks until the plugin answers: never on the main thread.
fn schedule(app: &AppHandle, on: bool) {
    if let Err(error) = plugin(app).schedule(on) {
        eprintln!("[tafac] notifications: wake-up not asked: {error}");
    }
}

#[derive(Deserialize)]
struct Message {
    kind: String,
    #[serde(default)]
    task: u64,
    #[serde(default)]
    active: bool,
}

// What the plugin says (src/lib.rs of the plugin).
fn heard(app: &AppHandle, message: serde_json::Value) {
    let Ok(message) = serde_json::from_value::<Message>(message) else { return };
    match message.kind.as_str() {
        "active" => {
            ACTIVE.store(message.active, Ordering::SeqCst);
            // On screen again: a sign-in that waited for the network is
            // tried now (signin.rs).
            if message.active {
                bridge(app).signin.nudge();
            }
        }
        "check" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                let (bridge, store) = (bridge(&app), store(&app));
                let checked = tokio::time::timeout(CHECK_AT_MOST, notifications::check(&bridge, &store)).await;
                let ended = checked.is_ok();
                let Checked { notices, on } = checked.unwrap_or(Checked { notices: Vec::new(), on: true });
                #[cfg(debug_assertions)]
                eprintln!("[tafac] notifications: checked ({} to tell{})", notices.len(), if ended { "" } else { ", out of time" });
                let _ = tauri::async_runtime::spawn_blocking(move || {
                    if let Err(error) = plugin(&app).finish(message.task, &notices, ended) {
                        eprintln!("[tafac] notifications: check not ended: {error}");
                    }
                    // Nothing left to check (a choice off, a sign-out, an
                    // account with a code): no next wake-up.
                    if !on {
                        schedule(&app, false);
                    }
                })
                .await;
            });
        }
        _ => {}
    }
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Asked {
    #[serde(flatten)]
    chosen: Chosen,
    planning_resources: Option<Vec<String>>,
    open_settings: bool,
}

pub async fn handle(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    if request.method() != http::Method::POST || !request.headers().contains_key(REQUIRED_HEADER) {
        return http::Response::builder().status(404).body(Vec::new()).unwrap();
    }
    let asked: Asked = serde_json::from_slice(request.body()).unwrap_or_default();
    let app = app.clone();
    // The permission's sheet waits for the student: off the scheme's tasks.
    let answer = tauri::async_runtime::spawn_blocking(move || answer(&app, asked)).await.unwrap_or_else(|_| json!({}));
    http::Response::builder()
        .status(200)
        .header(http::header::CONTENT_TYPE, "application/json")
        .header(http::header::CACHE_CONTROL, "no-store")
        .body(serde_json::to_vec(&answer).unwrap_or_default())
        .unwrap()
}

fn answer(app: &AppHandle, asked: Asked) -> serde_json::Value {
    if asked.open_settings {
        if let Err(error) = plugin(app).open_settings() {
            eprintln!("[tafac] notifications: Réglages not opened: {error}");
        }
    }
    let owner = owner(app);
    if let (Some(owner), Some(resources)) = (owner.as_deref(), asked.planning_resources) {
        store(app).planning_resources(owner, resources);
    }
    let switching_on = owner.is_some() && asked.chosen.switches_on();
    let system = plugin(app).permission(switching_on).unwrap_or_else(|error| {
        eprintln!("[tafac] notifications: permission unknown: {error}");
        json!({})
    });
    let permission = system.get("permission").and_then(|value| value.as_str()).unwrap_or("undetermined").to_string();
    let mut choices = chosen(app);
    if let Some(owner) = owner.as_deref().filter(|_| asked.chosen.any()) {
        // Without the permission, a choice switched on stays off.
        choices = store(app).choose(owner, asked.chosen.allowed(permission == "granted"));
        schedule(app, choices.any());
    }
    let signin = &bridge(app).signin;
    json!({
        "available": owner.is_some(),
        "secondFactor": owner.is_none() && signin.signed_in_with_code(),
        "permission": permission,
        "refresh": system.get("refresh").and_then(|value| value.as_str()).unwrap_or("available"),
        "grades": choices.grades,
        "absences": choices.absences,
        "mail": choices.mail,
        "moodle": choices.moodle,
        "planning": choices.planning,
    })
}

// Before a request of the page's goes to the bridge: the student's own
// sign-out forgets their choices and what they saw, and the wake-ups stop.
pub fn before(app: &AppHandle, request: &http::Request<Vec<u8>>) {
    if request.method() != http::Method::POST || request.uri().path() != signin::LOGOUT_PATH {
        return;
    }
    let reason = request.headers().get(signin::LOGOUT_REASON_HEADER).and_then(|value| value.to_str().ok());
    if signin::logout_forgets(reason) {
        store(app).forget();
        let app = app.clone();
        tauri::async_runtime::spawn_blocking(move || schedule(&app, false));
    }
}

// The page's answer to `path_and_query`: while the app is on screen, what
// it shows is seen.
pub fn page_answered(app: &AppHandle, path_and_query: &str, response: &http::Response<Vec<u8>>) {
    if !ACTIVE.load(Ordering::SeqCst) || response.status() != http::StatusCode::OK {
        return;
    }
    let Some(owner) = owner(app) else { return };
    for kind in Kind::of_question(path_and_query) {
        store(app).found(&owner, *kind, response.body());
    }
    if let Some((from, to, resources)) = notifications::timetable_question(path_and_query) {
        store(app).timetable_found(&owner, (from, to, &resources), response.body(), chrono::Utc::now(), false);
    }
}

// Development: two made-up notifications, posted as a check's are, the
// permission asked first.
#[cfg(debug_assertions)]
fn sample(app: &AppHandle) {
    let _ = plugin(app).permission(true);
    let notices = vec![
        notifications::Notice { id: "sample-grade".into(), title: "Nouvelle note en R5.07".into(), body: "Contrôle 2".into(), target: "grades".into() },
        notifications::Notice { id: "sample-mail".into(), title: "Scolarité".into(), body: "Calendrier des jurys".into(), target: "mail".into() },
    ];
    if let Err(error) = plugin(app).finish(0, &notices, true) {
        eprintln!("[tafac] notifications: sample not posted: {error}");
    }
}
