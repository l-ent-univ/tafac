// Tafac's MCP server (mcp/tafac-mcp.js) as Réglages › Agents IA sets it up:
// what an agent may be given to read, and the commands that install the
// server, sign in and connect it to the agent's client. Pure: the server
// reads MCP_GROUPS too, and tests/mcp.test.js the commands.

// `needs`: what the student must have for the group to give anything (App
// says which they have: the planning and grades pages of their
// establishment, the university's features); none, always there.
export const MCP_GROUPS = [
  { id: 'timetable', label: 'Emploi du temps', description: 'Cours, et ceux d’un groupe, d’une salle ou d’un enseignant', icon: 'ph:calendar-blank', needs: 'planning' },
  { id: 'grades', label: 'Notes', description: 'Relevé, moyennes, rangs, répartition des notes, relevé PDF', icon: 'ph:exam', needs: 'grades' },
  { id: 'absences', label: 'Absences', description: 'Absences et retards, justifiés ou non', icon: 'ph:user-check', needs: 'grades' },
  { id: 'moodle', label: 'Moodle', description: 'Devoirs et tests à rendre', icon: 'ph:graduation-cap', needs: 'moodleDeadlines' },
  { id: 'apps', label: 'Applications', description: 'Les applications de l’ENT', icon: 'ph:squares-four', needs: null },
  { id: 'documents', label: 'Documents', description: 'Certificat de scolarité, photo', icon: 'ph:file-pdf', needs: 'schoolCertificate' },
]

export const MCP_GROUP_IDS = MCP_GROUPS.map((group) => group.id)

// The groups a student has something in: `has` maps a group's `needs` to
// whether they have it.
export const availableMcpGroups = (has) => MCP_GROUPS.filter((group) => !group.needs || has?.[group.needs] === true)

// The file the build serves (scripts/build-mcp.mjs), and where it goes.
export const MCP_FILE = 'tafac-mcp.mjs'
const DEFAULT_ORIGIN = 'https://tafac.fr'
const PATHS = { unix: '~/.tafac/tafac-mcp.mjs', windows: '"$HOME\\.tafac\\tafac-mcp.mjs"' }

// The Tafac the commands are for: this page's, served over https; else
// (the apps, a development server) tafac.fr.
export function mcpOrigin(location = globalThis.location) {
  return location?.protocol === 'https:' ? location.origin : DEFAULT_ORIGIN
}

// Download (again, to update), checked against the sha256 the build gave
// the page before it replaces anything: a server or a network that sends
// the terminal another file than the page is caught. Without one (a
// development build), unchecked. `os`: 'unix' (macOS, Linux) or 'windows'
// (PowerShell).
export function mcpInstallCommand({ os, origin, sha256 = null }) {
  const url = `${origin}/${MCP_FILE}`
  if (os === 'windows') {
    if (!sha256) return `curl.exe -fsSL --create-dirs -o ${PATHS.windows} ${url}`
    return `$f = "$HOME\\.tafac\\tafac-mcp.mjs"; curl.exe -fsSL --create-dirs -o "$f.new" ${url}; if ((Get-FileHash "$f.new").Hash -eq '${sha256}') { Move-Item -Force "$f.new" $f } else { Write-Error 'Fichier refusé : son empreinte ne correspond pas' }`
  }
  if (!sha256) return `curl -fsSL --create-dirs -o ${PATHS.unix} ${url}`
  return `curl -fsSL --create-dirs -o ${PATHS.unix}.new ${url} && echo "${sha256}  $HOME/.tafac/tafac-mcp.mjs.new" | shasum -a 256 -c - && mv ${PATHS.unix}.new ${PATHS.unix}`
}

// Signing in, in a terminal: to this Tafac and this university, named,
// never the last ones used.
export const mcpLoginCommand = ({ os, origin, university }) => `node ${PATHS[os]} login --url ${origin}${university ? ` --university ${university}` : ''}`

// `--only …` unless every group the student has is picked; null when none
// is: nothing to connect.
function onlyFlag(groups, available) {
  const picked = available.map((group) => group.id).filter((id) => groups.includes(id))
  if (!picked.length) return null
  return picked.length < available.length ? ` --only ${picked.join(',')}` : ''
}

// Connecting the agent: Claude Code's own command, for every folder
// (`-s user`) and in place of an earlier one (a change of groups applies),
// or for any other client the server's `config`, which prints the JSON with
// this machine's paths. Null when no group is picked.
export function mcpClientCommand({ os, client, groups, available = MCP_GROUPS }) {
  const only = onlyFlag(groups, available)
  if (only === null) return null
  if (client !== 'claude-code') return `node ${PATHS[os]} config${only}`
  const quiet = os === 'windows' ? '2>$null' : '2>/dev/null'
  return `claude mcp remove -s user tafac ${quiet}; claude mcp add -s user tafac -- node ${PATHS[os]}${only}`
}

// Ending the session, at the university too.
export const mcpLogoutCommand = (os) => `node ${PATHS[os]} logout`

// The picked groups, as kept on this device: all of them unless some were
// turned off.
export const MCP_GROUPS_KEY = 'l-ent:mcp-groups'

export function readMcpGroups(storage = globalThis.localStorage) {
  try {
    const kept = JSON.parse(storage?.getItem(MCP_GROUPS_KEY) ?? 'null')
    return Array.isArray(kept) ? MCP_GROUP_IDS.filter((id) => kept.includes(id)) : MCP_GROUP_IDS
  } catch {
    return MCP_GROUP_IDS
  }
}

export function writeMcpGroups(groups, storage = globalThis.localStorage) {
  try {
    storage?.setItem(MCP_GROUPS_KEY, JSON.stringify(groups))
  } catch {
    // Storage blocked: the pick lasts while the page is open.
  }
}

// Réglages › À propos › « Paramètres avancés »: shows the Agents IA tab.
// Off unless turned on, kept on this device.
export const ADVANCED_SETTINGS_KEY = 'l-ent:advanced-settings'

export function readAdvancedSettings(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(ADVANCED_SETTINGS_KEY) === 'on'
  } catch {
    return false
  }
}

export const ADVANCED_SETTINGS_EVENT = 'l-ent:advanced-settings-change'

export function writeAdvancedSettings(on, storage = globalThis.localStorage) {
  try {
    if (on) storage?.setItem(ADVANCED_SETTINGS_KEY, 'on')
    else storage?.removeItem(ADVANCED_SETTINGS_KEY)
  } catch {
    // Storage blocked: the choice lasts while the page is open.
  }
  // For what shows only with them (useAdvancedSettings).
  if (typeof globalThis.dispatchEvent === 'function' && typeof Event === 'function') {
    globalThis.dispatchEvent(new Event(ADVANCED_SETTINGS_EVENT))
  }
}
