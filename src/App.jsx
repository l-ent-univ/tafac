import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import favicon from './assets/favicon.png'
import AppHeader from './components/AppHeader'
import AppFooter from './components/AppFooter'
import Sidebar from './components/Sidebar'
import AccountModal from './components/AccountModal'
import ChangelogPill from './components/ChangelogPill'
import { markChangelogEntrySeen, setChangelogAudience } from './changelogStore'
import ChangelogSheet from './components/ChangelogSheet'
import LandingPage from './components/LandingPage'
import LoginPage from './components/LoginPage'
import { isPrivacyPolicyPath } from './privacyPolicy'
import { playOtpSound } from './otpSound'
import OnboardingCompletionPage from './components/OnboardingCompletionPage'
import PwaInstallPrompt from './components/PwaInstallPrompt'
import IphoneAppTakeover from './components/IphoneAppTakeover'
import IosSettingsImport from './components/IosSettingsImport'
import { isSettingsLinkHeld } from './iosSettingsLink'
import GroupSetupPage from './components/GroupSetupPage'
import PwaUpdateManager from './components/PwaUpdateManager'
import UpdateNotice from './components/UpdateNotice'
import WelcomeFromLent from './components/WelcomeFromLent'
import { settingsTransfer } from './settingsTransferBoot'
import { watchSessionChanged } from './sessionChanged'
import { runRefreshers } from './pullRefresh'
import { appendPreviewToken, findProfilePhotoCandidate } from './profilePhoto'
import { DEMO_CREDENTIALS, DEMO_SESSION_MODE, DEMO_SIGNATURE_LOGIN } from './demoAccount'
import { onDemoSessionChange, readDemoSession } from './demoSession'
import { isDesktopApp, isIosApp, isMacDesktopApp, isMicaDesktopApp, isNativeApp } from './desktopApp'
import { hasIosNotifications, isSimulatedNotifications, tellIosPlanningGroups } from './iosNotifications'
import { useIosOnboarding } from './useIosOnboarding'
import { showIosPage } from './iosEnter'
import { syncWindowTheme } from './desktopWindowTheme'
import { syncIosAppearance } from './iosApp'
import { onDesktopCommand, syncDesktopMenu } from './desktopMenu'
import { signatureLogin } from './mailSignatureChoice'
import { storeBrowserPasswordCredential } from './browserCredentials'
import { offerToSavePassword } from './desktopPasswords'
import { syncRuntimeSeo } from './seo'
import {
  ESTABLISHMENT_KEY,
  STUDENT_TP_KEY,
  clearStoredTpSelection,
  getStoredAnonymousAnalytics,
  getStoredEstablishment,
  getStoredHiddenWidgets,
  getStoredShowAppDescriptions,
  getStoredShowPlanningWeekend,
  getStoredAssiduityTab,
  getStoredLogoSource,
  getStoredShowUniversityLogo,
  getStoredShowWallpaper,
  getStoredWallpaperChoice,
  getStoredTpSelection,
  persistAnonymousAnalytics,
  persistEstablishment,
  persistHiddenWidgets,
  persistShowAppDescriptions,
  persistShowPlanningWeekend,
  persistAssiduityTab,
  persistLogoSource,
  persistShowUniversityLogo,
  persistShowWallpaper,
  persistWallpaperChoice,
  persistTpSelection,
} from './profileStorage'
import { getStoredSidebarCompact, persistSidebarCompact } from './sidebarWidth'
import AvailableApplications from './components/AvailableApplications'
import GradesPage from './components/GradesPage'
import PlanningPage from './components/PlanningPage'
import MailPage from './components/MailPage'
import AssiduityPage from './components/AssiduityPage'
import StudentLifePage from './components/StudentLifePage'
import { forgetBdeRights, useCanAdminister } from './useCanAdminister'
import { takeJoinLink } from './bdeJoinReturn'
import { forgetStudentBde, useStudentBde } from './useStudentBde'
import { useBdeEnabled } from './useBdeEnabled'
import { clearKeptBde } from './bdeKept.js'
import { bdeAssetUrl } from './bdeApi'
import { toFormationSlug } from './formationSlug'
import HomeDraftPage from './components/HomeDraftPage'
import KeptPage from './components/KeptPage'
import LoadingDots from './components/LoadingDots'
import PageLoading from './components/PageLoading'
import { listWallpaperFolderImages, resolveHeroImage } from './heroImage'
import { homeListsEveryApp } from './homeLayout'
import { WALLPAPER_FOLDERS, effectiveWallpaperChoice, wallpaperChoiceAnalyticsValue } from './wallpaperChoice'
import { useWallpaperTint } from './useWallpaperTint'
import { getStoredPalette, getStoredTheme, persistPalette, persistTheme, watchTheme } from './theme'
import MobileTabBar from './components/MobileTabBar'
import { buildNavItems, getMobileTabItems, getTabBarLeftOut, openNavItemLink } from './navItems'
import { toDayKey } from './planningDates'
import { useKeptPages } from './useKeptPages'
import { usePageScroller } from './usePageTop'
import MoodlePage from './components/MoodlePage'
import { getHomeWidgets } from './dashboardWidgets'
import { bindHistorySession, readHistoryNav, writeHistoryNav } from './appHistory'
import { forgetShapes } from 'skullet'
import { clearNextClassCache, giveWidgetCachedClasses, planningResources } from './upcomingClasses'
import { clearMailReadCache } from './mailReadCache'
import { clearMailSignatures } from './mailSignatureStore'
import { clearMailSends, flushMailSends, takeBackMailSends } from './useMailSend'
import { dropKeptMail, hasKeptMail, keepMail, keepMailFor, snapshotOpenComposer } from './mailHeldDraft'
import useGradesFormation from './useGradesFormation'
import { clearStoredCustomBackground, getStoredCustomBackground, saveCustomBackground } from './customBackground'
import { CUSTOM_PROFILE_PHOTO_KEY, clearStoredCustomProfilePhoto, getStoredCustomProfilePhoto, saveCustomProfilePhoto } from './customProfilePhoto'
import {
  flushAnalytics,
  setAnalyticsAvailable,
  setAnalyticsEstablishment,
  setAnalyticsFormation,
  setAnalyticsUserEnabled,
  track,
  useAnalyticsShown,
} from './analytics'
import {
  clearAdeTimetableCache,
  clearGradesCache,
  detectScodocGroupSelection,
  findAdeGroupForScodoc,
  findScodocTpInYear,
  forgetPlanningTrees,
  getAccountInfo,
  getAdeTree,
  getAuthSession,
  getGrades,
  getStudentProfilePictureMeta,
  loginToEnt,
  logoutFromEnt,
  onSessionExpired,
  preloadSchoolCertificateStatus,
} from './entApi'
import { r, resolveRegister, setRegister } from './register.js'

// The planning is the student's own (TEMPO): no group to choose in Mon compte.
const HAS_PERSONAL_PLANNING = universityConfig.planning?.personal === true

const DEBUG_MENU_ENABLED = import.meta.env.DEV
// Dev only: a constant false in production builds, so the menu's chunk is
// never emitted there.
const DebugMenu = DEBUG_MENU_ENABLED ? lazy(() => import('./components/debug/DebugMenu')) : null
// The privacy policy (/confidentialite): its own chunk, loaded only there.
const PrivacyPolicyPage = lazy(() => import('./components/PrivacyPolicyPage'))
const ACCOUNT_MODAL_PROFILE_PHOTO_TIMEOUT_MS = 3000
const ONBOARDING_COMPLETION_SCREEN_MS = 1000
const LEGACY_SESSION_CACHE_KEY = 'l-ent:session-cache'

function clearLegacySensitiveClientCaches() {
  try {
    localStorage.removeItem(LEGACY_SESSION_CACHE_KEY)
  } catch {
    // Ignore storage failures
  }

  clearGradesCache()
  clearAdeTimetableCache()
  // The shapes of « Accueil »'s skeletons (layout only, no text, but
  // shaped by this student's mails and classes).
  forgetShapes()
}

// Signed out (a logout, a session the server no longer knows): what the
// browser kept for the student's next visit goes too. Not on a failed
// session check, which may only be the network. The iOS widget keeps its
// classes unless the student signed out (`ownSignOut`): the app signs the
// same student in again after an expiry.
function clearSignedOutClientCaches({ ownSignOut = false } = {}) {
  clearLegacySensitiveClientCaches()
  clearNextClassCache({ widget: ownSignOut })
  // Their BDE as last answered, with their « J'y vais » (src/bdeKept.js).
  clearKeptBde()
}

// What the page keeps at the module's level for the signed-in student: the
// mail page's (the mails read, their webmail signatures, a send waiting or
// held), the planning's trees asked this visit, and the BDE's (the request
// for theirs on its way, what they may do in the panel). Logging out
// doesn't reload the page, so it goes on logout and whenever the signed-in
// user changes.
function forgetStudentMemory() {
  clearMailReadCache()
  clearMailSignatures()
  clearMailSends()
  forgetPlanningTrees()
  forgetStudentBde()
  forgetBdeRights()
}

// Signed in to another university than the one the page runs for (the demo
// from the neutral page, before any pick): the page boots again for it, as
// every module read the config when it loaded (src/university.js).
function reloadForOtherUniversity(result) {
  const university = result?.university
  if (!university || university === universityConfig.id) {
    return false
  }

  window.location.reload()
  return true
}

function getTrimmedString(value) {
  if (typeof value !== 'string') {
    return null
  }

  const trimmedValue = value.trim()
  return trimmedValue || null
}

function getFirstAvailableString(...values) {
  for (const value of values) {
    const normalizedValue = getTrimmedString(value)

    if (normalizedValue) {
      return normalizedValue
    }
  }

  return null
}

function getAccountDisplayInfo(account, fallbackUser = null, fallbackGivenName = null) {
  const fullName = getFirstAvailableString(account?.name, account?.display_name, account?.preferred_username)
  const fullNameParts = fullName ? fullName.split(/\s+/).filter(Boolean) : []
  const derivedFirstName = fullNameParts[0] ?? null
  const derivedLastName = fullNameParts.length > 1 ? fullNameParts.slice(1).join(' ') : null

  return {
    firstName: getFirstAvailableString(account?.given_name, account?.givenName, fallbackGivenName, derivedFirstName) ?? '',
    lastName: getFirstAvailableString(account?.family_name, account?.familyName, account?.last_name, account?.surname, derivedLastName) ?? '',
    email: getFirstAvailableString(account?.email, account?.mail, account?.email_address, fallbackUser?.includes('@') ? fallbackUser : null) ?? '',
  }
}

function buildStoredSelectionOption(resourceId, label, parentResourceId = null, parentLabel = null, contextLabel = null) {
  const normalizedResourceId = String(resourceId ?? '').trim()
  const normalizedLabel = getTrimmedString(label)

  if (!normalizedResourceId || !normalizedLabel) {
    return null
  }

  return {
    resourceId: normalizedResourceId,
    label: normalizedLabel,
    parentResourceId: parentResourceId == null ? null : String(parentResourceId),
    parentLabel: getTrimmedString(parentLabel),
    contextLabel: getTrimmedString(contextLabel),
  }
}

function findTpOptionByResourceId(options, resourceId) {
  const normalizedResourceId = String(resourceId ?? '').trim()

  if (!normalizedResourceId) {
    return null
  }

  return (options ?? []).find((option) => option?.resourceId === normalizedResourceId) ?? null
}

