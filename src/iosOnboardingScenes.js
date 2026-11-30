// iOS app, first launch (docs/IOS-ONBOARDING.md): the story's pages and
// what is behind each one. Data only: the screens are
// src/components/IosOnboarding.jsx.
import { r } from './register.js'
import aerial from './assets/wallpapers/tafac/aerial.webp'
import lake from './assets/wallpapers/tafac/lake.webp'
import lanterns from './assets/wallpapers/tafac/lanterns.webp'
import planet from './assets/wallpapers/tafac/planet.webp'

// Tafac's renders (Réglages › Fond d’écran has them too), 16:9: a phone
// shows a part of one. A scene says which: `x` percent along it (0: its
// left edge), and, closer than the whole height (`z`, 1 by default: more
// is softer, a render is 1080 px tall), `y` percent down it (0: its top).
export const SCENE_PHOTOS = { aerial, lake, planet, lanterns }

// « Accueil »'s icons as short clips with a transparent background, which
// turn once and stop facing front (HomeIcon plays them small): `mov` for
// WebKit, `webm` for the others (src/alphaVideo.js), `still` their last
// frame.
const clips = import.meta.glob('./assets/home-icons-3d/*.{webm,mov,png}', { eager: true, query: '?url', import: 'default' })

export function sceneClip(name) {
  const file = (extension) => clips[`./assets/home-icons-3d/${name}.${extension}`] ?? null
  return { webm: file('webm'), mov: file('mov'), still: file('png') }
}

// The story, in order. Each page: the feature's name as the app says it,
// one line (in the register in force: before a university is picked,
// « vous »), a line under it where the feature isn't every university's,
// its scene and its icon's clip. Three pages in a row are on the lake:
// between them the scene travels along its shore, to the icon of each.
export const STORY_PAGES = [
  {
    id: 'home',
    title: 'Accueil',
    line: () => r('Ce qui t’attend aujourd’hui', 'Ce qui vous attend aujourd’hui'),
    // « Applications »' own icon in the sharp part, nothing behind the logo.
    photo: 'aerial',
    x: 66,
    y: 100,
    z: 1.2,
    clip: 'apps',
  },
  {
    id: 'planning',
    title: 'Planning',
    line: () => r('Tes cours, leurs salles et leurs enseignants', 'Vos cours, leurs salles et leurs enseignants'),
    photo: 'lake',
    x: 2,
    clip: 'calendar',
  },
  {
    id: 'mail',
    title: 'Messagerie',
    line: () => r('Tes mails de la fac, à lire et à écrire', 'Vos mails de la fac, à lire et à écrire'),
    photo: 'lake',
    x: 41,
    clip: 'mail',
  },
  {
    id: 'grades',
    title: 'Mes notes',
    line: () => r('Tes notes et tes moyennes par UE', 'Vos notes et vos moyennes par UE'),
    helper: 'Pour les BUT qui utilisent ScoDoc',
    photo: 'lake',
    x: 100,
    clip: 'grades',
  },
  {
    id: 'moodle',
    title: 'Moodle',
    line: () => r('Tes devoirs à rendre et leurs échéances', 'Vos devoirs à rendre et leurs échéances'),
    // The planet's right side down behind the cards, the bench at its edge.
    photo: 'planet',
    x: 78,
    y: 100,
    z: 1.3,
    clip: 'homework',
  },
  {
    id: 'widget',
    title: 'Widget',
    line: () => r('Tes prochains cours sur l’écran d’accueil', 'Vos prochains cours sur l’écran d’accueil'),
    // The calendar up in the sky, clear of the header; what floats lower
    // in the render is off to the sides.
    photo: 'lanterns',
    x: 32,
    y: 0,
    z: 1.1,
    clip: 'calendar',
  },
]

// Behind the steps after the story: the planet, rising over the sheet's
// top edge.
export const STEPS_SCENE = { photo: 'planet', x: 50 }

// A photo decoded ahead, so that it is there with the frame that shows it.
// Never rejects: a photo that can't be read just comes late.
export function decodeScenePhoto(name) {
  const image = new Image()
  image.src = SCENE_PHOTOS[name]
  return typeof image.decode === 'function' ? image.decode().catch(() => {}) : Promise.resolve()
}
