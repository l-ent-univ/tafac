use std::path::Path;

// PostHog's project key, built into the app (bridge.rs reads it with
// option_env!): the app's anonymous statistics, and what tells the page
// they are on (Réglages › Confidentialité shows only then).
//
// From the environment (TAFAC_POSTHOG_PROJECT_KEY), as the desktop app's CI
// gives it. That isn't enough for the iPhone app: its Rust is compiled
// inside Xcode, by `tauri ios xcode-script`, and the Tauri CLI hands that
// build only the variables it knows (TAURI*, WRY*, CARGO_*, RUST_*, PATH,
// TMPDIR). Ours never arrived, and every iPhone build shipped without
// statistics and without « Confidentialité », CI's included.
//
// So a file carries it too: `src-tauri/posthog-project-key` (ignored by
// git), the key alone on one line. CI writes it before the build
// (.github/workflows/ios.yml); for a build made on a Mac and sent to the
// App Store, write it once by hand (docs/IOS.md). Release builds only: a
// development build sends nothing unless the environment says so, as the
// development server does.
const VARIABLE: &str = "TAFAC_POSTHOG_PROJECT_KEY";
const FILE: &str = "posthog-project-key";

// A key as PostHog writes one: printable, no space. Anything else in the
// file (an empty line, a paste gone wrong) is no key.
fn key_of(text: &str) -> Option<String> {
    let key = text.trim();
    (!key.is_empty() && key.len() <= 200 && key.bytes().all(|byte| byte.is_ascii_graphic())).then(|| key.to_string())
}

fn statistics_key() -> (Option<String>, &'static str) {
    if let Some(key) = std::env::var(VARIABLE).ok().as_deref().and_then(key_of) {
        return (Some(key), "the environment");
    }
    let release = std::env::var("PROFILE").as_deref() == Ok("release");
    let file = Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap_or_default()).join(FILE);
    match std::fs::read_to_string(file).ok().as_deref().and_then(key_of) {
        Some(key) if release => (Some(key), "src-tauri/posthog-project-key"),
        Some(_) => (None, "a development build: the file's key is left out"),
        None => (None, "no key given"),
    }
}

fn main() {
    println!("cargo:rerun-if-env-changed={VARIABLE}");
    // The file counts for a release only, so only a release watches it:
    // while it is missing, watching it runs this script at every build.
    if std::env::var("PROFILE").as_deref() == Ok("release") {
        println!("cargo:rerun-if-changed={FILE}");
    }
    let (key, from) = statistics_key();
    match key {
        Some(key) => {
            println!("cargo:rustc-env={VARIABLE}={key}");
            println!("cargo:warning=Tafac: anonymous statistics built in (key from {from})");
        }
        // Said only for a release: a development build without is the rule.
        None if std::env::var("PROFILE").as_deref() == Ok("release") => {
            println!("cargo:warning=Tafac: NO anonymous statistics in this build ({from}): Réglages › Confidentialité won't show");
        }
        None => {}
    }
    tauri_build::build()
}
