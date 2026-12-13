// Who the app is signed in as, as the last session check said.
//
// The page asks who is signed in as it starts (GET /__ent_auth/session),
// and shows its login form to nobody. While the app holds a login
// (signin.rs), a check the university couldn't answer isn't nobody: no
// network as the app opens, the CAS down while the session is made again.
// The page is then answered with the last check that said who (bridge.rs),
// and shows what it has, its questions failing one by one until the
// university answers.
//
// Kept in the app's data folder (`signed-in-as.json`): the student's name
// for the session and their university, nothing of the login. Forgotten
// when the student signs out, when another login is made, and when a
// signed-out answer goes to the page.

use std::path::PathBuf;
use std::sync::Mutex;

use crate::jar::write_private;

const FILE: &str = "signed-in-as.json";

pub struct SignedInAs {
    // None: for the run only (the tests).
    path: Option<PathBuf>,
    session: Mutex<Option<serde_json::Value>>,
}

// The session check's answer, when it says who is signed in.
fn says_who(body: &[u8]) -> Option<serde_json::Value> {
    let answer: serde_json::Value = serde_json::from_slice(body).ok()?;
    let signed_in = answer.get("authenticated").and_then(|value| value.as_bool()) == Some(true);
    let named = answer.get("user").and_then(|user| user.as_str()).is_some_and(|user| !user.is_empty());
    (signed_in && named).then_some(answer)
}

impl SignedInAs {
    pub fn load(data_dir: &std::path::Path) -> Self {
        let path = data_dir.join(FILE);
        let session = std::fs::read(&path).ok().and_then(|bytes| says_who(&bytes));
        Self { path: Some(path), session: Mutex::new(session) }
    }

    // Kept for the run only: a bridge that isn't given a folder.
    pub fn for_the_run() -> Self {
        Self { path: None, session: Mutex::new(None) }
    }

    // A session check's answer: kept when it says who is signed in.
    pub fn checked(&self, body: &[u8]) {
        let Some(answer) = says_who(body) else { return };
        let mut session = self.session.lock().unwrap();
        if session.as_ref() == Some(&answer) {
            return;
        }
        if let Some(path) = &self.path {
            if let Err(error) = write_private(path, body) {
                eprintln!("[tafac] the last session check not saved: {error}");
            }
        }
        *session = Some(answer);
    }

    pub fn forget(&self) {
        if self.session.lock().unwrap().take().is_some() {
            if let Some(path) = &self.path {
                let _ = std::fs::remove_file(path);
            }
        }
    }

    // The last check's answer, to give again.
    pub fn session(&self) -> Option<Vec<u8>> {
        self.session.lock().unwrap().as_ref().and_then(|answer| serde_json::to_vec(answer).ok())
    }

    // The university of the last check.
    pub fn university(&self) -> Option<String> {
        self.session.lock().unwrap().as_ref()?.get("university")?.as_str().map(str::to_string)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CHECK: &[u8] = br#"{"authenticated":true,"user":"jdoe","sessionMode":null,"university":"univ-rennes"}"#;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("tafac-signed-in-as-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_last_check_that_said_who_is_kept_for_the_next_launch() {
        let dir = folder("kept");
        let signed_in_as = SignedInAs::load(&dir);
        assert_eq!(signed_in_as.session(), None);
        signed_in_as.checked(CHECK);
        let again = SignedInAs::load(&dir);
        let answer: serde_json::Value = serde_json::from_slice(&again.session().unwrap()).unwrap();
        assert_eq!((&answer["authenticated"], &answer["user"]), (&true.into(), &"jdoe".into()));
        assert_eq!(again.university().as_deref(), Some("univ-rennes"));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_check_that_says_nobody_changes_nothing() {
        let signed_in_as = SignedInAs::for_the_run();
        signed_in_as.checked(CHECK);
        for nobody in [&br#"{"authenticated":false,"user":null}"#[..], br#"{"authenticated":true}"#, br#"{"authenticated":true,"user":""}"#, b"not json", b""] {
            signed_in_as.checked(nobody);
            assert!(signed_in_as.session().is_some());
        }
    }

    #[test]
    fn forgotten_in_the_folder_too() {
        let dir = folder("forgotten");
        let signed_in_as = SignedInAs::load(&dir);
        signed_in_as.checked(CHECK);
        signed_in_as.forget();
        assert_eq!(signed_in_as.session(), None);
        assert_eq!(SignedInAs::load(&dir).session(), None);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_file_that_says_nobody_is_no_session() {
        let dir = folder("nobody");
        std::fs::write(dir.join(FILE), br#"{"authenticated":false}"#).unwrap();
        assert_eq!(SignedInAs::load(&dir).session(), None);
        let _ = std::fs::remove_dir_all(dir);
    }
}
