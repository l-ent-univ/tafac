// The website's settings, brought to the app: the iPhone's home-screen web
// app (tafac.fr, whose local storage the app can't read) opens
// `fr.tafac.ios://import/#import=…` (src/components/IphoneAppTakeover.jsx),
// the app's own scheme (gen/apple/project.yml, CFBundleURLTypes). Not a
// tafac.fr link: iOS never opens an app for a link of the very domain the
// page tapping it is on.
//
// The link is kept (settings_link.rs) and the page told by a
// `tafac:settings-link` event; the page then asks for it, once:
//
//   POST /__ios/settingslink: 200 { settings } (what follows `#import=`),
//                             or 204 for none
//
// and asks the student before storing anything (src/iosSettingsLink.js). It
// also asks as it starts: a link that opened the app comes before the page
// can hear of it.
//
// How UIKit hands the link over:
// - the app running: to the scene's delegate (scene:openURLContexts:), or
//   the app's on the app's lifecycle (application:openURL:options:). Both
//   are tao's, which hands the link on as Tauri's `RunEvent::Opened`
//   (ios.rs);
// - the link opening the app, on the scene lifecycle: only in the options
//   of scene:willConnectToSession:options:, which tao reads nothing of.
//   ios_quick_actions.rs wraps that method already (a quick action comes the
//   same way) and calls `connecting` with them first.

use std::sync::OnceLock;

use objc2::msg_send;
use objc2::runtime::AnyObject;
use tauri::{AppHandle, Manager};

use crate::settings_link;

static APP: OnceLock<AppHandle> = OnceLock::new();

pub fn start(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

// A link opened, the app running or not. Anything but the settings' link is
// left alone.
pub fn opened(url: &str) {
    if !settings_link::keep(url) {
        return;
    }
    #[cfg(debug_assertions)]
    eprintln!("[tafac] settings link opened");
    // Before the app has a page (it is opening): the page asks as it starts.
    let Some(window) = APP.get().and_then(|app| app.get_webview_window("main")) else { return };
    // What shows over the page (the browser sheet, the share sheet) goes
    // first: the question is the page's.
    crate::ios_quick_actions::close_what_is_over();
    let _ = window.eval("window.dispatchEvent(new CustomEvent('tafac:settings-link'))");
}

// scene:willConnectToSession:options:' options (a UISceneConnectionOptions):
// the links that opened the app, its URLContexts.
pub unsafe fn connecting(options: *mut AnyObject) {
    if options.is_null() {
        return;
    }
    let contexts: *mut AnyObject = msg_send![options, URLContexts];
    if contexts.is_null() {
        return;
    }
    let contexts: *mut AnyObject = msg_send![contexts, allObjects];
    if contexts.is_null() {
        return;
    }
    let count: usize = msg_send![contexts, count];
    for index in 0..count {
        let context: *mut AnyObject = msg_send![contexts, objectAtIndex: index];
        if context.is_null() {
            continue;
        }
        let url: *mut AnyObject = msg_send![context, URL];
        if url.is_null() {
            continue;
        }
        let address: *mut AnyObject = msg_send![url, absoluteString];
        if let Some(address) = crate::ios_quick_actions::text(address) {
            opened(&address);
        }
    }
}

// POST /__ios/settingslink (ios_chrome.rs)
pub fn route() -> http::Response<Vec<u8>> {
    match settings_link::take() {
        Some(body) => http::Response::builder()
            .status(200)
            .header(http::header::CONTENT_TYPE, "application/json")
            .header(http::header::CACHE_CONTROL, "no-store")
            .body(body)
            .unwrap(),
        None => http::Response::builder().status(204).body(Vec::new()).unwrap(),
    }
}
