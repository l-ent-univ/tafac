// « Accueil »'s two layouts. Where Tafac has its four services for the
// student, the page has their cards, with the favourites in a row above
// them and every application in a drawer. With three or fewer, the cards
// leave much of the page empty: they come first, and every application is
// listed under them, as the dashboard listed them.

// Tafac's own services, by their nav item (src/navItems.js). « Assiduité »
// comes with « Mes notes » and « Vie étudiante » isn't the university's:
// neither counts.
const SERVICE_IDS = ['grades', 'planning', 'mail', 'moodle']
// This many services or fewer: every application on the page.
export const HOME_LISTS_APPS_UP_TO = 3

// How many of them the student has, from their nav items (a greyed-out
// « Mes notes » isn't one).
export function countHomeServices(navItems) {
  return (navItems ?? []).filter((item) => SERVICE_IDS.includes(item?.id) && !item.disabled).length
}

export function homeListsEveryApp(navItems) {
  return countHomeServices(navItems) <= HOME_LISTS_APPS_UP_TO
}
