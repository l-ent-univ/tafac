// What iOS draws around the page: the status bar, and the tab bar.
//
// On a phone the web view covers the whole screen, status bar included, and
// never changes size: each page draws its own top behind the bar (a photo,
// its band's colour) and keeps what is read or pressed below it, by the
// bar's height the web view gives it (env(safe-area-inset-top);
// src/overrides.css, « iOS app · status bar »). A web view that stopped
// below the bar would leave a plain strip over every page, and moving its
// edge between two pages shows as a step.
//
// On a tablet, where the page has its sidebar layout, the web view stays
// below the status bar (the safe area's top), as in the installed web app,
// and the view behind it shows through the bar in the page's colour: that
// layout isn't made for the bar yet.
//
// The page says its colour and its theme through the app's own route
// (src/iosApp.js):
//
//   POST /__ios/chrome  { color?: "#rrggbb", theme?: "light" | "dark" | "auto",
//                       ready?: true }: 204
//
// `theme`: « Clair » or « Sombre » sets the window's appearance, so the
// clock reads on the bar; « Automatique » leaves it to the system (set
// there, the page's prefers-color-scheme would stop following it).
//
// `ready`: the page's first view is drawn (src/iosEnter.js). Until then
// Tafac's splash stays over it: the launch screen iOS shows as the app
// opens (LaunchScreen.storyboard), kept on screen as the same view, so that
// nothing moves as the app takes over; then it fades out over the page.
// Lifted by itself after SPLASH_HELD_AT_MOST, should the page never say.
//
// The tab bar is the system's (plugins/tabbar), in place of the page's own.
// The page says its tabs, the selected one and whether the bar may show:
//
//   POST /__ios/tabbar  { items: [{ id, label, image?, selectedImage?, symbol,
//                       selectedSymbol?, link?, badge? }], selected?,
//                       visible, tint? }: 204
//
// and a tab pressed comes back to it as a `tafac:tab` event (src/iosTabBar.js).
//
// The page's context menu and its dropdowns are the system's too
// (plugins/menu), where iOS can open one from the app (17.4):
//
//   POST /__ios/menu  { token, x, y, width?, height?, title?, items: [{ id, label,
//                     subtitle?, image?, template?, destructive?, disabled?, checked? }
//                     | { separator: true }] }: 204, or 501 where the
//                     system can't (the page draws its own)
//   POST /__ios/menu  { close: token }: 204
//
// and what is picked comes back as a `tafac:menu` event, { token, id }
// (src/iosMenu.js).
//
// A question in the app's words is the system's alert (the same plugin):
//
//   POST /__ios/alert  { token, title, message?, buttons: [{ id, label,
//                      style?, preferred? }] }: 204, or 501 where the
//                      system can't (the page asks in its own way)
//
// and the button pressed comes back as a `tafac:alert` event, { token, id }
// (src/iosAlert.js).
//
// The controls of the page's own chrome (the pills and round buttons of a
// header, of a bar) are of the system's glass (plugins/glass), where there
// is one (iOS 26, a phone):
//
//   POST /__ios/glass  { controls: [{ id, anchor: "page" | "fixed" |
//                      "sticky", x, y, width, height, radius, stick?,
//                      limit?, tint?, image?, spins?, busy?, move?, fade? }],
//                      images?: { key: PNG in base64 }, dark?, veil?,
//                      fade?: [id], after?: "#rrggbb" }: 204, or 501 where
//                      there is none (the page keeps its own drawing)
//
// All the controls there are, each time. The answer comes once they show:
// with the page's frame they were read from (`after`, the mark the page
// put on it). Nothing else comes back: the glass is in the web view, a
// finger on it is a finger on the page (src/iosGlass.js).
//
// The home screen's quick actions (ios_quick_actions.rs), from the tabs the
// page shows:
//
//   POST /__ios/quickactions  { items: [{ id, label }] }: 204
//
// The status bar tapped and the selected tab pressed again take a part of
// the page to its top, as UIKit takes a list (plugins/scrolltop): the tap
// comes to the page as a `tafac:status-bar` event, the selected tab's press
// as `tafac:tab-again`, and the page says which part goes:
//
//   POST /__ios/top  { x?, y?, width?, height?, contentHeight? }: 204, or
//                    501 where no scroll view of the page's is that part
//                    (the page scrolls it itself)
//
// The settings a link from the website brought (ios_settings_link.rs), once:
//
//   POST /__ios/settingslink: 200 { settings }, or 204 for none
//
// Like the desktop's routes (desktop.rs), all ask for a header no link,
// image or form can send.

