import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import { askIosNotifications, offersIosSettings } from '../iosNotifications'
import { iosPasswordNote } from '../iosSignInNote'
import { shownNotificationKinds } from '../iosNotificationKinds'
import { allNotificationsOn, describeOnboardingNotifications } from '../iosOnboarding'
import { r } from '../register.js'
import { ROW_CLASSES } from '../settingsStyles'
import { PICKER_PATH, getListedUniversities, isMultiUniversity } from '../universityRuntime'
import { useGroupPicker } from '../useGroupPicker'
import GroupFields from './GroupFields'
import LentButton from './LentButton'
import LoadingDots from './LoadingDots'
import LoginForm, { FormStep } from './LoginForm'
import { NotificationBanner, OpenSettingsRow } from './NotificationsSettings'
import ServiceNotice from './ServiceNotice'
import SettingsGroup, { RowText } from './SettingsGroup'
import Switch from './Switch'
import UniversityPicker from './UniversityPicker'

// iOS app, first launch: the steps after the story (docs/IOS-ONBOARDING.md),
// in a sheet over the scene: the university, the sign-in, the group, the
// notifications. The first two are the login page's own (UniversityPicker,
// LoginForm): nothing of the sign-in is rewritten here; the group's choice
// is the web page's first screen's (GroupFields, as GroupSetupPage).

const universityLogo = universityConfig.branding.logo
const universityLogoAlt = universityConfig.branding.logoAlt ?? universityConfig.university?.name ?? ''
// A square badge (branding.logoShape) shows taller than a wordmark.
const universityLogoSquare = universityConfig.branding.logoShape === 'square'
const hasPasswordNote = Boolean(universityConfig.branding.loginPasswordNote)

// A round button of the sheet's top row.
function BarButton({ icon, label, onClick, disabled = false }) {
  return (
    <button type="button" className="ios-onb-bar-button" onClick={onClick} aria-label={label} disabled={disabled}>
      <span className="glass-solid flex size-9 items-center justify-center rounded-full border text-text-70">
        <Icon icon={icon} className="size-[18px]" aria-hidden="true" />
      </span>
    </button>
  )
}

// The university: the login page's picker. Picking one writes the choice
// and loads the page again for it, on its sign-in (openUniversityLogin).
function UniversityStep() {
  const none = getListedUniversities().length === 0
  return (
    <div className="ios-onb-step__scroll">
      <h2 className="ios-onb-step__title">{r('Choisis ton université', 'Choisissez votre université')}</h2>
      <div className="ios-onb-picker">
        <UniversityPicker addresses={false} />
      </div>
      {/* The server didn't say which it has: asked again by a reload. */}
      {none ? (
        <button type="button" className="ios-onb-plain mt-2 self-start" onClick={() => window.location.reload()}>
          Réessayer
        </button>
      ) : null}
    </div>
  )
}

// The sign-in: the login page's form and what it shows around it (the
// title of the step shown, whose identifiers, the university's notice, the
// note after an expired session, what happens to the password).
function SignInStep({ login }) {
  const { requireOTP = false, errorMessage = '', noticeMessage = '' } = login
  return (
    <div className="ios-onb-step__scroll">
      <header className="flex flex-col">
        <FormStep open={!requireOTP}>
          <h2 className="ios-onb-step__title">Connexion</h2>
        </FormStep>
        <FormStep open={requireOTP}>
          <h2 className="ios-onb-step__title">Double authentification</h2>
        </FormStep>
        <FormStep open={!requireOTP}>
          {universityLogo ? (
            <p className="ios-onb-step__line flex items-center gap-2">
              <span>{r('Avec tes identifiants', 'Avec vos identifiants')}</span>
              <img
                className={`block w-auto max-w-[140px] object-contain dark:invert ${universityLogoSquare ? 'h-9' : 'h-6'}`}
                src={universityLogo}
                alt={universityLogoAlt}
              />
            </p>
          ) : (
            <p className="ios-onb-step__line">
              {r("Utilise tes codes fournis par ton établissement d'enseignement supérieur", "Utilisez vos codes fournis par votre établissement d'enseignement supérieur")}
            </p>
          )}
        </FormStep>
      </header>

      <ServiceNotice className="mt-4" />

      {noticeMessage && !errorMessage && !requireOTP ? (
        <p className="m-0 mt-4 flex items-center gap-1.5 font-body text-[14px] font-medium leading-[1.35] text-text-70" role="status">
          <Icon icon="ph:clock-counter-clockwise" className="size-4 shrink-0" aria-hidden="true" />
          {noticeMessage}
        </p>
      ) : null}

      <LoginForm
        credentials={login.credentials}
        checking={login.checking}
        errorMessage={errorMessage}
        requireOTP={requireOTP}
        otpMethods={login.otpMethods}
        otpSent={login.otpSent}
        otpSending={login.otpSending}
        onCredentialsChange={login.onCredentialsChange}
        onSendOtp={login.onSendOtp}
        onCancelOtp={login.onCancelOtp}
        onSubmit={login.onSubmit}
        cancelInForm={false}
        className="mt-5"
      />

      {/* What happens to the password: with the password's step only. */}
      {/* The iOS app's own words: it keeps the password in the Keychain. */}
      {hasPasswordNote && !requireOTP ? (
        <p className="m-0 mt-4 text-pretty font-body text-[13px] font-medium leading-[1.4] text-text-70">
          <Icon icon="ph:lock" className="mr-[5px] inline-block size-[13px] align-[-2px]" aria-hidden="true" />
          {iosPasswordNote()}
        </p>
      ) : null}
    </div>
  )
}

