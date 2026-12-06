import { useEffect } from 'react'
import { Icon } from '@iconify/react'
import universityConfig from '@university'
import { isPostHogAvailable } from '../analytics'
import lentLogo from '../assets/lent-logo.svg'
import cloudsTexture from '../assets/privacy/clouds.webp'
import busImage from '../assets/privacy/bus.webp'
import tafacLake from '../assets/wallpapers/tafac/lake.webp'
import treeImage from '../assets/privacy/tree.webp'
import studentsImage from '../assets/privacy/students.webp'
import flowerImage from '../assets/privacy/flower.webp'
import bikeImage from '../assets/privacy/bike.webp'
import housesImage from '../assets/privacy/houses.webp'
import butterflyImage from '../assets/privacy/butterfly.webp'
import { isIosApp } from '../desktopApp'
import { APP_NAME } from '../seo'
import { PRIVACY_POLICY_URL } from '../privacyPolicy'
import CloseButton from './CloseButton'
import LentButton from './LentButton'
import { r } from '../register.js'
import SettingsGroup, { RowText } from './SettingsGroup'
import { CARD_CLASSES, MUTED_FILL_CLASSES, PRESSABLE_ROW_CLASSES, ROW_CLASSES } from '../settingsStyles'

// "Tes données restent à toi": what the anonymous audience measurement does
// and doesn't do, in the illustrated style of the Figma presentation screens
// (toutatice, node 543:959). Shown inline in Réglages › Confidentialité, and
// as a modal from À propos.

// Header collage rebuilt from the Figma layers (frame "illu", 402×293) so the
// sky gradient can follow the theme. Geometry is Figma's, in frame pixels:
// [left, top, width, height] of the rotated bounding box, then the element's
// own size and rotation inside it. Converted to percentages below.
const FRAME_W = 402
const FRAME_H = 293
const COLLAGE = [
  { src: busImage, box: [-83, 46, 235.902, 118.044], size: [226, 88], rotate: 7.85 },
  { src: treeImage, box: [186, 47, 187.269, 181.114], size: [143.435, 127.865], rotate: -28.77, crop: '189.43%' },
  { src: studentsImage, box: [99, 11, 198.71, 247], size: [198.71, 247], rotate: 0 },
  { src: flowerImage, box: [74, 133, 92.848, 92.848], size: [76.501, 76.501], rotate: 14.12 },
  { src: lentLogo, box: [111.43, 172, 180.134, 101], size: [180.134, 101], rotate: 0, contain: true },
  { src: bikeImage, box: [-30, 126, 130.885, 130.885], size: [107.332, 107.332], rotate: -14.57 },
  { src: housesImage, box: [277, 72, 230.503, 190.891], size: [203.825, 152.868], rotate: -11.65 },
  { src: butterflyImage, box: [241, 210, 86.397, 86.397], size: [73, 73], rotate: -11.81 },
]

const pct = (value, total) => `${(value / total) * 100}%`