use std::time::Duration;

use objc2::runtime::AnyObject;
use objc2::{class, msg_send};
use serde::Deserialize;
use tauri::{AppHandle, Manager, WebviewWindow};

pub const PREFIX: &str = "/__ios/";
const CHROME_PATH: &str = "/__ios/chrome";
const TAB_BAR_PATH: &str = "/__ios/tabbar";
const MENU_PATH: &str = "/__ios/menu";
const ALERT_PATH: &str = "/__ios/alert";
const GLASS_PATH: &str = "/__ios/glass";
const REFRESH_PATH: &str = "/__ios/refresh";
const QUICK_ACTIONS_PATH: &str = "/__ios/quickactions";
const TOP_PATH: &str = "/__ios/top";
const SWIPE_BACK_PATH: &str = "/__ios/swipeback";
const SETTINGS_LINK_PATH: &str = "/__ios/settingslink";
const REQUIRED_HEADER: &str = "x-tafac-ios";

// --color-bg in both themes (src/tokens.css, index.html's theme-color),
// until the page says its own.
const LIGHT: [u8; 3] = [0xFC, 0xFB, 0xF8];
const DARK: [u8; 3] = [0x0F, 0x0F, 0x0F];

// UIUserInterfaceStyle
const STYLE_UNSPECIFIED: isize = 0;
const STYLE_LIGHT: isize = 1;
const STYLE_DARK: isize = 2;

#[derive(Deserialize)]
struct Body {
    color: Option<String>,
    theme: Option<String>,
    #[serde(default)]
    ready: bool,
}

// The splash over the page (put_splash), by its tag; once it fades out,
// by another, until it is taken away.
const SPLASH_TAG: isize = 0x7A_FAC0;
const LIFTED_TAG: isize = 0x7A_FAC1;
const SPLASH_FADE_SECS: f64 = 0.22;
const SPLASH_HELD_AT_MOST: Duration = Duration::from_secs(6);

// "#rrggbb"
fn parse_color(text: &str) -> Option<[u8; 3]> {
    let hex = text.strip_prefix('#').filter(|hex| hex.len() == 6 && hex.is_ascii())?;
    let channel = |index: usize| u8::from_str_radix(&hex[index..index + 2], 16).ok();
    Some([channel(0)?, channel(2)?, channel(4)?])
}

fn parse_theme(text: &str) -> Option<isize> {
    match text {
        "light" => Some(STYLE_LIGHT),
        "dark" => Some(STYLE_DARK),
        "auto" => Some(STYLE_UNSPECIFIED),
        _ => None,
    }
}

fn status(code: u16) -> http::Response<Vec<u8>> {
    http::Response::builder().status(code).body(Vec::new()).unwrap()
}

pub fn handle(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    if request.method() != http::Method::POST || !request.headers().contains_key(REQUIRED_HEADER) {
        return status(404);
    }
    match request.uri().path() {
        CHROME_PATH => chrome(app, request),
        TAB_BAR_PATH => tab_bar(app, request),
        MENU_PATH => menu(app, request),
        ALERT_PATH => alert(app, request),
        GLASS_PATH => glass(app, request),
        REFRESH_PATH => refresh(app, request),
        QUICK_ACTIONS_PATH => status(crate::ios_quick_actions::route(app, request.body())),
        TOP_PATH => top(app, request),
        SWIPE_BACK_PATH => swipe_back(app, request),
        SETTINGS_LINK_PATH => crate::ios_settings_link::route(),
        _ => status(404),
    }
}

// What the page says goes to the plugin as it is: the plugin reads it, and
// refuses what it can't.
fn tab_bar(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(state) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    match app.state::<tauri_plugin_tabbar::TabBar<tauri::Wry>>().update(state.clone()) {
        Ok(()) => {
            // A quick action that opened the app waits for these tabs.
            crate::ios_quick_actions::tab_bar_said(&state);
            status(204)
        }
        Err(error) => {
            eprintln!("[tafac] tab bar: {error}");
            status(400)
        }
    }
}

// The page loads again (a reload, a sign-out, iOS's own after the web
// view's process went): the bar goes with the page that showed it. The new
// page shows it again once its tabs are there; a login page never does, and
// only a page that goes away in its own time (src/iosTabBar.js) said so.
pub fn page_reloaded(app: &AppHandle) {
    let hidden = serde_json::json!({ "items": [], "selected": null, "visible": false });
    if let Err(error) = app.state::<tauri_plugin_tabbar::TabBar<tauri::Wry>>().update(hidden) {
        eprintln!("[tafac] tab bar: {error}");
    }
}

