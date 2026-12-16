// Tafac's iOS app: a notification when the student gets a new grade or a
// new mail, checked in the background (ios/Sources/NotificationsPlugin.swift).
//
// The plugin is the system's side: the background check's wake-ups
// (BGTaskScheduler, registered as the app starts), the permission, the
// notifications posted (UNUserNotificationCenter), a notification pressed.
// What is checked and what is said is the app's (src-tauri/src/
// ios_notifications.rs, notifications.rs).
//
// No command for the page to call: the app asks the plugin itself, and
// hears it through one channel (`listen`):
//
//   { kind: "check", task }       the system woke the app for a check: the
//                                 app answers with `finish`
//   { kind: "active", active }    the app came to the foreground, or left it

use serde::Serialize;
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_notifications);

pub struct Notifications<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Notifications<R> {
    // Each message of the plugin's, as JSON. Messages that came before
    // (a check the system asked as the app started) are given then.
    pub fn listen(&self, on_message: impl Fn(serde_json::Value) + Send + Sync + 'static) -> Result<(), String> {
        let channel: Channel<serde_json::Value> = Channel::new(move |body| {
            if let InvokeResponseBody::Json(json) = body {
                if let Ok(message) = serde_json::from_str(&json) {
                    on_message(message);
                }
            }
            Ok(())
        });
        self.run("listen", serde_json::json!({ "channel": channel })).map(|_| ())
    }

    // { permission: "granted" | "denied" | "undetermined", refresh:
    // "available" | "denied" | "restricted" }. `ask`: the system's request,
    // when it was never answered (waits for the student's answer: never on
    // the main thread).
    pub fn permission(&self, ask: bool) -> Result<serde_json::Value, String> {
        self.run("permission", serde_json::json!({ "ask": ask }))
    }

    // The app's page in the system's settings (UIApplication.
    // openSettingsURLString), where the student switches the notifications
    // and the background refresh back on.
    pub fn open_settings(&self) -> Result<(), String> {
        self.run("openSettings", serde_json::json!({})).map(|_| ())
    }

    // The next check asked of the system (`on`), or none.
    pub fn schedule(&self, on: bool) -> Result<(), String> {
        self.run("schedule", serde_json::json!({ "on": on })).map(|_| ())
    }

    // The check `task` is over: its notifications posted ([{ id, title,
    // body, target }]: `id` posted again replaces it rather than adding a
    // second; `target` the tab a press opens, "grades" or "mail"), then the
    // system told.
    pub fn finish(&self, task: u64, notices: &impl Serialize, success: bool) -> Result<(), String> {
        self.run("finish", serde_json::json!({ "task": task, "notices": notices, "success": success })).map(|_| ())
    }

    fn run(&self, command: &str, payload: serde_json::Value) -> Result<serde_json::Value, String> {
        self.0.run_mobile_plugin::<serde_json::Value>(command, payload).map_err(|error| error.to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("notifications")
        .setup(|app, api| {
            // Here, as the app is built, before iOS has finished launching
            // it: the background check's handler must be registered by then.
            #[cfg(target_os = "ios")]
            app.manage(Notifications(api.register_ios_plugin(init_plugin_notifications)?));
            #[cfg(not(target_os = "ios"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
