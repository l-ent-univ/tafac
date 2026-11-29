// The swipe from the screen's left edge that leaves a view for the one it
// was opened from, following the finger, in the iOS app:
// ios/Sources/SwipeBackPlugin.swift.
//
// The page stays in charge. It says whether the view it shows has a way
// back (`enabled`: the swipe is there only then, never on a tab's own
// page), and once what a swipe asked of it is drawn (`ready`, with the
// mark of that frame). Each step of a swipe reaches the page as a
// `tafac:swipe-back` event on window (src/iosSwipeBack.js).
//
// No command for the page to call: the app's route takes what the page
// says (src-tauri/src/ios_chrome.rs).

use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_swipeback);

pub struct SwipeBack<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> SwipeBack<R> {
    // { enabled?: bool, ready?: "#rrggbb" (or "": no mark), phase?: "began" |
    //   "cancelled", refused?: bool }
    pub fn update(&self, state: serde_json::Value) -> Result<(), String> {
        self.0.run_mobile_plugin::<serde_json::Value>("update", state).map(|_| ()).map_err(|error| error.to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("swipeback")
        .setup(|app, api| {
            #[cfg(target_os = "ios")]
            app.manage(SwipeBack(api.register_ios_plugin(init_plugin_swipeback)?));
            #[cfg(not(target_os = "ios"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
