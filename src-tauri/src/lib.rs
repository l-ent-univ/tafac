// Tafac's app: a window on the same app as tafac.fr, with its server running
// in the app itself on the student's own device instead of on tafac.fr. The
// login and every request to the university go from the device straight to
// the university.
//
// The server is the gateway (back/crates/tafac-gateway, tafac.fr's own, in
// Rust): it signs in and asks the university through tonAPI, in the app's
// process. No other program runs. Desktop (app.rs) and iOS (ios.rs) share
// the rest: the tafac:// scheme and its bridge to the gateway and the
// page's files (bridge.rs), the cookie jar (jar.rs), the kept login that
// keeps the student signed in (signin.rs, signed_in_as.rs), the remote
// settings (remote_settings.rs), where links go (links.rs).

mod assets;
mod bridge;
mod head_start;
mod jar;
// The iOS Keychain, readable while the phone is locked (the kept login,
// the session secret).
#[cfg(any(target_os = "ios", all(test, target_os = "macos")))]
mod keychain;
mod links;
mod secret;
mod signed_in_as;
mod signin;

#[cfg(desktop)]
mod app;
#[cfg(desktop)]
mod desktop;
#[cfg(target_os = "macos")]
mod menu;
mod moodle;
#[cfg(target_os = "ios")]
mod moodle_ios;
#[cfg(target_os = "macos")]
mod moodle_native;
#[cfg(windows)]
#[path = "moodle_native_windows.rs"]
mod moodle_native;
mod moodle_style;
mod remote_settings;
#[cfg(desktop)]
mod passwords;
#[cfg(desktop)]
mod updater;
#[cfg(desktop)]
mod window;

#[cfg(target_os = "ios")]
mod ios;
#[cfg(target_os = "ios")]
mod ios_chrome;
#[cfg(target_os = "ios")]
mod ios_downloads;
// A new grade or mail told by a notification (ios_notifications.rs the
// system's side; notifications.rs, tested on any system, what is told).
#[cfg(target_os = "ios")]
mod ios_notifications;
#[cfg(any(target_os = "ios", test))]
mod notifications;
#[cfg(target_os = "ios")]
mod ios_windows;
#[cfg(target_os = "ios")]
mod ios_quick_actions;
#[cfg(any(target_os = "ios", test))]
mod quick_actions;
// The website's settings, brought by a link to the app's scheme
// (ios_settings_link.rs the system's side; settings_link.rs, tested on any
// system, which link and what it carries).
#[cfg(target_os = "ios")]
mod ios_settings_link;
#[cfg(any(target_os = "ios", test))]
mod settings_link;
// The home screen's widget (« Prochains cours »): what it is given.
#[cfg(any(target_os = "ios", test))]
mod ios_widget;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    app::run();
    #[cfg(target_os = "ios")]
    ios::run();
}
