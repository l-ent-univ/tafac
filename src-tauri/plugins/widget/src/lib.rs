// The home screen's « Prochains cours » widget (gen/apple/TafacWidget): the
// classes it shows, written where the extension reads them, the App
// Group's folder shared by the app and its extension, and WidgetKit asked
// to draw it again (ios/Sources/WidgetPlugin.swift). What is written is
// made in the app (src-tauri/src/ios_widget.rs). No command for the page.

use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{Manager, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_widget);

pub struct Widget<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> Widget<R> {
    // The widget's file (JSON), in place of the last one.
    pub fn save(&self, json: &str) -> Result<(), String> {
        self.0
            .run_mobile_plugin::<serde_json::Value>("save", serde_json::json!({ "json": json }))
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    // No file: the widget knows nothing (signed out).
    pub fn clear(&self) -> Result<(), String> {
        self.0
            .run_mobile_plugin::<serde_json::Value>("clear", serde_json::json!({}))
            .map(|_| ())
            .map_err(|error| error.to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("widget")
        .setup(|app, api| {
            #[cfg(target_os = "ios")]
            app.manage(Widget(api.register_ios_plugin(init_plugin_widget)?));
            #[cfg(not(target_os = "ios"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
