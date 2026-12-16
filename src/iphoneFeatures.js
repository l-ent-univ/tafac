import { r } from './register.js'

// What only the iPhone app does (docs/IOS.md, src-tauri/src/ios_*.rs), as
// the Mac's features (MacAppPanel's AppFeatures): the apps' modal
// (AppsDownloadModal) and the home-screen web app's screen
// (IphoneAppTakeover). `detail`: a function, for the register at render.
export const IPHONE_FEATURES = [
  {
    icon: 'ph:bell',
    color: '#ff3b30',
    title: 'Notifications',
    detail: () => 'Nouvelle note, absence, mail ou devoir Moodle',
  },
  {
    icon: 'ph:squares-four',
    color: '#1a73e8',
    title: 'Widget',
    detail: () => r('Tes prochains cours sur l’écran d’accueil', 'Vos prochains cours sur l’écran d’accueil'),
  },
  {
    icon: 'ph:key',
    color: '#34a853',
    title: 'Toujours connecté',
    detail: () => r('Reconnecté tout seul quand ta session expire', 'Reconnecté tout seul quand votre session expire'),
  },
  {
    icon: 'ph:hand-tap',
    color: '#8e44d6',
    title: 'Raccourcis',
    detail: () => 'Planning, Messagerie ou Mes notes, d’un appui long sur l’icône',
  },
]