function PrivacyIllustration() {
  return (
    <div className="privacy-illustration relative w-full aspect-[402/293] overflow-hidden select-none [mask-image:linear-gradient(to_bottom,#000_86%,transparent)]" aria-hidden="true">
      <img
        src={cloudsTexture}
        alt=""
        className="privacy-illustration-clouds absolute max-w-none object-cover mix-blend-soft-light -scale-y-100"
        style={{ left: pct(-348, FRAME_W), top: pct(-473, FRAME_H), width: pct(1160.24, FRAME_W), height: pct(780.7, FRAME_H) }}
      />
      {COLLAGE.map(({ src, box: [left, top, width, height], size: [innerWidth, innerHeight], rotate, crop, contain }) => (
        <div
          key={src}
          className="absolute flex items-center justify-center"
          style={{ left: pct(left, FRAME_W), top: pct(top, FRAME_H), width: pct(width, FRAME_W), height: pct(height, FRAME_H) }}
        >
          <div
            className="relative shrink-0 overflow-hidden"
            style={{ width: pct(innerWidth, width), height: pct(innerHeight, height), rotate: `${rotate}deg` }}
          >
            <img
              src={src}
              alt=""
              draggable="false"
              className={`absolute left-0 top-0 max-w-none w-full ${contain ? 'h-full object-contain' : crop ? '' : 'h-full object-cover'}`}
              style={crop ? { height: crop } : undefined}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

const ANALYTICS_DOC_URL = universityConfig.branding.about?.repoUrl
  ? `${universityConfig.branding.about.repoUrl.replace(/\/$/, '')}/blob/main/docs/ANALYTICS.md`
  : null

// The iOS app: the gateway runs on the phone (docs/IOS.md). The statistics
// leave from the app itself, and the mails' last list is kept in the app's
// data folder (src-tauri/src/head_start.rs). Same words as the public
// policy (PrivacyPolicyPage, « Dans les applis »).
const IS_IOS_APP = isIosApp()

function getToolsSentence() {
  if (!isPostHogAvailable()) return 'L’outil de mesure est hébergé dans l’Union européenne'
  // In the app, PostHog's project is set not to keep the IP address.
  if (IS_IOS_APP) return r('Un seul outil, hébergé dans l’Union européenne\u202f: PostHog, réglé pour ne pas garder l’adresse IP de ton iPhone', 'Un seul outil, hébergé dans l’Union européenne\u202f: PostHog, réglé pour ne pas garder l’adresse IP de votre iPhone')
  return r('Un seul outil, hébergé dans l’Union européenne\u202f: PostHog, appelé par le serveur, jamais par ton navigateur', 'Un seul outil, hébergé dans l’Union européenne\u202f: PostHog, appelé par le serveur, jamais par votre navigateur')
}

const getSections = (embedded) => [
  {
    emoji: '🕶️',
    icon: 'ph:detective',
    title: 'Anonyme',
    body: () => 'Aucun nom, identifiant, note, mail ou devoir n\'est collecté, juste des compteurs de visites et les erreurs rencontrées',
  },
  {
    emoji: '🍪',
    icon: 'ph:cookie',
    title: 'Sans cookie',
    body: () => r('Rien n’est déposé sur ton appareil pour te suivre, aucun suivi permanent', 'Rien n’est déposé sur votre appareil pour vous suivre, aucun suivi permanent'),
  },
  {
    emoji: '🇪🇺',
    icon: 'ph:globe-hemisphere-east',
    title: 'Hébergé en Europe',
    body: getToolsSentence,
  },
  {
    emoji: '🎚️',
    icon: 'ph:toggle-right',
    title: r('Tu gardes la main', 'Vous gardez la main'),
    body: () => (embedded
      ? r('Coupe « Statistiques anonymes » juste au-dessus et plus rien n’est envoyé', 'Coupez « Statistiques anonymes » juste au-dessus et plus rien n’est envoyé')
      : r('Désactive « Statistiques anonymes » dans les réglages et plus rien n’est envoyé', 'Désactivez « Statistiques anonymes » dans les réglages et plus rien n’est envoyé')),
  },
]

// What becomes of the mails, where the university has the in-app
// Messagerie (and on Tafac's neutral page, which speaks for all of them).
// Each line says only what the server does: the mail routes of
// server/entAuthApp.js relay each request to the webmail, keep its sign-in
// and the inbox's last list in memory only and drop them at logout; drafts
// and the custom signature are saved in the webmail account; the
// statistics never carry a mail (docs/ANALYTICS.md). Check it again before
// changing a word.
const HAS_MAIL_PAGE = Boolean(universityConfig.neutral)
  || (Boolean(universityConfig.features?.mail) && universityConfig.mail?.page !== false)

// Built when shown: the rows address the student (src/register.js). A
// title and the line under it, each saying what the server does (in the
// iOS app, the gateway inside the app).
const mailRows = () => [...(IS_IOS_APP ? iosMailRows() : webMailRows()), ...sharedMailRows()]

// The iOS app: the gateway inside the app relays each request to the
// webmail; the last list is kept on the phone until sign-out
// (head_start.rs).
const iosMailRows = () => [
  {
    icon: 'ph:envelope-simple',
    label: 'Par l’appli, sur l’iPhone',
    description: r(`La Messagerie lit et envoie tes mails dans le webmail de ton université, sans passer par le serveur de ${APP_NAME}`, `La Messagerie lit et envoie vos mails dans le webmail de votre université, sans passer par le serveur de ${APP_NAME}`),
  },
  {
    icon: 'ph:device-mobile',
    label: 'Gardés sur l’iPhone',
    description: r('La connexion au webmail et la dernière liste de mails restent dans l’appli pour s’ouvrir vite, et s’effacent quand tu te déconnectes', 'La connexion au webmail et la dernière liste de mails restent dans l’appli pour s’ouvrir vite, et s’effacent quand vous vous déconnectez'),
  },
]

const webMailRows = () => [
  {
    icon: 'ph:envelope-simple',
    label: `Par le serveur de ${APP_NAME}`,
    description: r('La Messagerie lit et envoie tes mails dans le webmail de ton université', 'La Messagerie lit et envoie vos mails dans le webmail de votre université'),
  },
  {
    icon: 'ph:cpu',
    label: 'Rien sur disque',
    description: r('La connexion au webmail et la dernière liste de mails restent en mémoire, le temps de ta session, et s’effacent à la déconnexion', 'La connexion au webmail et la dernière liste de mails restent en mémoire, le temps de votre session, et s’effacent à la déconnexion'),
  },
]

// Both: drafts and the signature, the statistics.
const sharedMailRows = () => [
  {
    icon: 'ph:pencil-simple-line',
    label: 'Brouillons et signature',
    description: r('Enregistrés dans ton compte de messagerie de l’université', 'Enregistrés dans votre compte de messagerie de l’université'),
  },
  {
    icon: 'ph:chart-line',
    label: 'Hors des statistiques',
    description: 'Ni leur objet, ni leurs adresses, ni leur contenu',
  },
]

// Réglages › Confidentialité, in the settings' look: the promise in a card
// over the illustration, dimmed, the switch, the four points as small cards with an icon
// (two by two when there's room), the mails as a settings group, the link
// to the full list as a row. Same words as the modal (the mails' rows
// aside, shared with it).
function EmbeddedPrivacy({ control }) {
  return (
    <div className="@container flex flex-col gap-[18px]">
      {/* The promise in a card over one of Tafac's wallpapers (the lake),
          dimmed, fading into the card's colour under the text. */}
      <div className={`${CARD_CLASSES} relative isolate`}>
        <img
          src={tafacLake}
          alt=""
          aria-hidden="true"
          draggable="false"
          className="pointer-events-none absolute inset-0 -z-10 size-full select-none object-cover opacity-45 [mask-image:linear-gradient(to_right,transparent_10%,#000_75%)] dark:opacity-30"
        />
        <div className="flex flex-col gap-1.5 px-5 py-6 @lg:max-w-[70%]">
          <p role="heading" aria-level={4} className="m-0 font-display text-[22px] font-bold leading-[1.1] tracking-[-0.01em]">
            {r('Tes données restent à toi', 'Vos données restent à vous')}
          </p>
          <p className="m-0 text-[14px] font-medium leading-[1.4] text-text-60">
            {APP_NAME} compte ses visites pour savoir ce qui sert vraiment et réparer ce qui casse
          </p>
        </div>
      </div>

      {control}

      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        {getSections(true).map((section) => (
          // One column: the icon beside the text; two: above it.
          <div key={section.title} className={`${CARD_CLASSES} flex items-start gap-3 px-4 py-[14px] @md:flex-col @md:gap-2.5`}>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${MUTED_FILL_CLASSES}`} aria-hidden="true">
              <Icon icon={section.icon} className="h-[17px] w-[17px] text-[var(--color-text)]" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <p role="heading" aria-level={5} className="m-0 font-body text-[16px] font-semibold leading-[1.2] tracking-[-0.3px]">
                {section.title}
              </p>
              <p className="m-0 font-body text-[13px] font-medium leading-[1.4] text-text-60">
                {section.body()}
              </p>
            </div>
          </div>
        ))}
      </div>

      {HAS_MAIL_PAGE ? (
        <SettingsGroup title={r('Tes mails', 'Vos mails')}>
          {mailRows().map((row) => (
            <div key={row.label} className={ROW_CLASSES}>
              <RowText icon={row.icon} label={row.label} description={row.description} />
            </div>
          ))}
        </SettingsGroup>
      ) : null}

      <SettingsGroup>
        <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" className={`${PRESSABLE_ROW_CLASSES} no-underline`}>
          <RowText icon="ph:shield-check" label="Politique de confidentialité" />
          <Icon icon="ph:arrow-up-right" className="h-4 w-4 shrink-0 text-text-50" aria-hidden="true" />
        </a>
        {ANALYTICS_DOC_URL ? (
          <a href={ANALYTICS_DOC_URL} target="_blank" rel="noopener noreferrer" className={`${PRESSABLE_ROW_CLASSES} no-underline`}>
            <RowText icon="ph:file-text" label="Voir le détail de ce qui est collecté" />
            <Icon icon="ph:arrow-up-right" className="h-4 w-4 shrink-0 text-text-50" aria-hidden="true" />
          </a>
        ) : null}
      </SettingsGroup>
    </div>
  )
}

// Illustration, promise and the four points, then the mails' part.
// `control` (the analytics switch, when embedded) sits between the promise
// and the points; `actions` sits above the link to the full list.
export function PrivacyContent({ embedded = false, control = null, actions = null }) {
  if (embedded) return <EmbeddedPrivacy control={control} />
  return (
    <>
      <div className={embedded ? 'mx-auto w-full max-w-[420px] shrink-0 overflow-hidden corners-[20px]' : ''}>
        <PrivacyIllustration />
      </div>

      <div className={`flex flex-col items-center gap-7 text-center ${embedded ? 'pt-1' : 'px-7 pt-1 pb-7 max-sm:px-5'}`}>
        <div className="flex flex-col items-center gap-2">
          <p
            id={embedded ? undefined : 'privacy-modal-title'}
            role="heading"
            aria-level={embedded ? 4 : 2}
            className={`m-0 font-display font-bold leading-[1.05] tracking-[-0.01em] ${embedded ? 'text-[28px] max-sm:text-[24px]' : 'text-[32px] max-sm:text-[28px]'}`}
          >
            {r('Tes données restent à toi', 'Vos données restent à vous')}
          </p>
          <p className="m-0 text-[15px] font-medium leading-[1.35] opacity-90">
            {APP_NAME} compte ses visites pour savoir ce qui sert vraiment et réparer ce qui casse
          </p>
        </div>

        {control ? <div className="w-full text-left">{control}</div> : null}

        <div className="grid w-full grid-cols-2 gap-x-5 gap-y-6 max-sm:grid-cols-1">
          {getSections(embedded).map((section) => (
            <div key={section.title} className="flex flex-col items-center gap-1.5">
              <span className="privacy-modal-emoji text-[44px] leading-none" aria-hidden="true">{section.emoji}</span>
              <p role="heading" aria-level={embedded ? 5 : 3} className="m-0 font-display text-[19px] font-bold leading-[1.1] tracking-[-0.01em]">
                {section.title}
              </p>
              <p className="m-0 text-[14px] font-medium leading-[1.35] opacity-80">
                {section.body()}
              </p>
            </div>
          ))}
        </div>

        {HAS_MAIL_PAGE ? (
          <section className="glass-solid glass--quiet flex w-full flex-col gap-3 corners-[20px] border px-5 py-5 text-left max-sm:px-4" aria-labelledby={embedded ? undefined : 'privacy-mail-title'}>
            <p
              id={embedded ? undefined : 'privacy-mail-title'}
              role="heading"
              aria-level={embedded ? 5 : 3}
              className="m-0 flex items-center gap-2.5 font-display text-[19px] font-bold leading-[1.1] tracking-[-0.01em]"
            >
              <span className="privacy-modal-emoji text-[28px] leading-none" aria-hidden="true">📬</span>
              {r('Tes mails', 'Vos mails')}
            </p>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              {mailRows().map((row) => (
                <li key={row.label} className="flex items-start gap-2 text-[14px] font-medium leading-[1.35]">
                  <Icon icon="ph:check" className="mt-[2px] size-[14px] shrink-0 opacity-80" aria-hidden="true" />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold">{row.label}</span>
                    <span className="opacity-80">{row.description}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-col items-center gap-3">
          {actions}
          <a
            href={PRIVACY_POLICY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-medium underline underline-offset-2 opacity-70 hover:opacity-100"
          >
            Politique de confidentialité
          </a>
          {ANALYTICS_DOC_URL ? (
            <a
              href={ANALYTICS_DOC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] font-medium underline underline-offset-2 opacity-70 hover:opacity-100"
            >
              Voir le détail de ce qui est collecté
            </a>
          ) : null}
        </div>
      </div>
    </>
  )
}

function PrivacyModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined
    // Capture phase so Escape closes only this modal, not the account modal below.
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="weather-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-backdrop p-5 animate-modal-backdrop-in max-sm:p-[14px]"
      onClick={(event) => {
        event.stopPropagation()
        onClose()
      }}
      role="presentation"
    >
      <section
        className="glass-solid glass--quiet modal-surface privacy-modal relative font-body w-[min(500px,100%)] max-h-[calc(var(--app-h)-40px)] overflow-y-auto overflow-x-hidden corners-[28px] border text-[#341200] animate-modal-card-in dark:text-[var(--color-text)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <CloseButton glass className="absolute top-3 right-3 z-10" onClick={onClose} />

        <PrivacyContent
          actions={(
            <LentButton className="px-7!" onClick={onClose}>
              Compris
            </LentButton>
          )}
        />
      </section>
    </div>
  )
}

export default PrivacyModal
