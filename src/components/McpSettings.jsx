/* global __TAFAC_MCP_SHA256__ */
import { useEffect, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import { isDesktopApp } from '../desktopApp'
import {
  availableMcpGroups,
  mcpClientCommand,
  mcpInstallCommand,
  mcpLoginCommand,
  mcpLogoutCommand,
  mcpOrigin,
  readMcpGroups,
  writeMcpGroups,
} from '../mcpSetup'
import { r } from '../register.js'
import { WELL_CLASSES } from '../settingsStyles'
import { copyToClipboard } from '../useContextMenu'
import SegmentedControl from './SegmentedControl'
import SettingsGroup, { SwitchRow } from './SettingsGroup'

// Réglages › Agents IA: Tafac's MCP server (mcp/tafac-mcp.js), which gives
// an agent on the student's computer read access to their account. What it
// may read (kept on this device), then the commands that install it
// (checked against the sha256 the build gave the page), sign in (in a
// terminal: the password never goes to the agent) and connect it.

// The served file's sha256 (vite.config.js); null on a development server.
const MCP_SHA256 = typeof __TAFAC_MCP_SHA256__ !== 'undefined' ? __TAFAC_MCP_SHA256__ : null

const OS_CHOICES = [
  { value: 'unix', label: 'macOS / Linux' },
  { value: 'windows', label: 'Windows (PowerShell)' },
]

const CLIENT_CHOICES = [
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'other', label: 'Autre agent' },
]

const H4_CLASSES = 'm-0 px-1 font-body text-[13px] font-semibold leading-none text-text-60'
const NOTE_CLASSES = 'm-0 px-1 font-body text-[13px] font-medium leading-[1.4] text-text-50'

// A command in a well, copied in a tap: the icon a check for a moment, and
// the screen reader hears it once.
function CommandBlock({ command }) {
  const [state, setState] = useState(null)
  const timeoutRef = useRef(null)
  useEffect(() => () => window.clearTimeout(timeoutRef.current), [])

  const copy = async () => {
    setState(await copyToClipboard(command) ? 'copied' : 'failed')
    window.clearTimeout(timeoutRef.current)
    timeoutRef.current = window.setTimeout(() => setState(null), 1500)
  }

  return (
    <div className={`${WELL_CLASSES} modal-inner-corners flex items-start gap-2 py-[10px] pr-[6px] pl-3`}>
      <code className="min-w-0 flex-1 font-mono text-[12.5px] leading-[1.5] break-all text-[var(--color-text)] select-all">{command}</code>
      <button
        type="button"
        onClick={() => void copy()}
        className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-text-60 transition-colors hover:text-text"
        aria-label="Copier la commande"
        title="Copier"
      >
        <Icon icon={state === 'copied' ? 'ph:check' : 'ph:copy'} className={`size-4 ${state === 'copied' ? 'text-brand' : ''}`} aria-hidden="true" />
      </button>
      <span className="sr-only" aria-live="polite">{state === 'copied' ? 'Commande copiée' : state === 'failed' ? 'Copie impossible : sélectionnez la commande' : ''}</span>
    </div>
  )
}

// The agents on the web, whose connectors' settings open where the copied
// address is pasted (none of them has a link that adds a connector by
// itself). Then the agent sends the student to tafac.fr to allow it
// (back/…/mcp.rs).
const WEB_AGENTS = [
  { name: 'Claude', settings: 'https://claude.ai/settings/connectors', add: '« Ajouter un connecteur personnalisé »' },
  { name: 'ChatGPT', settings: 'https://chatgpt.com/#settings/Connectors', add: '« Créer » (mode développeur activé)' },
]

