// Université Paul-Valéry Montpellier 3 — values shared by the client config
// and the build. Pure data only: imported by Node at build time, so no asset
// or browser-only import.
// Not to be confused with the Université de Montpellier (umontpellier in
// tonAPI), another university. What its services are: tonAPI's
// docs/rapports/univ-montp3.md.

import { TAFAC_CONTACT_EMAIL, TAFAC_TEAM } from '../tafac.js'

export const id = 'univ-montp3'

export const university = {
  name: 'Université Paul-Valéry Montpellier 3',
  shortName: 'Paul-Valéry',
  // /montpellier3: this university's landing page.
  slug: 'montpellier3',
  // Open to everyone.
  devOnly: false,
  // A round badge (the name across a circle), shown taller than a wordmark.
  logoShape: 'square',
}

export const register = 'vous'

export const establishmentNames = {
  montp3: 'Université Paul-Valéry Montpellier 3',
}

export const branding = {
  appName: 'Tafac',
  defaultTitle: "Tafac | Cours, notes et services de votre université",
  seoTitle: "Tafac | Client alternatif ENT Université Paul-Valéry Montpellier 3",
  seoDescription: "Client alternatif non officiel aux services numériques de l'Université Paul-Valéry Montpellier 3. Projet étudiant libre, non affilié à l'université.",
  pwaDescription: "Vos services de l'Université Paul-Valéry Montpellier 3 dans une seule app. Projet étudiant non affilié à l'université.",
  nameInText: 'l’Université Paul-Valéry Montpellier 3',
  logoAlt: 'Université Paul-Valéry Montpellier 3',
  sidebarLogoAlt: "Tafac - Université Paul-Valéry Montpellier 3",
  loginFooterLine: "Projet étudiant non officiel, non affilié à l'Université Paul-Valéry Montpellier 3",
  loginPasswordNote: "Votre mot de passe sert uniquement à vous connecter au site de l'université et n'est jamais enregistré",
  about: {
    intro: "est un client alternatif aux services numériques de l'Université Paul-Valéry Montpellier 3.",
    disclaimer:
      "Tafac est un projet étudiant indépendant, non officiel et non affilié à l'Université Paul-Valéry Montpellier 3. Les identifiants servent uniquement à la connexion et ne sont jamais stockés.",
    repoUrl: 'https://github.com/l-ent-univ/tafac',
    team: TAFAC_TEAM,
    contactEmail: TAFAC_CONTACT_EMAIL,
  },
  papillon: { url: 'https://papillon.bzh' },
}

// « monUPV », a uPortal under /uPortal, behind the Apereo CAS (under /cas).
export const entOrigin = 'https://monupv.univ-montp3.fr'
export const casOrigin = 'https://cas.univ-montp3.fr'
export const portalEntryPath = '/uPortal/'

// Timetable from ADE MyPlanning (the student's own, no tree to browse) and
// Moodle. Not here yet: the mail is BlueMind, which the gateway's Messagerie
// doesn't read (Zimbra only); the grades are the scolarité application's;
// the school certificate is a page of the portal, not a file.
export const features = {
  ade: true,
  planning: true,
  moodle: true,
  grades: false,
  mail: false,
  moodleDeadlines: true,
  schoolCertificate: false,
  weather: { enabled: true, defaultCity: 'Montpellier' },
  demo: true,
}

// ADE MyPlanning, behind the CAS.
export const planningOrigin = 'https://mon-planning.univ-montp3.fr'
export const planningServiceUrl = `${planningOrigin}/direct/myplanning.jsp`

// Moodle, signed in through its CAS login.
export const moodleOrigin = 'https://moodle.univ-montp3.fr'

export const gradesCopy = {}

// Look of the automatic icons, see univ-rennes/shared.js.
export const appIcons = {
  style: 'phosphor-duotone',
  colorMode: 'soft',
}
