// The planning's subscription (« webcal »): the page sends its .ics file
// under a secret token it made (POST /__ent_auth/calendar-feed, signed in),
// and a calendar app reads it back (GET /__ent_auth/calendar/<token>.ics).
// Only the file is kept, never an account nor a credential: it is as fresh
// as the student's last visit. <DATA_DIR>/calendar-feeds/<sha256 of the
// token>.ics, so the folder doesn't give the addresses away.

use std::path::PathBuf;
use std::time::{Duration, SystemTime};

use http::{Method, Response};
use sha2::{Digest, Sha256};

use crate::translate::json_response;

// A feed nobody refreshes is gone after this long.
const KEPT: Duration = Duration::from_secs(120 * 24 * 60 * 60);
// The longest file kept, and the most files.
pub const MAX_ICS_BYTES: usize = 384 * 1024;
const MAX_FEEDS: usize = 20_000;

pub(crate) struct CalendarFeeds {
    dir: PathBuf,
}

#[derive(serde::Deserialize)]
struct Asked {
    token: String,
    #[serde(default)]
    ics: String,
}

fn is_token(token: &str) -> bool {
    (43..=64).contains(&token.len()) && token.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn refused(status: u16, error: &str) -> Response<Vec<u8>> {
    json_response(status, format!(r#"{{"error":"{error}"}}"#).into_bytes())
}

impl CalendarFeeds {
    pub(crate) fn new(data_dir: impl Into<PathBuf>) -> Self {
        Self { dir: data_dir.into().join("calendar-feeds") }
    }

    fn file(&self, token: &str) -> PathBuf {
        let name: String = Sha256::digest(token.as_bytes()).iter().map(|byte| format!("{byte:02x}")).collect();
        self.dir.join(format!("{name}.ics"))
    }

    fn expired(path: &std::path::Path) -> bool {
        std::fs::metadata(path).and_then(|data| data.modified()).is_ok_and(|at| SystemTime::now().duration_since(at).is_ok_and(|age| age > KEPT))
    }

    // Publishes (POST) or removes (DELETE) a feed, for a signed-in student:
    // the caller has checked the session and the request's site.
    pub(crate) fn write(&self, method: &Method, body: &[u8]) -> Response<Vec<u8>> {
        let Ok(asked) = serde_json::from_slice::<Asked>(body) else { return refused(400, "invalid") };
        if !is_token(&asked.token) {
            return refused(400, "invalid");
        }
        let path = self.file(&asked.token);
        if *method == Method::DELETE {
            return match std::fs::remove_file(path) {
                Err(error) if error.kind() != std::io::ErrorKind::NotFound => refused(500, "storage"),
                _ => json_response(200, br#"{"ok":true}"#.to_vec()),
            };
        }
        if asked.ics.len() > MAX_ICS_BYTES || !asked.ics.starts_with("BEGIN:VCALENDAR\r\n") {
            return refused(400, "invalid");
        }
        if std::fs::create_dir_all(&self.dir).is_err() {
            return refused(500, "storage");
        }
        if !path.exists() && self.count_live() >= MAX_FEEDS {
            return refused(503, "full");
        }
        // Written beside, then renamed: a calendar app never reads half.
        let beside = path.with_extension("tmp");
        match std::fs::write(&beside, asked.ics).and_then(|()| std::fs::rename(&beside, &path)) {
            Ok(()) => json_response(200, br#"{"ok":true}"#.to_vec()),
            Err(_) => refused(500, "storage"),
        }
    }

    // The files still kept; the expired ones go as they are met.
    fn count_live(&self) -> usize {
        let Ok(entries) = std::fs::read_dir(&self.dir) else { return 0 };
        entries.flatten().filter(|entry| !Self::expired(&entry.path()) || std::fs::remove_file(entry.path()).is_err()).count()
    }

    // The file of `<token>.ics`, to anyone who has the address.
    pub(crate) fn read(&self, name: &str) -> Response<Vec<u8>> {
        let path = name.strip_suffix(".ics").filter(|token| is_token(token)).map(|token| self.file(token));
        let text = path.filter(|path| !Self::expired(path)).and_then(|path| std::fs::read(path).ok());
        let Some(text) = text else { return refused(404, "not_found") };
        Response::builder()
            .header("content-type", "text/calendar; charset=utf-8")
            .header("content-length", text.len())
            .header("cache-control", "private, no-cache")
            .header("x-content-type-options", "nosniff")
            .header("x-robots-tag", "noindex")
            .body(text)
            .unwrap_or_else(|_| refused(500, "storage"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_feed_is_published_read_and_removed() {
        let dir = std::env::temp_dir().join(format!("tafac-feeds-{}", std::process::id()));
        let feeds = CalendarFeeds::new(&dir);
        let token = "a".repeat(43);
        let body = format!(r#"{{"token":"{token}","ics":"BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"}}"#);
        assert_eq!(feeds.write(&Method::POST, body.as_bytes()).status(), 200);
        let read = feeds.read(&format!("{token}.ics"));
        assert_eq!((read.status().as_u16(), read.body().starts_with(b"BEGIN:VCALENDAR")), (200, true));
        assert_eq!(feeds.write(&Method::DELETE, body.as_bytes()).status(), 200);
        assert_eq!(feeds.read(&format!("{token}.ics")).status(), 404);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_short_token_a_path_and_another_kind_of_file_are_refused() {
        let feeds = CalendarFeeds::new(std::env::temp_dir().join("tafac-feeds-refused"));
        for body in [r#"{"token":"short","ics":"BEGIN:VCALENDAR\r\n"}"#.to_string(), format!(r#"{{"token":"{}","ics":"<html>"}}"#, "a".repeat(43))] {
            assert_eq!(feeds.write(&Method::POST, body.as_bytes()).status(), 400);
        }
        assert_eq!(feeds.read("../../tafac.db").status(), 404);
    }
}
