import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { createInterface } from 'node:readline'
import test from 'node:test'
import { MCP_GROUP_IDS, mcpClientCommand, mcpInstallCommand, mcpOrigin, readMcpGroups, writeMcpGroups } from '../src/mcpSetup.js'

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

    assert.ok(Array.isArray((await server.call('tafac_timetable')).data.classes))
    const grades = await server.call('tafac_grades')
    assert.ok(grades.data.relevé)
    assert.equal(grades.data.absences, undefined)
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

test('Réglages › Agents IA gives the commands for this Tafac and the groups picked', () => {
  assert.equal(mcpOrigin({ protocol: 'https:', origin: 'https://ent.example.fr' }), 'https://ent.example.fr')
  assert.equal(mcpOrigin({ protocol: 'tauri:', origin: 'tauri://localhost' }), 'https://tafac.fr')

  assert.equal(
    mcpInstallCommand({ os: 'unix', origin: 'https://tafac.fr' }),
    'curl -fsSL --create-dirs -o ~/.tafac/tafac-mcp.mjs https://tafac.fr/tafac-mcp.mjs && node ~/.tafac/tafac-mcp.mjs login',
  )
  assert.match(mcpInstallCommand({ os: 'windows', origin: 'https://ent.example.fr' }), /^curl\.exe .* "\$HOME\\\.tafac\\tafac-mcp\.mjs" https:\/\/ent\.example\.fr\/tafac-mcp\.mjs; node .* login --url https:\/\/ent\.example\.fr$/)

  assert.equal(mcpClientCommand({ os: 'unix', client: 'claude-code', groups: MCP_GROUP_IDS }), 'claude mcp add tafac -- node ~/.tafac/tafac-mcp.mjs')
  assert.equal(mcpClientCommand({ os: 'unix', client: 'other', groups: ['grades', 'timetable', 'nope'] }), 'node ~/.tafac/tafac-mcp.mjs config --only timetable,grades')

  const values = new Map()
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
  assert.deepEqual(readMcpGroups(storage), MCP_GROUP_IDS)
  writeMcpGroups(['moodle'], storage)
  assert.deepEqual(readMcpGroups(storage), ['moodle'])
})
