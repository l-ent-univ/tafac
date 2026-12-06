import { useState } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import loginHands from '../assets/login/login-hands.webp'
import BetaTag from './BetaTag'
import LogoBut1 from './LogoBut1'
import AboutModal from './AboutModal'
import PapillonBadge from './PapillonBadge'
import ServiceNotice from './ServiceNotice'
import LoginForm, { FormStep, LINK_CLASS } from './LoginForm'
import UniversityPicker from './UniversityPicker'
import { isDesktopApp, isIosApp } from '../desktopApp'
import { iosPasswordNote } from '../iosSignInNote'
import { APP_NAME } from '../seo'
import { getListedUniversities, getLoadedUniversityId, openUniversityLogin } from '../universityRuntime'
import { r } from '../register.js'

// The fields' look, with the form (LoginForm).
export { FIELD_CLASS } from './LoginForm'

const universityLogo = universityConfig.branding.logo
const universityLogoAlt = universityConfig.branding.logoAlt ?? universityConfig.university?.name ?? ''
// A square badge (branding.logoShape) shows taller than a wordmark.
const universityLogoSquare = universityConfig.branding.logoShape === 'square'
const IS_DESKTOP_APP = isDesktopApp()
const IS_IOS_APP = isIosApp()
// The iOS app keeps the password in the Keychain: its own note
// (src/iosSignInNote.js).
const brandingPasswordNote = universityConfig.branding.loginPasswordNote ?? null
const repoUrl = universityConfig.branding.about?.repoUrl ?? null
const loginLinks = universityConfig.links ?? {}
// "Mot de passe oublié" / "Activer mon compte" under the button, hidden for now.
const SHOW_ACCOUNT_LINKS = false

// No university picked yet (tafac.fr serves them all): the page lists them
// instead of the form. Each one is a link to its form (openUniversityLogin).
const isPicker = universityConfig.neutral === true
// A university picked: the others the server lists, under the form (« aussi
// disponible pour »), each to its own form. None on a single-university
// server (self-hosted).
const otherUniversities = isPicker
  ? []
  : getListedUniversities().filter((entry) => entry.id !== getLoadedUniversityId())

