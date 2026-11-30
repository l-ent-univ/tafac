// The iOS app's quick actions (a long press on its icon on the home screen)
// as the app reads them (src/iosQuickActions.js, src-tauri/src/ios_quick_actions.rs).

// The tabs a quick action may open, in the order the menu lists them. Only
// pages of the app: a tab that is a link (the webmail where mail isn't a
// page), greyed (« Mes notes » not open yet) or absent for this student and
// university is never offered.
const QUICK_ACTION_TABS = ['planning', 'mail', 'grades']

// `items`: the tab bar's items (src/components/MobileTabBar.jsx). The full
// label, not the bar's shorter one: the menu has room for « Messagerie ».
export function quickActionItems(items) {
  return QUICK_ACTION_TABS
    .map((id) => items.find((item) => item.id === id))
    .filter((item) => item?.page && !item.href && !item.disabled)
    .map((item) => ({ id: item.id, label: item.label }))
}
