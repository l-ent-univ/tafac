// A login the university accepted, offered to the system to save for
// tafac.fr (Passwords, iCloud Keychain), as Safari offers after a form on
// tafac.fr: ios/Sources/PasswordsPlugin.swift. The QuickType bar then
// offers it at the next sign-in, in the app and on tafac.fr.
//
// The web view offers to save nothing by itself: the app asks once the
// bridge has seen the university accept the login (src-tauri/src/bridge.rs).
// The password goes to the system and nowhere else: nothing here keeps or
// logs it. No command for the page to call: the app asks the plugin itself.

use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_passwords);

pub struct Passwords<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Passwords<R> {
    // Answers once the offer is asked for, not once the student answers
    // it. `title`: what Passwords may name the login by (iOS 26.2 and
    // later), the university's. Not from the main thread: the answer is
    // awaited, and the offer is put up there.
    pub fn offer(&self, username: &str, password: &str, title: Option<&str>) -> Result<(), String> {
        self.0
            .run_mobile_plugin::<serde_json::Value>("offer", serde_json::json!({ "username": username, "password": password, "title": title }))
            .map(|_| ())
            .map_err(|error| error.to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("passwords")
        .setup(|app, api| {
            #[cfg(target_os = "ios")]
            app.manage(Passwords(api.register_ios_plugin(init_plugin_passwords)?));
            #[cfg(not(target_os = "ios"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
