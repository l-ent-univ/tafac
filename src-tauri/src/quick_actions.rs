// The iOS app's quick actions (a long press on its icon on the home screen:
// « Planning », « Messagerie », « Mes notes »), what of them is plain logic:
// what the page may say, and when a tab is pressed and the splash lifted as
// the app opens. UIKit's side is ios_quick_actions.rs.

use serde::Deserialize;

// A quick action's type is the tab it opens, after this.
const TYPE_PREFIX: &str = "fr.tafac.ios.tab.";
// UIKit shows four of an app's quick actions at most.
const AT_MOST: usize = 4;
// A tab's id (src/navItems.js), and a label that fits the menu's line.
const ID_AT_MOST: usize = 24;
const LABEL_AT_MOST: usize = 40;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Item {
    pub id: String,
    pub label: String,
}

#[derive(Deserialize)]
struct Body {
    items: Vec<Item>,
}

fn is_tab_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= ID_AT_MOST && id.bytes().all(|byte| byte.is_ascii_lowercase())
}

// What the page says, { items: [{ id, label }] }: the quick actions, in
// its order. None for a body that isn't that; an item that is no tab, or
// says nothing, is left out.
pub fn items(body: &[u8]) -> Option<Vec<Item>> {
    let body: Body = serde_json::from_slice(body).ok()?;
    let mut items: Vec<Item> = Vec::new();
    for item in body.items {
        let label = item.label.trim();
        let fits = !label.is_empty() && label.chars().count() <= LABEL_AT_MOST && !label.contains('\0');
        if is_tab_id(&item.id) && fits && !items.iter().any(|kept| kept.id == item.id) {
            items.push(Item { id: item.id, label: label.to_string() });
        }
    }
    items.truncate(AT_MOST);
    Some(items)
}

pub fn kind(id: &str) -> String {
    format!("{TYPE_PREFIX}{id}")
}

// The tab a quick action opens.
pub fn tab(kind: &str) -> Option<&str> {
    kind.strip_prefix(TYPE_PREFIX).filter(|id| is_tab_id(id))
}