// The group, for the planning: the year, the TD and the TP, as the web
// page's first screen asks them (GroupFields, useGroupPicker); App.jsx
// loads what is under each (`group`: GroupSetupPage's props). Shown only
// while the student has none: one found for them (from ADE, from ScoDoc)
// moves the sheet on to the notifications by itself. While the profile
// loads, nothing to choose yet: the dots.
function GroupStep({ group }) {
  const { loading = false, contextLabel = '', detectedTp = null, onConfirm, onSkip, ...fields } = group
  const picker = useGroupPicker({ ...fields, detectedTp })

  if (loading) {
    return (
      <div className="ios-onb-step__scroll items-center justify-center">
        <LoadingDots label="Chargement" className="text-text-70" />
      </div>
    )
  }

  return (
    <>
      <div className="ios-onb-step__scroll">
        <h2 className="ios-onb-step__title">{r('Ton groupe', 'Votre groupe')}</h2>
        <p className="ios-onb-step__line">{contextLabel || r('Pour trouver tes cours', 'Pour trouver vos cours')}</p>
        <div className="ios-onb-kinds">
          <GroupFields picker={picker} {...fields} />
        </div>
      </div>

      <div className="ios-onb-step__foot">
        <LentButton className="min-h-[52px]! w-full text-[16px]!" disabled={!picker.draftTp || picker.busy} onClick={() => onConfirm(picker.draftTp)}>
          Continuer
        </LentButton>
        {fields.selectedYear ? (
          <button type="button" className="ios-onb-plain" onClick={onSkip} disabled={picker.busy}>
            Passer
          </button>
        ) : null}
      </div>
    </>
  )
}

