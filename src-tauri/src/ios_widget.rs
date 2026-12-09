// The home screen's « Prochains cours » widget (gen/apple/TafacWidget, a
// WidgetKit extension): what it shows comes from here, as the page has it.
//
// The page gives the classes each time it has fresh ones from the planning,
// and says to forget them on sign-out (src/iosWidget.js):
//
//   POST /__ios/widget  { classes: [{ start, end, title, room?, accent,
//                       accentDark }], through, loadedAt }: 204
//   POST /__ios/widget  { clear: true }: 204
//
// Times in milliseconds since 1970; `through` is the end of the window the
// page asked the planning for (past it the widget knows nothing), the
// accents "#rrggbb" (src/eventAccents.js). The student's own sign-out
// seen by the app (ios.rs, `before`) forgets them too, whatever the page
// says.
//
// What is kept is checked and made small here (`snapshot`), then written by
// the widget plugin (plugins/widget) into the App Group's folder the
// extension reads, and the widget is asked to draw again. Its timeline moves
// on by itself as the classes pass: the app needn't run.
#![cfg_attr(not(target_os = "ios"), allow(dead_code))]

use serde::{Deserialize, Serialize};

pub const PATH: &str = "/__ios/widget";
#[cfg(target_os = "ios")]
const REQUIRED_HEADER: &str = "x-tafac-ios";

// As many as the page gives (src/iosWidgetPayload.js): weeks of classes.
const MOST_CLASSES: usize = 48;
const LONGEST_TITLE: usize = 160;
const LONGEST_ROOM: usize = 80;
// A window longer than this is the page's mistake: the widget would say
// there is no class where it doesn't know.
const LONGEST_WINDOW_MS: i64 = 62 * 24 * 60 * 60 * 1000;
// The ENT's blue, the first accent, for a colour that isn't one.
const DEFAULT_ACCENT: &str = "#0095D6";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Given {
    #[serde(default)]
    clear: bool,
    #[serde(default)]
    classes: Vec<GivenClass>,
    through: Option<i64>,
    loaded_at: Option<i64>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GivenClass {
    start: i64,
    end: i64,
    title: Option<String>,
    room: Option<String>,
    accent: Option<String>,
    accent_dark: Option<String>,
}

// The file the extension reads (TafacWidget/Snapshot.swift): times in
// seconds since 1970.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    version: u32,
    loaded_at: i64,
    through: i64,
    classes: Vec<Class>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Class {
    start: i64,
    end: i64,
    title: String,
    room: Option<String>,
    accent: String,
    accent_dark: String,
}

#[derive(Debug, PartialEq)]
pub enum Kept {
    Forget,
    Save(String),
}

fn clean(text: Option<&str>, longest: usize) -> Option<String> {
    let words = text?.split_whitespace().collect::<Vec<_>>().join(" ");
    (!words.is_empty()).then(|| words.chars().take(longest).collect())
}

fn color(text: Option<&str>) -> String {
    match text {
        Some(hex) if hex.len() == 7 && hex.starts_with('#') && hex[1..].chars().all(|c| c.is_ascii_hexdigit()) => hex.to_ascii_uppercase(),
        _ => DEFAULT_ACCENT.to_string(),
    }
}

// The page's body → what to keep, at `now` (ms). Classes over are left
// out, the rest sorted; more than the widget takes, it knows up to the
// first left out.
pub fn snapshot(body: &[u8], now: i64) -> Result<Kept, String> {
    let given: Given = serde_json::from_slice(body).map_err(|error| error.to_string())?;
    if given.clear {
        return Ok(Kept::Forget);
    }
    let loaded_at = given.loaded_at.unwrap_or(now).min(now);
    let through = given.through.ok_or("no window")?.min(loaded_at + LONGEST_WINDOW_MS);
    if through <= now {
        return Ok(Kept::Forget);
    }
    let mut classes: Vec<GivenClass> = given.classes.into_iter().filter(|class| class.end.max(class.start) > now && class.start < through).collect();
    classes.sort_by_key(|class| (class.start, class.end));
    let through = match classes.get(MOST_CLASSES) {
        Some(first_left_out) => through.min(first_left_out.start),
        None => through,
    };
    classes.truncate(MOST_CLASSES);
    let snapshot = Snapshot {
        version: 1,
        loaded_at: loaded_at.div_euclid(1000),
        through: through.div_euclid(1000),
        classes: classes
            .into_iter()
            .map(|class| Class {
                start: class.start.div_euclid(1000),
                end: class.end.max(class.start).div_euclid(1000),
                title: clean(class.title.as_deref(), LONGEST_TITLE).unwrap_or_else(|| "Cours".to_string()),
                room: clean(class.room.as_deref(), LONGEST_ROOM),
                accent: color(class.accent.as_deref()),
                accent_dark: color(class.accent_dark.as_deref().or(class.accent.as_deref())),
            })
            .collect(),
    };
    serde_json::to_string(&snapshot).map(Kept::Save).map_err(|error| error.to_string())
}

#[cfg(target_os = "ios")]
fn status(code: u16) -> http::Response<Vec<u8>> {
    http::Response::builder().status(code).body(Vec::new()).unwrap()
}

#[cfg(target_os = "ios")]
fn now() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|elapsed| elapsed.as_millis() as i64).unwrap_or(0)
}