// A tab's icon in the menu: the tab bar's own (Phosphor's, drawn as the
// page's bar draws them), in the app's asset catalog
// (gen/apple/Assets.xcassets), and the SF Symbol the tab bar falls back
// on (src/iosTabBar.js) should that one be missing.
pub fn icon(id: &str) -> Option<(&'static str, &'static str)> {
    match id {
        "planning" => Some(("QuickActionPlanning", "calendar")),
        "mail" => Some(("QuickActionMail", "envelope")),
        "grades" => Some(("QuickActionGrades", "chart.pie")),
        _ => None,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Splash {
    // Over the page, as the app opens (ios_chrome.rs).
    Up,
    // The page's first view is drawn, but a tab is still to be pressed.
    Held,
    Down,
}

// When the splash over the page goes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lift {
    Now,
    // Once the page has switched to the tab pressed (the switch's fade).
    AfterSwitch,
    // Not now: held, or gone already.
    Not,
}

// A quick action picked, from the app's opening to the tab it opens.
//
// Opened by one, the app has no tab bar yet: the page says its tabs only
// once it has started. The tab waits for them, then is pressed as a finger
// would (the same way as one), and the splash stays over the page until
// then, so that « Accueil » never shows on the way. With the app already
// open, the tab is pressed at once.
#[derive(Debug)]
pub struct Launch {
    tabs: Vec<String>,
    selected: Option<String>,
    waiting: Option<String>,
    splash: Splash,
    // A tab pressed while the splash was still up.
    pressed: bool,
}

impl Default for Launch {
    fn default() -> Self {
        Self::NEW
    }
}

impl Launch {
    // As the app starts (a static's).
    pub const NEW: Launch = Launch { tabs: Vec::new(), selected: None, waiting: None, splash: Splash::Up, pressed: false };

    // A quick action picked: the tab to press now, if any. While the app
    // opens, one the tab bar doesn't have yet waits for it; once open, a
    // tab not there (nobody signed in) is nothing to press.
    pub fn picked(&mut self, id: &str) -> Option<String> {
        if self.tabs.iter().any(|tab| tab == id) {
            self.waiting = None;
            return (self.selected.as_deref() != Some(id)).then(|| id.to_string());
        }
        if self.splash != Splash::Down {
            self.waiting = Some(id.to_string());
        }
        None
    }

    // The tab bar's tabs, as the page said them: the tab waiting, to press
    // now. A tab this student doesn't have is dropped.
    pub fn tabs(&mut self, tabs: Vec<String>, selected: Option<String>) -> Option<String> {
        self.tabs = tabs;
        self.selected = selected;
        if self.tabs.is_empty() {
            return None;
        }
        let id = self.waiting.take()?;
        (self.tabs.contains(&id) && self.selected.as_ref() != Some(&id)).then_some(id)
    }

    // A tab was pressed (just after picked or tabs said so).
    pub fn pressed(&mut self) -> Lift {
        match self.splash {
            Splash::Held => {
                self.splash = Splash::Down;
                Lift::AfterSwitch
            }
            Splash::Up => {
                self.pressed = true;
                Lift::Not
            }
            Splash::Down => Lift::Not,
        }
    }

    // The page's first view is drawn.
    pub fn ready(&mut self) -> Lift {
        if self.waiting.is_some() {
            self.splash = Splash::Held;
            return Lift::Not;
        }
        let switched = self.splash == Splash::Up && self.pressed;
        self.splash = Splash::Down;
        if switched {
            Lift::AfterSwitch
        } else {
            Lift::Now
        }
    }

    // The tab bar never came with the tab (nobody signed in, the page on
    // its sign-in): the action is dropped, the splash held goes.
    pub fn give_up(&mut self) -> Lift {
        self.waiting = None;
        if self.splash == Splash::Held {
            self.splash = Splash::Down;
            Lift::Now
        } else {
            Lift::Not
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tabs(ids: &[&str]) -> Vec<String> {
        ids.iter().map(|id| id.to_string()).collect()
    }

    #[test]
    fn the_page_says_its_quick_actions() {
        let body = br#"{ "items": [{ "id": "planning", "label": "Planning" }, { "id": "mail", "label": " Messagerie " }] }"#;
        assert_eq!(
            items(body),
            Some(vec![
                Item { id: "planning".into(), label: "Planning".into() },
                Item { id: "mail".into(), label: "Messagerie".into() },
            ])
        );
        assert_eq!(items(br#"{ "items": [] }"#), Some(vec![]));
        assert_eq!(items(b"[]"), None);
        assert_eq!(items(b"nope"), None);
    }

    #[test]
    fn what_is_no_tab_is_left_out() {
        let body = br#"{ "items": [
            { "id": "Planning", "label": "Planning" },
            { "id": "../mail", "label": "Messagerie" },
            { "id": "grades", "label": "   " },
            { "id": "mail", "label": "Messagerie" },
            { "id": "mail", "label": "Encore" }
        ] }"#;
        assert_eq!(items(body), Some(vec![Item { id: "mail".into(), label: "Messagerie".into() }]));
        let long = format!(r#"{{ "items": [{{ "id": "mail", "label": "{}" }}] }}"#, "a".repeat(41));
        assert_eq!(items(long.as_bytes()), Some(vec![]));
    }

    #[test]
    fn four_at_most() {
        let body = br#"{ "items": [{ "id": "a", "label": "A" }, { "id": "b", "label": "B" }, { "id": "c", "label": "C" }, { "id": "d", "label": "D" }, { "id": "e", "label": "E" }] }"#;
        assert_eq!(items(body).unwrap().len(), 4);
    }

    #[test]
    fn a_type_says_its_tab() {
        assert_eq!(kind("planning"), "fr.tafac.ios.tab.planning");
        assert_eq!(tab(&kind("planning")), Some("planning"));
        assert_eq!(tab("fr.tafac.ios.tab."), None);
        assert_eq!(tab("fr.tafac.ios.tab.Mail"), None);
        assert_eq!(tab("com.example.planning"), None);
    }

    #[test]
    fn each_tab_has_its_icon() {
        for id in ["planning", "mail", "grades"] {
            assert!(icon(id).is_some(), "{id}");
        }
        assert_eq!(icon("moodle"), None);
    }

    #[test]
    fn opened_by_a_quick_action_the_tab_waits_for_the_bar_under_the_splash() {
        let mut launch = Launch::default();
        assert_eq!(launch.picked("planning"), None);
        // The page's first view (« Accueil ») is drawn before its tabs are said.
        assert_eq!(launch.ready(), Lift::Not);
        assert_eq!(launch.tabs(tabs(&["home", "grades", "planning"]), Some("home".into())), Some("planning".into()));
        assert_eq!(launch.pressed(), Lift::AfterSwitch);
        // Said again (the planning now selected): nothing more.
        assert_eq!(launch.tabs(tabs(&["home", "grades", "planning"]), Some("planning".into())), None);
    }

    #[test]
    fn the_tabs_said_before_the_first_view_lift_the_splash_after_the_switch() {
        let mut launch = Launch::default();
        assert_eq!(launch.picked("mail"), None);
        assert_eq!(launch.tabs(tabs(&["home", "mail"]), Some("home".into())), Some("mail".into()));
        assert_eq!(launch.pressed(), Lift::Not);
        assert_eq!(launch.ready(), Lift::AfterSwitch);
    }

    #[test]
    fn a_tab_this_student_lacks_is_dropped() {
        let mut launch = Launch::default();
        assert_eq!(launch.picked("grades"), None);
        assert_eq!(launch.ready(), Lift::Not);
        assert_eq!(launch.tabs(tabs(&["home", "planning"]), Some("home".into())), None);
        // Nothing waits any more: the splash goes as it would have.
        assert_eq!(launch.give_up(), Lift::Now);
        assert_eq!(launch.tabs(tabs(&["home", "planning", "grades"]), Some("home".into())), None);
    }

    #[test]
    fn signed_out_the_splash_is_not_held_for_long() {
        let mut launch = Launch::default();
        assert_eq!(launch.picked("planning"), None);
        assert_eq!(launch.ready(), Lift::Not);
        assert_eq!(launch.give_up(), Lift::Now);
        // Signed in later: the old action isn't pressed then.
        assert_eq!(launch.tabs(tabs(&["home", "planning"]), Some("home".into())), None);
    }

    #[test]
    fn no_quick_action_the_splash_goes_as_before() {
        let mut launch = Launch::default();
        assert_eq!(launch.tabs(tabs(&["home", "planning"]), Some("home".into())), None);
        assert_eq!(launch.ready(), Lift::Now);
        assert_eq!(launch.give_up(), Lift::Not);
    }

    #[test]
    fn the_app_open_a_tab_is_pressed_at_once() {
        let mut launch = Launch::default();
        launch.tabs(tabs(&["home", "planning", "mail"]), Some("home".into()));
        launch.ready();
        assert_eq!(launch.picked("mail"), Some("mail".into()));
        assert_eq!(launch.pressed(), Lift::Not);
        // The tab already shown: nothing to press (a press would scroll it
        // to its top).
        launch.tabs(tabs(&["home", "planning", "mail"]), Some("mail".into()));
        assert_eq!(launch.picked("mail"), None);
        // Not there (signed out since): nothing, and nothing waits.
        launch.tabs(Vec::new(), None);
        assert_eq!(launch.picked("planning"), None);
        assert_eq!(launch.tabs(tabs(&["home", "planning"]), Some("home".into())), None);
    }
}
