import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import {
  MCP_GROUPS,
  mcpClientCommand,
  mcpInstallCommand,
  mcpLogoutCommand,
  mcpOrigin,
  readMcpGroups,
  writeMcpGroups,
} from '../mcpSetup'
import { r } from '../register.js'
import { WELL_CLASSES } from '../settingsStyles'
import SegmentedControl from './SegmentedControl'
import SettingsGroup, { SwitchRow } from './SettingsGroup'

// Réglages › Agents IA: Tafac's MCP server (mcp/tafac-mcp.js), which gives
// an agent on the student's computer read access to their account. What it
// may read (kept on this device), then the commands that install it, sign
// in (in a terminal: the password never goes to the agent) and connect it.

const OS_CHOICES = [
  { value: 'unix', label: 'macOS / Linux' },
  { value: 'windows', label: 'Windows' },
]

const CLIENT_CHOICES = [
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'other', label: 'Autre agent' },
]

// The groups this university has something to give for.
const AVAILABLE_GROUPS = MCP_GROUPS.filter((group) => !group.feature || universityConfig.features?.[group.feature])

const H4_CLASSES = 'm-0 px-1 font-body text-[13px] font-semibold leading-none text-text-60'
const NOTE_CLASSES = 'm-0 px-1 font-body text-[13px] font-medium leading-[1.4] text-text-50'

// A command in a well, copied in a tap (the icon a check for a moment).
function CommandBlock({ command }) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef(null)
  useEffect(() => () => window.clearTimeout(timeoutRef.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command)
    } catch {
      return
    }
    setCopied(true)
    window.clearTimeout(timeoutRef.current)
    timeoutRef.current = window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className={`${WELL_CLASSES} modal-inner-corners flex items-start gap-2 py-[10px] pr-2 pl-3`}>
      <code className="min-w-0 flex-1 font-mono text-[12.5px] leading-[1.5] break-all text-[var(--color-text)] select-all">{command}</code>
      <button
        type="button"
        onClick={() => void copy()}
        className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-text-60 transition-colors hover:text-text"
        aria-label={copied ? 'Commande copiée' : 'Copier la commande'}
        title={copied ? 'Copiée' : 'Copier'}
      >
        <Icon icon={copied ? 'ph:check' : 'ph:copy'} className={`size-4 ${copied ? 'text-brand' : ''}`} aria-hidden="true" />
      </button>
      <span className="sr-only" aria-live="polite">{copied ? 'Copiée' : ''}</span>
    </div>
  )
}

function Step({ title, children, note }) {
  return (
    <div className="flex flex-col gap-[7px]">
      <h4 className={H4_CLASSES}>{title}</h4>
      {children}
      {note ? <p className={NOTE_CLASSES}>{note}</p> : null}
    </div>
  )
}

export default function McpSettings() {
  const [groups, setGroups] = useState(readMcpGroups)
  const [os, setOs] = useState(() => (/windows/i.test(globalThis.navigator?.userAgent ?? '') ? 'windows' : 'unix'))
  const [client, setClient] = useState('claude-code')
  const origin = mcpOrigin()
  const shown = groups.filter((id) => AVAILABLE_GROUPS.some((group) => group.id === id))

  const toggle = (id, on) => {
    const next = on ? [...groups, id] : groups.filter((group) => group !== id)
    setGroups(next)
    writeMcpGroups(next)
  }

  return (
    <>
      <p className={NOTE_CLASSES}>
        {r(
          'Donne à un agent IA (Claude, Cursor, Codex…) l’accès en lecture à ton compte, pour lui demander ton prochain cours, tes notes ou un devoir à rendre. Il tourne sur ton ordinateur ; ton mot de passe ne lui est jamais donné et ta messagerie n’est pas partagée.',
          'Donnez à un agent IA (Claude, Cursor, Codex…) l’accès en lecture à votre compte, pour lui demander votre prochain cours, vos notes ou un devoir à rendre. Il tourne sur votre ordinateur ; votre mot de passe ne lui est jamais donné et votre messagerie n’est pas partagée.',
        )}
      </p>

      <SettingsGroup
        title="Données partagées"
        footer="Un changement s’applique une fois l’étape 2 relancée."
      >
        {AVAILABLE_GROUPS.map((group) => (
          <SwitchRow
            key={group.id}
            icon={group.icon}
            label={group.label}
            description={group.description}
            checked={groups.includes(group.id)}
            onChange={(on) => toggle(group.id, on)}
          />
        ))}
      </SettingsGroup>

      <SegmentedControl options={OS_CHOICES} value={os} onChange={setOs} label="Système" size="sm" />

      <Step
        title="1. Installer et se connecter"
        note={r(
          'Dans un terminal. Il faut Node.js 20 ou plus (nodejs.org). Tu tapes ton mot de passe là, pas dans l’agent. Relance la commande pour mettre à jour.',
          'Dans un terminal. Il faut Node.js 20 ou plus (nodejs.org). Vous tapez votre mot de passe là, pas dans l’agent. Relancez la commande pour mettre à jour.',
        )}
      >
        <CommandBlock command={mcpInstallCommand({ os, origin })} />
      </Step>

      <Step
        title="2. Brancher l’agent"
        note={client === 'claude-code'
          ? r('Puis demande à Claude « quel est mon prochain cours ? ».', 'Puis demandez à Claude « quel est mon prochain cours ? ».')
          : r(
            'Affiche la configuration à coller dans les serveurs MCP de ton agent (Claude Desktop, Cursor, Codex…).',
            'Affiche la configuration à coller dans les serveurs MCP de votre agent (Claude Desktop, Cursor, Codex…).',
          )}
      >
        <SegmentedControl options={CLIENT_CHOICES} value={client} onChange={setClient} label="Agent" size="sm" />
        <CommandBlock command={mcpClientCommand({ os, client, groups: shown })} />
      </Step>

      <Step title="Couper l’accès">
        <CommandBlock command={mcpLogoutCommand(os)} />
      </Step>
    </>
  )
}
