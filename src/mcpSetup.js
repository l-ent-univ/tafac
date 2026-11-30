// Tafac's MCP server (mcp/tafac-mcp.js) as Réglages › Agents IA sets it up:
// what an agent may be given to read, and the commands that install the
// server, sign in and connect it to the agent's client. Pure: the server
// reads MCP_GROUPS too, and tests/mcp.test.js the commands.

// `feature`: the university's (its `features`) without which the group has
// nothing to give; none, always there.
export const MCP_GROUPS = [
  { id: 'timetable', label: 'Emploi du temps', description: 'Cours, et ceux d’un groupe, d’une salle ou d’un enseignant', icon: 'ph:calendar-blank', feature: 'planning' },
  { id: 'grades', label: 'Notes', description: 'Relevé, moyennes, rangs, répartition des notes, relevé PDF', icon: 'ph:exam', feature: 'grades' },
  { id: 'absences', label: 'Absences', description: 'Absences et retards, justifiés ou non', icon: 'ph:user-check', feature: 'grades' },
  { id: 'moodle', label: 'Moodle', description: 'Devoirs et tests à rendre', icon: 'ph:graduation-cap', feature: 'moodleDeadlines' },
  { id: 'apps', label: 'Applications', description: 'Les applications de l’ENT', icon: 'ph:squares-four', feature: null },
  { id: 'documents', label: 'Documents', description: 'Certificat de scolarité, photo', icon: 'ph:file-pdf', feature: null },
]

export const MCP_GROUP_IDS = MCP_GROUPS.map((group) => group.id)

// The file the build serves (scripts/build-mcp.mjs), and where it goes.
export const MCP_FILE = 'tafac-mcp.mjs'
const DEFAULT_ORIGIN = 'https://tafac.fr'
const PATHS = { unix: '~/.tafac/tafac-mcp.mjs', windows: '"$HOME\\.tafac\\tafac-mcp.mjs"' }

// The Tafac the commands are for: this page's, served over https; else
// (the apps, a development server) tafac.fr.
export function mcpOrigin(location = globalThis.location) {
  return location?.protocol === 'https:' ? location.origin : DEFAULT_ORIGIN
}

// `--only …` when not every group is picked (the picked ones in
// MCP_GROUPS' order, none unknown).
function onlyFlag(groups) {
  const picked = MCP_GROUP_IDS.filter((id) => groups.includes(id))
  return picked.length < MCP_GROUP_IDS.length ? ` --only ${picked.join(',')}` : ''
}

// Download (again, to update) and sign in, in a terminal. `os`: 'unix'
// (macOS, Linux) or 'windows' (PowerShell).
export function mcpInstallCommand({ os, origin }) {
  const url = `${origin}/${MCP_FILE}`
  const signIn = `node ${PATHS[os]} login${origin === DEFAULT_ORIGIN ? '' : ` --url ${origin}`}`
  return os === 'windows'
    ? `curl.exe -fsSL --create-dirs -o ${PATHS.windows} ${url}; ${signIn}`
    : `curl -fsSL --create-dirs -o ${PATHS.unix} ${url} && ${signIn}`
}

// Connecting the agent: Claude Code's own command, or for any other client
// the server's `config`, which prints the JSON with this machine's paths.
export function mcpClientCommand({ os, client, groups }) {
  const only = onlyFlag(groups)
  return client === 'claude-code'
    ? `claude mcp add tafac -- node ${PATHS[os]}${only}`
    : `node ${PATHS[os]} config${only}`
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
