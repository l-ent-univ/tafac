// The quick actions of the app's icon on the home screen (a long press on
// it): « Planning », « Messagerie », « Mes notes », each opening its tab.
//
// The page says which, from the tabs it shows this student
// (src/iosQuickActions.js, POST /__ios/quickactions, ios_chrome.rs): a
// university without grades never offers « Mes notes ». None as the app
// starts, until the page says them, and none once nobody is signed in.
//
// An action picked is a press on that tab of the system's bar
// (plugins/tabbar), the same way as a finger's. When it opened the app, the
// tab waits for the bar, and the splash stays over the page until it is
// pressed (quick_actions.rs, `Launch`).
//
// How UIKit hands an action over: to the app's delegate, or to its scene's
// on the scene lifecycle (which iOS may run the app on without the
// Info.plist asking for it). Both delegates are tao's, made at run time
// (« AppDelegate », « TaoSceneDelegate »), and neither does anything with
// quick actions. They are given the methods UIKit asks for, added (not
// replacing anything: one tao would add itself is left alone), before
// UIApplicationMain starts, so that UIKit sees them from the first:
// - application:performActionForShortcutItem:completionHandler: (the app's
//   delegate) and windowScene:performActionForShortcutItem:completionHandler:
//   (the scene's): an action picked, the app open or not on the app's
//   lifecycle, open on the scene's;
// - the one method wrapped: the scene's scene:willConnectToSession:options:,
//   where the scene lifecycle hands the action that opened the app (its
//   options' shortcutItem) and nowhere else. It reads it, and the link that
//   opened the app, which comes there the same way (its URLContexts,
//   ios_settings_link.rs), then calls tao's own, unchanged.
// A Tauri plugin can't do this: Tauri's iOS plugins hear of the web view,
// never of the app's or the scene's delegate.

use std::ffi::{c_char, c_void, CStr, CString};
use std::sync::{Mutex, Once, OnceLock};
use std::time::Duration;

use objc2::ffi::class_addMethod;
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::{class, msg_send, sel};
use tauri::{AppHandle, Manager};

use crate::quick_actions::{self, Launch, Lift};

static APP: OnceLock<AppHandle> = OnceLock::new();
static LAUNCH: Mutex<Launch> = Mutex::new(Launch::NEW);
static INSTALL: Once = Once::new();
// tao's scene:willConnectToSession:options:, called by the one wrapping it.
static WILL_CONNECT: OnceLock<Imp> = OnceLock::new();

// How long the splash waits for the tab bar, past the page's first view:
// a page that says no tabs is on its sign-in.
const TAB_BAR_AT_MOST: Duration = Duration::from_secs(2);
// The page's switch to the tab pressed (its fade), under the splash.
const SWITCH: Duration = Duration::from_millis(250);

type Connect = unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *mut AnyObject, *mut AnyObject);
type Perform = unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *mut AnyObject, *mut AnyObject);

// A block taking a BOOL, as Clang lays every block out: its function after
// the isa, the flags and a reserved word.
#[repr(C)]
struct BoolBlock {
    isa: *const c_void,
    flags: i32,
    reserved: i32,
    invoke: unsafe extern "C" fn(*mut BoolBlock, Bool),
}

pub(crate) unsafe fn text(object: *mut AnyObject) -> Option<String> {
    if object.is_null() {
        return None;
    }
    let utf8: *const c_char = msg_send![object, UTF8String];
    if utf8.is_null() {
        return None;
    }
    CStr::from_ptr(utf8).to_str().ok().map(str::to_string)
}

unsafe fn ns_string(text: &str) -> Option<*mut AnyObject> {
    let text = CString::new(text).ok()?;
    let string: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: text.as_ptr()];
    (!string.is_null()).then_some(string)
}

// A UIApplicationShortcutItem's tab.
unsafe fn tab_of(item: *mut AnyObject) -> Option<String> {
    if item.is_null() {
        return None;
    }
    // Its `type` (a word Rust keeps for itself), by key.
    let key = ns_string("type")?;
    let kind: *mut AnyObject = msg_send![item, valueForKey: key];
    quick_actions::tab(&text(kind)?).map(str::to_string)
}

