import { useState } from 'react'
import { Icon } from '@iconify/react'
import { useAdvancedSettings } from '../useAdvancedSettings'
import { useDevBranch } from '../useDevBranch'
import AboutModal from './AboutModal'

/* global __BUILD_HASH__ */

// The build (or the dev branch) and À propos: only with « Paramètres
// avancés » on (Réglages › À propos). The photo's credit either way.
function AppFooter({ heroCredit = null }) {
  const [aboutOpen, setAboutOpen] = useState(false)
  const devBranch = useDevBranch()
  const showBuild = useAdvancedSettings()
  const hasCredit = Boolean(heroCredit?.author)

  if (!showBuild && !hasCredit) return null

  return (
    <footer className="flex items-center justify-center gap-[6px] pt-1 pb-4 px-4 text-text-muted text-[12px]">
      {showBuild ? (
        <>
          <span className="font-mono">
            {import.meta.env.DEV ? `dev${devBranch ? ` · ${devBranch}` : ''}` : `build ${typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev'}`}
          </span>
          <button
            type="button"
            className="inline-flex items-center justify-center border-0 bg-transparent text-text-muted transition-colors duration-120 hover:text-text cursor-pointer p-0"
            onClick={() => setAboutOpen(true)}
            aria-label="À propos"
          >
            <Icon icon="ph:info" className="h-[14px] w-[14px]" />
          </button>
        </>
      ) : null}
      {hasCredit ? (
        <>
          {showBuild ? <span aria-hidden="true">·</span> : null}
          <a
            className="text-text-muted no-underline transition-colors duration-120 hover:text-text"
            href={heroCredit.url}
            target="_blank"
            rel="noreferrer"
          >
            Photo : {heroCredit.author}{heroCredit.license ? `, ${heroCredit.license}` : ''}
          </a>
        </>
      ) : null}
      {showBuild ? <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} /> : null}
    </footer>
  )
}

export default AppFooter