function normalizeSelectionLabel(label) {
  return String(label ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function normalizeSelectionCompactLabel(label) {
  return normalizeSelectionLabel(label)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function selectionLabelsMatch(left, right) {
  const normalizedLeft = normalizeSelectionLabel(left)
  const normalizedRight = normalizeSelectionLabel(right)

  if (!normalizedLeft || !normalizedRight) {
    return false
  }

  const compactLeft = normalizeSelectionCompactLabel(left)
  const compactRight = normalizeSelectionCompactLabel(right)
  const canUseCompactSuffixMatch = compactLeft.length >= 3 && compactRight.length >= 3

  return normalizedLeft === normalizedRight
    || normalizedLeft.startsWith(`${normalizedRight} `)
    || normalizedRight.startsWith(`${normalizedLeft} `)
    || normalizedLeft.endsWith(` ${normalizedRight}`)
    || normalizedRight.endsWith(` ${normalizedLeft}`)
    || (
      compactLeft.length >= 2
      && compactRight.length >= 2
      && (
        compactLeft === compactRight
        || (
          canUseCompactSuffixMatch
          && (compactLeft.endsWith(compactRight) || compactRight.endsWith(compactLeft))
        )
      )
    )
}

function findTpOptionByLabel(options, labelOrLabels) {
  const labels = Array.isArray(labelOrLabels) ? labelOrLabels : [labelOrLabels]
  const normalizedLabels = labels.filter((label) => normalizeSelectionLabel(label))

  if (normalizedLabels.length === 0) {
    return null
  }

  for (const label of normalizedLabels) {
    const match = (options ?? []).find((option) => selectionLabelsMatch(option?.label, label))
    if (match) {
      return match
    }
  }

  return null
}

async function loadTdOptionsForAccountModal(yearOption) {
  const treeResponse = await getAdeTree(yearOption.resourceId)
  return buildNextTpStepFromTree(treeResponse?.tree)
}

async function loadTpOptionsForAccountModal(tdOption) {
  const treeResponse = await getAdeTree(tdOption.resourceId)
  return buildNextTpStepFromTree(treeResponse?.tree)
}

function createEmptyAccountModalPlanningState(overrides = {}) {
  return {
    loading: false,
    applying: false,
    loadingMessage: '',
    errorMessage: '',
    contextLabel: '',
    program: null,
    yearOptions: [],
    tdOptions: [],
    tpOptions: [],
    draftYear: null,
    draftTd: null,
    draftTp: null,
    ...overrides,
  }
}

function createStoredPlanningDraftState(selection, overrides = {}) {
  return createEmptyAccountModalPlanningState({
    contextLabel: getTrimmedString(selection?.contextLabel) ?? '',
    draftYear: buildStoredSelectionOption(
      selection?.yearResourceId,
      selection?.yearLabel,
      selection?.programResourceId,
      selection?.programLabel,
      selection?.contextLabel,
    ),
    draftTd: buildStoredSelectionOption(
      selection?.tdResourceId,
      selection?.tdLabel,
      selection?.yearResourceId,
      selection?.yearLabel,
      selection?.contextLabel,
    ),
    draftTp: buildStoredSelectionOption(
      selection?.tpResourceId,
      selection?.tpLabel,
      selection?.tdResourceId,
      selection?.tdLabel,
      selection?.contextLabel,
    ),
    ...overrides,
  })
}

async function buildAccountModalPlanningState(selection) {
  let treeResponse = await getAdeTree()
  let planningState = buildInitialTpOnboardingState(treeResponse?.tree)

  if (planningState.program?.resourceId && planningState.yearOptions.length === 0) {
    treeResponse = await getAdeTree(planningState.program.resourceId)
    planningState = buildInitialTpOnboardingState(treeResponse?.tree)
  }

  const storedYear = buildStoredSelectionOption(
    selection?.yearResourceId,
    selection?.yearLabel,
    selection?.programResourceId,
    selection?.programLabel,
    selection?.contextLabel,
  )
  const storedTd = buildStoredSelectionOption(
    selection?.tdResourceId,
    selection?.tdLabel,
    selection?.yearResourceId,
    selection?.yearLabel,
    selection?.contextLabel,
  )
  const storedTp = buildStoredSelectionOption(
    selection?.tpResourceId,
    selection?.tpLabel,
    selection?.tdResourceId,
    selection?.tdLabel,
    selection?.contextLabel,
  )

  let contextLabel = getFirstAvailableString(selection?.contextLabel, planningState.contextLabel) ?? ''
  const draftYear = storedYear
    ? findTpOptionByResourceId(planningState.yearOptions, storedYear.resourceId) ?? storedYear
    : planningState.detectedSelections.year
  let draftTd = null
  let draftTp = null
  let tdOptions = []
  let tpOptions = []

  if (draftYear?.resourceId) {
    const yearStep = await loadTdOptionsForAccountModal(draftYear)
    contextLabel = getFirstAvailableString(yearStep.contextLabel, contextLabel) ?? ''
    tdOptions = yearStep.options
    draftTd = storedTd
      ? findTpOptionByResourceId(tdOptions, storedTd.resourceId) ?? storedTd
      : planningState.detectedSelections.td

    if (draftTd?.resourceId) {
      const tdStep = await loadTpOptionsForAccountModal(draftTd)
      contextLabel = getFirstAvailableString(tdStep.contextLabel, contextLabel) ?? ''
      tpOptions = tdStep.options
      draftTp = storedTp
        ? findTpOptionByResourceId(tpOptions, storedTp.resourceId) ?? storedTp
        : planningState.detectedSelections.tp
    }
  }

  return createEmptyAccountModalPlanningState({
    contextLabel,
    program: planningState.program,
    yearOptions: planningState.yearOptions,
    tdOptions,
    tpOptions,
    draftYear,
    draftTd,
    draftTp,
  })
}

async function resolveAccountProfilePhoto(account, { timeoutMs = ACCOUNT_MODAL_PROFILE_PHOTO_TIMEOUT_MS } = {}) {
  const fallbackPhotoSrc = findProfilePhotoCandidate(account)?.src ?? null
  let timeoutId = null

  try {
    const profilePictureResult = await Promise.race([
      getStudentProfilePictureMeta()
        .then((profilePictureInfo) => ({ status: 'resolved', profilePictureInfo }))
        .catch((error) => ({ status: 'unreachable', error })),
      new Promise((resolve) => {
        timeoutId = window.setTimeout(() => {
          resolve({ status: 'timeout' })
        }, timeoutMs)
      }),
    ])

    if (profilePictureResult.status === 'resolved') {
      const { profilePictureInfo } = profilePictureResult

      if (profilePictureInfo?.available && profilePictureInfo.previewUrl) {
        return appendPreviewToken(profilePictureInfo.previewUrl, String(Date.now()))
      }
    }
  } finally {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId)
    }
  }

  return fallbackPhotoSrc
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function getFrenchAuthErrorMessage(error, context = 'login') {
  // The server's 429 says "Too many login attempts", which matched none of
  // the checks below and showed as wrong credentials.
  if (error?.status === 429) {
    const minutes = Math.ceil((error.retryAfterSeconds ?? 0) / 60)
    // Too many codes asked by SMS or mail (two-factor login).
    if (error.code === 'mfa_send_limit') {
      return minutes > 0
        ? r(`Trop de codes demandés, réessaie dans ${minutes} min`, `Trop de codes demandés, réessayez dans ${minutes} min`)
        : r('Trop de codes demandés. Réessaie dans quelques instants', 'Trop de codes demandés. Réessayez dans quelques instants')
    }
    return minutes > 0
      ? r(`Trop de tentatives de connexion, réessaie dans ${minutes} min`, `Trop de tentatives de connexion, réessayez dans ${minutes} min`)
      : r('Trop de tentatives de connexion. Réessaie dans quelques instants', 'Trop de tentatives de connexion. Réessayez dans quelques instants')
  }

  // A two-factor login whose one-time code the CAS refused.
  if (error?.code === 'mfa_invalid') {
    return 'Code incorrect ou expiré'
  }

  // The code asked by SMS or mail was not sent.
  if (error?.code === 'mfa_send_failed') {
    return 'Envoi du code impossible'
  }

  const rawMessage = getErrorMessage(error).trim()
  const normalizedMessage = rawMessage.toLowerCase()
  const mentionsUsername = normalizedMessage.includes('username') || normalizedMessage.includes('identifiant')
  const mentionsPassword = normalizedMessage.includes('password') || normalizedMessage.includes('mot de passe')
  const mentionsRequired = (
    normalizedMessage.includes('required')
    || normalizedMessage.includes('requis')
    || normalizedMessage.includes('missing')
  )

  if (
    (mentionsUsername && mentionsPassword && mentionsRequired)
    || normalizedMessage.includes('missing username')
    || normalizedMessage.includes('missing password')
    || normalizedMessage.includes('mot de passe requis')
  ) {
    return r('Remplis ton identifiant et ton mot de passe', 'Remplissez votre identifiant et votre mot de passe')
  }

  if (
    normalizedMessage.includes('cas login failed')
    || normalizedMessage.includes('check your username and password')
    || normalizedMessage.includes('invalid credentials')
    || normalizedMessage.includes('bad credentials')
    || normalizedMessage.includes('invalid username')
    || normalizedMessage.includes('invalid password')
    || normalizedMessage.includes('incorrect password')
    || normalizedMessage.includes('portal session was not established')
    || normalizedMessage.includes('unauthorized')
    || normalizedMessage.includes('status 401')
    || normalizedMessage.includes('status 403')
    || normalizedMessage.includes('forbidden')
  ) {
    return 'Identifiant ou mot de passe incorrect'
  }

  if (normalizedMessage.includes('status 429') || normalizedMessage.includes('too many requests')) {
    return r('Trop de tentatives de connexion. Réessaie dans quelques instants', 'Trop de tentatives de connexion. Réessayez dans quelques instants')
  }

  if (
    normalizedMessage.includes('networkerror')
    || normalizedMessage.includes('failed to fetch')
    || normalizedMessage.includes('load failed')
    || normalizedMessage.includes('network request failed')
    || normalizedMessage.includes('fetch')
  ) {
    return context === 'session'
      ? r('Impossible de vérifier la session, réessaie dans quelques instants', 'Impossible de vérifier la session, réessayez dans quelques instants')
      : r('Impossible de joindre le service de connexion, vérifie ta connexion puis réessaie', 'Impossible de joindre le service de connexion, vérifiez votre connexion puis réessayez')
  }

  if (normalizedMessage.includes('status 5') || normalizedMessage.includes('internal server error')) {
    return context === 'session'
      ? 'Le service de session est indisponible pour le moment'
      : 'Le service de connexion est indisponible pour le moment'
  }

  return context === 'session'
    ? 'Impossible de vérifier la session pour le moment'
    : r('La connexion a échoué, vérifie tes identifiants puis réessaie', 'La connexion a échoué, vérifiez vos identifiants puis réessayez')
}

// The login form's note after an expired session (signOutExpiredSession):
// `keptMail`, a mail being written was kept for the next sign-in.
const expiredSessionMessage = (keptMail = false) => (keptMail
  ? r('Session expirée, reconnecte-toi pour reprendre ton mail', 'Session expirée, reconnectez-vous pour reprendre votre mail')
  : r('Session expirée, reconnecte-toi', 'Session expirée, reconnectez-vous'))

// Sent to the login form by the server when the session expired on the
// way to a service (/__ent_auth/launch, in a tab of its own): the note
// once, and the address without it.
function takeExpiredLoginNote() {
  const url = new URL(window.location.href)
  if (url.searchParams.get('session') !== 'expired') return false
  url.searchParams.delete('session')
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  return true
}
let arrivedExpired = typeof window !== 'undefined' && takeExpiredLoginNote()

function buildDebugSnapshot(label, data, error = '') {
  return {
    label,
    capturedAt: new Date().toISOString(),
    error,
    data,
  }
}

function createEmptyTpOnboardingState(overrides = {}) {
  return {
    contextLabel: '',
    program: null,
    yearOptions: [],
    tdOptions: [],
    tpOptions: [],
    selectedYear: null,
    selectedTd: null,
    detectedSelections: {
      year: null,
      td: null,
      tp: null,
    },
    errorMessage: '',
    loadingStep: null,
    loadingMessage: '',
    ...overrides,
  }
}

function findAdeTreeNodeById(rootNode, targetId) {
  if (!rootNode) {
    return null
  }

  if (String(rootNode.id) === String(targetId)) {
    return rootNode
  }

  for (const child of rootNode.children ?? []) {
    const match = findAdeTreeNodeById(child, targetId)
    if (match) {
      return match
    }
  }

  return null
}

function detectEstablishmentFromAdeTree(treePayload) {
  const establishments = universityConfig.establishments
  if (!establishments) {
    return null
  }

  const root = treePayload?.root
  const currentPathIds = Array.isArray(treePayload?.currentPathIds) ? treePayload.currentPathIds : []
  const currentNodes = currentPathIds
    .map((nodeId) => findAdeTreeNodeById(root, nodeId))
    .filter(Boolean)

  const searchHaystack = currentNodes.flatMap((node) => [
    String(node.name ?? ''),
    String(node.path ?? ''),
  ]).join(' | ').toLowerCase()

  return matchEstablishmentRule(searchHaystack) ?? establishments.fallbackId ?? null
}

// The config's first establishment rule found in a lowercased text.
function matchEstablishmentRule(haystack) {
  for (const rule of universityConfig.establishments?.detectFromAdeTree ?? []) {
    if ((rule.includes ?? []).some((needle) => haystack.includes(needle))) {
      return rule.id
    }
  }

  return null
}

function normalizeAdePathLabels(nodes) {
  return nodes
    .map((node) => String(node?.name ?? '').trim())
    .filter((label) => label && label.toLowerCase() !== 'ressources' && label.toLowerCase() !== 'etudiants')
}

function getAdeTreePathNodes(treePayload) {
  const root = treePayload?.root
  const currentPathIds = Array.isArray(treePayload?.selectionPathIds)
    ? treePayload.selectionPathIds
    : Array.isArray(treePayload?.currentPathIds)
      ? treePayload.currentPathIds
      : []

  return currentPathIds
    .map((nodeId) => findAdeTreeNodeById(root, nodeId))
    .filter(Boolean)
    .filter((node) => !['-100', '-1'].includes(String(node.id)))
}

function buildTpSelectionOption(node, parentNode, contextLabel, extraFields = {}) {
  if (!node) {
    return null
  }

  const resourceId = String(node.id ?? '').trim()
  const label = String(node.name ?? node.path ?? '').trim()

  if (!resourceId || !label) {
    return null
  }

  return {
    resourceId,
    label,
    parentResourceId: parentNode?.id == null ? null : String(parentNode.id),
    parentLabel: parentNode?.name ? String(parentNode.name) : null,
    contextLabel: contextLabel || null,
    ...extraFields,
  }
}

function buildTpSelectionOptions(nodes, parentNode, contextLabel, extraFields = {}) {
  return (nodes ?? [])
    .map((node) => buildTpSelectionOption(node, parentNode, contextLabel, extraFields))
    .filter(Boolean)
}

function buildInitialTpOnboardingState(treePayload) {
  const pathNodes = getAdeTreePathNodes(treePayload)

  // A planning account with no group of its own (an ENSSAT student's, with
  // no ScoDoc group to stand in): the students' programmes to start from.
  if (pathNodes.length === 0 && treePayload?.root) {
    const root = treePayload.root
    const studentsNode = String(root.id) === '-1'
      ? root
      : (root.children ?? []).find((child) => String(child.id) === '-1' || /etudiant/i.test(child.name)) ?? root
    const programmes = studentsNode.children ?? []
    if (programmes.length > 0) {
      return createEmptyTpOnboardingState({
        contextLabel: 'Formations',
        program: null,
        yearOptions: buildTpSelectionOptions(programmes, studentsNode, 'Formations'),
        detectedSelections: { year: null, td: null, tp: null },
        errorMessage: '',
      })
    }
  }
  const pathLabels = normalizeAdePathLabels(pathNodes)
  const programNode = pathNodes.length >= 2 ? pathNodes[1] : pathNodes[0] ?? null
  const programIndex = programNode
    ? pathNodes.findIndex((node) => String(node.id) === String(programNode.id))
    : -1
  const contextLabel = programIndex >= 0
    ? pathLabels.slice(0, programIndex + 1).join(' / ')
    : pathLabels.join(' / ')
  const yearNodes = programNode?.children ?? []
  const detectedYearNode = programIndex >= 0 ? pathNodes[programIndex + 1] ?? null : null
  const detectedTdNode = programIndex >= 0 ? pathNodes[programIndex + 2] ?? null : null
  const detectedTpNode = programIndex >= 0 ? pathNodes[programIndex + 3] ?? null : null

  return createEmptyTpOnboardingState({
    contextLabel,
    program: buildTpSelectionOption(programNode, pathNodes[programIndex - 1] ?? null, contextLabel),
    yearOptions: buildTpSelectionOptions(yearNodes, programNode, contextLabel),
    detectedSelections: {
      year: buildTpSelectionOption(detectedYearNode, programNode, contextLabel),
      td: buildTpSelectionOption(detectedTdNode, detectedYearNode, contextLabel),
      tp: buildTpSelectionOption(detectedTpNode, detectedTdNode, contextLabel),
    },
    errorMessage: yearNodes.length > 0 ? '' : "Aucun groupe d'année n'a été trouvé pour le moment",
  })
}

function buildNextTpStepFromTree(treePayload) {
  const root = treePayload?.root
  const pathNodes = getAdeTreePathNodes(treePayload)
  const pathLabels = normalizeAdePathLabels(pathNodes)
  const focusNodeId = treePayload?.focusResourceId ?? treePayload?.currentResourceId ?? null
  const focusNode = findAdeTreeNodeById(root, focusNodeId)

  return {
    contextLabel: pathLabels.join(' / '),
    parentOption: buildTpSelectionOption(focusNode, pathNodes[pathNodes.length - 2] ?? null, pathLabels.join(' / ')),
    options: buildTpSelectionOptions(focusNode?.children ?? [], focusNode, pathLabels.join(' / ')),
  }
}

function buildStoredTpSelection(program, year, td, tp, contextLabel) {
  const finalSelection = tp ?? td ?? year
  const parentSelection = tp ? (td ?? year ?? program) : td ? (year ?? program) : program

  if (!finalSelection) {
    return null
  }

  return {
    resourceId: finalSelection.resourceId,
    label: finalSelection.label,
    parentResourceId: parentSelection?.resourceId ?? null,
    parentLabel: parentSelection?.label ?? null,
    contextLabel,
    programResourceId: program?.resourceId ?? null,
    programLabel: program?.label ?? null,
    yearResourceId: year?.resourceId ?? null,
    yearLabel: year?.label ?? null,
    tdResourceId: td?.resourceId ?? null,
    tdLabel: td?.label ?? null,
    tpResourceId: tp?.resourceId ?? null,
    tpLabel: tp?.label ?? null,
  }
}

// Some ADE accounts are attached to the TD node instead of the TP leaf (BUT
// INFO-COM Lannion: "A1 J" holds "1A1 J" and "1A2 J"), and ADE only returns
// events on those TP leaves. Pick the TP among the TD children with the ScoDoc
// group, as the manual onboarding does for accounts without an ADE default.
// When none matches, the TD's TPs come back as `tpChoice` and the onboarding
// asks for the TP (year and TD already picked) rather than saving a TD-only
// selection with an empty timetable. `forceChoice` (debug panel) asks even
// when the TP is known.
async function resolveDefaultSelectionTp(adeDefaultSelection, { tdAliases = [], tpAliases = [], hints = [], forceChoice = false } = {}) {
  const defaultSelection = await correctDefaultSelectionWithScodoc(adeDefaultSelection, tdAliases, tpAliases, hints)
  const keepDefault = { selection: defaultSelection }
  if (!defaultSelection?.tdResourceId || (defaultSelection.tpResourceId && !forceChoice)) {
    return keepDefault
  }

  try {
    const tdTreeResponse = await getAdeTree(defaultSelection.tdResourceId)
    const tpOptions = buildNextTpStepFromTree(tdTreeResponse?.tree).options
    // No TP under it: the TD is the leaf, ADE has its events.
    if (tpOptions.length === 0) {
      return keepDefault
    }

    const tp = tpAliases?.length ? findTpOptionByLabel(tpOptions, tpAliases) : null
    if (tp && !forceChoice) {
      return {
        selection: buildStoredTpSelection(
          buildStoredSelectionOption(defaultSelection.programResourceId, defaultSelection.programLabel),
          buildStoredSelectionOption(defaultSelection.yearResourceId, defaultSelection.yearLabel),
          buildStoredSelectionOption(defaultSelection.tdResourceId, defaultSelection.tdLabel),
          tp,
          defaultSelection.contextLabel,
        ),
      }
    }

    const detectedTp = tp ?? tpOptions.find((option) => String(option.resourceId) === String(defaultSelection.tpResourceId)) ?? null
    return { tpChoice: { baseSelection: defaultSelection, tpOptions, detectedTp } }
  } catch {
    // The ADE default stays usable without the TP; it can be picked in settings.
    return keepDefault
  }
}

// ADE's default can name the wrong group: Rennes ADE puts a 2A2 MMI student
// on "2B2-StratUX MMI" while ScoDoc says TD 2A, TP 2B1. When ScoDoc names a TP
// the default doesn't match, ScoDoc wins: its TD under the default's year
// and its TP under that TD; else its TP anywhere under the year, the folder
// above it as its TD (ScoDoc's TD « 2A » is no folder of 2B1's in ADE,
// « 2B MMI »: adeGroupMatch's findTpUnderYear). Found nowhere, ADE's
// default stays. `hints`: ScoDoc's other groups (its parcours), for a TP
// named alike in two of them.
async function correctDefaultSelectionWithScodoc(defaultSelection, tdAliases, tpAliases, hints = []) {
  const isDefaultTpScodocs = tpAliases.some((alias) => selectionLabelsMatch(defaultSelection?.tpLabel, alias))
  if (!defaultSelection?.yearResourceId || !defaultSelection.tpResourceId || !tpAliases.length || isDefaultTpScodocs) {
    return defaultSelection
  }
  const program = buildStoredSelectionOption(defaultSelection.programResourceId, defaultSelection.programLabel)
  const year = buildStoredSelectionOption(defaultSelection.yearResourceId, defaultSelection.yearLabel)

  try {
    if (tdAliases.length) {
      const yearTreeResponse = await getAdeTree(defaultSelection.yearResourceId)
      const td = findTpOptionByLabel(buildNextTpStepFromTree(yearTreeResponse?.tree).options, tdAliases)
      if (td?.resourceId) {
        const tdTreeResponse = await getAdeTree(td.resourceId)
        const tp = findTpOptionByLabel(buildNextTpStepFromTree(tdTreeResponse?.tree).options, tpAliases)
        if (tp?.resourceId) {
          return buildStoredTpSelection(program, year, td, tp, defaultSelection.contextLabel)
        }
      }
    }

    const found = await findScodocTpInYear(defaultSelection.yearResourceId, tpAliases, { hints, current: defaultSelection.tpResourceId })
    if (!found || String(found.tp.id) === String(defaultSelection.tpResourceId)) {
      return defaultSelection
    }
    return buildStoredTpSelection(
      program,
      year,
      buildTpSelectionOption(found.td, null, defaultSelection.contextLabel),
      buildTpSelectionOption(found.tp, found.td, defaultSelection.contextLabel),
      defaultSelection.contextLabel,
    )
  } catch {
    return defaultSelection
  }
}

// The onboarding at its TP step, with ADE's default year and TD already
// picked. The year and TD lists are loaded too, so "back" works as usual.
async function buildTpChoiceOnboardingState(treePayload, defaultSelection, { tpOptions, detectedTp }) {
  let state = buildInitialTpOnboardingState(treePayload)
  if (state.program?.resourceId && state.yearOptions.length === 0) {
    const programTreeResponse = await getAdeTree(state.program.resourceId)
    state = buildInitialTpOnboardingState(programTreeResponse?.tree)
  }

  const isOption = (option, resourceId) => String(option?.resourceId) === String(resourceId)
  const year = state.yearOptions.find((option) => isOption(option, defaultSelection.yearResourceId))
    ?? buildStoredSelectionOption(defaultSelection.yearResourceId, defaultSelection.yearLabel)
  const yearStep = buildNextTpStepFromTree((await getAdeTree(year.resourceId))?.tree)
  const td = yearStep.options.find((option) => isOption(option, defaultSelection.tdResourceId))
    ?? buildStoredSelectionOption(defaultSelection.tdResourceId, defaultSelection.tdLabel)

  return {
    ...state,
    contextLabel: state.contextLabel || defaultSelection.contextLabel || yearStep.contextLabel,
    selectedYear: year,
    tdOptions: yearStep.options,
    selectedTd: td,
    tpOptions,
    detectedSelections: { year, td, tp: detectedTp },
    errorMessage: '',
  }
}

function getCurrentTpOnboardingStep(tpOnboardingState) {
  if (!tpOnboardingState.selectedYear) {
    return 'year'
  }

  if (!tpOnboardingState.selectedTd) {
    return 'td'
  }

  return 'tp'
}

function getFrenchTpLoadErrorMessage(error) {
  const normalizedMessage = getErrorMessage(error).trim().toLowerCase()

  if (
    normalizedMessage.includes('networkerror')
    || normalizedMessage.includes('failed to fetch')
    || normalizedMessage.includes('load failed')
    || normalizedMessage.includes('network request failed')
  ) {
    return r('Impossible de récupérer les groupes TP pour le moment, vérifie ta connexion puis réessaie', 'Impossible de récupérer les groupes TP pour le moment, vérifiez votre connexion puis réessayez')
  }

  return 'ADE est indisponible pour le moment'
}

let settingsTransferReported = false

// One event per arrival from the old l'ent address. Called right after the
// session says whether analytics is on: track() drops anything sent earlier.
function reportSettingsTransfer() {
  if (!settingsTransfer.arrived || settingsTransferReported) return
  settingsTransferReported = true
  track('settings_imported', { has_settings: settingsTransfer.importedKeys.length > 0 })
}

const LOGIN_PATH = '/login'

// Installed app (PWA, desktop or iOS) and arrivals from the old l'ent address
// skip the landing page.
function shouldOpenOnLogin() {
  return settingsTransfer.arrived
    || isNativeApp()
    || window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true
}

function App() {
  const [debugOpen, setDebugOpen] = useState(false)
  const toggleDebugMenu = useCallback(() => setDebugOpen((current) => !current), [])
  const closeDebugMenu = useCallback(() => setDebugOpen(false), [])
  // Debug menu: shifts the daily hero photo pick to preview the others.
  const [heroOffset, setHeroOffset] = useState(0)
  const [forceInstallPrompt, setForceInstallPrompt] = useState(false)
  const [forceIosPrompt, setForceIosPrompt] = useState(false)
  const [forceUpdatePrompt, setForceUpdatePrompt] = useState(false)
  const [welcomeFromLentOpen, setWelcomeFromLentOpen] = useState(false)
  const [isInstallPromptVisible, setIsInstallPromptVisible] = useState(false)

  useEffect(() => {
    if (!settingsTransfer.arrived) return undefined
    const timer = setTimeout(() => setWelcomeFromLentOpen(true), 600)
    return () => clearTimeout(timer)
  }, [])

  const showInstallPrompt = useCallback(() => {
    setForceInstallPrompt(true)
    setTimeout(() => setForceInstallPrompt(false), 100)
  }, [])
  const [hasPendingUpdate, setHasPendingUpdate] = useState(false)
  // The « Nouveautés » pill waits for the "Nouvelle version" notice (same
  // slot; the update reload brings the new entries anyway) and for any sheet
  // that opened by itself.
  const showChangelogPill = !hasPendingUpdate && !welcomeFromLentOpen && !isInstallPromptVisible
  const applyUpdateRef = useRef(null)
  const handleApplyUpdate = useCallback(async () => {
    if (applyUpdateRef.current) {
      await applyUpdateRef.current()
    } else {
      window.location.reload()
    }
  }, [])
  const [debugNextClass, setDebugNextClass] = useState(false)
  const [credentials, setCredentials] = useState({
    username: '',
    password: '',
    // The one-time code of a two-factor login (LoginPage's second step).
    otp: '',
  })
  const [establishment, setEstablishment] = useState(() => getStoredEstablishment())
  // « tu » or « vous » for every string built from here on (src/register.js):
  // set before anything below renders, and again when the establishment
  // changes (every component re-renders with App).
  setRegister(resolveRegister(universityConfig, establishment))
  const [selectedTp, setSelectedTp] = useState(() => getStoredTpSelection())
  const [hiddenWidgets, setHiddenWidgets] = useState(() => getStoredHiddenWidgets())
  const [customBackground, setCustomBackground] = useState(() => getStoredCustomBackground())
  const [showWallpaper, setShowWallpaper] = useState(() => getStoredShowWallpaper())
  const [wallpaperChoice, setWallpaperChoice] = useState(() => getStoredWallpaperChoice())
  const [showUniversityLogo, setShowUniversityLogo] = useState(() => getStoredShowUniversityLogo())
  const [logoSource, setLogoSource] = useState(() => getStoredLogoSource())
  // Page shown next to the sidebar: 'home' (« Accueil »), 'grades',
  // 'planning', 'mail' or 'assiduity'. Each switch is
  // a history entry (see appHistory.js): back and forward move between
  // pages, and a reload stays on the page.
  const [activePage, setActivePage] = useState(() => readHistoryNav().page)
  const activePageRef = useRef(activePage)
  // How the student last came to « Mes notes », for its page_viewed
  // (src/gradesAnalytics.js): a reload already on it counts as history.
  const [gradesArrivalSource, setGradesArrivalSource] = useState(() => (readHistoryNav().page === 'grades' ? 'history' : 'other'))
  // Likewise for the planning page (src/planningAnalytics.js).
  const [planningArrivalSource, setPlanningArrivalSource] = useState(() => (readHistoryNav().page === 'planning' ? 'history' : 'other'))
  // And the mail page (src/mailAnalytics.js).
  const [mailArrivalSource, setMailArrivalSource] = useState(() => (readHistoryNav().page === 'mail' ? 'history' : 'other'))
  const [assiduityArrivalSource, setAssiduityArrivalSource] = useState(() => (readHistoryNav().page === 'assiduity' ? 'history' : 'other'))
  // Page-switch animations only once the user has switched, not on first load.
  const [hasSwitchedPage, setHasSwitchedPage] = useState(false)
  const [theme, setTheme] = useState(() => getStoredTheme())
  const [palette, setPalette] = useState(() => getStoredPalette())
  const [showAppDescriptions, setShowAppDescriptions] = useState(() => getStoredShowAppDescriptions())
  // Compact sidebar (icons alone): kept for the device, like its width.
  // Toggled from the sidebar's handle and the settings.
  const [sidebarCompact, setSidebarCompact] = useState(getStoredSidebarCompact)
  const [mailReaderOpen, setMailReaderOpen] = useState(false)
  const [planningSidePanelOpen, setPlanningSidePanelOpen] = useState(false)
  const [sidebarAutoCompactDismissed, setSidebarAutoCompactDismissed] = useState(false)
  const [showPlanningWeekend, setShowPlanningWeekend] = useState(() => getStoredShowPlanningWeekend())
  // « Assiduité » in the phone's tab bar instead of Moodle (Réglages › Navigation).
  const [showAssiduityTab, setShowAssiduityTab] = useState(() => getStoredAssiduityTab())
  const [anonymousAnalytics, setAnonymousAnalytics] = useState(() => getStoredAnonymousAnalytics())
  const isAnalyticsAvailable = useAnalyticsShown()
  const [profileUser, setProfileUser] = useState(null)
  const [isHydratingProfile, setIsHydratingProfile] = useState(false)
  const [hasHydratedProfile, setHasHydratedProfile] = useState(false)
  const [profileReloadNonce, setProfileReloadNonce] = useState(0)
  // Set by the debug panel's "forcer le choix du TP", read once by the next
  // profile hydration.
  const debugForceTpChoiceRef = useRef(false)
  const [tpOnboardingState, setTpOnboardingState] = useState(createEmptyTpOnboardingState)
  // Whether the iOS app's first launch is on screen (set below, with it).
  const iosOnboardingShownRef = useRef(false)
  const [completionScreenState, setCompletionScreenState] = useState({
    visible: false,
    leaving: false,
    userName: '',
  })
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false)
  // The section the modal opens on (« Accueil »'s empty state: Tableau de
  // bord); null, the one last seen.
  const [accountModalSection, setAccountModalSection] = useState(null)
  const [accountModalPhoto, setAccountModalPhoto] = useState(null)
  // The photo picked in Mon compte, kept on this device: shown over the
  // ENT's. Read once the session's user is known, never before sign-in.
  const [customProfilePhoto, setCustomProfilePhoto] = useState(null)
  const profilePhotoSrc = customProfilePhoto || accountModalPhoto
  const hasCustomProfilePhoto = Boolean(customProfilePhoto)
  const [accountModalPlanningState, setAccountModalPlanningState] = useState(createEmptyAccountModalPlanningState)
  // 'idle' | 'loading' | 'done' — once the ADE tree has loaded (or failed),
  // reopening the account modal reuses the in-memory state instead of
  // reloading everything.
  const accountModalAdeLoadRef = useRef('idle')
  const [dashboardRevealNonce, setDashboardRevealNonce] = useState(0)
  const [isSidebarViewport, setIsSidebarViewport] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  ))
  const [favoritesSlotEl, setFavoritesSlotEl] = useState(null)
  // The « Accueil » page's « Applications » slot (the favourites as tiles,
  // portalled by the dashboard's app list).
  const [homeAppsSlotEl, setHomeAppsSlotEl] = useState(null)
  const [sessionState, setSessionState] = useState({
    checking: true,
    authenticated: false,
    user: null,
    givenName: null,
    account: null,
    degraded: false,
    degradedReason: null,
    sessionSource: null,
    canUseServerLaunch: false,
    error: '',
    // The CAS accepted the password and asks for a one-time code: the
    // login form is on its second step.
    requireOTP: false,
  })
  // The code step of a two-factor login: what the student can type a code
  // from (`methods`: { app, sms, mail }, null when the server doesn't know),
  // the transport a code was sent by, the one being asked.
  const [loginMfa, setLoginMfa] = useState({ methods: null, sent: null, sending: null })
  // Dev only (debug menu): the login's code step shown for one way of
  // getting the code and one state of the form, without a request:
  // { method: 'app' | 'sms' | 'mail', state: 'idle' | 'sending' | 'sent' |
  // 'checking' | 'refused' }, null when off.
  const [loginCodePreview, setLoginCodePreview] = useState(null)
  const loginCodePreviewTimer = useRef(0)
  const [hasCheckedInitialSession, setHasCheckedInitialSession] = useState(false)
  const [pathname, setPathname] = useState(() => window.location.pathname)
  const [opensOnLogin] = useState(shouldOpenOnLogin)
  const [debugState, setDebugState] = useState({
    loading: false,
    label: 'Session',
    error: '',
    payload: buildDebugSnapshot('Session', { status: 'initializing' }),
  })

  // The debug menu's « Appels » output: the session, sign-in and sign-out
  // flows report into it too, so it lives here.
  const startDebugState = useCallback((label) => {
    setDebugState((current) => ({
      ...current,
      loading: true,
      label,
      error: '',
    }))
  }, [])

  const commitDebugState = useCallback((label, data, error = '') => {
    setDebugState({
      loading: false,
      label,
      error,
      payload: buildDebugSnapshot(label, data, error),
    })
  }, [])

  const navigate = useCallback((path, { replace = false } = {}) => {
    if (window.location.pathname !== path) {
      // Replacing keeps the entry's state (the in-app page, see appHistory.js).
      if (replace) window.history.replaceState(window.history.state, '', path)
      else window.history.pushState(null, '', path)
    }
    setPathname(path)
  }, [])

  // Signed in at the last check: signing out (or the session expiring) then
  // leads to the landing page (the effect below), unless it's to the login
  // form (signOutExpiredSession).
  const wasAuthenticatedRef = useRef(false)

  // The session is no longer valid: the server said so on an answer
  // (src/entApi.js's onSessionExpired, from X-Tafac-Session), or on the
  // first check (`expired`, or `degraded`: no CAS ticket for the services).
  // Signed out at once rather than left with services failing one by one,
  // and to the login form, which says why. A mail being written or waiting
  // to go is kept for this student's next sign-in in this tab
  // (src/mailHeldDraft.js): the session can't save it any more. One at a
  // time: the requests failing together sign out once.
  const expiringRef = useRef(false)
  const signOutExpiredSession = useCallback(async (user) => {
    if (expiringRef.current) return
    expiringRef.current = true
    try {
      const writing = snapshotOpenComposer()
      const sending = await takeBackMailSends()
      const keptMail = keepMail(user, [...sending, writing])
      try {
        // Not the student's own sign-out: the desktop app keeps the login
        // it signs in again with (src-tauri/src/signin.rs).
        await logoutFromEnt({ expired: true })
      } catch {
        // Signed out here all the same: the server ended it already.
      }
      clearSignedOutClientCaches()
      forgetStudentMemory()
      bindHistorySession(null)
      setActivePage('home')
      writeHistoryNav({ page: 'home' }, { replace: true })
      wasAuthenticatedRef.current = false
      setSessionState({
        checking: false,
        authenticated: false,
        user: null,
        givenName: null,
        account: null,
        degraded: false,
        degradedReason: null,
        sessionSource: null,
        canUseServerLaunch: false,
        // Not an error: a calm note over the form (LoginPage's notice).
        error: '',
        notice: expiredSessionMessage(keptMail),
        requireOTP: false,
      })
      navigate(LOGIN_PATH, { replace: true })
    } finally {
      expiringRef.current = false
    }
  }, [navigate])

  const refreshSession = useCallback(async (options = {}) => {
    const { exposeOutput = false } = options

    setSessionState((current) => ({
      ...current,
      checking: true,
      error: '',
    }))

    if (exposeOutput) {
      startDebugState('Session')
    }

    try {
      const session = await getAuthSession()
      setAnalyticsAvailable(session?.analyticsEnabled)
      reportSettingsTransfer()

      if ((session.authenticated && session.degraded) || (!session.authenticated && session.expired)) {
        await signOutExpiredSession(session.user ?? null)
        if (exposeOutput) {
          commitDebugState('Session', session, expiredSessionMessage())
        }
        return null
      }
      let givenName = null
      let account = null

      if (session.authenticated) {
        try {
          const accountResponse = await getAccountInfo()
          account = accountResponse.account ?? null
          givenName = account?.given_name ?? null
        } catch {
          // Account info is best-effort
        }
      }

      const authenticated = Boolean(session.authenticated)
      const user = session.user ?? null
      // Arrived on the login form from a service the session had expired
      // for (takeExpiredLoginNote): said once.
      const expiredNote = !authenticated && arrivedExpired
      arrivedExpired = false

      setSessionState({
        checking: false,
        authenticated,
        user,
        givenName,
        account,
        degraded: Boolean(session.degraded),
        degradedReason: session.degradedReason ?? null,
        sessionSource: session.sessionSource ?? null,
        canUseServerLaunch: Boolean(session.canUseServerLaunch),
        error: '',
        notice: expiredNote ? expiredSessionMessage() : '',
      })

      if (!authenticated) {
        clearSignedOutClientCaches()
      }

      if (exposeOutput) {
        commitDebugState('Session', session)
      }

      return session
    } catch (error) {
      const message = getFrenchAuthErrorMessage(error, 'session')

      setSessionState({
        checking: false,
        authenticated: false,
        user: null,
        givenName: null,
        account: null,
        degraded: false,
        degradedReason: null,
        sessionSource: null,
        canUseServerLaunch: false,
        error: message,
      })
      clearLegacySensitiveClientCaches()

      if (exposeOutput) {
        commitDebugState('Session', null, message)
      }

      return null
    } finally {
      setHasCheckedInitialSession(true)
    }
  }, [commitDebugState, signOutExpiredSession, startDebugState])

  // The server's answers: the session expired.
  const sessionUser = sessionState.authenticated ? sessionState.user : null
  useEffect(() => onSessionExpired(() => void signOutExpiredSession(sessionUser)), [signOutExpiredSession, sessionUser])

  // The apps keep the student signed in (src-tauri/src/signin.rs): when
  // the session was made again behind the page, or is over after all, the
  // page asks again (src/sessionChanged.js).
  const signedInRef = useRef(false)
  useEffect(() => {
    signedInRef.current = sessionState.authenticated
  }, [sessionState.authenticated])
  useEffect(() => {
    if (!isNativeApp()) return undefined
    return watchSessionChanged({
      isSignedIn: () => signedInRef.current,
      checkSession: () => refreshSession(),
      askAccount: () => getAccountInfo(),
      refreshShown: () => runRefreshers({ minMs: 0 }),
    })
  }, [refreshSession])

  // Another tab signed in to the demo or out of it (its sign-in is the
  // browser's, src/demoSession.js): a tab that shows an account follows,
  // rather than show one account with another's answers. A tab signed out
  // stays as it is (someone may be typing their login there).
  const isShowingAccount = sessionState.authenticated && !sessionState.checking
  useEffect(() => {
    if (!isShowingAccount) return undefined
    return onDemoSessionChange(() => {
      if (Boolean(readDemoSession()) !== (sessionUser === DEMO_CREDENTIALS.username)) void refreshSession()
    })
  }, [isShowingAccount, sessionUser, refreshSession])

  useEffect(() => {
    clearLegacySensitiveClientCaches()
  }, [])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void refreshSession({ exposeOutput: DEBUG_MENU_ENABLED })
    }, 0)

    return () => window.clearTimeout(timeoutId)
  }, [refreshSession])

  useEffect(() => {
    let faviconLink = document.querySelector("link[rel='icon']")

    if (!faviconLink) {
      faviconLink = document.createElement('link')
      faviconLink.setAttribute('rel', 'icon')
      document.head.appendChild(faviconLink)
    }

    faviconLink.setAttribute('type', 'image/png')
    faviconLink.setAttribute('href', favicon)
  }, [])

  useEffect(() => {
    const handlePopState = () => setPathname(window.location.pathname)
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Signed out, the app shows the landing page at / and the login page at
  // /login. Signing in leaves /login for /, signing out (or the session
  // expiring) goes to the landing page.
  const showLoginPage = pathname === LOGIN_PATH || opensOnLogin
  // The privacy policy is public, signed in or out: no address changes there.
  const showPrivacyPolicy = isPrivacyPolicyPath(pathname)
  useEffect(() => {
    if (sessionState.checking || showPrivacyPolicy) return
    if (sessionState.authenticated) {
      wasAuthenticatedRef.current = true
      if (pathname === LOGIN_PATH) navigate('/', { replace: true })
      return
    }
    if (wasAuthenticatedRef.current) {
      wasAuthenticatedRef.current = false
      navigate('/', { replace: true })
    } else if (showLoginPage && pathname !== LOGIN_PATH) {
      navigate(LOGIN_PATH, { replace: true })
    }
  }, [sessionState.checking, sessionState.authenticated, pathname, showLoginPage, showPrivacyPolicy, navigate])

  useEffect(() => {
    // The privacy policy sets its own title.
    if (showPrivacyPolicy) return
    syncRuntimeSeo({ authenticated: sessionState.authenticated })
  }, [sessionState.authenticated, pathname, showPrivacyPolicy])

  useEffect(() => {
    if (!completionScreenState.visible) {
      return undefined
    }

    const leaveTimeoutId = window.setTimeout(() => {
      setCompletionScreenState((current) => ({
        ...current,
        leaving: true,
      }))
    }, ONBOARDING_COMPLETION_SCREEN_MS - 280)

    const dismissTimeoutId = window.setTimeout(() => {
      setCompletionScreenState((current) => ({
        ...current,
        visible: false,
        leaving: false,
      }))
      setDashboardRevealNonce((current) => current + 1)
    }, ONBOARDING_COMPLETION_SCREEN_MS)

    return () => {
      window.clearTimeout(leaveTimeoutId)
      window.clearTimeout(dismissTimeoutId)
    }
  }, [completionScreenState.visible])

  useEffect(() => {
    if (sessionState.authenticated && profileUser === sessionState.user) {
      return undefined
    }

    setCompletionScreenState({
      visible: false,
      userName: '',
    })

    return undefined
  }, [profileUser, sessionState.authenticated, sessionState.user])

  useEffect(() => {
    if (sessionState.checking) {
      return undefined
    }

    if (!sessionState.authenticated || !sessionState.user) {
      setProfileUser(null)
      setEstablishment(null)
      setSelectedTp(null)
      setHasHydratedProfile(false)
      setTpOnboardingState(createEmptyTpOnboardingState())
      setIsHydratingProfile(false)
      return undefined
    }

    if (profileUser === sessionState.user) {
      return undefined
    }

    setProfileUser(sessionState.user)
    setEstablishment(getStoredEstablishment(sessionState.user))
    setSelectedTp(getStoredTpSelection(sessionState.user))
    setHiddenWidgets(getStoredHiddenWidgets(sessionState.user))
    setCustomBackground(getStoredCustomBackground(sessionState.user))
    setCustomProfilePhoto(getStoredCustomProfilePhoto(sessionState.user))
    setShowWallpaper(getStoredShowWallpaper(sessionState.user))
    setWallpaperChoice(getStoredWallpaperChoice(sessionState.user))
    setShowUniversityLogo(getStoredShowUniversityLogo(sessionState.user))
    setLogoSource(getStoredLogoSource(sessionState.user))
    setShowAppDescriptions(getStoredShowAppDescriptions(sessionState.user))
    setShowPlanningWeekend(getStoredShowPlanningWeekend(sessionState.user))
    setShowAssiduityTab(getStoredAssiduityTab(sessionState.user))
    // Applied to the analytics module right away (not in an effect) so the
    // first dashboard events already honour this user's choice.
    const storedAnonymousAnalytics = getStoredAnonymousAnalytics(sessionState.user)
    setAnalyticsUserEnabled(storedAnonymousAnalytics)
    setAnonymousAnalytics(storedAnonymousAnalytics)
    setHasHydratedProfile(false)
    setTpOnboardingState(createEmptyTpOnboardingState())

    return undefined
  }, [profileUser, sessionState.authenticated, sessionState.checking, sessionState.user])

  useEffect(() => {
    if (!sessionState.authenticated || sessionState.checking || !sessionState.user) {
      return undefined
    }

    if (profileUser !== sessionState.user || hasHydratedProfile) {
      return undefined
    }

    let cancelled = false
    setIsHydratingProfile(true)
    setTpOnboardingState((current) => createEmptyTpOnboardingState({
      ...current,
      loadingStep: 'year',
      loadingMessage: r('Récupération de ton groupe...', 'Récupération de votre groupe...'),
      errorMessage: '',
    }))

    async function hydrateProfile() {
      try {
        let storedSelection = getStoredTpSelection(sessionState.user)

        // A personal timetable (planning.personal): a group picked in the tree
        // (an ADE id, digits) before the student's own timetable was offered,
        // or while it couldn't be found, gives way to it once the tree offers
        // it (« Mon emploi du temps », an id without digits). Mon compte has
        // no « Mon groupe » to change it there.
        if (storedSelection && universityConfig.planning?.personal === true && /\d/.test(String(storedSelection.resourceId ?? ''))) {
          const personalSelection = await getAdeTree()
            .then((response) => response?.tree?.defaultSelection ?? null)
            .catch(() => null)
          if (cancelled) {
            return
          }
          if (personalSelection?.resourceId && !/\d/.test(String(personalSelection.resourceId))) {
            persistTpSelection(personalSelection, sessionState.user)
            clearAdeTimetableCache()
            storedSelection = getStoredTpSelection(sessionState.user) ?? personalSelection
          }
        }

        if (storedSelection) {
          if (cancelled) {
            return
          }

          setSelectedTp(storedSelection)
          setTpOnboardingState(createEmptyTpOnboardingState({
            contextLabel: storedSelection.contextLabel ?? '',
            program: storedSelection.programResourceId
              ? {
                  resourceId: storedSelection.programResourceId,
                  label: storedSelection.programLabel ?? '',
                }
              : null,
          }))
          return
        }

        let scodocGroupSelection = null
        try {
          const gradesResponse = await getGrades()
          if (gradesResponse?.authenticated && !gradesResponse?.disabled) {
            scodocGroupSelection = detectScodocGroupSelection(gradesResponse.grades)
          }
        } catch {
          // Grades are best-effort for onboarding auto-selection.
        }

        // Debug panel, one shot: stop at the TP step even when it's detected.
        const forceTpChoice = debugForceTpChoiceRef.current
        debugForceTpChoiceRef.current = false

        let treeResponse = await getAdeTree()
        // Planning never set up on the account (no group of its own): its
        // ScoDoc group, found in the planning, stands in for it.
        if (!treeResponse?.tree?.defaultSelection?.resourceId && scodocGroupSelection?.tpAliases?.length) {
          const fallbackGroup = await findAdeGroupForScodoc(scodocGroupSelection).catch(() => null)
          if (fallbackGroup) {
            treeResponse = await getAdeTree('', { fallback: fallbackGroup.id })
          }
        }
        let treePayload = treeResponse?.tree
        const detectedEstablishment = detectEstablishmentFromAdeTree(treePayload)
        const resolvedDefault = treePayload?.defaultSelection?.resourceId
          ? await resolveDefaultSelectionTp(treePayload.defaultSelection, {
            tdAliases: scodocGroupSelection?.tdAliases ?? [],
            tpAliases: scodocGroupSelection?.tpAliases ?? [],
            hints: scodocGroupSelection?.labels ?? [],
            forceChoice: forceTpChoice,
          })
          : null

        if (resolvedDefault?.tpChoice) {
          const tpChoiceState = await buildTpChoiceOnboardingState(treePayload, resolvedDefault.tpChoice.baseSelection, resolvedDefault.tpChoice)
          if (cancelled) {
            return
          }

          persistEstablishment(detectedEstablishment, sessionState.user)
          setEstablishment(detectedEstablishment)
          setSelectedTp(null)
          setTpOnboardingState(tpChoiceState)
          return
        }

        const defaultSelection = resolvedDefault?.selection ?? null

        if (defaultSelection) {
          if (cancelled) {
            return
          }

          persistEstablishment(detectedEstablishment, sessionState.user)
          setEstablishment(detectedEstablishment)
          persistTpSelection(defaultSelection, sessionState.user)
          clearAdeTimetableCache()
          setSelectedTp(defaultSelection)
          setTpOnboardingState(createEmptyTpOnboardingState({
            contextLabel: defaultSelection.contextLabel ?? '',
            program: defaultSelection.programResourceId
              ? {
                  resourceId: defaultSelection.programResourceId,
                  label: defaultSelection.programLabel ?? '',
                }
              : null,
          }))
          return
        }

        let nextTpOnboardingState = buildInitialTpOnboardingState(treePayload)

        if (nextTpOnboardingState.program?.resourceId && nextTpOnboardingState.yearOptions.length === 0) {
          treeResponse = await getAdeTree(nextTpOnboardingState.program.resourceId)
          treePayload = treeResponse?.tree
          nextTpOnboardingState = buildInitialTpOnboardingState(treePayload)
        }

        if (cancelled) {
          return
        }

        persistEstablishment(detectedEstablishment, sessionState.user)
        setEstablishment(detectedEstablishment)

        const detectedYear = nextTpOnboardingState.detectedSelections.year

        if (detectedYear?.resourceId) {
          const detectedYearTreeResponse = await getAdeTree(detectedYear.resourceId)
          const detectedYearStep = buildNextTpStepFromTree(detectedYearTreeResponse?.tree)

          if (cancelled) {
            return
          }

          nextTpOnboardingState = {
            ...nextTpOnboardingState,
            contextLabel: nextTpOnboardingState.contextLabel || detectedYearStep.contextLabel,
            selectedYear: detectedYear,
            tdOptions: detectedYearStep.options,
            errorMessage: detectedYearStep.options.length > 0
              ? ''
              : "Aucun groupe TD n'a été trouvé pour le moment",
          }

          const autoDetectedTd = findTpOptionByLabel(
            detectedYearStep.options,
            scodocGroupSelection?.tdAliases?.length
              ? scodocGroupSelection.tdAliases
              : scodocGroupSelection?.tdLabel,
          )

          if (autoDetectedTd?.resourceId) {
            const detectedTdTreeResponse = await getAdeTree(autoDetectedTd.resourceId)
            const detectedTdStep = buildNextTpStepFromTree(detectedTdTreeResponse?.tree)

            if (cancelled) {
              return
            }

            const autoDetectedTp = findTpOptionByLabel(
              detectedTdStep.options,
              scodocGroupSelection?.tpAliases?.length
                ? scodocGroupSelection.tpAliases
                : scodocGroupSelection?.tpLabel,
            )
            const autoStoredSelection = buildStoredTpSelection(
              nextTpOnboardingState.program,
              detectedYear,
              autoDetectedTd,
              autoDetectedTp,
              nextTpOnboardingState.contextLabel || detectedTdStep.contextLabel,
            )

            if (autoStoredSelection && ((autoDetectedTp?.resourceId && !forceTpChoice) || detectedTdStep.options.length === 0)) {
              persistTpSelection(autoStoredSelection, sessionState.user)
              clearAdeTimetableCache()
              setSelectedTp(autoStoredSelection)
              setTpOnboardingState(createEmptyTpOnboardingState({
                contextLabel: autoStoredSelection.contextLabel ?? '',
                program: nextTpOnboardingState.program,
                selectedYear: detectedYear,
                selectedTd: autoDetectedTd,
              }))
              return
            }

            nextTpOnboardingState = {
              ...nextTpOnboardingState,
              contextLabel: nextTpOnboardingState.contextLabel || detectedTdStep.contextLabel,
              selectedTd: autoDetectedTd,
              tpOptions: detectedTdStep.options,
              detectedSelections: {
                ...nextTpOnboardingState.detectedSelections,
                td: autoDetectedTd,
                tp: autoDetectedTp,
              },
            }
          }
        }

        setSelectedTp(null)
        setTpOnboardingState(nextTpOnboardingState)
      } catch {
        if (cancelled) {
          return
        }

        if (!establishment) {
          persistEstablishment('other', sessionState.user)
          setEstablishment('other')
        }

        setSelectedTp({ resourceId: null, skipped: true })
        setTpOnboardingState(createEmptyTpOnboardingState())
      } finally {
        if (!cancelled) {
          setIsHydratingProfile(false)
          setHasHydratedProfile(true)
        }
      }
    }

    void hydrateProfile()

    return () => {
      cancelled = true
    }
  }, [
    establishment,
    hasHydratedProfile,
    profileReloadNonce,
    profileUser,
    sessionState.authenticated,
    sessionState.checking,
    sessionState.user,
  ])

  const commitTpSelection = useCallback((program, contextLabel, year, td, tp) => {
    const storedSelection = buildStoredTpSelection(program, year, td, tp, contextLabel)
    if (!storedSelection) {
      return
    }

    persistTpSelection(storedSelection, sessionState.user)
    clearAdeTimetableCache()
    setSelectedTp(storedSelection)
    // A planning account without a group of its own (an ENSSAT student's)
    // told nothing of the establishment: the group picked says it.
    const pickedEstablishment = matchEstablishmentRule([contextLabel, program?.label, year?.label].filter(Boolean).join(' | ').toLowerCase())
    if (pickedEstablishment) {
      persistEstablishment(pickedEstablishment, sessionState.user)
      setEstablishment(pickedEstablishment)
    }
    setTpOnboardingState(createEmptyTpOnboardingState({
      contextLabel,
      program,
      selectedYear: year,
      selectedTd: td,
    }))
    if (iosOnboardingShownRef.current) return
    setCompletionScreenState({
      visible: true,
      leaving: false,
      userName: sessionState.givenName ?? sessionState.user ?? '',
    })
  }, [sessionState.givenName, sessionState.user])

  const loadTdOptions = useCallback(async (yearOption) => {
    setTpOnboardingState((current) => ({
      ...current,
      selectedYear: yearOption,
      selectedTd: null,
      tdOptions: [],
      tpOptions: [],
      errorMessage: '',
      loadingStep: 'td',
      loadingMessage: 'Récupération des TD...',
    }))

    try {
      const treeResponse = await getAdeTree(yearOption.resourceId)
      const nextStep = buildNextTpStepFromTree(treeResponse?.tree)

      if (nextStep.options.length === 0) {
        commitTpSelection(
          tpOnboardingState.program,
          tpOnboardingState.contextLabel || nextStep.contextLabel,
          yearOption,
          null,
          null,
        )
        return
      }

      setTpOnboardingState((current) => ({
        ...current,
        contextLabel: current.contextLabel || nextStep.contextLabel,
        selectedYear: yearOption,
        selectedTd: null,
        tdOptions: nextStep.options,
        tpOptions: [],
        errorMessage: '',
        loadingStep: null,
        loadingMessage: '',
      }))
    } catch (error) {
      setTpOnboardingState((current) => ({
        ...current,
        selectedYear: yearOption,
        selectedTd: null,
        tdOptions: [],
        tpOptions: [],
        errorMessage: getFrenchTpLoadErrorMessage(error),
        loadingStep: null,
        loadingMessage: '',
      }))
    }
  }, [commitTpSelection, tpOnboardingState.contextLabel, tpOnboardingState.program])

  const loadTpOptions = useCallback(async (tdOption) => {
    setTpOnboardingState((current) => ({
      ...current,
      selectedTd: tdOption,
      tpOptions: [],
      errorMessage: '',
      loadingStep: 'tp',
      loadingMessage: 'Récupération des TP...',
    }))

    try {
      const treeResponse = await getAdeTree(tdOption.resourceId)
      const nextStep = buildNextTpStepFromTree(treeResponse?.tree)

      if (nextStep.options.length === 0) {
        commitTpSelection(
          tpOnboardingState.program,
          tpOnboardingState.contextLabel || nextStep.contextLabel,
          tpOnboardingState.selectedYear,
          tdOption,
          null,
        )
        return
      }

      setTpOnboardingState((current) => ({
        ...current,
        contextLabel: current.contextLabel || nextStep.contextLabel,
        selectedTd: tdOption,
        tpOptions: nextStep.options,
        errorMessage: '',
        loadingStep: null,
        loadingMessage: '',
      }))
    } catch (error) {
      setTpOnboardingState((current) => ({
        ...current,
        selectedTd: tdOption,
        tpOptions: [],
        errorMessage: getFrenchTpLoadErrorMessage(error),
        loadingStep: null,
        loadingMessage: '',
      }))
    }
  }, [commitTpSelection, tpOnboardingState.contextLabel, tpOnboardingState.program, tpOnboardingState.selectedYear])

  useEffect(() => {
    if (sessionState.authenticated) {
      return
    }

    setIsAccountModalOpen(false)
    setAccountModalPhoto(null)
    setCustomProfilePhoto(null)
    setAccountModalPlanningState(createEmptyAccountModalPlanningState())
    accountModalAdeLoadRef.current = 'idle'
  }, [sessionState.authenticated])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return undefined
    }

    const mediaQuery = window.matchMedia('(min-width: 1024px)')
    const handleChange = (event) => setIsSidebarViewport(event.matches)
    setIsSidebarViewport(mediaQuery.matches)
    mediaQuery.addEventListener('change', handleChange)

    return () => {
      mediaQuery.removeEventListener('change', handleChange)
    }
  }, [])

  useEffect(() => {
    // With a photo of their own, the ENT's isn't asked for at all.
    if (!sessionState.authenticated || hasCustomProfilePhoto) {
      return undefined
    }

    let cancelled = false

    void resolveAccountProfilePhoto(sessionState.account).then((photoSrc) => {
      if (!cancelled) {
        setAccountModalPhoto(photoSrc)
      }
    })

    return () => {
      cancelled = true
    }
  }, [sessionState.authenticated, sessionState.account, hasCustomProfilePhoto])

  // A photo picked or removed in another tab shows here too.
  useEffect(() => {
    if (!sessionState.authenticated) {
      return undefined
    }

    const handleStorage = (event) => {
      if (event.key === null || event.key === CUSTOM_PROFILE_PHOTO_KEY) {
        setCustomProfilePhoto(getStoredCustomProfilePhoto(sessionState.user))
      }
    }

    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [sessionState.authenticated, sessionState.user])

  // The school certificate's status, asked in the background a moment after
  // sign-in (the dashboard's own data first): Réglages shows it at once.
  useEffect(() => {
    if (!sessionState.authenticated || sessionState.checking) {
      return undefined
    }

    const timeoutId = window.setTimeout(preloadSchoolCertificateStatus, 2000)
    return () => window.clearTimeout(timeoutId)
  }, [sessionState.authenticated, sessionState.checking])

  useEffect(() => {
    // A personal timetable has no group to choose (planning.personal).
    if (!isAccountModalOpen || !sessionState.authenticated || HAS_PERSONAL_PLANNING) {
      return undefined
    }

    // ADE already loaded (or failed) — keep the current planning state
    // instead of reloading the whole thing on every open.
    if (accountModalAdeLoadRef.current !== 'idle') {
      return undefined
    }

    let cancelled = false
    accountModalAdeLoadRef.current = 'loading'

    setAccountModalPlanningState(createStoredPlanningDraftState(selectedTp, {
      loading: true,
      loadingMessage: 'Chargement...',
    }))

    void buildAccountModalPlanningState(selectedTp)
      .then((nextPlanningState) => {
        if (!cancelled) {
          accountModalAdeLoadRef.current = 'done'
          setAccountModalPlanningState(nextPlanningState)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          accountModalAdeLoadRef.current = 'done'
          setAccountModalPlanningState(createStoredPlanningDraftState(selectedTp, {
            loading: false,
            loadingMessage: '',
            errorMessage: getFrenchTpLoadErrorMessage(error),
          }))
        }
      })

    return () => {
      cancelled = true
      if (accountModalAdeLoadRef.current === 'loading') {
        accountModalAdeLoadRef.current = 'idle'
      }
    }
  }, [isAccountModalOpen, selectedTp, sessionState.authenticated])

  const handleOpenAccountModal = useCallback(() => {
    if (!sessionState.authenticated || sessionState.checking) {
      return
    }

    setAccountModalSection(null)
    setIsAccountModalOpen(true)
  }, [sessionState.authenticated, sessionState.checking])

  // Desktop app: Tafac › Réglages… (⌘,) in the menu bar (src-tauri/src/menu.rs).
  useEffect(() => {
    if (!isDesktopApp()) return undefined
    window.addEventListener('tafac:open-settings', handleOpenAccountModal)
    return () => window.removeEventListener('tafac:open-settings', handleOpenAccountModal)
  }, [handleOpenAccountModal])

  // Réglages › Planning (« Mon groupe »), from the planning's « Formations ».
  const handleOpenPlanningSettings = useCallback(() => {
    if (!sessionState.authenticated || sessionState.checking) {
      return
    }

    setAccountModalSection('planning')
    setIsAccountModalOpen(true)
  }, [sessionState.authenticated, sessionState.checking])

  // Réglages › Accueil, from « Accueil » without a card.
  const handleOpenCardsSettings = useCallback(() => {
    if (!sessionState.authenticated || sessionState.checking) {
      return
    }

    setAccountModalSection('dashboard')
    setIsAccountModalOpen(true)
  }, [sessionState.authenticated, sessionState.checking])

  // Closing the modal (X, backdrop, Escape) applies the draft planning
  // selection — there is no separate "Appliquer" step. No-ops when the
  // selection is incomplete or unchanged.
  const handleCloseAccountModal = useCallback(() => {
    setIsAccountModalOpen(false)

    if (!sessionState.user || HAS_PERSONAL_PLANNING) {
      return
    }

    const draftSelection = buildStoredTpSelection(
      accountModalPlanningState.program,
      accountModalPlanningState.draftYear,
      accountModalPlanningState.draftTd,
      accountModalPlanningState.draftTp,
      accountModalPlanningState.contextLabel,
    )

    if (!draftSelection) {
      return
    }

    // A new group keeps the courses added beside it.
    const nextSelection = { ...draftSelection, extraResources: selectedTp?.extraResources ?? [] }

    const isSameSelection = Boolean(selectedTp)
      && selectedTp.resourceId === nextSelection.resourceId
      && (selectedTp.yearResourceId ?? null) === (nextSelection.yearResourceId ?? null)
      && (selectedTp.tdResourceId ?? null) === (nextSelection.tdResourceId ?? null)
      && (selectedTp.tpResourceId ?? null) === (nextSelection.tpResourceId ?? null)

    if (isSameSelection) {
      return
    }

    persistTpSelection(nextSelection, sessionState.user)
    clearAdeTimetableCache()
    setSelectedTp(nextSelection)
    setTpOnboardingState(createEmptyTpOnboardingState({
      contextLabel: accountModalPlanningState.contextLabel,
      program: accountModalPlanningState.program,
      selectedYear: accountModalPlanningState.draftYear,
      selectedTd: accountModalPlanningState.draftTd,
    }))
  }, [accountModalPlanningState, selectedTp, sessionState.user])

  // Réglages › Planning's added courses (a major, a minor, options): saved
  // at once, beside the group.
  const handleExtraResourcesChange = useCallback((extraResources) => {
    if (!selectedTp?.resourceId) {
      return
    }

    const nextSelection = { ...selectedTp, extraResources }
    persistTpSelection(nextSelection, sessionState.user)
    clearAdeTimetableCache()
    setSelectedTp(nextSelection)
  }, [selectedTp, sessionState.user])

  // The wallpaper's folders (Réglages › Apparence): each one's photos and
  // its photo of the day. A university without photos has no folder.
  const wallpaperFolders = useMemo(() => WALLPAPER_FOLDERS.map((id) => ({
    id,
    label: id === 'tafac' ? 'Tafac' : (universityConfig.establishments?.byId?.[establishment]?.heroImages?.length
      ? universityConfig.establishments.byId[establishment].label
      : universityConfig.university?.shortName || 'Université'),
    images: listWallpaperFolderImages(id, establishment),
    today: resolveHeroImage(establishment, new Date(), heroOffset, id),
  })).filter((folder) => folder.images.length > 0), [establishment, heroOffset])
  // Never picked: the establishment's folder when it names one
  // (defaultWallpaperFolder), else the university's.
  const defaultWallpaperFolder = universityConfig.establishments?.byId?.[establishment]?.defaultWallpaperFolder ?? null
  const activeWallpaper = useMemo(() => effectiveWallpaperChoice(wallpaperChoice, {
    hasCustom: Boolean(customBackground),
    folderImages: (id) => wallpaperFolders.find((folder) => folder.id === id)?.images ?? [],
    preferredFolder: defaultWallpaperFolder,
  }), [customBackground, defaultWallpaperFolder, wallpaperChoice, wallpaperFolders])
  const heroImage = useMemo(() => {
    if (activeWallpaper.folder === 'custom') return { src: customBackground, position: null, credit: null }
    const folder = wallpaperFolders.find((entry) => entry.id === activeWallpaper.folder)
    return (activeWallpaper.image && folder.images.find((image) => image.src === activeWallpaper.image)) || folder.today
  }, [activeWallpaper, customBackground, wallpaperFolders])
  // BUT-only features ("Mes notes", the grade card) hide for a student whose
  // relevé is another formation's; unknown keeps them (no flicker for BUT).
  const gradesFormation = useGradesFormation({
    enabled: Boolean(sessionState.authenticated && universityConfig.establishments?.byId?.[establishment]?.gradeWidgets),
    user: sessionState.user,
  })
  const gradesSupported = gradesFormation !== 'other'
  // What the navigation is built from (navItems.js): the demo account's
  // links go to the services themselves.
  const isDemoAccount = sessionState.authenticated && sessionState.user === DEMO_CREDENTIALS.username
  // « Vie étudiante » only for a student whose formation has a BDE (its
  // own, or its establishment's or university's: the one « Accueil »'s card
  // shows, src/useStudentBde.js).
  const studentBde = useStudentBde(establishment, toFormationSlug(selectedTp?.programLabel) || null, { enabled: sessionState.authenticated, user: sessionState.user })
  const studentLife = Boolean(studentBde?.association)
  // « Administration » on « Vie étudiante », for an admin or a BDE's
  // responsable or secretary.
  const canAdminister = useCanAdminister(studentLife)
  const navOptions = useMemo(() => ({ gradesSupported, demo: isDemoAccount, studentLife }), [gradesSupported, isDemoAccount, studentLife])
  const hasGradesPage = useMemo(
    () => getMobileTabItems(establishment, navOptions).some((item) => item.page === 'grades'),
    [establishment, navOptions],
  )
  // The in-app planning page, on the same terms as its nav item
  // (features.planning): the planning service's links open it instead.
  const hasPlanningPage = useMemo(
    () => getMobileTabItems(establishment, navOptions).some((item) => item.page === 'planning'),
    [establishment, navOptions],
  )
  // The in-app mail page (features.mail, mail.page in client.js): the
  // dashboard's mail card opens it, Réglages › Messagerie comes with it.
  const hasMailPage = useMemo(
    () => getMobileTabItems(establishment, navOptions).some((item) => item.page === 'mail'),
    [establishment, navOptions],
  )
  // « Moodle » as a page of the app (the desktop app's, navItems.js):
  // Moodle's links and its tile open it instead of the site.
  const hasMoodlePage = useMemo(
    () => getMobileTabItems(establishment, navOptions).some((item) => item.page === 'moodle'),
    [establishment, navOptions],
  )
  // « Accueil » with every application listed under its cards, where Tafac
  // has three services of its own or fewer for the student
  // (src/homeLayout.js).
  const homeListsApps = useMemo(() => homeListsEveryApp(getMobileTabItems(establishment, navOptions)), [establishment, navOptions])
  const hasMobileTabBar =useMemo(() => getMobileTabItems(establishment, navOptions).length > 0, [establishment, navOptions])
  // « Nouveautés » about « Mes notes » only reach students who have it: a
  // school with the page and a relevé confirmed BUT (not while unknown, so
  // the pill doesn't come and go). Those about the Planning page, students
  // signed in at a school with it.
  // Réglages › Agents IA: what the student has for the MCP server to read
  // (src/mcpSetup.js). None in the iOS app (no terminal there) nor for the
  // demo account (nobody the server knows).
  const mcpHas = useMemo(() => (isIosApp() || isDemoAccount || !sessionState.authenticated ? null : {
    planning: hasPlanningPage,
    grades: hasGradesPage,
    moodleDeadlines: universityConfig.features?.moodleDeadlines === true,
    schoolCertificate: universityConfig.features?.schoolCertificate === true,
  }), [hasGradesPage, hasPlanningPage, isDemoAccount, sessionState.authenticated])
  const hasConfirmedGradesPage = hasGradesPage && gradesFormation === 'BUT'
  const hasConfirmedPlanningPage = hasPlanningPage && sessionState.authenticated
  // And those about the Messagerie, students signed in at a school with its page.
  const hasConfirmedMailPage = hasMailPage && sessionState.authenticated
  // Once signed in: a device's first visit is settled there, with what the
  // student has (changelogStore), not on the landing or the login page.
  useEffect(() => {
    if (!sessionState.authenticated) return
    setChangelogAudience([
      ...(hasConfirmedGradesPage ? ['grades-page'] : []),
      ...(hasConfirmedPlanningPage ? ['planning-page'] : []),
      ...(hasConfirmedMailPage ? ['mail-page'] : []),
    ])
  }, [sessionState.authenticated, hasConfirmedGradesPage, hasConfirmedPlanningPage, hasConfirmedMailPage])
  // Falls back to « Accueil » if the grades item goes away (establishment
  // without grade widgets, feature switched off, a relevé that isn't BUT).
  const isGradesPage = useMemo(
    () => activePage === 'grades' && getMobileTabItems(establishment, navOptions).some((item) => item.page === 'grades'),
    [activePage, establishment, navOptions],
  )
  // Likewise for the planning page (features.planning).
  const isPlanningPage = useMemo(
    () => activePage === 'planning' && getMobileTabItems(establishment, navOptions).some((item) => item.page === 'planning'),
    [activePage, establishment, navOptions],
  )
  // Likewise for the mail page (features.mail).
  const isMailPage = useMemo(
    () => activePage === 'mail' && getMobileTabItems(establishment, navOptions).some((item) => item.page === 'mail'),
    [activePage, establishment, navOptions],
  )
  // Likewise for « Assiduité » (the ScoDoc relevé's absences, with « Mes notes »).
  const isAssiduityPage = useMemo(
    () => activePage === 'assiduity' && getMobileTabItems(establishment, navOptions).some((item) => item.page === 'assiduity'),
    [activePage, establishment, navOptions],
  )
  // « Vie étudiante » (StudentLifePage), every university.
  const isStudentLifePage = useMemo(
    () => activePage === 'student-life' && getMobileTabItems(establishment, navOptions).some((item) => item.page === 'student-life'),
    [activePage, establishment, navOptions],
  )
  // « Accueil » (HomeDraftPage), every university: the page shown when no
  // other is.
  // « Moodle » in the apps (MoodlePage): Moodle in the window.
  const isMoodlePage = activePage === 'moodle' && hasMoodlePage
  const isHomePage = !isGradesPage && !isPlanningPage && !isMailPage && !isAssiduityPage && !isStudentLifePage && !isMoodlePage
  // The « Accueil » band's tint (--page-top-band, overrides.css): the
  // wallpaper's main colour when it shows one, else the brand's.
  // « Vie étudiante »: its BDE's own wallpaper, or none.
  const homeBandTint = useWallpaperTint(isHomePage && showWallpaper ? heroImage.src : isStudentLifePage ? bdeAssetUrl(studentBde?.association?.wallpaper) : null)
  // Folded for a mail open beside the list (handleMailReaderOpenChange),
  // or the planning's side panel (handlePlanningSidePanelOpenChange).
  const isSidePanelOpen = (isMailPage && mailReaderOpen) || (isPlanningPage && planningSidePanelOpen)
  const isSidebarAutoCompact = isSidePanelOpen && !sidebarCompact && !sidebarAutoCompactDismissed
  // The page the sidebar and the tab bar show as selected.
  const shownPage = isGradesPage ? 'grades' : isPlanningPage ? 'planning' : isMailPage ? 'mail' : isAssiduityPage ? 'assiduity' : isStudentLifePage ? 'student-life' : isMoodlePage ? 'moodle' : 'home'
  // Being on « Mes notes » is having seen its launch, however the student
  // got there (tab, card, "Dernière note", app list, a reload on the page):
  // the dashboard card and the tab's « Nouveau » go. After the audience
  // effect above, so an entry it brings in while on the page goes too.
  useEffect(() => {
    if (isGradesPage && hasConfirmedGradesPage) markChangelogEntrySeen('mes-notes')
  }, [isGradesPage, hasConfirmedGradesPage])
  // Likewise for the Planning's launch.
  useEffect(() => {
    if (isPlanningPage && hasConfirmedPlanningPage) markChangelogEntrySeen('planning')
  }, [isPlanningPage, hasConfirmedPlanningPage])
  // And the Messagerie's.
  useEffect(() => {
    if (isMailPage && hasConfirmedMailPage) markChangelogEntrySeen('messagerie')
  }, [isMailPage, hasConfirmedMailPage])

  // Rejects with a user-facing message (shown in Mon compte) on failure.
  const handleCustomBackgroundChange = useCallback(async (file) => {
    const dataUrl = await saveCustomBackground(file, sessionState.user)
    setCustomBackground(dataUrl)
    // The image just added is the one shown.
    persistWallpaperChoice({ folder: 'custom', image: null }, sessionState.user)
    setWallpaperChoice({ folder: 'custom', image: null })
    track('setting_changed', { setting: 'custom_background', value: 'on' })
  }, [sessionState.user])

  // Rejects with a user-facing message (shown in Mon compte) on failure.
  const handleCustomProfilePhotoChange = useCallback(async (file) => {
    const dataUrl = await saveCustomProfilePhoto(file, sessionState.user)
    setCustomProfilePhoto(dataUrl)
    track('setting_changed', { setting: 'profile_photo', value: 'on' })
  }, [sessionState.user])

  const handleCustomProfilePhotoReset = useCallback(() => {
    clearStoredCustomProfilePhoto()
    setCustomProfilePhoto(null)
    track('setting_changed', { setting: 'profile_photo', value: 'off' })
  }, [])

  // Removing their image while it shows brings the default back (the
  // university's photo of the day, else Tafac's); another tile picked stays.
  const handleCustomBackgroundReset = useCallback(() => {
    clearStoredCustomBackground()
    setCustomBackground(null)
    if (activeWallpaper.folder === 'custom') {
      persistWallpaperChoice(null, sessionState.user)
      setWallpaperChoice(null)
    }
    track('setting_changed', { setting: 'custom_background', value: 'off' })
  }, [activeWallpaper.folder, sessionState.user])

  useEffect(() => watchTheme(theme, palette), [theme, palette])
  useEffect(() => {
    if (isMacDesktopApp() || isMicaDesktopApp()) syncWindowTheme(theme)
    syncIosAppearance(theme)
  }, [theme])

  const handleThemeChange = useCallback((nextTheme) => {
    persistTheme(nextTheme)
    setTheme(nextTheme)
    track('setting_changed', { setting: 'theme', value: nextTheme })
  }, [])

  // A preset by its id; a custom pick with its hue and tint too.
  const handlePaletteChange = useCallback((nextPalette) => {
    persistPalette(nextPalette)
    setPalette(nextPalette)
    track('setting_changed', {
      setting: 'palette',
      value: nextPalette.id,
      ...(nextPalette.id === 'custom' ? { hue: nextPalette.hue, tint: nextPalette.tint } : {}),
    })
  }, [])

  // A tile of the gallery: a folder's photo of the day, one of its photos,
  // or the student's own image (kept when they pick another tile).
  const handleWallpaperChoiceChange = useCallback((choice) => {
    persistWallpaperChoice(choice, sessionState.user)
    setWallpaperChoice(choice)
    setHeroOffset(0)
    track('setting_changed', { setting: 'wallpaper_choice', value: wallpaperChoiceAnalyticsValue(choice) })
  }, [sessionState.user])

  const handleShowWallpaperChange = useCallback((show) => {
    persistShowWallpaper(show, sessionState.user)
    setShowWallpaper(show)
    track('setting_changed', { setting: 'wallpaper', value: show ? 'on' : 'off' })
  }, [sessionState.user])
  const handleShowUniversityLogoChange = useCallback((show) => {
    persistShowUniversityLogo(show, sessionState.user)
    setShowUniversityLogo(show)
    track('setting_changed', { setting: 'university_logo', value: show ? 'on' : 'off' })
  }, [sessionState.user])
  const handleLogoSourceChange = useCallback((source) => {
    persistLogoSource(source, sessionState.user)
    setLogoSource(source)
  }, [sessionState.user])
  const dashboardColumnElementRef = useRef(null)
  // On a wide screen the column scrolls, not the document: for the status
  // bar's tap and the selected tab pressed again (src/pageTop.js).
  usePageScroller(dashboardColumnElementRef)
  // The top bar (below 4xl): its height on the page column, as
  // --top-bar-height, for the « Accueil » band to run up behind it (a
  // phone's).
  // A callback ref: the bar mounts after the sign-in, not with App.
  const topBarObserverRef = useRef(null)
  const topBarRef = useCallback((bar) => {
    topBarObserverRef.current?.disconnect()
    topBarObserverRef.current = null
    const column = bar?.parentElement
    if (!bar || !column) return
    const publish = () => column.style.setProperty('--top-bar-height', `${bar.offsetHeight}px`)
    publish()
    const observer = new ResizeObserver(publish)
    observer.observe(bar)
    topBarObserverRef.current = observer
  }, [])

  // iOS app: a page visited stays mounted behind the one shown, as a
  // native tab's (src/keptPages.js), for this account and the pages there
  // are: signed out, or with other pages, the hidden ones go.
  const pagesOnOffer = useMemo(
    () => ['home', ...getMobileTabItems(establishment, navOptions).map((item) => item.page).filter(Boolean)],
    [establishment, navOptions],
  )
  const { pages: keptPages, leave: leaveKeptPage } = useKeptPages({
    owner: isIosApp() && sessionState.authenticated ? `${universityConfig.id}:${sessionState.user ?? ''}` : null,
    offer: pagesOnOffer,
    page: shownPage,
    columnRef: dashboardColumnElementRef,
  })

  // Shows a page at its top, once it's rendered. Wide screens scroll the
  // column itself, narrower ones the window. In the iOS app the page left
  // keeps its scroll and the one shown comes back where it was left
  // (useKeptPages), unless asked `fromTop`.
  // `source`: how « Mes notes » or the planning was reached
  // (src/gradesAnalytics.js, src/planningAnalytics.js).
  const showPage = useCallback((page, source = 'other', { fromTop = false } = {}) => {
    if (page === 'grades') setGradesArrivalSource(source)
    if (page === 'planning') setPlanningArrivalSource(source)
    if (page === 'mail') setMailArrivalSource(source)
    if (page === 'assiduity') setAssiduityArrivalSource(source)
    setActivePage(page)
    setHasSwitchedPage(true)
    if (leaveKeptPage(page, { fromTop })) return
    window.requestAnimationFrame(() => {
      dashboardColumnElementRef.current?.scrollTo({ top: 0 })
      window.scrollTo({ top: 0 })
    })
  }, [leaveKeptPage])

  // Sidebar / tab bar page switch: a new history entry. `source` says where
  // from, for « Mes notes »'s and the planning's page_viewed ('nav',
  // 'tabbar'…). `options`: showPage's.
  const handleNavigatePage = useCallback((page, source = 'other', options = undefined) => {
    if (page !== activePageRef.current) writeHistoryNav({ page })
    // « Moodle » from the sidebar or the tab bar: counted as its link is
    // where Moodle opens in a tab (navItems.js).
    if (page === 'moodle' && (source === 'nav' || source === 'tabbar' || source === 'home_icon')) {
      track('app_opened', { app: 'moodle', source: source === 'nav' ? 'sidebar' : source, in_app: true })
    }
    showPage(page, source, options)
  }, [showPage])

  // Signed in again after an expired session that kept a mail: on to the
  // mail page, which opens it (src/mailHeldDraft.js).
  const signedInUser = sessionState.authenticated && !sessionState.checking ? sessionState.user : null
  useEffect(() => {
    if (signedInUser && hasMailPage && hasKeptMail(signedInUser)) handleNavigatePage('mail')
  }, [signedInUser, hasMailPage, handleNavigatePage])

  // A grade of « Accueil »'s « Dernières notes » (or the sidebar's,
  // `source`): "Mes notes", opened on that grade.
  const [pendingGradeRequest, setPendingGradeRequest] = useState(null)
  const handleOpenLatestGrade = useCallback((grade, source = 'dashboard_card') => {
    setPendingGradeRequest({ evaluationId: grade.id, moduleCode: grade.resource })
    handleNavigatePage('grades', source)
  }, [handleNavigatePage])
  const handleOpenSidebarGrade = useCallback((grade) => handleOpenLatestGrade(grade, 'sidebar_card'), [handleOpenLatestGrade])
  // « Accueil »'s « Moyenne générale »: « Mes notes », as a dashboard card.
  const handleOpenGradesFromCard = useCallback(() => handleNavigatePage('grades', 'dashboard_card'), [handleNavigatePage])
  const clearPendingGradeRequest = useCallback(() => setPendingGradeRequest(null), [])
  // The grade service's app in the app lists ('tile': "Mes notes" rather
  // than ScoDoc) and the launch card ('launch_card') say which they are.
  const handleOpenGradesPage = useCallback((source = 'tile') => handleNavigatePage('grades', source), [handleNavigatePage])
  // The planning service's app in the app lists ('tile': the planning page
  // rather than the service) and its launch card ('launch_card').
  const handleOpenPlanningPage = useCallback((source = 'tile') => handleNavigatePage('planning', source), [handleNavigatePage])
  // « Vie étudiante », from a BDE's event opened in the planning, and
  // from « Voir la page » on « Accueil »'s card.
  const handleOpenStudentLife = useCallback(() => handleNavigatePage('student-life'), [handleNavigatePage])
  // « Accueil »'s « Prochains cours »: the planning page, opened on that
  // class's day (today without one).
  const [pendingPlanningDay, setPendingPlanningDay] = useState(null)
  const handleOpenPlanningDay = useCallback((day) => {
    // iOS app: a planning kept from an earlier visit is on the day it was
    // left on, so today is said too; either way the day is seen from the
    // page's top.
    setPendingPlanningDay(day ?? (isIosApp() ? toDayKey(Date.now()) : null))
    handleNavigatePage('planning', 'dashboard_card', { fromTop: true })
  }, [handleNavigatePage])
  const clearPendingPlanningDay = useCallback(() => setPendingPlanningDay(null), [])
  // The webmail's app in the app lists ('tile'): the mail page rather than
  // the webmail.
  const handleOpenMailPage = useCallback((source = 'tile') => handleNavigatePage('mail', source), [handleNavigatePage])
  // « Accueil »'s « Mails récents »: the mail page, on a mail (its history
  // entry names it, which the page reads as it opens).
  const handleOpenMail = useCallback((id) => {
    if (id) {
      writeHistoryNav({ page: 'mail', mail: id })
      showPage('mail', 'dashboard_card')
      return
    }
    handleNavigatePage('mail', 'dashboard_card')
  }, [showPage, handleNavigatePage])
  // « Écrire au sujet de cette note » (« Mes notes »), « … de ce cours »
  // (the Planning) or « Écrire à l’enseignant » (« Assiduité »): the mail
  // page, its composer open on that mail (`request`: the composer's
  // `restore`, see MailComposer; its `kind` 'course' from the Planning,
  // 'absence' from « Assiduité »), taken once by the page as it mounts.
  const [pendingMailCompose, setPendingMailCompose] = useState(null)
  const handleComposeMail = useCallback((request) => {
    setPendingMailCompose(request)
    handleNavigatePage('mail', ['course', 'timetable'].includes(request?.kind) ? 'planning' : request?.kind === 'absence' ? 'assiduity' : request?.kind === 'bde' ? 'dashboard_card' : 'grades')
  }, [handleNavigatePage])
  const clearPendingMailCompose = useCallback(() => setPendingMailCompose(null), [])
  // Moodle's app in the app lists ('tile'), and in the desktop app any link
  // to a page of Moodle's (a deadline, a link in a mail: `url`, sent by the
  // app, src-tauri/src/links.rs): « Moodle », on that page.
  const [pendingMoodleTarget, setPendingMoodleTarget] = useState(null)
  const handleOpenMoodlePage = useCallback((source = 'tile', url = null) => {
    setPendingMoodleTarget(url)
    handleNavigatePage('moodle', source)
  }, [handleNavigatePage])
  const clearPendingMoodleTarget = useCallback(() => setPendingMoodleTarget(null), [])
  // « Accueil »'s icons on a phone (HomePhoneHeader). Moodle's: its page
  // where it is one (the apps), else its link, as the tab bar's; none where
  // the university has no Moodle. The apps': « Toutes les applications »,
  // the drawer of the app list, which opens on each new request.
  const moodleNavItem = useMemo(
    () => buildNavItems(establishment, navOptions).find((item) => item.id === 'moodle') ?? null,
    [establishment, navOptions],
  )
  const handleOpenMoodleFromIcon = useMemo(() => {
    if (!moodleNavItem) return null
    return moodleNavItem.page
      ? () => handleOpenMoodlePage('home_icon')
      : () => openNavItemLink(moodleNavItem, 'home_icon')
  }, [moodleNavItem, handleOpenMoodlePage])
  const [allAppsRequest, setAllAppsRequest] = useState(0)
  const handleOpenAllApps = useCallback(() => setAllAppsRequest((request) => request + 1), [])
  useEffect(() => {
    if (!isNativeApp() || !hasMoodlePage) return undefined
    return onDesktopCommand(({ command, url }) => {
      if (command === 'moodle' && typeof url === 'string') handleOpenMoodlePage('link', url)
    })
  }, [hasMoodlePage, handleOpenMoodlePage])
  // Whether Moodle can go back and forward, for the menu bar (null off its
  // page).
  const [moodleHistory, setMoodleHistory] = useState(null)

  // Desktop app on macOS, the menu bar (src/desktopMenu.js): « Aller » lists
  // this university's pages (none signed out), the one in view ticked; « Nouveau
  // message » needs the mail page; « Rechercher » applies to the Messagerie
  // and the Planning, « Actualiser » to the Messagerie and to « Moodle »
  // (those pages handle them); « Précédent » and « Suivant » are Moodle's
  // own, there only where Moodle is a page.
  const isSignedIn = sessionState.authenticated && !sessionState.checking
  // Signed in from an invitation link (JoinTeamPage): back to it.
  useEffect(() => {
    if (!isSignedIn) return
    const link = takeJoinLink()
    if (link) window.location.assign(link)
  }, [isSignedIn])
  const desktopMenuPages = useMemo(
    () => (isSignedIn ? buildNavItems(establishment, navOptions).filter((item) => item.page).map((item) => ({ id: item.page, label: item.label })) : []),
    [isSignedIn, establishment, navOptions],
  )
  useEffect(() => {
    if (!isMacDesktopApp()) return
    syncDesktopMenu({
      pages: desktopMenuPages,
      current: isSignedIn ? shownPage : null,
      compose: isSignedIn && hasMailPage,
      find: isSignedIn && (shownPage === 'mail' || shownPage === 'planning'),
      refresh: isSignedIn && (shownPage === 'mail' || shownPage === 'moodle'),
      ...(isSignedIn && hasMoodlePage
        ? { history: { back: shownPage === 'moodle' && Boolean(moodleHistory?.back), forward: shownPage === 'moodle' && Boolean(moodleHistory?.forward) } }
        : null),
    })
  }, [desktopMenuPages, isSignedIn, shownPage, hasMailPage, hasMoodlePage, moodleHistory])
  useEffect(() => {
    if (!isMacDesktopApp()) return undefined
    return onDesktopCommand(({ command, page }) => {
      if (!isSignedIn) return
      if (command === 'go' && desktopMenuPages.some((item) => item.id === page)) handleNavigatePage(page, 'menu')
      if (command === 'new-message' && hasMailPage) {
        setPendingMailCompose({ kind: 'new' })
        handleNavigatePage('mail', 'menu')
      }
    })
  }, [isSignedIn, desktopMenuPages, hasMailPage, handleNavigatePage])
  // The composer's « Un cours… »: the Planning's weeks, where it's in the app.
  const mailPlanning = useMemo(() => (hasPlanningPage ? { selection: selectedTp, user: sessionState.user } : null), [hasPlanningPage, selectedTp, sessionState.user])

  // The current entry says which page it is (the first one included); the
  // app sets scroll positions itself. Back and forward show the entry's page
  // (a UE opened full page is handled by the grades page).
  useEffect(() => {
    activePageRef.current = activePage
  }, [activePage])
  useEffect(() => {
    try {
      window.history.scrollRestoration = 'manual'
    } catch {
      // Older browsers: their own restoration is harmless.
    }
    writeHistoryNav(readHistoryNav(), { replace: true })
    const handlePopState = (event) => {
      const { page } = readHistoryNav(event.state)
      if (page !== activePageRef.current) showPage(page, 'history')
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [showPage])

  const handleWidgetVisibilityChange = useCallback((widgetId, visible) => {
    track('setting_changed', { setting: 'widget_visibility', value: visible ? 'on' : 'off', widget: widgetId })
    setHiddenWidgets((current) => {
      const next = visible
        ? current.filter((id) => id !== widgetId)
        : [...current.filter((id) => id !== widgetId), widgetId]
      persistHiddenWidgets(next, sessionState.user)
      return next
    })
  }, [sessionState.user])

  // The BDE's card is one of them only where the server has the bureaux
  // des étudiants open (src/bdeEnabled.js): listed again when it says so.
  const bdeOpen = useBdeEnabled()
  const widgetToggles = useMemo(() => getHomeWidgets(establishment, { gradesAvailable: hasGradesPage }).filter((widget) => widget.id !== 'bde' || bdeOpen).map((widget) => ({
    id: widget.id,
    label: widget.label,
    icon: widget.icon,
    visible: !hiddenWidgets.includes(widget.id),
  })), [establishment, hasGradesPage, hiddenWidgets, bdeOpen])

  const handleShowPlanningWeekendChange = useCallback((show) => {
    persistShowPlanningWeekend(show, sessionState.user)
    setShowPlanningWeekend(show)
  }, [sessionState.user])
  // « Accueil »'s « Assiduité » card: the page, as a dashboard card.
  // `request`: { id, action } from a mark's popover (« Justifier » opens the
  // walkthrough, « Voir plus » the absence in the list), handed to the page.
  const [pendingAssiduityRequest, setPendingAssiduityRequest] = useState(null)
  const handleOpenAssiduityFromCard = useCallback((request = null) => {
    setPendingAssiduityRequest(request)
    handleNavigatePage('assiduity', 'dashboard_card')
  }, [handleNavigatePage])
  const clearPendingAssiduityRequest = useCallback(() => setPendingAssiduityRequest(null), [])
  const handleAssiduityTabChange = useCallback((show) => {
    persistAssiduityTab(show, sessionState.user)
    setShowAssiduityTab(show)
    track('setting_changed', { setting: 'assiduity_tab', value: show ? 'on' : 'off' })
  }, [sessionState.user])
  // Réglages › Navigation offers it where there's an « Assiduité » page;
  // its words say whether Moodle gives way.
  const tabBarShortcuts = useMemo(() => getMobileTabItems(establishment, navOptions), [establishment, navOptions])
  const hasAssiduityPage = tabBarShortcuts.some((item) => item.page === 'assiduity')
  const hasMoodleTab = tabBarShortcuts.some((item) => item.id === 'moodle')
  // What the phone's tab bar leaves out (Assiduité, or Moodle in its
  // place): tiles first in « Accueil »'s « Applications ».
  const tabBarLeftOut = useMemo(() => getTabBarLeftOut(tabBarShortcuts, showAssiduityTab), [tabBarShortcuts, showAssiduityTab])
  const handleOpenTabBarLeftOut = useCallback((item) => {
    if (item.page) handleNavigatePage(item.page, 'tile')
    else openNavItemLink(item, 'favorites')
  }, [handleNavigatePage])

  // iOS app: a notification pressed opens its page (the plugin's
  // `tafac:open-page`, src-tauri/plugins/notifications), where the
  // university has it; not only the tab bar's.
  const notificationPages = useMemo(() => ({
    grades: hasGradesPage,
    assiduity: hasAssiduityPage,
    mail: hasMailPage,
    moodle: hasMoodlePage,
    planning: hasPlanningPage,
  }), [hasGradesPage, hasAssiduityPage, hasMailPage, hasMoodlePage, hasPlanningPage])
  useEffect(() => {
    const handleOpenPage = (event) => {
      const page = event.detail?.id
      if (notificationPages[page]) handleNavigatePage(page, 'notification')
    }
    window.addEventListener('tafac:open-page', handleOpenPage)
    return () => window.removeEventListener('tafac:open-page', handleOpenPage)
  }, [notificationPages, handleNavigatePage])

  // iOS app: the notifications this student can have (Réglages ›
  // Notifications, and the first launch's last step), where the university
  // has their page.
  const notificationKinds = useMemo(() => (
    hasIosNotifications() && sessionState.authenticated && (hasGradesPage || universityConfig.features?.mail || hasPlanningPage)
      ? {
        grades: hasGradesPage,
        absences: hasAssiduityPage,
        mail: Boolean(universityConfig.features?.mail),
        moodle: Boolean(universityConfig.features?.moodleDeadlines),
        planning: hasPlanningPage,
        // The student's BDE's events, for one who has a BDE (shown once
        // the app says it has them: iosNotificationKinds.js).
        bde: studentLife,
        demo: isDemoAccount,
      }
      : null
  ), [sessionState.authenticated, hasGradesPage, hasAssiduityPage, hasPlanningPage, studentLife, isDemoAccount])

  // iOS app: the first launch (docs/IOS-ONBOARDING.md), before anything
  // else of the page: the story, the university, the sign-in, the group
  // (while the student has none), the notifications. The demo account has no notifications (but in
  // development's simulation, which is there to try them).
  const iosOnboarding = useIosOnboarding({
    checked: hasCheckedInitialSession,
    authenticated: sessionState.authenticated,
    needsGroup: sessionState.authenticated && !selectedTp,
    skipNotifications: isDemoAccount && !isSimulatedNotifications(),
  })

  // iOS app: the student's groups, for the notifications' timetable look
  // (src/iosNotifications.js), as the planning asks for them.
  const planningGroupsKey = sessionState.authenticated && hasPlanningPage ? JSON.stringify(planningResources(selectedTp)) : null
  useEffect(() => {
    if (planningGroupsKey) tellIosPlanningGroups(JSON.parse(planningGroupsKey))
  }, [planningGroupsKey])
  // The first launch going on: a group kept there moves its sheet on to the
  // notifications, without « Tout est prêt » (commitTpSelection).
  iosOnboardingShownRef.current = Boolean(iosOnboarding.step)

  // `persist` false: live under the pointer, stored on release.
  const handleSidebarCompactChange = useCallback((compact, { persist = true } = {}) => {
    setSidebarCompact(compact)
    if (persist) persistSidebarCompact(compact)
    // Unfolded by hand while a mail is open: it stays so until it closes.
    if (!compact) setSidebarAutoCompactDismissed(true)
  }, [])

  // A mail open in the side panel folds the sidebar for the list's room
  // (unless already folded by hand); it unfolds over the page on hover.
  const handleMailReaderOpenChange = useCallback((open) => {
    setMailReaderOpen(open)
    setSidebarAutoCompactDismissed(false)
  }, [])
  // Likewise the planning's « Salles et personnels ».
  const handlePlanningSidePanelOpenChange = useCallback((open) => {
    setPlanningSidePanelOpen(open)
    setSidebarAutoCompactDismissed(false)
  }, [])

  const handleShowAppDescriptionsChange = useCallback((show) => {
    persistShowAppDescriptions(show, sessionState.user)
    setShowAppDescriptions(show)
    track('setting_changed', { setting: 'app_descriptions', value: show ? 'on' : 'off' })
  }, [sessionState.user])

  // "Statistiques anonymes": switching it off stops tracking before anything
  // else happens, so the change itself is never reported.
  const handleAnonymousAnalyticsChange = useCallback((enabled) => {
    setAnalyticsUserEnabled(enabled)
    persistAnonymousAnalytics(enabled, sessionState.user)
    setAnonymousAnalytics(enabled)
    if (enabled) {
      track('setting_changed', { setting: 'analytics', value: 'on' })
    }
  }, [sessionState.user])

  useEffect(() => {
    setAnalyticsEstablishment(establishment)
  }, [establishment])

  useEffect(() => {
    setAnalyticsFormation(selectedTp?.programLabel ?? null)
  }, [selectedTp?.programLabel])

  const handleAccountModalYearChange = useCallback(async (yearResourceId) => {
    const nextYear = findTpOptionByResourceId(accountModalPlanningState.yearOptions, yearResourceId)

    if (!nextYear) {
      return
    }

    setAccountModalPlanningState((current) => ({
      ...current,
      loading: true,
      loadingMessage: 'Chargement des TD...',
      errorMessage: '',
      draftYear: nextYear,
      draftTd: null,
      draftTp: null,
      tdOptions: [],
      tpOptions: [],
    }))

    try {
      const nextStep = await loadTdOptionsForAccountModal(nextYear)

      setAccountModalPlanningState((current) => ({
        ...current,
        loading: false,
        loadingMessage: '',
        contextLabel: getFirstAvailableString(nextStep.contextLabel, current.contextLabel) ?? '',
        draftYear: nextYear,
        draftTd: null,
        draftTp: null,
        tdOptions: nextStep.options,
        tpOptions: [],
        errorMessage: '',
      }))
    } catch (error) {
      setAccountModalPlanningState((current) => ({
        ...current,
        loading: false,
        loadingMessage: '',
        draftYear: nextYear,
        draftTd: null,
        draftTp: null,
        tdOptions: [],
        tpOptions: [],
        errorMessage: getFrenchTpLoadErrorMessage(error),
      }))
    }
  }, [accountModalPlanningState.yearOptions])

  const handleAccountModalTdChange = useCallback(async (tdResourceId) => {
    const nextTd = findTpOptionByResourceId(accountModalPlanningState.tdOptions, tdResourceId)

    if (!nextTd) {
      return
    }

    setAccountModalPlanningState((current) => ({
      ...current,
      loading: true,
      loadingMessage: 'Chargement des TP...',
      errorMessage: '',
      draftTd: nextTd,
      draftTp: null,
      tpOptions: [],
    }))

    try {
      const nextStep = await loadTpOptionsForAccountModal(nextTd)

      setAccountModalPlanningState((current) => ({
        ...current,
        loading: false,
        loadingMessage: '',
        contextLabel: getFirstAvailableString(nextStep.contextLabel, current.contextLabel) ?? '',
        draftTd: nextTd,
        draftTp: null,
        tpOptions: nextStep.options,
        errorMessage: '',
      }))
    } catch (error) {
      setAccountModalPlanningState((current) => ({
        ...current,
        loading: false,
        loadingMessage: '',
        draftTd: nextTd,
        draftTp: null,
        tpOptions: [],
        errorMessage: getFrenchTpLoadErrorMessage(error),
      }))
    }
  }, [accountModalPlanningState.tdOptions])

  const handleAccountModalTpChange = useCallback((tpResourceId) => {
    const nextTp = findTpOptionByResourceId(accountModalPlanningState.tpOptions, tpResourceId)

    setAccountModalPlanningState((current) => ({
      ...current,
      draftTp: nextTp,
      errorMessage: '',
    }))
  }, [accountModalPlanningState.tpOptions])

  const manageAccountUrl = universityConfig.links?.manageAccount ?? null
  const handleManageAccount = useCallback(() => {
    if (!manageAccountUrl) {
      return
    }

    window.location.assign(manageAccountUrl)
  }, [manageAccountUrl])

  function handleOnboardingRetry() {
    const currentStep = getCurrentTpOnboardingStep(tpOnboardingState)

    if (currentStep === 'year') {
      setHasHydratedProfile(false)
      setTpOnboardingState(createEmptyTpOnboardingState())
      setProfileReloadNonce((current) => current + 1)
      return
    }

    if (currentStep === 'td' && tpOnboardingState.selectedYear) {
      void loadTdOptions(tpOnboardingState.selectedYear)
      return
    }

    if (currentStep === 'tp' && tpOnboardingState.selectedTd) {
      void loadTpOptions(tpOnboardingState.selectedTd)
    }
  }

  // The TP chosen on the group's screen, kept with the year and TD.
  function handleOnboardingConfirm(tpOption) {
    if (!tpOption) return
    commitTpSelection(
      tpOnboardingState.program,
      tpOnboardingState.contextLabel,
      tpOnboardingState.selectedYear,
      tpOnboardingState.selectedTd,
      tpOption,
    )
  }

  // « Passer »: the year, and the TD when one is chosen, kept without a TP.
  function handleOnboardingSkip() {
    if (!tpOnboardingState.selectedYear) return
    commitTpSelection(
      tpOnboardingState.program,
      tpOnboardingState.contextLabel,
      tpOnboardingState.selectedYear,
      tpOnboardingState.selectedTd,
      null,
    )
  }

  async function handleLogin(event) {
    event.preventDefault()
    // The identifiers as the form holds them: a password manager may have
    // filled the fields without an input event, so the state can lag.
    const fields = event?.currentTarget?.elements
    const fieldValue = (name, fallback) => {
      const value = fields?.namedItem?.(name)?.value
      return typeof value === 'string' ? value : fallback
    }
    const submitted = {
      ...credentials,
      username: fieldValue('username', credentials.username),
      password: fieldValue('password', credentials.password),
    }
    if (submitted.username !== credentials.username || submitted.password !== credentials.password) {
      setCredentials((current) => ({ ...current, username: submitted.username, password: submitted.password }))
    }

    setSessionState((current) => ({
      ...current,
      checking: true,
      error: '',
      notice: '',
    }))
    startDebugState('Connexion')

    try {
      // A code only goes with the code step: one filled in before it (a
      // password manager's) would be checked in place of the password.
      const result = await loginToEnt(sessionState.requireOTP ? submitted : { ...submitted, otp: '' })
      const isDemo = result?.sessionMode === DEMO_SESSION_MODE
      // The code went through: the code step's last sound.
      if (sessionState.requireOTP) playOtpSound('success')
      track('login_result', { result: 'success', demo: isDemo })
      flushAnalytics()
      // Offer the accepted login to the browser's password manager (Chrome's
      // Credential Management API; others rely on the form submission).
      if (!isDemo) {
        storeBrowserPasswordCredential(submitted)
        // Desktop app: to the passwords saved for tafac.fr instead.
        offerToSavePassword(submitted)
      }
      setCredentials((current) => ({
        ...current,
        password: '',
      }))
      commitDebugState('Connexion', result)
      if (reloadForOtherUniversity(result)) return
      await refreshSession()
    } catch (error) {
      // Two-factor: the password is right, the code is still to come. Not a
      // failure: the form moves on to its second step.
      if (error?.code === 'mfa_required') {
        // `sent`: the student's only way to a code, sent without asking.
        setLoginMfa({ methods: error.mfa?.methods ?? null, sent: error.mfa?.sent ?? null, sending: null })
        setCredentials((current) => ({ ...current, otp: '' }))
        setSessionState((current) => ({
          ...current,
          checking: false,
          error: '',
          requireOTP: true,
        }))
        commitDebugState('Connexion', null, 'Code à usage unique demandé')
        return
      }

      const message = getFrenchAuthErrorMessage(error, 'login')
      // On the code step, only an answer about the identifiers (a 401 that
      // isn't the code's) sends back to them: a refused code, the rate limit
      // or a network error leave the student there, to type a code again.
      const codeRefused = error?.code === 'mfa_invalid'
      const leavesCodeStep = error?.status === 401 && !codeRefused
      clearLegacySensitiveClientCaches()
      setCredentials((current) => ({ ...current, otp: '' }))
      setSessionState((current) => ({
        checking: false,
        authenticated: false,
        user: null,
        givenName: null,
        account: null,
        degraded: false,
        degradedReason: null,
        sessionSource: null,
        canUseServerLaunch: false,
        error: message,
        requireOTP: codeRefused || (Boolean(current.requireOTP) && !leavesCodeStep),
      }))
      track('login_result', { result: 'failure', demo: false })
      flushAnalytics()
      commitDebugState('Connexion', null, message)
    }
  }

  // Two-factor: has the university send a code by SMS or by mail. The
  // server signs in again up to the code step to ask for it, so the answer
  // is 'mfa_required' once more, with the transport in `mfa.sent`.
  async function handleSendLoginCode(transport) {
    setLoginMfa((current) => ({ ...current, sending: transport }))
    setSessionState((current) => ({ ...current, error: '' }))

    try {
      await loginToEnt({ username: credentials.username, password: credentials.password, sendCode: transport })
      // No code asked this time: signed in.
      setCredentials((current) => ({ ...current, password: '' }))
      await refreshSession()
    } catch (error) {
      const sent = error?.code === 'mfa_required' && error.mfa?.sent === transport
      setLoginMfa((current) => ({
        methods: error?.mfa?.methods ?? current.methods,
        sent: sent ? transport : current.sent,
        sending: null,
      }))
      if (sent) return

      setSessionState((current) => ({
        ...current,
        error: error?.code === 'mfa_required' ? 'Envoi du code impossible' : getFrenchAuthErrorMessage(error, 'login'),
        // An answer about the identifiers sends back to them.
        requireOTP: !(error?.status === 401 && (!error?.code || error.code === 'login_refused')),
      }))
    }
  }

  // The debug preview of the code step: `next` now, then `thenState` a
  // moment later, as a request would (a code sent, a code refused). `sent`
  // (a code is on its way) follows the states: set by 'sent', kept through
  // a check and a refusal, dropped at rest.
  function previewLoginCode(next, thenState = null) {
    const withSent = (preview, previous) => ({
      ...preview,
      sent: preview.method !== 'app' && (
        preview.state === 'sent'
        || (['checking', 'refused'].includes(preview.state) && previous?.method === preview.method && Boolean(previous?.sent))
      ),
    })

    window.clearTimeout(loginCodePreviewTimer.current)
    setLoginCodePreview((current) => (next ? withSent(next, current) : null))
    if (!next || !thenState) return

    loginCodePreviewTimer.current = window.setTimeout(() => {
      setLoginCodePreview((current) => (current ? withSent({ ...current, state: thenState }, current) : current))
      if (thenState === 'refused') {
        setCredentials((current) => ({ ...current, otp: '' }))
      }
    }, 1100)
  }

  // From the code step back to the identifiers (another account, a typo).
  function handleCancelOtp() {
    setLoginMfa({ methods: null, sent: null, sending: null })
    setCredentials((current) => ({ ...current, otp: '' }))
    setSessionState((current) => ({
      ...current,
      error: '',
      requireOTP: false,
    }))
  }

  async function handleDemoLogin() {
    setCredentials({
      username: DEMO_CREDENTIALS.username,
      password: DEMO_CREDENTIALS.password,
      otp: '',
    })

    setSessionState((current) => ({
      ...current,
      checking: true,
      error: '',
    }))
    startDebugState('Connexion demo')

    try {
      const result = await loginToEnt(DEMO_CREDENTIALS)
      track('login_result', { result: 'success', demo: true })
      flushAnalytics()
      setCredentials((current) => ({
        ...current,
        password: '',
      }))
      commitDebugState('Connexion demo', result)
      if (reloadForOtherUniversity(result)) return
      await refreshSession()
    } catch (error) {
      const message = getFrenchAuthErrorMessage(error, 'login')
      clearLegacySensitiveClientCaches()
      setSessionState({
        checking: false,
        authenticated: false,
        user: null,
        givenName: null,
        account: null,
        degraded: false,
        degradedReason: null,
        sessionSource: null,
        canUseServerLaunch: false,
        error: message,
      })
      track('login_result', { result: 'failure', demo: true })
      flushAnalytics()
      commitDebugState('Connexion demo', null, message)
    }
  }

  async function handleLogout() {
    setSessionState((current) => ({
      ...current,
      checking: true,
      error: '',
    }))
    startDebugState('Deconnexion')

    // A mail sent within its « Annuler » time goes now, while the session
    // still can send it (src/mailSendQueue.js). One that fails stops the
    // logout: the mail page shows the composer again with why, rather than
    // the mail being dropped with the session.
    const unsent = await flushMailSends()
    if (unsent) {
      setSessionState((current) => ({ ...current, checking: false }))
      commitDebugState('Deconnexion', null, 'Un mail n’a pas pu partir')
      handleNavigatePage('mail')
      return
    }

    try {
      const result = await logoutFromEnt()
      // Signed out on purpose: nothing of theirs waits for a next sign-in.
      dropKeptMail()
      clearSignedOutClientCaches({ ownSignOut: true })
      // No reload follows: the mails read, the signatures, any send and the
      // history's mail entries must not carry over to whoever signs in
      // next in this tab.
      forgetStudentMemory()
      bindHistorySession(null)
      setActivePage('home')
      writeHistoryNav({ page: 'home' }, { replace: true })
      setSessionState({
        checking: false,
        authenticated: false,
        user: null,
        givenName: null,
        account: null,
        degraded: false,
        degradedReason: null,
        sessionSource: null,
        canUseServerLaunch: false,
        error: '',
      })
      commitDebugState('Deconnexion', result)
    } catch (error) {
      const message = getErrorMessage(error)
      setSessionState((current) => ({
        ...current,
        checking: false,
        error: message,
      }))
      commitDebugState('Deconnexion', null, message)
    }
  }

  function handleHeaderAction() {
    if (sessionState.checking) {
      return
    }

    if (sessionState.authenticated) {
      void handleLogout()
      return
    }

    setDebugOpen(true)
  }

  const handleDebugRestartOnboarding = useCallback(({ forceTpChoice = false } = {}) => {
    if (!sessionState.authenticated || !sessionState.user) {
      return
    }

    debugForceTpChoiceRef.current = forceTpChoice

    clearStoredTpSelection()
    clearAdeTimetableCache()
    setSelectedTp(null)
    setHasHydratedProfile(false)
    setCompletionScreenState({
      visible: false,
      leaving: false,
      userName: '',
    })
    setTpOnboardingState(createEmptyTpOnboardingState())
    setProfileReloadNonce((current) => current + 1)
    setDebugOpen(false)
  }, [sessionState.authenticated, sessionState.user])

  // The iOS app: the home screen's widget has the classes kept here as soon
  // as the student is signed in, whether or not the planning is asked.
  useEffect(() => {
    if (isIosApp() && sessionState.authenticated && sessionState.user) giveWidgetCachedClasses(sessionState.user)
  }, [sessionState.authenticated, sessionState.user])

  // The signed-in student owns the mail page's history entries, read cache,
  // signatures and sends (see appHistory.js, mailReadCache.js,
  // mailSignatureStore.js, mailSendQueue.js). Done while rendering, not in
  // an effect: the mail page reads its entry and the cache in its own first
  // render, which comes before any effect of this one. Idempotent.
  if (sessionState.authenticated && sessionState.user && bindHistorySession(sessionState.user)) {
    forgetStudentMemory()
    keepMailFor(sessionState.user)
  }

  // The iOS app's first launch: its screens come with a chunk of their own,
  // waited for as the first session check is.
  const shouldHoldInitialRender = (!hasCheckedInitialSession && sessionState.checking) || iosOnboarding.holding
  // The iOS app: its first view is there, the splash fades out over it
  // (src/iosEnter.js).
  useEffect(() => {
    if (!shouldHoldInitialRender) showIosPage()
  }, [shouldHoldInitialRender])
  const isProfileSwitching = sessionState.authenticated && profileUser !== sessionState.user
  const shouldShowTpSetup = sessionState.authenticated && !selectedTp
  const shouldShowCompletionScreen = sessionState.authenticated && completionScreenState.visible && Boolean(selectedTp)
  const accountDisplayInfo = getAccountDisplayInfo(
    sessionState.account,
    sessionState.user,
    sessionState.givenName,
  )
  const simpleLoadingDots = <PageLoading />
  // The composer's « De : » (MailPage): the account's name and address,
  // and its automatic signature's lines: the name, the group picked for the
  // planning (its year and TP, or TD, when there's one), the establishment
  // (the student's composante, when it has its own entry) and the
  // university, and their logos (each with its dark version).
  const mailSenderName = [accountDisplayInfo.firstName, accountDisplayInfo.lastName].filter(Boolean).join(' ')
  const ownEstablishment = universityConfig.establishments?.byId?.[establishment] ?? null
  const mailSender = {
    name: mailSenderName,
    email: accountDisplayInfo.email,
    signature: {
      name: mailSenderName,
      // The CAS login, where the university shows it (mail.signature.showLogin):
      // the server writes its own copy from the session, never this one.
      login: universityConfig.mail?.signature?.showLogin === true
        ? signatureLogin(sessionState.user === DEMO_CREDENTIALS.username ? DEMO_SIGNATURE_LOGIN : sessionState.user)
        : null,
      group: HAS_PERSONAL_PLANNING ? null : [selectedTp?.yearLabel, selectedTp?.tpLabel ?? selectedTp?.tdLabel].filter(Boolean).join(' · ') || selectedTp?.label || null,
      establishment: ownEstablishment?.label ?? null,
      // Its id, all the server takes of it (the sent mail's signature is
      // built there, server/mailSend.js).
      establishmentId: ownEstablishment ? establishment : null,
      university: universityConfig.university?.name ?? null,
      logos: [
        ownEstablishment?.logo ? { src: ownEstablishment.logo, srcDark: ownEstablishment.logoDark ?? null, alt: ownEstablishment.logoAlt ?? ownEstablishment.label ?? '' } : null,
        universityConfig.branding?.logo ? { src: universityConfig.branding.logo, srcDark: universityConfig.branding.logoDark ?? null, alt: universityConfig.university?.name ?? '' } : null,
      ].filter(Boolean),
    },
  }

  // The login page, on its real state or on the debug preview's.
  const loginCode = loginCodePreview
    ? {
        checking: loginCodePreview.state === 'checking',
        errorMessage: loginCodePreview.state === 'refused' ? 'Code incorrect ou expiré' : '',
        requireOTP: true,
        // The method's own, and with the application the two others, to
        // go from one to the next by the page's links.
        otpMethods: {
          app: loginCodePreview.method === 'app',
          sms: loginCodePreview.method === 'mail' ? null : '06******12',
          mail: loginCodePreview.method === 'sms' ? null : 'pr***@exemple.fr',
        },
        otpSent: loginCodePreview.sent ? loginCodePreview.method : null,
        otpSending: loginCodePreview.method !== 'app' && loginCodePreview.state === 'sending' ? loginCodePreview.method : null,
        onSendOtp: (transport) => previewLoginCode({ method: transport, state: 'sending' }, 'sent'),
        onCancelOtp: () => previewLoginCode(null),
        onSubmit: (event) => {
          event.preventDefault()
          previewLoginCode({ ...loginCodePreview, state: 'checking' }, 'refused')
        },
      }
    : {
        checking: sessionState.checking,
        errorMessage: sessionState.error,
        noticeMessage: sessionState.notice ?? '',
        requireOTP: Boolean(sessionState.requireOTP),
        otpMethods: loginMfa.methods,
        otpSent: loginMfa.sent,
        otpSending: loginMfa.sending,
        onSendOtp: (transport) => void handleSendLoginCode(transport),
        onCancelOtp: handleCancelOtp,
        onSubmit: handleLogin,
      }
  // What the sign-in takes: the login page's, and the iOS app's first
  // launch's (its sign-in step is the same form).
  const login = {
    credentials,
    ...loginCode,
    onCredentialsChange: (field, value) => setCredentials((current) => ({ ...current, [field]: value })),
    onDemoLogin: () => void handleDemoLogin(),
  }
  const loginPage = <LoginPage {...login} />
  // The group's choice: the web page's first screen (GroupSetupPage), and
  // the iOS app's first launch's group step (`loading` there: the profile
  // still loading, nothing to choose yet).
  const groupSetup = {
    contextLabel: tpOnboardingState.contextLabel,
    yearOptions: tpOnboardingState.yearOptions,
    tdOptions: tpOnboardingState.tdOptions,
    tpOptions: tpOnboardingState.tpOptions,
    selectedYear: tpOnboardingState.selectedYear,
    selectedTd: tpOnboardingState.selectedTd,
    detectedTp: tpOnboardingState.detectedSelections?.tp ?? null,
    loadingStep: tpOnboardingState.loadingStep ?? (isHydratingProfile ? 'year' : null),
    errorMessage: tpOnboardingState.errorMessage,
    onYearChange: (option) => void loadTdOptions(option),
    onTdChange: (option) => void loadTpOptions(option),
    onConfirm: handleOnboardingConfirm,
    onSkip: handleOnboardingSkip,
    onRetry: handleOnboardingRetry,
  }
  const IosOnboarding = iosOnboarding.Screens

  return (
    // viewport-fit=cover (index.html): the page runs under the notch and the
    // rounded corners, its background filling the screen instead of iOS's
    // black letterboxing. The content keeps clear of the edges by the
    // insets (0 in portrait and without a notch), padding inside the clip
    // so the bands' tint and photo still reach the edges. Bars fixed to
    // the screen carry their own insets.
    <main className="relative min-h-screen flex flex-col bg-bg overflow-x-clip pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      {loginCodePreview ? (
        loginPage
      ) : showPrivacyPolicy ? (
        <Suspense fallback={<div className="flex-1 min-h-0 bg-bg" aria-hidden="true" />}>
          <PrivacyPolicyPage onLogin={() => navigate(LOGIN_PATH)} />
        </Suspense>
      ) : shouldHoldInitialRender ? (
        <div className="flex-1 min-h-0 bg-bg" aria-hidden="true" />
      ) : iosOnboarding.step && IosOnboarding ? (
        // The iOS app's first launch, in the page's place while it lasts:
        // the group to pick is one of its steps there.
        <IosOnboarding
          step={iosOnboarding.step}
          login={login}
          group={{ ...groupSetup, loading: isProfileSwitching || (isHydratingProfile && tpOnboardingState.yearOptions.length === 0) }}
          notifications={notificationKinds}
          preview={iosOnboarding.preview}
          onLeaveStory={iosOnboarding.leaveStory}
          onFinish={iosOnboarding.finish}
        />
      ) : isProfileSwitching ? (
        <div className="flex-1 min-h-0 bg-bg flex items-center justify-center p-8">
          {simpleLoadingDots}
        </div>
      ) : shouldShowTpSetup && isHydratingProfile && tpOnboardingState.yearOptions.length === 0 ? (
        <div className="flex-1 min-h-0 bg-bg flex items-center justify-center p-8">
          {simpleLoadingDots}
        </div>
      ) : shouldShowTpSetup ? (
        <GroupSetupPage {...groupSetup} />
      ) : shouldShowCompletionScreen ? (
        <OnboardingCompletionPage userName={completionScreenState.userName} isLeaving={completionScreenState.leaving} />
      ) : sessionState.authenticated ? (
        <div key={`dashboard-${dashboardRevealNonce}`} className={`${dashboardRevealNonce > 0 ? 'dashboard-reveal-shell ' : ''}dashboard-no-wallpaper flex flex-col min-h-screen 4xl:h-screen 4xl:min-h-0 4xl:overflow-hidden`}
          style={homeBandTint ? {
            '--page-top-band': `color-mix(in srgb, ${homeBandTint} 14%, var(--color-bg))`,
            '--page-top-line': `color-mix(in srgb, ${homeBandTint} 26%, var(--color-bg))`,
          } : undefined}
        >
          <Sidebar
            authenticated={sessionState.authenticated}
            checking={sessionState.checking}
            userName={[
              sessionState.account?.given_name,
              sessionState.account?.family_name,
            ].filter(Boolean).join(' ') || sessionState.account?.name || sessionState.givenName || sessionState.user}
            userSubtitle={HAS_PERSONAL_PLANNING ? null : selectedTp?.label ?? selectedTp?.tpLabel ?? selectedTp?.tdLabel ?? selectedTp?.yearLabel ?? null}
            profilePhotoSrc={profilePhotoSrc}
            onAccountClick={handleOpenAccountModal}
            favoritesSlotRef={setFavoritesSlotEl}
            hasPendingUpdate={hasPendingUpdate}
            onUpdateClick={handleApplyUpdate}
            showChangelogPill={showChangelogPill}
            establishment={establishment}
            showUniversityLogo={showUniversityLogo}
            logoSource={logoSource}
            gradesSupported={gradesSupported}
            demoAccount={isDemoAccount}
            studentLife={studentLife}
            activePage={shownPage}
            onNavigatePage={handleNavigatePage}
            nextClassSelection={hasPlanningPage ? selectedTp : null}
            sessionUser={sessionState.user}
            onOpenPlanningDay={hasPlanningPage ? handleOpenPlanningDay : null}
            onOpenLatestGrade={universityConfig.features?.sidebarLatestGrade === true && sessionState.authenticated && hasGradesPage ? handleOpenSidebarGrade : null}
            compact={sidebarCompact || isSidebarAutoCompact}
            canPeek={isSidebarAutoCompact}
            onCompactChange={handleSidebarCompactChange}
          />
          <div ref={dashboardColumnElementRef} className={`app-column relative isolate flex flex-col flex-1 min-w-0 4xl:h-screen 4xl:overflow-y-auto 4xl:pl-[calc(var(--sidebar-width,280px)+12px)] ${hasMobileTabBar ? (isMailPage && mailReaderOpen ? 'max-4xl:pb-[calc(env(safe-area-inset-bottom)+148px)]' : 'max-4xl:pb-[calc(env(safe-area-inset-bottom)+84px)]') : ''}`}>
            {/* On a phone, "Mes notes" and the planning start with their own
                header: no top bar. The « Accueil » page keeps it (the logo, the account's buttons). On a phone, over
                the « Accueil » page's band, which runs up behind it (its
                wallpaper too): see-through and above it, its height for the
                band to know (--top-bar-height). */}
            <div ref={topBarRef} className="max-md:hidden 4xl:hidden">
              <AppHeader
                onNavigatePage={sessionState.authenticated ? handleNavigatePage : undefined}
                authenticated={sessionState.authenticated}
                checking={sessionState.checking}
                establishment={establishment}
                showUniversityLogo={showUniversityLogo}
                logoSource={logoSource}
                onPrimaryAction={handleHeaderAction}
                onAccountAction={handleOpenAccountModal}
              />
            </div>
            {/* « Nouvelle version » without the sidebar: under the top bar
                on a tablet; on a phone a pill floating over the tab bar, as
                « Accueil »'s band runs up behind the top bar and would cover
                it there (and the other pages have no top bar). */}
            {hasPendingUpdate ? (
              <div className="update-notice-dock 4xl:hidden px-6 pt-3 max-md:pointer-events-none max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(env(safe-area-inset-bottom)+96px)] max-md:z-30 max-md:flex max-md:justify-center max-md:px-4 max-md:pt-0">
                <UpdateNotice onUpdateClick={handleApplyUpdate} className="update-notice-float max-md:pointer-events-auto max-md:w-auto max-md:max-w-[360px] md:max-w-[360px]" />
              </div>
            ) : null}
            {showChangelogPill ? (
              // Right under the header buttons, eating into the space above
              // the cards rather than pushing them down a full row: over
              // them (relative z-10), not cut by the page's block coming up
              // under it. Not on a phone: « Accueil »'s band runs up behind
              // the top bar, the other pages start with their own header.
              <ChangelogPill className={`max-md:hidden relative z-10 4xl:hidden flex justify-end px-6 pt-2 -mb-2 max-md:px-3 max-md:pt-1.5`} />
            ) : null}
            {/* The app list alone (the dashboard, WidgetContainer, isn't
                shown any more), never shown itself, kept mounted: the
                favourites it portals into the sidebar, « Accueil »'s
                « Applications » row and « Toutes les applications » drawer,
                or its whole list under « Accueil »'s cards (`homeListsApps`). */}
            <div hidden>
              <AvailableApplications
                establishment={establishment}
                canUseServerLaunch={sessionState.canUseServerLaunch}
                favoritesPortalTarget={isSidebarViewport ? favoritesSlotEl : null}
                homeAppsPortalTarget={isHomePage || keptPages.home ? homeAppsSlotEl : null}
                homeAppsShown={isHomePage}
                homeListsAll={homeListsApps}
                homeDrawerRequest={allAppsRequest}
                showDescriptions={showAppDescriptions}
                onOpenGradesPage={hasGradesPage ? handleOpenGradesPage : null}
                onOpenPlanningPage={hasPlanningPage ? handleOpenPlanningPage : null}
                onOpenMailPage={hasMailPage ? handleOpenMailPage : null}
                onOpenMoodlePage={hasMoodlePage ? handleOpenMoodlePage : null}
                tabBarLeftOut={tabBarLeftOut}
                onOpenTabBarLeftOut={handleOpenTabBarLeftOut}
              />
            </div>
            {/* Each page in its place (KeptPage): there while it's shown and,
                in the iOS app, kept behind the others once it was. */}
            {isHomePage || keptPages.home ? (
              <KeptPage key={keptPages.home?.key} kept={keptPages.home} shown={isHomePage}>
                <HomeDraftPage
                  showUniversityLogo={showUniversityLogo}
                  logoSource={logoSource}
                  profilePhotoSrc={profilePhotoSrc}
                  onOpenAccount={handleOpenAccountModal}
                  onOpenAllApps={handleOpenAllApps}
                  onOpenMoodle={handleOpenMoodleFromIcon}
                  userName={sessionState.givenName ?? sessionState.user}
                  sessionUser={sessionState.user}
                  establishment={establishment}
                  selection={selectedTp}
                  hiddenWidgets={hiddenWidgets}
                  onComposeMail={hasMailPage ? handleComposeMail : null}
                  onHideWidget={(widgetId) => handleWidgetVisibilityChange(widgetId, false)}
                  debugNextClass={debugNextClass}
                  wallpaper={showWallpaper ? heroImage : null}
                  onOpenPlanningDay={hasPlanningPage ? handleOpenPlanningDay : null}
                  showAverage={hasGradesPage}
                  onOpenGrade={hasGradesPage ? handleOpenLatestGrade : null}
                  onOpenGrades={hasGradesPage ? handleOpenGradesFromCard : null}
                  onOpenMail={hasMailPage ? handleOpenMail : null}
                  onOpenCardsSettings={handleOpenCardsSettings}
                  onOpenGradesPage={hasGradesPage ? handleOpenGradesPage : null}
                  showAssiduity={hasAssiduityPage}
                  onOpenAssiduity={hasAssiduityPage ? handleOpenAssiduityFromCard : null}
                  assiduityJustifies={hasMailPage}
                  onOpenStudentLife={studentLife ? handleOpenStudentLife : null}
                  onOpenPlanningPage={hasPlanningPage ? handleOpenPlanningPage : null}
                  onOpenMailPage={hasMailPage ? handleOpenMailPage : null}
                  appsSlotRef={setHomeAppsSlotEl}
                  appsBelow={homeListsApps}
                />
              </KeptPage>
            ) : null}
            {isGradesPage || keptPages.grades ? (
              <KeptPage key={keptPages.grades?.key} kept={keptPages.grades} shown={isGradesPage}>
                <GradesPage user={sessionState.user} arrivalSource={gradesArrivalSource} initialGradeRequest={pendingGradeRequest} onInitialGradeRequestHandled={clearPendingGradeRequest} onComposeMail={hasMailPage ? handleComposeMail : null} />
              </KeptPage>
            ) : null}
            {isPlanningPage || keptPages.planning ? (
              <KeptPage key={keptPages.planning?.key} kept={keptPages.planning} shown={isPlanningPage}>
                <PlanningPage selection={selectedTp} user={sessionState.user} showWeekend={showPlanningWeekend} onOpenAccount={handleOpenAccountModal} initialDay={pendingPlanningDay} onInitialDayHandled={clearPendingPlanningDay} arrivalSource={planningArrivalSource} onComposeMail={hasMailPage ? handleComposeMail : null} onSidePanelOpenChange={handlePlanningSidePanelOpenChange} onOpenPlanningSettings={handleOpenPlanningSettings} bde={studentBde?.association ?? null} bdeEvents={studentBde?.events ?? null} onOpenBde={studentLife ? handleOpenStudentLife : null} />
              </KeptPage>
            ) : null}
            {isStudentLifePage || keptPages['student-life'] ? (
              <KeptPage key={keptPages['student-life']?.key} kept={keptPages['student-life']} shown={isStudentLifePage}>
                <StudentLifePage
                  association={studentBde?.association ?? null}
                  posts={studentBde?.posts ?? []}
                  showAdministration={canAdminister}
                  events={studentBde?.events ?? null}
                  establishment={establishment}
                  showUniversityLogo={showUniversityLogo}
                  logoSource={logoSource}
                  userName={sessionState.givenName ?? sessionState.user}
                  profilePhotoSrc={profilePhotoSrc}
                  onOpenAccount={handleOpenAccountModal}
                />
              </KeptPage>
            ) : null}
            {isAssiduityPage || keptPages.assiduity ? (
              <KeptPage key={keptPages.assiduity?.key} kept={keptPages.assiduity} shown={isAssiduityPage}>
                <AssiduityPage arrivalSource={assiduityArrivalSource} initialRequest={pendingAssiduityRequest} onInitialRequestHandled={clearPendingAssiduityRequest} onComposeMail={hasMailPage ? handleComposeMail : null} absenceReasons={universityConfig.establishments?.byId?.[establishment]?.absenceReasons} findsClassTeacher={hasPlanningPage} />
              </KeptPage>
            ) : null}
            {/* Not kept: its native view keeps Moodle's own state. */}
            {isMoodlePage ? (
              <MoodlePage
                target={pendingMoodleTarget}
                onTargetHandled={clearPendingMoodleTarget}
                onHistoryChange={setMoodleHistory}
              />
            ) : null}
            {isMailPage || keptPages.mail ? (
              <KeptPage key={keptPages.mail?.key} kept={keptPages.mail} shown={isMailPage}>
                <MailPage onReaderOpenChange={handleMailReaderOpenChange} sender={mailSender} composeRequest={pendingMailCompose} onComposeRequestHandled={clearPendingMailCompose} arrivalSource={mailArrivalSource} canAttachGrades={hasGradesPage} planning={mailPlanning} />
              </KeptPage>
            ) : null}
            {/* The build line and « À propos »: on « Accueil » only (its
                photo's credit is in its band). */}
            {isHomePage ? (
              <div className="4xl:mt-auto">
                <AppFooter />
              </div>
            ) : null}
            {/* Fades each page switch in (see .page-switch-veil). Keyed by page
                so it replays on every switch. */}
            {hasSwitchedPage ? (
              <div key={activePage} aria-hidden="true" className="page-switch-veil pointer-events-none absolute inset-0 z-20" />
            ) : null}
          </div>
          {/* iOS app: over the status bar once the page has scrolled under
              it (overrides.css, « iOS app · status bar »). */}
          {isIosApp() ? <div className="ios-status-veil" aria-hidden="true" /> : null}
          <MobileTabBar
            establishment={establishment}
            gradesSupported={gradesSupported}
            demoAccount={isDemoAccount}
            activePage={shownPage}
            showAssiduity={showAssiduityTab}
            onNavigatePage={handleNavigatePage}
          />
        </div>
      ) : !showLoginPage ? (
        <LandingPage onLogin={() => navigate(LOGIN_PATH)} />
      ) : (
        loginPage
      )}
      <AccountModal
        open={isAccountModalOpen}
        initialSectionId={accountModalSection}
        onClose={handleCloseAccountModal}
        onManageAccount={sessionState.user === DEMO_CREDENTIALS.username || !manageAccountUrl ? null : handleManageAccount}
        manageAccountName={universityConfig.links?.manageAccountName ?? null}
        onReplayOnboarding={iosOnboarding.canReplay ? () => {
          handleCloseAccountModal()
          iosOnboarding.replay()
        } : null}
        onLogout={handleHeaderAction}
        onYearChange={handleAccountModalYearChange}
        onTdChange={handleAccountModalTdChange}
        onTpChange={handleAccountModalTpChange}
        displayInfo={accountDisplayInfo}
        profilePhotoSrc={profilePhotoSrc}
        planningState={accountModalPlanningState}
        planningFieldLabels={universityConfig.planning?.selectionLabels}
        widgetToggles={widgetToggles}
        homeListsApps={homeListsApps}
        onWidgetVisibilityChange={handleWidgetVisibilityChange}
        backgroundPreviewSrc={heroImage.src}
        backgroundPreviewPosition={heroImage.position}
        showWallpaper={showWallpaper}
        onShowWallpaperChange={handleShowWallpaperChange}
        wallpaperFolders={wallpaperFolders}
        wallpaperChoice={activeWallpaper}
        onWallpaperChoiceChange={handleWallpaperChoiceChange}
        customBackgroundSrc={customBackground}
        showUniversityLogo={showUniversityLogo}
        // The iPhone app has no sidebar: the logo shows nowhere, so no setting
        onShowUniversityLogoChange={isIosApp() ? null : handleShowUniversityLogoChange}
        establishmentLogoLabel={universityConfig.establishments?.byId?.[establishment]?.logo ? universityConfig.establishments.byId[establishment].label : null}
        logoSource={logoSource}
        onLogoSourceChange={handleLogoSourceChange}
        theme={theme}
        onThemeChange={handleThemeChange}
        palette={palette}
        onPaletteChange={handlePaletteChange}
        onCustomBackgroundChange={handleCustomBackgroundChange}
        onCustomBackgroundReset={handleCustomBackgroundReset}
        hasCustomProfilePhoto={hasCustomProfilePhoto}
        onCustomProfilePhotoChange={handleCustomProfilePhotoChange}
        onCustomProfilePhotoReset={handleCustomProfilePhotoReset}
        showAppDescriptions={showAppDescriptions}
        onShowAppDescriptionsChange={handleShowAppDescriptionsChange}
        sidebarCompact={sidebarCompact}
        onSidebarCompactChange={handleSidebarCompactChange}
        showPlanningWeekend={showPlanningWeekend}
        onShowPlanningWeekendChange={handleShowPlanningWeekendChange}
        assiduityTab={showAssiduityTab}
        onAssiduityTabChange={hasAssiduityPage ? handleAssiduityTabChange : null}
        assiduityTabReplacesMoodle={hasMoodleTab}
        planningSelection={selectedTp}
        onPlanningExtraResourcesChange={HAS_PERSONAL_PLANNING ? null : handleExtraResourcesChange}
        anonymousAnalytics={anonymousAnalytics}
        onAnonymousAnalyticsChange={isAnalyticsAvailable ? handleAnonymousAnalyticsChange : null}
        mailSignature={hasMailPage && sessionState.authenticated ? { auto: mailSenderName ? mailSender.signature : null } : null}
        notifications={notificationKinds}
        mcp={mcpHas}
        hasGrades={hasGradesPage && sessionState.authenticated}
      />
      <WelcomeFromLent
        visible={welcomeFromLentOpen}
        importedKeys={settingsTransfer.importedKeys}
        signedIn={sessionState.authenticated}
        onInstall={showInstallPrompt}
        onDismiss={() => setWelcomeFromLentOpen(false)}
      />
      <PwaInstallPrompt
        forceShow={forceInstallPrompt || forceIosPrompt}
        forceIos={forceIosPrompt}
        autoOpen={sessionState.authenticated && !settingsTransfer.arrived}
        onVisibleChange={setIsInstallPromptVisible}
      />
      <ChangelogSheet />
      {/* The iPhone's home-screen web app: the App Store's app first. */}
      <IphoneAppTakeover />
      {/* The iOS app: the website's settings, brought by its link; asked
          once the first launch's story is over. */}
      <IosSettingsImport held={isSettingsLinkHeld({ checked: hasCheckedInitialSession, step: iosOnboarding.step })} />
      <PwaUpdateManager
        forceOpen={forceUpdatePrompt}
        onForceOpenChange={setForceUpdatePrompt}
        onUpdateAvailable={() => setHasPendingUpdate(true)}
        onApplyHandlerChange={(fn) => { applyUpdateRef.current = fn }}
      />

      {DebugMenu ? (
        <Suspense fallback={null}>
          <DebugMenu
            open={debugOpen}
            onToggle={toggleDebugMenu}
            onClose={closeDebugMenu}
            sessionState={sessionState}
            onRefreshSession={() => void refreshSession({ exposeOutput: true })}
            credentials={credentials}
            onCredentialsChange={(field, value) => setCredentials((current) => ({ ...current, [field]: value }))}
            onLogin={handleLogin}
            onLogout={() => void handleLogout()}
            onRestartOnboarding={handleDebugRestartOnboarding}
            debugState={debugState}
            onDebugStart={startDebugState}
            onDebugCommit={commitDebugState}
            theme={theme}
            onThemeChange={setTheme}
            establishment={establishment}
            heroImage={heroImage}
            wallpaperFolder={activeWallpaper.folder}
            hasCustomBackground={activeWallpaper.folder === 'custom' || Boolean(activeWallpaper.image)}
            onHeroShift={(step) => setHeroOffset((current) => current + step)}
            debugNextClass={debugNextClass}
            onDebugNextClassChange={setDebugNextClass}
            hasPendingUpdate={hasPendingUpdate}
            onPendingUpdateChange={setHasPendingUpdate}
            onShowInstallPrompt={showInstallPrompt}
            onShowIosPrompt={() => { setForceIosPrompt(true); setTimeout(() => setForceIosPrompt(false), 100) }}
            onShowUpdatePrompt={() => setForceUpdatePrompt(true)}
            onShowWelcomeFromLent={() => setWelcomeFromLentOpen(true)}
            loginCodePreview={loginCodePreview}
            onLoginCodePreviewChange={(next) => {
              setCredentials((current) => ({ ...current, otp: '' }))
              previewLoginCode(next)
            }}
            selectedTp={selectedTp}
          />
        </Suspense>
      ) : null}
    </main>
  )
}

export default App