function LoginPage({
  credentials,
  checking,
  errorMessage,
  noticeMessage = '',
  requireOTP = false,
  otpMethods = null,
  otpSent = null,
  otpSending = null,
  onCredentialsChange,
  onSendOtp,
  onCancelOtp,
  onDemoLogin,
  onSubmit,
}) {
  const [aboutOpen, setAboutOpen] = useState(false)
  const passwordNote = brandingPasswordNote && IS_IOS_APP ? iosPasswordNote() : brandingPasswordNote

  function handleDemoLinkClick() {
    setAboutOpen(false)
    onDemoLogin?.()
  }

  return (
    <section className="flex w-full min-h-screen bg-bg" aria-label="Page de connexion">
      {/* The photo of the app in hand on its own grey (#EEEEEE), the panel
          in the same grey so it runs seamless; the text in the brand's
          brown. Fixed colours, not the theme's: the photo stays light in
          dark mode, so does the panel. The screen's height, never more: the
          logo's band follows the height, and the panel's width
          (.login-left-panel) is what lets the photo fit whole under it. */}
      <div className="login-left-panel relative flex h-screen min-w-0 flex-col overflow-hidden bg-[#eeeeee] max-4xl:hidden">
        {/* At the top, centred: the Tafac logo (its wordmark kept dark in
            dark mode too), what it is, small, under it. */}
        <div className="relative z-10 flex shrink-0 flex-col items-center gap-[clamp(8px,1.4vh,14px)] px-10 pt-[clamp(28px,6vh,64px)] text-center max-3xl:px-8">
          <LogoBut1 className="h-[clamp(44px,7.5vh,72px)]" wordmarkClassName="dark:[filter:none]!" />
          <p className="m-0 font-body text-[clamp(13px,1.9vh,17px)] font-semibold leading-[1.2] text-[#341200]/70">{r('Cours, notes et services de ton université', 'Cours, notes et services de votre université')}</p>
        </div>

        {/* The hands and the phone centred in the room under the logo,
            always the panel's width (the hands against both edges) and never
            cropped; the panel's width keeps them and the logo's band within
            the screen. The photo's grey melts into the panel's. */}
        <div className="relative z-0 flex min-h-0 flex-1 items-center">
          <img
            className="block h-auto w-full max-w-none shrink-0"
            src={loginHands}
            alt=""
            aria-hidden="true"
            width="1080"
            height="1070"
          />
        </div>
      </div>

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        demoLinkLabel="Accéder à la démo"
        onDemoLinkClick={handleDemoLinkClick}
      />

      <div className="login-right-panel relative isolate flex min-h-screen min-w-0 flex-[1_1_auto] flex-col bg-[#f5f3ed] dark:bg-bg max-4xl:w-full">
        {/* In the flow rather than pinned over the form, so nothing overlaps
            on short or narrow screens. */}
        <div className="flex shrink-0 items-center justify-end gap-3 px-6 pt-6 max-3xl:px-5 max-3xl:pt-5 max-md:px-4 max-md:pt-4">
          <button
            type="button"
            className="glass-solid inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-text-muted transition-colors duration-120 hover:text-text"
            onClick={() => setAboutOpen(true)}
            aria-label="À propos"
          >
            <Icon icon="ph:info" className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-6 py-4 max-3xl:px-5 max-md:justify-start max-md:px-4 max-md:pt-8 max-md:pb-8">
          <div className="flex w-full max-w-[420px] flex-col items-center gap-7 max-md:gap-6">
            {/* Compact (no left panel): Tafac's logo and its BÊTA, one row
                over the title. No BÊTA in the iOS app (an App Store app
                isn't a beta). */}
            <div className="hidden items-center justify-center gap-2.5 max-4xl:flex">
              <LogoBut1 className="h-10" />
              {IS_IOS_APP ? null : <BetaTag />}
            </div>

            <div className="flex w-full flex-col items-center text-center">
              <header className="flex flex-col items-center gap-5 max-4xl:gap-0">
                {/* What Tafac works with, over the title: the university's
                    logo under "Compatible avec" rather than as the form's
                    header (Tafac isn't the university's). */}
                {universityLogo ? (
                  <div className="flex flex-col items-center gap-2 max-4xl:hidden">
                    <span className="text-[12px] font-medium leading-none text-text-muted font-body">Compatible avec</span>
                    <img
                      className={`block w-auto max-w-[180px] object-contain dark:invert ${universityLogoSquare ? 'h-[72px]' : 'h-10'}`}
                      src={universityLogo}
                      alt={universityLogoAlt}
                    />
                  </div>
                ) : null}

                {/* The title of the step shown; what the identifiers are
                    goes with them only. Folded like the form's steps, so
                    the page glides from one to the other. */}
                <div className="flex flex-col items-center text-text">
                  <FormStep open={!requireOTP}>
                    <h2 className="m-0 text-[32px] leading-none max-md:text-[28px]">Connexion</h2>
                  </FormStep>
                  <FormStep open={requireOTP}>
                    <h2 className="m-0 text-balance text-[32px] leading-[1.05] max-md:text-[28px]">Vérification à double facteur</h2>
                  </FormStep>
                  <FormStep open={!requireOTP}>
                    <p className={`m-0 pt-2 text-[15px] font-medium leading-[1.35] text-text-70 font-body ${universityLogo && !isPicker ? 'max-4xl:hidden' : ''}`}>
                      {isPicker
                        ? r('Choisis ton université', 'Choisissez votre université')
                        : r("Utilise tes codes fournis par ton établissement d'enseignement supérieur", "Utilisez vos codes fournis par votre établissement d'enseignement supérieur")}
                    </p>
                    {/* Compact: which codes and the university's logo on one
                        line, in place of the sentence and the logo's block. */}
                    {universityLogo && !isPicker ? (
                      <p className="m-0 hidden items-center justify-center gap-2 pt-2.5 text-[15px] font-medium leading-none text-text-70 font-body max-4xl:flex">
                        <span>{r('Avec tes identifiants', 'Avec vos identifiants')}</span>
                        <img
                          className={`block w-auto max-w-[140px] object-contain dark:invert ${universityLogoSquare ? 'h-9' : 'h-6'}`}
                          src={universityLogo}
                          alt={universityLogoAlt}
                        />
                      </p>
                    ) : null}
                  </FormStep>
                </div>
              </header>

              {/* A university's outage notice (`serviceNotice`), over its
                  form; none on the neutral picker. */}
              <ServiceNotice className="mt-5" />

              {/* Why the student is here again (the session expired): said
                  calmly, not as an error, until they sign in or one comes. */}
              {noticeMessage && !errorMessage && !requireOTP ? (
                <p className="m-0 mt-5 flex items-center justify-center gap-1.5 text-[14px] font-medium leading-[1.35] text-text-muted font-body" role="status">
                  <Icon icon="ph:clock-counter-clockwise" className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {noticeMessage}
                </p>
              ) : null}

              {isPicker ? <UniversityPicker /> : null}

              {isPicker ? null : (
                <>
                {/* The form itself (LoginForm): the identifiers, the code
                    step, the errors, the button. */}
                <LoginForm
                  credentials={credentials}
                  checking={checking}
                  errorMessage={errorMessage}
                  requireOTP={requireOTP}
                  otpMethods={otpMethods}
                  otpSent={otpSent}
                  otpSending={otpSending}
                  onCredentialsChange={onCredentialsChange}
                  onSendOtp={onSendOtp}
                  onCancelOtp={onCancelOtp}
                  onSubmit={onSubmit}
                />

                {SHOW_ACCOUNT_LINKS && (loginLinks.forgotPassword || loginLinks.activateAccount) ? (
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
                    {loginLinks.forgotPassword ? (
                      <a className={LINK_CLASS} href={loginLinks.forgotPassword}>
                        Mot de passe oublié
                      </a>
                    ) : null}
                    {loginLinks.activateAccount ? (
                      <a className={LINK_CLASS} href={loginLinks.activateAccount}>
                        Activer mon compte
                      </a>
                    ) : null}
                  </div>
                ) : null}

                {/* What happens to the password: a card; compact, a plain
                    line under the button (none in the desktop app, whose
                    own note is there already). */}
                {passwordNote ? (
                  <>
                    <p className="glass-solid m-0 mt-5 box-border w-full corners-[16px] border px-4 py-3 text-[13px] font-medium leading-[1.4] text-text-muted font-body max-4xl:hidden">
                      <Icon icon="ph:lock" className="mr-[6px] inline-block h-[14px] w-[14px] align-[-2px]" aria-hidden="true" />
                      {passwordNote}
                    </p>
                    {IS_DESKTOP_APP ? null : (
                      <p className="m-0 mt-3 hidden text-balance text-center text-[13px] font-medium leading-[1.4] text-text-muted font-body max-4xl:block">
                        <Icon icon="ph:lock" className="mr-[5px] inline-block h-[13px] w-[13px] align-[-2px]" aria-hidden="true" />
                        {passwordNote}
                      </p>
                    )}
                  </>
                ) : null}

                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center gap-3 px-6 pb-5 text-center max-3xl:px-5 max-md:px-4">
          {/* The other universities, to their own form. */}
          {otherUniversities.length > 0 ? (
            <div
              className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3"
              aria-label="Autres universités disponibles"
            >
              <p className="m-0 text-[13px] font-medium leading-[1.1] text-text-muted font-body">
                {APP_NAME} est aussi disponible pour
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
                {otherUniversities.map((entry) => (
                  <a
                    key={entry.id}
                    className="corners-[6px] opacity-40 transition-opacity duration-120 hover:opacity-75 focus-visible:opacity-75"
                    href={`/${entry.slug}`}
                    onClick={(event) => openUniversityLogin(event, entry)}
                    title={`Se connecter — ${entry.name}`}
                  >
                    {entry.logoUrl ? (
                      <img
                        className="block h-7 w-auto max-w-[140px] object-contain grayscale dark:invert"
                        src={entry.logoUrl}
                        alt={entry.name}
                      />
                    ) : (
                      <span className="text-[13px] font-semibold text-text font-body">{entry.name}</span>
                    )}
                  </a>
                ))}
              </div>
            </div>
          ) : null}

          <span className="hidden max-4xl:inline-flex">
            <PapillonBadge className="text-text-muted hover:text-text" />
          </span>

          <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[12px] font-medium leading-[1.4] text-text-muted font-body" aria-label="Copyright">
            <span>{universityConfig.branding.loginFooterLine}</span>
            {repoUrl ? (
              <a className="text-text-muted underline decoration-text-30 underline-offset-2 transition-colors duration-120 hover:text-text hover:decoration-current" href={repoUrl} target="_blank" rel="noreferrer">Code source</a>
            ) : null}
          </footer>
        </div>
      </div>
    </section>
  )
}

export default LoginPage