unsafe extern "C-unwind" fn perform_action(
    _delegate: *mut AnyObject,
    _selector: Sel,
    _app_or_scene: *mut AnyObject,
    item: *mut AnyObject,
    completion: *mut AnyObject,
) {
    let tab = tab_of(item);
    #[cfg(debug_assertions)]
    eprintln!("[tafac] quick action picked: {tab:?}");
    let handled = tab.is_some();
    if let Some(tab) = tab {
        picked(&tab, true);
    }
    let block = completion.cast::<BoolBlock>();
    if !block.is_null() {
        ((*block).invoke)(block, Bool::new(handled));
    }
}

unsafe extern "C-unwind" fn will_connect(
    delegate: *mut AnyObject,
    selector: Sel,
    scene: *mut AnyObject,
    session: *mut AnyObject,
    options: *mut AnyObject,
) {
    if !options.is_null() {
        crate::ios_settings_link::connecting(options);
        let item: *mut AnyObject = msg_send![options, shortcutItem];
        if let Some(tab) = tab_of(item) {
            #[cfg(debug_assertions)]
            eprintln!("[tafac] opened by a quick action: {tab}");
            picked(&tab, false);
        }
    }
    if let Some(&original) = WILL_CONNECT.get() {
        let original: Connect = std::mem::transmute::<Imp, Connect>(original);
        original(delegate, selector, scene, session, options);
    }
}

// Not added when the class already has its own.
unsafe fn add(class: &AnyClass, selector: Sel, method: Perform) {
    // Nothing back, the receiver, the selector, two objects and a block.
    let types = c"v@:@@@?";
    let method: Imp = std::mem::transmute::<Perform, Imp>(method);
    let class = (class as *const AnyClass).cast_mut();
    if !class_addMethod(class, selector, method, types.as_ptr()).as_bool() {
        eprintln!("[tafac] quick actions: {selector:?} was there already");
    }
}

// Once, before the app runs (ios.rs: after tao made its delegates, before
// UIApplicationMain).
pub fn install() {
    INSTALL.call_once(|| unsafe {
        if let Some(app_delegate) = AnyClass::get(c"AppDelegate") {
            add(app_delegate, sel!(application:performActionForShortcutItem:completionHandler:), perform_action);
        }
        let Some(scene_delegate) = AnyClass::get(c"TaoSceneDelegate") else { return };
        add(scene_delegate, sel!(windowScene:performActionForShortcutItem:completionHandler:), perform_action);
        // tao's own method, not one it inherits: only that one is wrapped.
        let selector = sel!(scene:willConnectToSession:options:);
        let own = scene_delegate.instance_methods().iter().find(|method| method.name() == selector).copied();
        if let Some(method) = own {
            let ours: Imp = std::mem::transmute::<Connect, Imp>(will_connect);
            let _ = WILL_CONNECT.set(method.implementation());
            method.set_implementation(ours);
        }
    });
}

// In the app's setup: the app's handle, and no quick action until the page
// says them (the ones of a session since gone would otherwise stay).
pub fn start(app: &AppHandle) {
    let _ = APP.set(app.clone());
    put(app, Vec::new());
}

// POST /__ios/quickactions { items: [{ id, label }] }
pub fn route(app: &AppHandle, body: &[u8]) -> u16 {
    let Some(items) = quick_actions::items(body) else { return 400 };
    put(app, items);
    204
}

fn put(app: &AppHandle, items: Vec<quick_actions::Item>) {
    let _ = app.run_on_main_thread(move || unsafe { put_items(&items) });
}

