// Client-safe config for Aix-Marseille Université.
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
    // The « amU » wordmark, one colour: inverted in dark mode.
    logo,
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
    fallbackId: 'amu',
    byId: {
      amu: {
        label: establishmentNames.amu,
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
