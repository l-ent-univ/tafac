// Aix-Marseille Université — values shared by the client config and the
// build. Pure data only: imported by Node at build time, so no asset or
// browser-only import.
// What its services are: tonAPI's docs/rapports/univ-amu.md.

import { TAFAC_CONTACT_EMAIL, TAFAC_TEAM } from '../tafac.js'

export const id = 'univ-amu'

export const university = {
  name: 'Aix-Marseille Université',
  shortName: 'Aix-Marseille',
  // /aix-marseille: this university's landing page.
  slug: 'aix-marseille',
  // Open to everyone.
  devOnly: false,
}

export const register = 'vous'

export const establishmentNames = {
  amu: 'Aix-Marseille Université',
}

export const branding = {
  appName: 'Tafac',
  defaultTitle: "Tafac | Cours, notes et services de votre université",
  seoTitle: "Tafac | Client alternatif ENT Aix-Marseille Université",
  seoDescription: "Client alternatif non officiel aux services numériques d'Aix-Marseille Université. Projet étudiant libre, non affilié à l'université.",
  pwaDescription: "Vos services d'Aix-Marseille Université dans une seule app. Projet étudiant non affilié à l'université.",
  nameInText: 'l’université d’Aix-Marseille',
  logoAlt: 'Aix-Marseille Université',
  sidebarLogoAlt: "Tafac - Aix-Marseille Université",
  loginFooterLine: "Projet étudiant non officiel, non affilié à Aix-Marseille Université",
  loginPasswordNote: "Votre mot de passe sert uniquement à vous connecter au site de l'université et n'est jamais enregistré",
  about: {
    intro: "est un client alternatif aux services numériques d'Aix-Marseille Université.",
    disclaimer:
      "Tafac est un projet étudiant indépendant, non officiel et non affilié à Aix-Marseille Université. Les identifiants servent uniquement à la connexion et ne sont jamais stockés.",
    repoUrl: 'https://github.com/l-ent-univ/tafac',
    team: TAFAC_TEAM,
    contactEmail: TAFAC_CONTACT_EMAIL,
  },
  papillon: { url: 'https://papillon.bzh' },
}

// The ENT is ESUP-Portillon, a single page at the root of its host, behind
// the Apereo CAS (under /cas).
export const entOrigin = 'https://ent.univ-amu.fr'
export const casOrigin = 'https://ident.univ-amu.fr'
export const portalEntryPath = '/'

// Moodle (« AMeTICE »), the school certificate (MonDossierWeb) and the
// timetable (ADE MyPlanning, the student's own). Not here: the grades are
// MonDossierWeb's, which nothing reads yet; the mail is Microsoft 365,
// which the gateway's Messagerie doesn't read (Zimbra only).
export const features = {
  ade: true,
  planning: true,
  moodle: true,
  grades: false,
  mail: false,
  moodleDeadlines: true,
  // « Certificat de scolarité » in Réglages › Compte, from MonDossierWeb.
  schoolCertificate: true,
  weather: { enabled: true, defaultCity: 'Marseille' },
  demo: true,
}

// ADE MyPlanning, behind the CAS.
export const planningOrigin = 'https://agenda-web-consult.univ-amu.fr'
export const planningServiceUrl = `${planningOrigin}/direct/myplanning.jsp`

// Moodle, signed in through its CAS login.
export const moodleOrigin = 'https://ametice.univ-amu.fr'

export const gradesCopy = {}

// Look of the automatic icons, see univ-rennes/shared.js.
export const appIcons = {
  style: 'phosphor-duotone',
  colorMode: 'soft',
}