// The notifications: a switch per kind the university has, what one looks
// like over the scene, and the way on. The app keeps the choices and says
// what it can do (src/iosNotifications.js): the first kind switched on
// makes iOS show its permission sheet. Read again as the app comes back to
// the front: the system's settings may have changed meanwhile.
function NotificationsStep({ has, onFinish }) {
  const [state, setState] = useState(null)
  // Those the app must know, once its answer says it does.
  const knowsBde = typeof state?.bde === 'boolean'
  const kinds = useMemo(() => shownNotificationKinds(has, { bde: knowsBde ? false : undefined }), [has, knowsBde])
  const kindIds = useMemo(() => kinds.map((kind) => kind.id), [kinds])
  const [asked, setAsked] = useState(false)
  const [asking, setAsking] = useState(false)
  // The kind last switched on: the one the banner shows.
  const [lastOn, setLastOn] = useState(null)

  useEffect(() => {
    let alive = true
    const read = () => {
      void askIosNotifications().then((answer) => {
        if (!alive) return
        setState(answer)
        setAsked(true)
      })
    }
    read()
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') read()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  const { disabled, note, action } = describeOnboardingNotifications(state, { kinds: kindIds, asked })

  // `shownAtOnce`: a switch moves under the finger, before the app's answer
  // says what stands (off without the system's permission). « Tout
  // activer » waits for it instead, busy meanwhile.
  const choose = async (choice, { shownAtOnce = true } = {}) => {
    if (asking) return
    setAsking(true)
    if (shownAtOnce) setState((current) => (current ? { ...current, ...choice } : current))
    const answer = await askIosNotifications(choice)
    setState(answer)
    const switchedOn = kindIds.filter((kind) => choice[kind] === true && answer?.[kind])
    if (switchedOn.length > 0) setLastOn(switchedOn[0])
    setAsking(false)
  }

  // What a notification looks like: the kind last switched on while it
  // still is, else the first one on. None while every kind is off.
  const usable = !disabled
  const shownId = usable ? [lastOn, ...kindIds].find((kind) => kind && state?.[kind]) : null
  const shown = kinds.find((kind) => kind.id === shownId) ?? null
  // Nothing can be switched on (double authentication, refused in the
  // system's settings, no answer): said where the step's line is, and no
  // switches that wouldn't move. Before the answer: the line, the switches
  // still.
  const blocked = asked && disabled
  // Refused in the iPhone's Réglages: the app's page there.
  const settingsRow = asked && offersIosSettings(state) ? (
    <div className="mt-3">
      <SettingsGroup>
        <OpenSettingsRow />
      </SettingsGroup>
    </div>
  ) : null

  return (
    <>
      <div className="ios-onb-step__scroll">
        <h2 className="ios-onb-step__title">Notifications</h2>
        {blocked ? (
          <>
            <p className="ios-onb-step__line" role="status">{note}</p>
            {settingsRow}
          </>
        ) : (
          <>
            <p className="ios-onb-step__line ios-onb-step__line--extra">Une notification quand il y a du nouveau, sans ouvrir l’appli</p>
            <div className="ios-onb-kinds">
              <SettingsGroup>
                {kinds.map((kind) => (
                  <label key={kind.id} className={`${ROW_CLASSES} ${disabled ? '' : 'cursor-pointer'}`}>
                    <RowText
                      media={<img src={kind.picture} alt="" width="32" height="32" className="size-8 shrink-0" />}
                      label={kind.label}
                    />
                    <Switch
                      checked={Boolean(state?.[kind.id]) && usable}
                      disabled={disabled}
                      label={kind.label}
                      onChange={(on) => void choose({ [kind.id]: on })}
                    />
                  </label>
                ))}
              </SettingsGroup>
              {/* Said, but the choice stays the student's (background
                  refresh off). */}
              {note ? <p className="ios-onb-step__note" role="status">{note}</p> : null}
              {settingsRow}
            </div>
          </>
        )}
      </div>

      <div className="ios-onb-step__foot">
        {action === 'enable' ? (
          <>
            <LentButton className="min-h-[52px]! w-full text-[16px]!" loading={asking} onClick={() => void choose(allNotificationsOn(kindIds), { shownAtOnce: false })}>
              Tout activer
            </LentButton>
            <button type="button" className="ios-onb-plain" onClick={onFinish} disabled={asking}>
              Plus tard
            </button>
          </>
        ) : (
          <LentButton className="min-h-[52px]! w-full text-[16px]!" onClick={onFinish} disabled={!asked || asking}>
            Continuer
          </LentButton>
        )}
      </div>

      {/* Over the scene, where the system shows one. */}
      <div className="ios-onb-step__above" aria-hidden="true">
        {shown ? (
          <div key={shown.id} className="ios-onb-banner notifications-stage">
            <NotificationBanner title={shown.title} body={shown.body} picture={shown.picture} on when="exemple" />
          </div>
        ) : null}
      </div>
    </>
  )
}

// The keyboard's height, as --onb-keyboard on the sheet: the web view keeps
// its size when the keyboard comes up, only what is seen of it shrinks
// (visualViewport). The step then has that much more to scroll, so what
// the keyboard covers (the button under an error) can be brought above it.
function useKeyboardInset(ref) {
  useEffect(() => {
    const viewport = window.visualViewport
    const sheet = ref.current
    if (!viewport || !sheet) return undefined
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop))
      sheet.style.setProperty('--onb-keyboard', `${inset}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [ref])
}

// The sheet and the step in it. `rises`: it comes after the story, from
// the bottom; otherwise the page opened on it, already there. `onAbout`
// opens « À propos » (the first launch's own layer shows it: nothing fixed
// to the screen can live in the sheet, whose blur holds it).
function IosOnboardingSteps({ step, rises, login, group, notifications, onAbout, onFinish }) {
  const signingIn = step === 'signin'
  // The bar's way back: from the code step to the identifiers (another
  // account, a typo); from the identifiers to the picker, where there is
  // one (its address forgets the choice, then the page loads again).
  const back = !signingIn
    ? null
    : login.requireOTP
      ? { label: 'Retour', onClick: login.onCancelOtp, disabled: Boolean(login.checking) }
      : isMultiUniversity()
        ? { label: 'Changer d’université', onClick: () => window.location.assign(PICKER_PATH) }
        : null
  const sheetRef = useRef(null)
  useKeyboardInset(sheetRef)

  return (
    <div ref={sheetRef} className="ios-onb-sheet" data-rises={rises || undefined}>
      <div className="ios-onb-sheet__bar">
        {back ? (
          <BarButton icon="ph:caret-left" label={back.label} onClick={back.onClick} disabled={back.disabled} />
        ) : <span />}
        {step === 'notifications' || step === 'group' ? null : (
          <BarButton icon="ph:info" label="À propos" onClick={onAbout} />
        )}
      </div>

      <div key={step} className="ios-onb-step">
        {step === 'university' ? <UniversityStep /> : null}
        {signingIn ? <SignInStep login={login} /> : null}
        {step === 'group' && group ? <GroupStep group={group} /> : null}
        {step === 'notifications' ? <NotificationsStep has={notifications} onFinish={onFinish} /> : null}
      </div>
    </div>
  )
}

export default IosOnboardingSteps
