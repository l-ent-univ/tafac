// Client-safe config for Université Paul-Valéry Montpellier 3.
import logo from './assets/logo.svg'
import {
  appIcons,
  id,
  branding,
  casOrigin,
  entOrigin,
  establishmentNames,
  features,
  gradesCopy,
  moodleOrigin,
  planningServiceUrl,
  portalEntryPath,
  register,
  university,
} from './shared.js'

export default {
  id,
  appIconStyle: appIcons.style,

  university,
  register,

  branding: {
    ...branding,
    // A badge in one colour, inverted in dark mode (shared.js).
    logo,
    logoShape: university.logoShape,
  },

  origins: {
    ent: entOrigin,
    cas: casOrigin,
    // Sidebar / tab bar "Moodle" link (features.moodle).
    moodle: moodleOrigin,
  },

  auth: {
    portalEntryPath,
  },

  features,

  planning: {
    serviceUrl: planningServiceUrl,
    // MyPlanning gives the student's own timetable: no group to choose.
    personal: true,
    // No tree of rooms, staff or groups to browse there: no side panel.
    directory: { kinds: [] },
  },

  // One establishment for everyone, with the "Prochain cours" card.
  establishments: {
    fallbackId: 'montp3',
    byId: {
      montp3: {
        label: establishmentNames.montp3,
        nextClassWidget: true,
      },
    },
  },

  services: {
    getAppIcon: () => null,
    categories: [],
  },

  grades: gradesCopy,
}