function ConnectOnline({ origin }) {
  const [copiedFor, setCopiedFor] = useState(null)
  const url = `${origin}/mcp`

  const connect = async (agent) => {
    setCopiedFor(await copyToClipboard(url) ? agent : null)
    window.open(agent.settings, '_blank', 'noopener')
  }

  return (
    <Step
      title="En ligne (Claude, ChatGPT…)"
      note={copiedFor
        ? r(
          `Adresse copiée. Dans ${copiedFor.name} : ${copiedFor.add}, nomme-le Tafac, colle l’adresse, puis autorise-le sur la page de Tafac qui s’ouvre.`,
          `Adresse copiée. Dans ${copiedFor.name} : ${copiedFor.add}, nommez-le Tafac, collez l’adresse, puis autorisez-le sur la page de Tafac qui s’ouvre.`,
        )
        : r(
          'Rien à installer : l’agent lit ton compte en lecture seule, depuis le web et ses applis. Tu peux désactiver des outils dans les réglages du connecteur. Un autre agent : colle-lui l’adresse ci-dessous.',
          'Rien à installer : l’agent lit votre compte en lecture seule, depuis le web et ses applis. Vous pouvez désactiver des outils dans les réglages du connecteur. Un autre agent : collez-lui l’adresse ci-dessous.',
        )}
    >
      <div className="flex flex-wrap gap-2">
        {WEB_AGENTS.map((agent) => (
          <button
            key={agent.name}
            type="button"
            onClick={() => void connect(agent)}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border-0 bg-[var(--color-text)] px-4 font-body text-[14px] font-semibold text-[var(--color-bg-surface)] transition-opacity hover:opacity-85"
          >
            <Icon icon={copiedFor === agent ? 'ph:check' : 'ph:plugs-connected'} className="size-4" aria-hidden="true" />
            {`Connecter à ${agent.name}`}
          </button>
        ))}
      </div>
      <CommandBlock command={url} />
    </Step>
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

// `has`: what the student has, for availableMcpGroups (App: their
// establishment's planning and grades pages, the university's features).
export default function McpSettings({ has }) {
  const available = availableMcpGroups(has)
  const [groups, setGroups] = useState(readMcpGroups)
  const [os, setOs] = useState(() => (/windows/i.test(globalThis.navigator?.userAgent ?? '') ? 'windows' : 'unix'))
  const [client, setClient] = useState('claude-code')
  const origin = mcpOrigin()
  const clientCommand = mcpClientCommand({ os, client, groups, available })

  const toggle = (id, on) => {
    const next = on ? [...groups, id] : groups.filter((group) => group !== id)
    setGroups(next)
    writeMcpGroups(next)
  }

  return (
    <>
      <p className={NOTE_CLASSES}>
        {r(
          'Donne à un agent IA (Claude, Cursor, Codex…) l’accès en lecture aux données choisies ci-dessous. Il tourne sur ton ordinateur, mais ce qu’il lit part chez son fournisseur (Anthropic, OpenAI…) pour te répondre. Ton mot de passe ne lui est jamais donné, ta messagerie n’est pas partagée, et Tafac refuse à sa session tout ce qui n’est pas de la lecture.',
          'Donnez à un agent IA (Claude, Cursor, Codex…) l’accès en lecture aux données choisies ci-dessous. Il tourne sur votre ordinateur, mais ce qu’il lit part chez son fournisseur (Anthropic, OpenAI…) pour vous répondre. Votre mot de passe ne lui est jamais donné, votre messagerie n’est pas partagée, et Tafac refuse à sa session tout ce qui n’est pas de la lecture.',
        )}
      </p>
      <ConnectOnline origin={origin} />

      <h4 className={H4_CLASSES}>{r('Sur ton ordinateur (Claude Code, Cursor, Codex…)', 'Sur votre ordinateur (Claude Code, Cursor, Codex…)')}</h4>
      <p className={`${NOTE_CLASSES} sm:hidden`}>À faire depuis un ordinateur.</p>

      <SettingsGroup title="Données partagées" footer="Un changement s’applique une fois l’étape 3 relancée.">
        {available.map((group) => (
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

      <div className="flex flex-col gap-[7px]">
        <h4 className={H4_CLASSES}>Système</h4>
        <SegmentedControl options={OS_CHOICES} value={os} onChange={setOs} label="Système" size="sm" />
      </div>

      <Step
        title="1. Installer ou mettre à jour"
        note={(
          <>
            {os === 'windows' ? 'Dans PowerShell.' : 'Dans Terminal (macOS) ou un terminal (Linux).'}
            {' Il faut '}
            <a href="https://nodejs.org" target="_blank" rel="noreferrer" className="text-[var(--color-text)] underline">Node.js</a>
            {r(' 20 ou plus (rouvre le terminal après l’avoir installé).', ' 20 ou plus (rouvrez le terminal après l’avoir installé).')}
            {MCP_SHA256 ? ' Le fichier est vérifié avant d’être installé.' : ''}
          </>
        )}
      >
        <CommandBlock command={mcpInstallCommand({ os, origin, sha256: MCP_SHA256 })} />
      </Step>

      <Step
        title="2. Se connecter"
        note={isDesktopApp()
          ? r(
            'Dans le terminal. Tu y tapes ton mot de passe, pas dans l’agent. Contrairement à l’appli, cette connexion passe par tafac.fr.',
            'Dans le terminal. Vous y tapez votre mot de passe, pas dans l’agent. Contrairement à l’appli, cette connexion passe par tafac.fr.',
          )
          : r('Dans le terminal. Tu y tapes ton mot de passe, pas dans l’agent.', 'Dans le terminal. Vous y tapez votre mot de passe, pas dans l’agent.')}
      >
        <CommandBlock command={mcpLoginCommand({ os, origin, university: universityConfig.id })} />
      </Step>

      <Step
        title="3. Brancher l’agent"
        note={!clientCommand
          ? null
          : client === 'claude-code'
            ? r('Puis demande à Claude « quel est mon prochain cours ? ».', 'Puis demandez à Claude « quel est mon prochain cours ? ».')
            : r(
              'Affiche la configuration à coller dans les serveurs MCP de ton agent (Claude Desktop, Cursor, Codex…).',
              'Affiche la configuration à coller dans les serveurs MCP de votre agent (Claude Desktop, Cursor, Codex…).',
            )}
      >
        <SegmentedControl options={CLIENT_CHOICES} value={client} onChange={setClient} label="Agent" size="sm" />
        {clientCommand
          ? <CommandBlock command={clientCommand} />
          : <p className={NOTE_CLASSES}>{r('Rien n’est partagé : coche au moins une donnée ci-dessus.', 'Rien n’est partagé : cochez au moins une donnée ci-dessus.')}</p>}
      </Step>

      <Step
        title="Couper l’accès"
        note={client === 'claude-code' ? 'Puis « claude mcp remove -s user tafac » pour retirer le serveur de Claude Code.' : null}
      >
        <CommandBlock command={mcpLogoutCommand(os)} />
      </Step>
    </>
  )
}
