// A part of the page taken back to its top as UIKit takes a list there, in
// the iOS app: ios/Sources/ScrollTopPlugin.swift. For the status bar tapped
// and for the selected tab pressed again.
//
// WebKit gives the status bar's tap to the document alone. The plugin takes
// it instead and tells the page (a `tafac:status-bar` event on window); the
// page says which of its parts goes to its top (the document, a sheet's
// content, the column on a wide screen), and the plugin scrolls that part's
// own scroll view (WebKit has one in the app for each part of the page that
// scrolls by itself) with UIKit's animation (src/iosPageTop.js).
//
// No command for the page to call: the app's route takes what the page
// says (src-tauri/src/ios_chrome.rs).

use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_scrolltop);

pub struct ScrollTop<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> ScrollTop<R> {
    // { x?, y?, width?, height?, contentHeight? }: the part's box on the
    // screen and its content's height, in points (none: the document).
    // → whether a scroll view of the page was found for it (false: the
    // page scrolls it itself).
    pub fn scroll(&self, target: serde_json::Value) -> Result<bool, String> {
        self.0
            .run_mobile_plugin::<serde_json::Value>("scroll", target)
            .map(|answer| answer.get("found").and_then(|found| found.as_bool()) == Some(true))
            .map_err(|error| error.to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("scrolltop")
        .setup(|app, api| {
            #[cfg(target_os = "ios")]
            app.manage(ScrollTop(api.register_ios_plugin(init_plugin_scrolltop)?));
            #[cfg(not(target_os = "ios"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
