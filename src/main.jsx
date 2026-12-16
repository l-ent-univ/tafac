// First: nothing personal goes into the skeletons' remembered shapes.
import './skeletonPrivacy'
import './settingsTransferBoot'
// Iconify's icons, bundled: none waits on the network to show.
import './iconBundle'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './overrides.css'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'
import { bootUniversity } from './universityBoot'
import { isDesktopApp, isIosApp, isMacDesktopApp, markDesktopApp } from './desktopApp'
import { enableWindowMoveBand } from './desktopWindowDrag'
import { enableDesktopDownloads } from './desktopDownloads'
import { enableIosStatusBar } from './iosApp'
import { enableIosGlass } from './iosGlass'
import { enableIosPullRefresh } from './iosRefresh'
import { enableIosPageTop } from './iosPageTop'
import { enableIosSwipeBack } from './iosSwipeBack'
import { holdIosPage } from './iosEnter'
import { blockNativeContextMenu } from './contextMenuEvents'
import { getDesktopUpdate, loadDesktopUpdate, subscribeDesktopUpdate } from './desktopUpdate'

// Desktop app: no webview menu (Reload…) on a right click, from the start
// (the login page too).
if (isDesktopApp()) blockNativeContextMenu(window)
markDesktopApp()
holdIosPage()
enableDesktopDownloads()
enableIosStatusBar()
enableIosGlass()
enableIosPullRefresh()
enableIosPageTop()
enableIosSwipeBack()
if (isMacDesktopApp()) enableWindowMoveBand(window)

// App and everything it imports (the landing and its copy too) read the
// university config when they load: imported once bootUniversity() has
// filled it.
// ContextMenuHost: the app's right-click menu, wherever a place offers one.
// Dev only: /dev/design, every token and shared component on one page
// (src/dev/DesignGallery.jsx). The build drops the branch and the chunk.
const DESIGN_GALLERY_PATH = '/dev/design'
const showDesignGallery = import.meta.env.DEV && window.location.pathname.replace(/\/+$/, '') === DESIGN_GALLERY_PATH
// /bde/admin, and /bde/admin/<id> for one BDE: Tafac's admin panel (the
// bureaux des étudiants, who runs them), in place of the app
// (src/components/admin/AdminPanel.jsx). Not in the apps: the data is
// tafac.fr's.
const showAdminPanel = !isDesktopApp() && !isIosApp() && /^\/bde\/admin(\/\d+)?\/?$/.test(window.location.pathname)
// /bde/rejoindre/<token>: an invitation to a BDE's team
// (src/components/admin/JoinTeamPage.jsx), the website only too.
const showJoinPage = !isDesktopApp() && !isIosApp() && /^\/bde\/rejoindre\/[A-Za-z0-9_-]{20,64}\/?$/.test(window.location.pathname)

// Desktop app: its updates (src/desktopUpdate.js), in a root of their own,
// before anything else starts. True when the running version can't sign in
// any more: « Mise à jour nécessaire » has the page, the app doesn't start
// and the university isn't asked anything. It starts (a reload) if the app
// later says the version will do after all. Never in the way otherwise: no
// answer, or an error here, and the app starts as usual.
async function startDesktopUpdates() {
  try {
    const update = await loadDesktopUpdate()
    const { default: DesktopUpdateLayer } = await import('./components/DesktopUpdateLayer.jsx')
    const container = document.createElement('div')
    document.body.append(container)
    createRoot(container).render(
      <StrictMode>
        <DesktopUpdateLayer />
      </StrictMode>,
    )
    if (!update?.required) return false
    subscribeDesktopUpdate(() => {
      if (!getDesktopUpdate()?.required) window.location.reload()
    })
    return true
  } catch (error) {
    console.error('Desktop updates failed to start', error)
    return false
  }
}

// The iOS app: the faces « Accueil » is written in, asked for now. Asked
// only once text needs them, they came after its first frame, which was
// written in the system's face, then again in theirs (`font-display: swap`).
function loadHomeFonts() {
  for (const face of ['500 1em "Collab Sans"', '600 1em "Collab Sans"', '700 1em "SN Pro"']) {
    document.fonts?.load(face, 'a').catch(() => {})
  }
}

async function start() {
  if (isDesktopApp() && await startDesktopUpdates()) return
  if (isIosApp()) loadHomeFonts()

  await bootUniversity()
  const [appModule, hostModule] = showDesignGallery
    ? [await import('./dev/DesignGallery.jsx'), { default: () => null }]
    : showAdminPanel
      ? [await import('./components/admin/AdminPanel.jsx'), { default: () => null }]
      : showJoinPage
        ? [await import('./components/admin/JoinTeamPage.jsx'), { default: () => null }]
        : await Promise.all([import('./App.jsx'), import('./components/ContextMenuHost.jsx')])
  const App = appModule.default
  const ContextMenuHost = hostModule.default
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
        <ContextMenuHost />
      </AppErrorBoundary>
    </StrictMode>,
  )
}

void start()