#[cfg(target_os = "ios")]
pub fn handle(app: &tauri::AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    use tauri::Manager;
    if request.method() != http::Method::POST || !request.headers().contains_key(REQUIRED_HEADER) {
        return status(404);
    }
    let kept = match snapshot(request.body(), now()) {
        Ok(kept) => kept,
        Err(error) => {
            eprintln!("[tafac] widget: {error}");
            return status(400);
        }
    };
    let widget = app.state::<tauri_plugin_widget::Widget<tauri::Wry>>();
    let done = match kept {
        Kept::Forget => widget.clear(),
        Kept::Save(json) => widget.save(&json),
    };
    match done {
        Ok(()) => status(204),
        Err(error) => {
            eprintln!("[tafac] widget: {error}");
            status(500)
        }
    }
}

// Before a request of the page's goes on: the student's own sign-out
// forgets the classes. An expired session doesn't (the app signs in again,
// the same student's classes still hold), nor does a sign-in: the page
// gives the new session's classes, or forgets another student's
// (src/upcomingClasses.js). Forgetting there left the widget empty until
// the page next asked the planning, cache past.
#[cfg(target_os = "ios")]
pub fn before(app: &tauri::AppHandle, request: &http::Request<Vec<u8>>) {
    use tauri::Manager;
    if request.method() != http::Method::POST || request.uri().path() != crate::signin::LOGOUT_PATH {
        return;
    }
    let reason = request.headers().get(crate::signin::LOGOUT_REASON_HEADER).and_then(|value| value.to_str().ok());
    if !crate::signin::logout_forgets(reason) {
        return;
    }
    if let Err(error) = app.state::<tauri_plugin_widget::Widget<tauri::Wry>>().clear() {
        eprintln!("[tafac] widget: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_796_000_000_000;
    const HOUR: i64 = 3_600_000;

    fn saved(body: serde_json::Value) -> serde_json::Value {
        match snapshot(body.to_string().as_bytes(), NOW).unwrap() {
            Kept::Save(json) => serde_json::from_str(&json).unwrap(),
            Kept::Forget => panic!("forgotten"),
        }
    }

    fn class(start: i64, end: i64, title: &str) -> serde_json::Value {
        serde_json::json!({ "start": start, "end": end, "title": title, "room": "B12", "accent": "#e84646", "accentDark": "#E84646" })
    }

    #[test]
    fn keeps_the_classes_to_come_in_seconds() {
        let kept = saved(serde_json::json!({
            "classes": [class(NOW + 2 * HOUR, NOW + 3 * HOUR, "Projet"), class(NOW - 2 * HOUR, NOW - HOUR, "Fini"), class(NOW - HOUR, NOW + HOUR, "En cours")],
            "through": NOW + 24 * HOUR,
            "loadedAt": NOW - 1000,
        }));
        assert_eq!(kept["version"], 1);
        assert_eq!(kept["loadedAt"], (NOW - 1000) / 1000);
        assert_eq!(kept["through"], (NOW + 24 * HOUR) / 1000);
        let titles: Vec<_> = kept["classes"].as_array().unwrap().iter().map(|class| class["title"].as_str().unwrap().to_string()).collect();
        assert_eq!(titles, ["En cours", "Projet"]);
        assert_eq!(kept["classes"][0]["start"], (NOW - HOUR) / 1000);
        assert_eq!(kept["classes"][0]["accent"], "#E84646");
    }

    #[test]
    fn cleans_what_the_page_says() {
        let long = "x".repeat(400);
        let kept = saved(serde_json::json!({
            "classes": [
                { "start": NOW + HOUR, "end": NOW, "title": "  R5.02   Anglais ", "room": "  ", "accent": "red" },
                { "start": NOW + 2 * HOUR, "end": NOW + 3 * HOUR, "title": long, "accent": "#00b3a4" },
            ],
            "through": NOW + 24 * HOUR,
        }));
        let first = &kept["classes"][0];
        assert_eq!(first["title"], "R5.02 Anglais");
        assert_eq!(first["room"], serde_json::Value::Null);
        assert_eq!(first["end"], first["start"]);
        assert_eq!(first["accent"], DEFAULT_ACCENT);
        let second = &kept["classes"][1];
        assert_eq!(second["title"].as_str().unwrap().chars().count(), LONGEST_TITLE);
        assert_eq!(second["accentDark"], "#00B3A4");
        assert_eq!(kept["loadedAt"], NOW / 1000);
    }

    #[test]
    fn knows_up_to_the_first_class_left_out() {
        let classes: Vec<_> = (0..MOST_CLASSES as i64 + 3).map(|index| class(NOW + (index + 1) * HOUR, NOW + (index + 2) * HOUR, "Cours")).collect();
        let kept = saved(serde_json::json!({ "classes": classes, "through": NOW + 30 * 24 * HOUR }));
        assert_eq!(kept["classes"].as_array().unwrap().len(), MOST_CLASSES);
        assert_eq!(kept["through"], (NOW + (MOST_CLASSES as i64 + 1) * HOUR) / 1000);
    }

    #[test]
    fn a_window_too_long_is_cut() {
        let kept = saved(serde_json::json!({ "classes": [], "through": NOW + 400 * 24 * HOUR, "loadedAt": NOW }));
        assert_eq!(kept["through"], (NOW + LONGEST_WINDOW_MS) / 1000);
    }

    #[test]
    fn forgets_on_clear_or_a_window_over() {
        assert_eq!(snapshot(br#"{"clear":true}"#, NOW).unwrap(), Kept::Forget);
        let over = serde_json::json!({ "classes": [], "through": NOW - HOUR }).to_string();
        assert_eq!(snapshot(over.as_bytes(), NOW).unwrap(), Kept::Forget);
        assert!(snapshot(b"{}", NOW).is_err());
        assert!(snapshot(b"nope", NOW).is_err());
    }
}