// Pull to refresh (plugins/refresh): the page says whether what it shows can
// be refreshed and when a refresh has ended, { enabled?, done? }: 204. A
// pull comes back to it as a `tafac:refresh` event (src/iosRefresh.js).
fn refresh(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(state) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    match app.state::<tauri_plugin_refresh::Refresh<tauri::Wry>>().update(state) {
        Ok(()) => status(204),
        Err(error) => {
            eprintln!("[tafac] refresh: {error}");
            status(400)
        }
    }
}

fn top(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(target) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    match app.state::<tauri_plugin_scrolltop::ScrollTop<tauri::Wry>>().scroll(target) {
        Ok(true) => status(204),
        Ok(false) => status(501),
        Err(error) => {
            eprintln!("[tafac] scroll to top: {error}");
            status(400)
        }
    }
}

// The swipe from the screen's left edge back to where a view came from
// (plugins/swipeback): the page says whether the view it shows has a way
// back and when what a swipe asked of it is drawn, { enabled?, ready?,
// phase?, refused? }: 204. Each step of a swipe comes back to it as a
// `tafac:swipe-back` event (src/iosSwipeBack.js).
fn swipe_back(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(state) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    match app.state::<tauri_plugin_swipeback::SwipeBack<tauri::Wry>>().update(state) {
        Ok(()) => status(204),
        Err(error) => {
            eprintln!("[tafac] swipe back: {error}");
            status(400)
        }
    }
}

fn glass(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(state) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    match app.state::<tauri_plugin_glass::Glass<tauri::Wry>>().update(state) {
        Ok(true) => status(204),
        Ok(false) => status(501),
        Err(error) => {
            eprintln!("[tafac] glass: {error}");
            status(400)
        }
    }
}

fn menu(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(body) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    let plugin = app.state::<tauri_plugin_menu::Menu<tauri::Wry>>();
    let done = match body.get("close") {
        Some(token) => plugin.close(serde_json::json!({ "token": token })).map(|()| true),
        None => plugin.show(body),
    };
    match done {
        Ok(true) => status(204),
        Ok(false) => status(501),
        Err(error) => {
            eprintln!("[tafac] menu: {error}");
            status(400)
        }
    }
}

fn alert(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(body) = serde_json::from_slice::<serde_json::Value>(request.body()) else { return status(400) };
    match app.state::<tauri_plugin_menu::Menu<tauri::Wry>>().alert(body) {
        Ok(true) => status(204),
        Ok(false) => status(501),
        Err(error) => {
            eprintln!("[tafac] alert: {error}");
            status(400)
        }
    }
}

fn chrome(app: &AppHandle, request: &http::Request<Vec<u8>>) -> http::Response<Vec<u8>> {
    let Ok(body) = serde_json::from_slice::<Body>(request.body()) else { return status(400) };
    let color = body.color.as_deref().and_then(parse_color);
    let style = body.theme.as_deref().and_then(parse_theme);
    if let Some(window) = app.get_webview_window("main") {
        // On the main thread, where UIKit is touched.
        let _ = window.with_webview(move |webview| unsafe {
            let view: *mut AnyObject = webview.inner().cast();
            if let Some(color) = color {
                paint_behind(view, color);
            }
            if let Some(style) = style {
                let window: *mut AnyObject = msg_send![view, window];
                if !window.is_null() {
                    let _: () = msg_send![window, setOverrideUserInterfaceStyle: style];
                }
            }
        });
        // Held while a quick action's tab is still to be pressed.
        if body.ready && crate::ios_quick_actions::splash_goes_now(app) {
            lift_splash(&window);
        }
    }
    status(204)
}

// Once the window is built: the web view in its place, the view behind it
// in the app's background colour.
pub fn install(window: &WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        let view: *mut AnyObject = webview.inner().cast();
        pin(view);
        allow_windows_without_a_press(view);
        no_link_preview(view);
        bounce(view);
        let traits: *mut AnyObject = msg_send![view, traitCollection];
        let style: isize = if traits.is_null() { STYLE_UNSPECIFIED } else { msg_send![traits, userInterfaceStyle] };
        paint_behind(view, if style == STYLE_DARK { DARK } else { LIGHT });
        see_through(view);
        put_splash(view);
    });
    let window = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SPLASH_HELD_AT_MOST).await;
        lift_splash(&window);
    });
}

