import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline'
import test from 'node:test'
import {
  MCP_GROUP_IDS,
  availableMcpGroups,
  mcpClientCommand,
  mcpInstallCommand,
  mcpLoginCommand,
  mcpOrigin,
  readMcpGroups,
  writeMcpGroups,
} from '../src/mcpSetup.js'

// The MCP server (mcp/tafac-mcp.js) on the demo account, over stdio as an
// agent's client runs it, and the commands Réglages › Agents IA gives
// (src/mcpSetup.js).

function startServer(args = []) {
  const downloads = mkdtempSync(join(tmpdir(), 'tafac-mcp-'))
  const child = spawn(process.execPath, ['mcp/tafac-mcp.js', ...args], {
    env: { ...process.env, TAFAC_DEMO: '1', TAFAC_MCP_DOWNLOADS: downloads, TAFAC_MCP_HOME: downloads },
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  const pending = new Map()
  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = JSON.parse(line)
    pending.get(message.id)?.(message)
  })
  let next = 0
  const request = (method, params = {}) => new Promise((resolve) => {
    next += 1
    pending.set(next, resolve)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: next, method, params })}\n`)
  })
  const call = async (name, args = {}) => {
    const { result } = await request('tools/call', { name, arguments: args })
    return { error: result.isError === true, text: result.content[0].text, data: result.isError ? null : JSON.parse(result.content[0].text) }
  }
  const tools = async () => (await request('tools/list')).result.tools.map((tool) => tool.name)
  const stop = () => {
    child.kill()
    rmSync(downloads, { recursive: true, force: true })
  }
  return { request, call, tools, stop }
}

test('the MCP server reads every part of the demo account, and only reads', async () => {
  const server = startServer()
  try {
    const init = await server.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } })
    assert.equal(init.result.protocolVersion, '2025-06-18')
    assert.equal(init.result.serverInfo.name, 'tafac')

    const { result: { tools } } = await server.request('tools/list')
    assert.ok(tools.every((tool) => tool.annotations.readOnlyHint))
    assert.ok(!tools.some((tool) => tool.name.includes('mail')))

    const account = await server.call('tafac_account')
    assert.equal(account.error, false, account.text)
    assert.ok(account.data.user)

    const { classes } = (await server.call('tafac_timetable')).data
    assert.ok(classes.length > 0)
    // The university's time, its offset said.
    assert.match(classes[0].start, /^\d{4}-\d\d-\d\dT\d\d:\d\d\+0[12]:00$/)
    // A year at once is too much for an agent's client: it is told to ask for less.
    const year = await server.call('tafac_timetable', { from: '2026-09-01', to: '2027-08-31' })
    assert.equal(year.error, true)
    assert.match(year.text, /too large/)

    const grades = await server.call('tafac_grades')
    assert.ok(grades.data.relevé)
    for (const field of ['absences', 'auth', 'config']) assert.equal(grades.data[field], undefined, field)
    assert.equal((await server.call('tafac_absences')).error, false)
    assert.ok(Array.isArray((await server.call('tafac_moodle_deadlines')).data))
    assert.doesNotMatch((await server.call('tafac_department_message')).data.message, /<p>/)

    const certificate = await server.call('tafac_download', { document: 'school_certificate' })
    assert.equal(certificate.error, false, certificate.text)
    assert.ok(existsSync(certificate.data.path))
    const again = await server.call('tafac_download', { document: 'school_certificate' })
    assert.notEqual(again.data.path, certificate.data.path)

    assert.equal((await server.call('tafac_timetable_search', {})).error, true)
  } finally {
    server.stop()
  }
})

test('--only leaves out the other groups\' tools', async () => {
  const server = startServer(['--only', 'timetable,grades'])
  try {
    const names = await server.tools()
    assert.ok(names.includes('tafac_timetable') && names.includes('tafac_grades') && names.includes('tafac_download'))
    for (const name of ['tafac_absences', 'tafac_moodle_deadlines', 'tafac_apps']) assert.ok(!names.includes(name), name)
    const { result } = await server.request('tools/list')
    assert.deepEqual(result.tools.find((tool) => tool.name === 'tafac_download').inputSchema.properties.document.enum, ['grades_pdf'])
  } finally {
    server.stop()
  }
})

test('--only never widens: without a value, the server refuses to start', () => {
  for (const args of [['--only'], ['--only', '']]) {
    const run = spawnSync(process.execPath, ['mcp/tafac-mcp.js', ...args], { env: { ...process.env, TAFAC_DEMO: '1' }, input: '', encoding: 'utf8' })
    assert.equal(run.status, 1, args.join(' '))
    assert.match(run.stderr, /--only needs/)
  }
})

test('Réglages › Agents IA gives the commands for this Tafac and the groups picked', () => {
  assert.equal(mcpOrigin({ protocol: 'https:', origin: 'https://ent.example.fr' }), 'https://ent.example.fr')
  // The apps' pages (src/desktopApp.js): tafac.fr.
  assert.equal(mcpOrigin({ protocol: 'tafac:', origin: 'tafac://localhost' }), 'https://tafac.fr')
  assert.equal(mcpOrigin({ protocol: 'http:', origin: 'http://tafac.localhost' }), 'https://tafac.fr')

  // Checked against the build's sha256 before it replaces anything.
  const sha256 = 'a'.repeat(64)
  assert.equal(
    mcpInstallCommand({ os: 'unix', origin: 'https://tafac.fr', sha256 }),
    `curl -fsSL --create-dirs -o ~/.tafac/tafac-mcp.mjs.new https://tafac.fr/tafac-mcp.mjs && echo "${sha256}  $HOME/.tafac/tafac-mcp.mjs.new" | shasum -a 256 -c - && mv ~/.tafac/tafac-mcp.mjs.new ~/.tafac/tafac-mcp.mjs`,
  )
  assert.match(mcpInstallCommand({ os: 'windows', origin: 'https://ent.example.fr', sha256 }), /curl\.exe .* https:\/\/ent\.example\.fr\/tafac-mcp\.mjs; if \(\(Get-FileHash "\$f\.new"\)\.Hash -eq 'a{64}'\) \{ Move-Item/)
  assert.equal(mcpInstallCommand({ os: 'unix', origin: 'https://tafac.fr' }), 'curl -fsSL --create-dirs -o ~/.tafac/tafac-mcp.mjs https://tafac.fr/tafac-mcp.mjs')

  // The Tafac and the university named, never the last ones used.
  assert.equal(mcpLoginCommand({ os: 'unix', origin: 'https://tafac.fr', university: 'univ-rennes' }), 'node ~/.tafac/tafac-mcp.mjs login --url https://tafac.fr --university univ-rennes')

  // For every folder, in place of an earlier one; --only only when needed.
  assert.equal(
    mcpClientCommand({ os: 'unix', client: 'claude-code', groups: MCP_GROUP_IDS }),
    'claude mcp remove -s user tafac 2>/dev/null; claude mcp add -s user tafac -- node ~/.tafac/tafac-mcp.mjs',
  )
  assert.equal(mcpClientCommand({ os: 'unix', client: 'other', groups: ['grades', 'timetable', 'nope'] }), 'node ~/.tafac/tafac-mcp.mjs config --only timetable,grades')
  // Nothing picked: nothing to connect (never « all »).
  assert.equal(mcpClientCommand({ os: 'unix', client: 'claude-code', groups: [] }), null)

  // A student without grades: neither offered nor asked for.
  const available = availableMcpGroups({ planning: true, grades: false, moodleDeadlines: true, schoolCertificate: false })
  assert.deepEqual(available.map((group) => group.id), ['timetable', 'moodle', 'apps'])
  assert.equal(mcpClientCommand({ os: 'unix', client: 'other', groups: MCP_GROUP_IDS, available }), 'node ~/.tafac/tafac-mcp.mjs config')

  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  assert.deepEqual(readMcpGroups(storage), MCP_GROUP_IDS)
  writeMcpGroups(['moodle'], storage)
  assert.deepEqual(readMcpGroups(storage), ['moodle'])
})
