import universityConfig from '@university'
import { ENT_AUTH_PREFIX, getTimetableTree, serverFetch } from './entApi'
import { toFormationSlug } from './formationSlug'
import { r } from './register.js'

// The bureaux des étudiants and the admin panel: Tafac's own data, kept on
// tafac.fr (back/crates/tafac-bde, its routes listed at the top of its
// lib.rs). Each call answers { ok, status, data }; a refusal's `data.error`
// is a code (errorText says it in words).

const BDE = `${ENT_AUTH_PREFIX}/bde`

async function ask(path, { method = 'GET', body } = {}) {
  // The gateway takes a change (any but a DELETE) only said to be JSON
  // (415 otherwise): one with nothing to say sends an empty object.
  if (body === undefined && method !== 'GET' && method !== 'DELETE') body = {}
  try {
    const response = await serverFetch(`${BDE}${path}`, {
      method,
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = await response.json().catch(() => null)
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

// The logo's address as the page asks it (the server gives its path).
// The server's addresses (/__ent_auth/…) as the page asks them.
export const bdeAssetUrl = (path) => (path ? path.replace(/^\/__ent_auth/, ENT_AUTH_PREFIX) : null)

export function bdeLogoUrl(association) {
  return bdeAssetUrl(association?.logo)
}

export const getBdeMe = () => ask('/me')

// The student's BDE: their formation's (its slug, src/formationSlug.js),
// else their establishment's, else their university's.
export function getStudentBde(establishment, formation) {
  const query = new URLSearchParams()
  if (establishment) query.set('establishment', establishment)
  if (formation) query.set('formation', formation)
  const said = query.toString()
  return ask(`/association${said ? `?${said}` : ''}`)
}

// The admin panel's pages (main.jsx): the list, and one BDE's.
export const ADMIN_PATH = '/bde/admin'
export const adminPathOf = (id) => `${ADMIN_PATH}/${id}`
// One BDE's page alone, as its students have it, nothing of the panel
// round it: what the editor shows in its phone frame (BdePagePreview).
const PAGE_ALONE = 'apercu'
export const pageAlonePathOf = (id) => `${adminPathOf(id)}?${PAGE_ALONE}`
export const isPageAlone = () => new URLSearchParams(window.location.search).has(PAGE_ALONE)

// The address of an Instagram account, from its username (the server
// keeps only names Instagram allows: letters, digits, « . », « _ »).
export const instagramUrl = (username) => (username ? `https://www.instagram.com/${encodeURIComponent(username)}/` : null)

export const listAssociations = () => ask('/admin/associations')
export const createAssociation = (association) => ask('/admin/associations', { method: 'POST', body: association })
export const updateAssociation = (id, changes) => ask(`/admin/associations/${id}`, { method: 'PATCH', body: changes })
export const deleteAssociation = (id) => ask(`/admin/associations/${id}`, { method: 'DELETE' })
// Its page's title font, a Google Fonts family by its name: the server
// fetches the file from Google and serves it (docs/BDE.md).
// `text` in a Google Fonts family, for the panel's list of fonts: its
// letters only, each once and in order (as the server asks Google, so one
// name's previews are one address, cached), from tafac.fr.
export function fontPreviewUrl(family, text) {
  const letters = [...new Set([...text].filter((character) => !/\s/.test(character)))].sort().slice(0, 40).join('')
  return `${BDE}/admin/font-preview?${new URLSearchParams({ family, text: letters })}`
}

export const setTitleFont = (id, family) => ask(`/admin/associations/${id}/title-font`, { method: 'PUT', body: { family } })

// Its events (src/bdeEvents.js): those not over yet, for the editor; one
// added, changed whole, removed. Its students get theirs with the BDE
// (getStudentBde's `events`).
export const listEvents = (id) => ask(`/admin/associations/${id}/events`)
export const createEvent = (id, event) => ask(`/admin/associations/${id}/events`, { method: 'POST', body: event })
export const updateEvent = (id, eventId, event) => ask(`/admin/associations/${id}/events/${eventId}`, { method: 'PUT', body: event })
export const deleteEvent = (id, eventId) => ask(`/admin/associations/${id}/events/${eventId}`, { method: 'DELETE' })

// « J'y vais » said (`going`) or taken back, for an event of the student's
// BDE (the same place as getStudentBde's: the server checks it's theirs):
// { going }. Never who goes: the server keeps no login for it (a
// fingerprint made with a secret of its own), and how many go is the
// BDE's to read (its editor's events), not the students'. `formation` is
// the student's as this page knows it (their group's): the server takes
// it as said, and keeps it only for an event for the whole establishment.
export function setEventGoing(eventId, going, establishment, formation) {
  const query = new URLSearchParams()
  if (establishment) query.set('establishment', establishment)
  if (formation) query.set('formation', formation)
  const said = query.toString()
  return ask(`/association/events/${eventId}/going${said ? `?${said}` : ''}`, { method: 'PUT', body: { going } })
}

// A BDE's team (its manager or an admin): its responsables, secretaries
// and members. A responsable adds and removes the secretaries and the
// members; only an admin, the responsables.
export const listTeam = (id) => ask(`/admin/associations/${id}/team`)
export const addToTeam = (id, login, role) => ask(`/admin/associations/${id}/team`, { method: 'POST', body: { login, role } })
export const changeTeamRole = (id, roleId, role) => ask(`/admin/associations/${id}/team/${roleId}`, { method: 'PATCH', body: { role } })
export const removeFromTeam = (id, roleId) => ask(`/admin/associations/${id}/team/${roleId}`, { method: 'DELETE' })

// Its invitation links (its responsable or an admin): one per role, open
// a week; a new one closes the last. A member's link is for anyone of the
// BDE's university, a secretary's or a responsable's for one person.
export const listInvitations = (id) => ask(`/admin/associations/${id}/invitations`)
export const makeInvitation = (id, role) => ask(`/admin/associations/${id}/invitations/${role}`, { method: 'PUT' })
export const closeInvitation = (id, role) => ask(`/admin/associations/${id}/invitations/${role}`, { method: 'DELETE' })

// A link's page (main.jsx, JoinTeamPage): /bde/rejoindre/<token>.
export const JOIN_PATH = '/bde/rejoindre'
export const JOIN_PATH_PATTERN = /^\/bde\/rejoindre\/([A-Za-z0-9_-]{20,64})\/?$/
export const joinUrlOf = (token) => `${window.location.origin}${JOIN_PATH}/${token}`
// What a link gives, read by the student who opened it: { role, expiresAt,
// association, current }; then joining: { role, joined }.
export const readInvitation = (token) => ask(`/invitations/${token}`)
export const acceptInvitation = (token) => ask(`/invitations/${token}`, { method: 'POST', body: {} })

export const listRoles = () => ask('/admin/roles')
export const grantRole = (role) => ask('/admin/roles', { method: 'POST', body: role })
export const revokeRole = (id) => ask(`/admin/roles/${id}`, { method: 'DELETE' })

// ── Where a BDE can be ──────────────────────────────────────────────────────

// An establishment's name, as the university's settings give it.
export function establishmentLabel(id) {
  if (!id) return 'Toute l’université'
  if (id === universityConfig.establishments?.fallbackId) return 'Autre établissement'
  return universityConfig.establishments?.byId?.[id]?.label ?? id
}

// The establishment a path of the planning's tree is in, by the
// university's rules (as App.jsx reads the student's: detectFromAdeTree).
function establishmentOf(names) {
  const establishments = universityConfig.establishments
  if (!establishments) return null
  const haystack = names.join(' | ').toLowerCase()
  const rule = (establishments.detectFromAdeTree ?? []).find((candidate) => (candidate.includes ?? []).some((needle) => haystack.includes(needle)))
  return rule?.id ?? establishments.fallbackId ?? null
}

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

// The places of the signed-in admin's university, from its planning's tree
// of groups: the establishments (its first level, by the rules above) and
// each one's formations (its second level, as a student's selection names
// theirs: App's programLabel). → [{ id, label, formations: [{ slug, label }] }],
// the establishments named by the settings first.
export async function loadPlaces() {
  const answer = await getTimetableTree({ kinds: ['group'] })
  const nodes = Array.isArray(answer?.data) ? answer.data : []
  const places = new Map()
  for (const node of nodes) {
    const top = clean(node?.name)
    for (const child of Array.isArray(node?.children) ? node.children : []) {
      const label = clean(child?.name)
      const slug = toFormationSlug(label)
      if (!slug) continue
      const id = establishmentOf([top, label])
      const place = places.get(id ?? '') ?? { id, label: universityConfig.establishments?.byId?.[id]?.label ?? null, top, formations: new Map() }
      if (!place.formations.has(slug)) place.formations.set(slug, { slug, label })
      places.set(id ?? '', place)
    }
  }
  return [...places.values()]
    .map((place) => ({
      id: place.id,
      label: place.label ?? (place.id === universityConfig.establishments?.fallbackId ? 'Autre établissement' : place.id ? place.top : 'Toute l’université'),
      named: Boolean(place.label),
      formations: [...place.formations.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr')),
    }))
    .sort((a, b) => Number(b.named) - Number(a.named) || a.label.localeCompare(b.label, 'fr'))
}

// The establishments the university's settings name, without their
// formations: when the planning doesn't answer.
export function configuredPlaces() {
  const establishments = universityConfig.establishments
  if (!establishments) return [{ id: null, label: 'Toute l’université', formations: [] }]
  const ids = [...new Set([...Object.keys(establishments.byId ?? {}), ...(establishments.detectFromAdeTree ?? []).map((rule) => rule.id)])]
  return ids.map((id) => ({ id, label: establishmentLabel(id), formations: [] }))
}

// Where a BDE is, in words: « IUT de Lannion · BUT MMI ».
export function placeLabel(association) {
  const establishment = establishmentLabel(association.establishment)
  return association.formationLabel ? `${establishment} · ${association.formationLabel}` : association.establishment ? `${establishment} · tout l’établissement` : establishment
}

export const ROLE_LABELS = { admin: 'Admin', bde_manager: 'Responsable BDE', bde_secretary: 'Secrétaire BDE', bde_member: 'Membre BDE' }
// A BDE's responsables at most (tafac-bde MAX_MANAGERS).
export const MAX_MANAGERS = 2

// A BDE's roles, said in its team.
export const TEAM_ROLES = [
  { id: 'bde_manager', label: 'Responsable', plural: 'Responsables' },
  { id: 'bde_secretary', label: 'Secrétaire', plural: 'Secrétaires' },
  { id: 'bde_member', label: 'Membre', plural: 'Membres' },
]

const ERRORS = {
  invalid: 'Valeur refusée',
  forbidden: 'Pas autorisé',
  other_university: 'BDE d’une autre université',
  too_many_managers: '2 responsables au plus',
  not_found: 'Introuvable',
  duplicate: 'Existe déjà',
  event_dates: 'Dates refusées',
  too_many_events: '30 événements à venir au plus',
  event_over: 'Événement terminé',
  logo_too_large: 'Logo trop lourd',
  wallpaper_too_large: 'Couverture trop lourde',
  font_not_found: 'Police introuvable sur Google Fonts',
  font_unavailable: 'Google Fonts ne répond pas, réessaie plus tard',
  storage: 'Erreur du serveur',
}

export function errorText(result) {
  if (!result || result.status === 0) return 'Pas de connexion au serveur'
  if (result.status === 401) return r('Session terminée, reconnecte-toi', 'Session terminée, reconnectez-vous')
  return ERRORS[result.data?.error] ?? `Erreur ${result.status}`
}

// The bio's length the server keeps (tafac-bde MAX_BIO_CHARS).
export const MAX_BIO_CHARS = 200

function readAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// A BDE page's wallpaper, picked in the panel: 1920 pixels wide at most
// (it's the page's whole top), as a data: URL, WebP where the browser
// writes it, else JPEG, under what the server keeps (512 kB): the quality,
// then the size, lowered until it fits. Null when it won't.
export async function shrinkWallpaper(file, maxBytes = 480 * 1024) {
  const bitmap = await createImageBitmap(file)
  try {
    for (const width of [1920, 1600, 1280]) {
      const scale = Math.min(1, width / bitmap.width)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.82, 0.7, 0.6]) {
        let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
        if (!blob || blob.type !== 'image/webp') blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
        if (blob && blob.size <= maxBytes) return await readAsDataUrl(blob)
      }
    }
    return null
  } finally {
    bitmap.close?.()
  }
}

// A logo picked by an admin, shrunk to 256 pixels at most and sent as a
// data: URL (WebP where the browser writes it, else PNG): the server keeps
// 64 kB at most.
export async function shrinkLogo(file, maxBytes = 60 * 1024) {
  const bitmap = await createImageBitmap(file)
  try {
    for (const side of [256, 192, 128, 96]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9))
      if (!blob || blob.type !== 'image/webp') blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (blob && blob.size <= maxBytes) {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(reader.error)
          reader.readAsDataURL(blob)
        })
      }
    }
    return null
  } finally {
    bitmap.close?.()
  }
}