// The launch screen, over the page: the same view iOS showed (the
// storyboard's), on the edges of the web view's holder and drawn above
// what is added to it later (the tab bar). A finger goes through it.
unsafe fn put_splash(view: *mut AnyObject) {
    let holder: *mut AnyObject = msg_send![view, superview];
    if holder.is_null() {
        return;
    }
    let name: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c"LaunchScreen".as_ptr()];
    let storyboard: *mut AnyObject = msg_send![class!(UIStoryboard), storyboardWithName: name, bundle: std::ptr::null_mut::<AnyObject>()];
    if storyboard.is_null() {
        return;
    }
    let controller: *mut AnyObject = msg_send![storyboard, instantiateInitialViewController];
    if controller.is_null() {
        return;
    }
    let splash: *mut AnyObject = msg_send![controller, view];
    if splash.is_null() {
        return;
    }
    let _: () = msg_send![splash, setTag: SPLASH_TAG];
    let _: () = msg_send![splash, setUserInteractionEnabled: false];
    let layer: *mut AnyObject = msg_send![splash, layer];
    let _: () = msg_send![layer, setZPosition: 1000.0f64];
    let _: () = msg_send![holder, addSubview: splash];
    let _: () = msg_send![splash, setTranslatesAutoresizingMaskIntoConstraints: false];
    let pin = |anchor: *mut AnyObject, to: *mut AnyObject| {
        let constraint: *mut AnyObject = msg_send![anchor, constraintEqualToAnchor: to];
        let _: () = msg_send![constraint, setActive: true];
    };
    pin(msg_send![splash, topAnchor], msg_send![holder, topAnchor]);
    pin(msg_send![splash, bottomAnchor], msg_send![holder, bottomAnchor]);
    pin(msg_send![splash, leadingAnchor], msg_send![holder, leadingAnchor]);
    pin(msg_send![splash, trailingAnchor], msg_send![holder, trailingAnchor]);
}

// The splash fades out (at once for a student who asked for less motion),
// then goes. Once: the page's word or the time's, whichever comes first.
pub fn lift_splash(window: &WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe {
        let view: *mut AnyObject = webview.inner().cast();
        let holder: *mut AnyObject = msg_send![view, superview];
        if holder.is_null() {
            return;
        }
        let splash: *mut AnyObject = msg_send![holder, viewWithTag: SPLASH_TAG];
        if splash.is_null() {
            return;
        }
        if reduce_motion() {
            let _: () = msg_send![splash, removeFromSuperview];
            return;
        }
        let _: () = msg_send![splash, setTag: LIFTED_TAG];
        let key: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c"opacity".as_ptr()];
        let fade: *mut AnyObject = msg_send![class!(CABasicAnimation), animationWithKeyPath: key];
        let from: *mut AnyObject = msg_send![class!(NSNumber), numberWithFloat: 1.0f32];
        let to: *mut AnyObject = msg_send![class!(NSNumber), numberWithFloat: 0.0f32];
        let curve_name: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c"easeOut".as_ptr()];
        let curve: *mut AnyObject = msg_send![class!(CAMediaTimingFunction), functionWithName: curve_name];
        let _: () = msg_send![fade, setFromValue: from];
        let _: () = msg_send![fade, setToValue: to];
        let _: () = msg_send![fade, setDuration: SPLASH_FADE_SECS];
        let _: () = msg_send![fade, setTimingFunction: curve];
        let layer: *mut AnyObject = msg_send![splash, layer];
        let _: () = msg_send![layer, setOpacity: 0.0f32];
        let _: () = msg_send![layer, addAnimation: fade, forKey: key];
    });
    let window = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs_f64(SPLASH_FADE_SECS + 0.1)).await;
        let _ = window.with_webview(|webview| unsafe {
            let view: *mut AnyObject = webview.inner().cast();
            let holder: *mut AnyObject = msg_send![view, superview];
            if holder.is_null() {
                return;
            }
            let lifted: *mut AnyObject = msg_send![holder, viewWithTag: LIFTED_TAG];
            if !lifted.is_null() {
                let _: () = msg_send![lifted, removeFromSuperview];
            }
        });
    });
}

fn reduce_motion() -> bool {
    extern "C" {
        fn UIAccessibilityIsReduceMotionEnabled() -> bool;
    }
    unsafe { UIAccessibilityIsReduceMotionEnabled() }
}

// Until the page's first frame, WebKit fills the web view with white: the
// launch screen's colour (LaunchScreen.storyboard, LaunchBackground) went
// to white, then to the page's. Clear, the view behind it shows, in that
// same colour, and the page comes onto it (src/iosEnter.js).
unsafe fn see_through(view: *mut AnyObject) {
    let clear: *mut AnyObject = msg_send![class!(UIColor), clearColor];
    let _: () = msg_send![view, setOpaque: false];
    let _: () = msg_send![view, setBackgroundColor: clear];
    let scroller: *mut AnyObject = msg_send![view, scrollView];
    if !scroller.is_null() {
        let _: () = msg_send![scroller, setBackgroundColor: clear];
    }
}