unsafe fn put_items(items: &[quick_actions::Item]) {
    let application: *mut AnyObject = msg_send![class!(UIApplication), sharedApplication];
    if application.is_null() {
        return;
    }
    let list: *mut AnyObject = msg_send![class!(NSMutableArray), array];
    for item in items {
        let (Some(kind), Some(title)) = (ns_string(&quick_actions::kind(&item.id)), ns_string(&item.label)) else { continue };
        let icon: *mut AnyObject = match quick_actions::icon(&item.id) {
            Some((asset, symbol)) => {
                let Some(asset) = ns_string(asset) else { continue };
                let drawn: *mut AnyObject = msg_send![class!(UIImage), imageNamed: asset];
                if drawn.is_null() {
                    let Some(symbol) = ns_string(symbol) else { continue };
                    msg_send![class!(UIApplicationShortcutIcon), iconWithSystemImageName: symbol]
                } else {
                    msg_send![class!(UIApplicationShortcutIcon), iconWithTemplateImageName: asset]
                }
            }
            None => std::ptr::null_mut(),
        };
        let nothing = std::ptr::null_mut::<AnyObject>();
        let shortcut: Allocated<AnyObject> = msg_send![class!(UIApplicationShortcutItem), alloc];
        let shortcut: Retained<AnyObject> =
            msg_send![shortcut, initWithType: kind, localizedTitle: title, localizedSubtitle: nothing, icon: icon, userInfo: nothing];
        let _: () = msg_send![list, addObject: &*shortcut];
    }
    let _: () = msg_send![application, setShortcutItems: list];
}

// A quick action picked. `open`: the app was running, so what it shows
// over the page (the browser sheet, the share sheet) goes first.
fn picked(tab: &str, open: bool) {
    let press = LAUNCH.lock().map(|mut launch| launch.picked(tab)).unwrap_or(None);
    if let Some(tab) = press {
        if open {
            close_what_is_over();
        }
        press_tab(tab);
    }
}

// Also before the page asks about settings a link brought
// (ios_settings_link.rs).
pub(crate) fn close_what_is_over() {
    let Some(window) = APP.get().and_then(|app| app.get_webview_window("main")) else { return };
    let _ = window.with_webview(|webview| unsafe {
        let controller: *mut AnyObject = webview.view_controller().cast();
        if controller.is_null() {
            return;
        }
        let shown: *mut AnyObject = msg_send![controller, presentedViewController];
        if !shown.is_null() {
            let nothing = std::ptr::null_mut::<AnyObject>();
            let _: () = msg_send![controller, dismissViewControllerAnimated: false, completion: nothing];
        }
    });
}

// As a finger would, off the main thread (the plugin answers from there).
fn press_tab(tab: String) {
    let Some(app) = APP.get().cloned() else { return };
    let lift = LAUNCH.lock().map(|mut launch| launch.pressed()).unwrap_or(Lift::Not);
    tauri::async_runtime::spawn(async move {
        if let Err(error) = app.state::<tauri_plugin_tabbar::TabBar<tauri::Wry>>().press(&tab) {
            eprintln!("[tafac] quick action: {error}");
        }
        lift_splash(&app, lift).await;
    });
}

async fn lift_splash(app: &AppHandle, lift: Lift) {
    let delay = match lift {
        Lift::Now => Duration::ZERO,
        Lift::AfterSwitch => SWITCH,
        Lift::Not => return,
    };
    tokio::time::sleep(delay).await;
    if let Some(window) = app.get_webview_window("main") {
        crate::ios_chrome::lift_splash(&window);
    }
}

// The tab bar's state, as the page said it (ios_chrome.rs): the tab an
// action waits for is pressed once the bar has it.
pub fn tab_bar_said(state: &serde_json::Value) {
    let tabs = state
        .get("items")
        .and_then(|items| items.as_array())
        .map(|items| items.iter().filter_map(|item| item.get("id")?.as_str().map(str::to_string)).collect())
        .unwrap_or_default();
    let selected = state.get("selected").and_then(|id| id.as_str()).map(str::to_string);
    let press = LAUNCH.lock().map(|mut launch| launch.tabs(tabs, selected)).unwrap_or(None);
    if let Some(tab) = press {
        press_tab(tab);
    }
}

// The page's first view is drawn (ios_chrome.rs): whether the splash goes
// now. Held for a tab still to press, at most TAB_BAR_AT_MOST.
pub fn splash_goes_now(app: &AppHandle) -> bool {
    let lift = LAUNCH.lock().map(|mut launch| launch.ready()).unwrap_or(Lift::Now);
    match lift {
        Lift::Now => true,
        Lift::AfterSwitch => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move { lift_splash(&app, Lift::AfterSwitch).await });
            false
        }
        Lift::Not => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(TAB_BAR_AT_MOST).await;
                let lift = LAUNCH.lock().map(|mut launch| launch.give_up()).unwrap_or(Lift::Not);
                lift_splash(&app, lift).await;
            });
            false
        }
    }
}
