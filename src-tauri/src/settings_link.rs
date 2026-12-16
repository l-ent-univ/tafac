// The iOS app opened by the website's link carrying its settings
// (src/settingsTransfer.js, `fr.tafac.ios://import/#import=…`), what of it
// is plain logic: which link it is, and the settings it carries, kept for
// the page until it asks. UIKit's side is ios_settings_link.rs.
//
// The app stores nothing itself and reads nothing of the settings: it hands
// what follows `#import=` to its page as it came, and the page checks each
// setting by its own rules and asks the student first
// (src/components/IosSettingsImport.jsx). Here only what a link must look
// like to be handed over at all.

use std::sync::Mutex;

use tauri::Url;

// The app's own scheme (gen/apple/project.yml, CFBundleURLTypes), the
// bundle id's form. Not `tafac`: the page is served on it (links.rs keeps
// any tafac: address in the window), and a word that short could be
// another app's too.
pub const SCHEME: &str = "fr.tafac.ios";
const HOST: &str = "import";
const PREFIX: &str = "import=";
// The page's own cap (MAX_PAYLOAD_LENGTH).
const AT_MOST: usize = 100_000;

// The link last opened, until the page takes it. A newer one replaces it.
static PENDING: Mutex<Option<String>> = Mutex::new(None);

fn is_base64_url(text: &str) -> bool {
    text.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

// What `url` carries after `#import=`, when it is the settings' link:
// nothing else of the scheme, and only base64url, as the page writes it.
pub fn carried(url: &str) -> Option<String> {
    let url = Url::parse(url).ok()?;
    if url.scheme() != SCHEME || url.host_str() != Some(HOST) || !matches!(url.path(), "" | "/") || url.query().is_some() {
        return None;
    }
    let encoded = url.fragment()?.strip_prefix(PREFIX)?;
    (!encoded.is_empty() && encoded.len() <= AT_MOST && is_base64_url(encoded)).then(|| encoded.to_string())
}

// Kept for the page. Whether `url` was the settings' link.
pub fn keep(url: &str) -> bool {
    let Some(encoded) = carried(url) else { return false };
    if let Ok(mut pending) = PENDING.lock() {
        *pending = Some(encoded);
    }
    true
}

// What the page gets, once: { settings } for a link kept, None after.
pub fn take() -> Option<Vec<u8>> {
    let encoded = PENDING.lock().ok()?.take()?;
    serde_json::to_vec(&serde_json::json!({ "settings": encoded })).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_settings_link_is_read() {
        assert_eq!(carried("fr.tafac.ios://import/#import=eyJhIjoiYiJ9").as_deref(), Some("eyJhIjoiYiJ9"));
        assert_eq!(carried("fr.tafac.ios://import#import=abc-_09").as_deref(), Some("abc-_09"));
        // The scheme's case is the system's to change.
        assert_eq!(carried("FR.TAFAC.IOS://import/#import=abc").as_deref(), Some("abc"));
        for other in [
            "",
            "not a link",
            "fr.tafac.ios://import/",
            "fr.tafac.ios://import/#import=",
            "fr.tafac.ios://import/#about",
            "fr.tafac.ios://other/#import=abc",
            "fr.tafac.ios://import/planning#import=abc",
            "fr.tafac.ios://import/?x=1#import=abc",
            "fr.tafac.ios://import/#import=a+b/c=",
            "fr.tafac.ios://import/#import=<script>",
            "tafac://localhost/#import=abc",
            "https://tafac.fr/#import=abc",
        ] {
            assert_eq!(carried(other), None, "{other}");
        }
        let long = format!("fr.tafac.ios://import/#import={}", "a".repeat(AT_MOST + 1));
        assert_eq!(carried(&long), None);
        let longest = format!("fr.tafac.ios://import/#import={}", "a".repeat(AT_MOST));
        assert!(carried(&longest).is_some());
    }

    #[test]
    fn the_page_takes_the_last_link_once() {
        assert!(take().is_none());
        assert!(!keep("https://tafac.fr/#import=abc"));
        assert!(take().is_none());
        assert!(keep("fr.tafac.ios://import/#import=first"));
        assert!(keep("fr.tafac.ios://import/#import=second"));
        let answer: serde_json::Value = serde_json::from_slice(&take().unwrap()).unwrap();
        assert_eq!(answer, serde_json::json!({ "settings": "second" }));
        assert!(take().is_none());
    }
}