// UIUserInterfaceIdiomPad
const IDIOM_TABLET: isize = 1;

// The web view (a WKWebView) on the edges of the view that holds it; on a
// tablet its top on the safe area's (below the status bar: it follows a
// rotation).
unsafe fn pin(view: *mut AnyObject) {
    let holder: *mut AnyObject = msg_send![view, superview];
    if holder.is_null() {
        return;
    }
    let _: () = msg_send![view, setTranslatesAutoresizingMaskIntoConstraints: false];
    let device: *mut AnyObject = msg_send![class!(UIDevice), currentDevice];
    let idiom: isize = msg_send![device, userInterfaceIdiom];
    let top: *mut AnyObject = if idiom == IDIOM_TABLET {
        let safe_area: *mut AnyObject = msg_send![holder, safeAreaLayoutGuide];
        msg_send![safe_area, topAnchor]
    } else {
        msg_send![holder, topAnchor]
    };

    let pin = |anchor: *mut AnyObject, to: *mut AnyObject| {
        let constraint: *mut AnyObject = msg_send![anchor, constraintEqualToAnchor: to];
        let _: () = msg_send![constraint, setActive: true];
    };
    pin(msg_send![view, topAnchor], top);
    pin(msg_send![view, bottomAnchor], msg_send![holder, bottomAnchor]);
    pin(msg_send![view, leadingAnchor], msg_send![holder, leadingAnchor]);
    pin(msg_send![view, trailingAnchor], msg_send![holder, trailingAnchor]);
}

// The page gives a little past its ends and comes back, as everything that
// scrolls on iOS does (and as the installed web app). Tauri turns it off.
unsafe fn bounce(view: *mut AnyObject) {
    let scroller: *mut AnyObject = msg_send![view, scrollView];
    if !scroller.is_null() {
        let _: () = msg_send![scroller, setBounces: true];
    }
}

// window.open without a press in the page: a tab of the system's bar is
// pressed outside the web view, so the link it opens (Moodle) comes from the
// page with no press of its own, and WebKit would drop it. What opens still
// goes through the app's rule for new windows (ios.rs).
unsafe fn allow_windows_without_a_press(view: *mut AnyObject) {
    let configuration: *mut AnyObject = msg_send![view, configuration];
    let preferences: *mut AnyObject = msg_send![configuration, preferences];
    let _: () = msg_send![preferences, setJavaScriptCanOpenWindowsAutomatically: true];
}

// No preview of a link's page on a long press (a web page's way): a long
// press is the page's own (a mail's, a grade's menu). The callout over a
// link or a picture is off too, in the page (src/overrides.css).
unsafe fn no_link_preview(view: *mut AnyObject) {
    let _: () = msg_send![view, setAllowsLinkPreview: false];
}

// The colour of what shows around the web view: the status bar's strip.
unsafe fn paint_behind(view: *mut AnyObject, [red, green, blue]: [u8; 3]) {
    let holder: *mut AnyObject = msg_send![view, superview];
    if holder.is_null() {
        return;
    }
    let channel = |value: u8| f64::from(value) / 255.0;
    let color: *mut AnyObject =
        msg_send![class!(UIColor), colorWithRed: channel(red), green: channel(green), blue: channel(blue), alpha: 1.0f64];
    let _: () = msg_send![holder, setBackgroundColor: color];
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_colour_is_six_hex_digits() {
        assert_eq!(parse_color("#FCFBF8"), Some([0xFC, 0xFB, 0xF8]));
        assert_eq!(parse_color("#0f0f0f"), Some([0x0F, 0x0F, 0x0F]));
        assert_eq!(parse_color("FCFBF8"), None);
        assert_eq!(parse_color("#fff"), None);
        assert_eq!(parse_color("#gggggg"), None);
        assert_eq!(parse_color("#ééé"), None);
    }

    #[test]
    fn a_theme_is_one_of_the_three() {
        assert_eq!(parse_theme("light"), Some(STYLE_LIGHT));
        assert_eq!(parse_theme("dark"), Some(STYLE_DARK));
        assert_eq!(parse_theme("auto"), Some(STYLE_UNSPECIFIED));
        assert_eq!(parse_theme("sepia"), None);
    }
}
