import { useEffect } from 'react'
import { APP_NAME } from '../seo'
import { useBdeEnabled } from '../useBdeEnabled'
import LandingHeader from './LandingHeader'

// Tafac's privacy policy (/confidentialite, src/privacyPolicy.js): public,
// signed in or out, the address given to the App Store. Each sentence says
// what the code does; check it again before changing a word:
//   the sign-in and the session       README.md « Sessions et données »,
//                                     back/ (the gateway), src-tauri/src/signin.rs
//   what the apps keep                src-tauri/src/head_start.rs,
//                                     notifications.rs, ios_widget.rs, secret.rs
//   the statistics                    docs/ANALYTICS.md, src/analytics.js
//   the outside services              src/useRepoContributors.js (GitHub),
//                                     src/iconBundle.js (Iconify), docs/MCP.md
//   the bureaux des étudiants         docs/BDE.md, back/crates/tafac-bde
//                                     (store.rs: what is kept; attendance.rs:
//                                     what a BDE reads of « J'y vais »),
//                                     deploy/backup-tafac-db.sh (how long a
//                                     backup lives: its BACKUP_KEEP)
// The responsible party and the hosting are the owner's answers (6 December
// 2026): the Papillon association, a server of Papillon's in France,
// Cloudflare in front of tafac.fr.

// The bureaux des étudiants are behind a switch of the server's
// (src/bdeEnabled.js, docs/BDE.md « The switch »). While it is closed the
// server keeps nothing of them, and the policy says nothing of them: it is
// the one of before them, word for word, with its date. Every passage about
// them below hangs on `bdeOpen`.
const UPDATED = '6 décembre 2026'
const UPDATED_WITH_BDE = '9 décembre 2026'
const CONTACT = 'tom@tomthings.fr'
const REPO_URL = 'https://github.com/l-ent-univ/tafac'
const ANALYTICS_DOC = `${REPO_URL}/blob/main/docs/ANALYTICS.md`
const VERIFYING_DOC = `${REPO_URL}/blob/main/docs/VERIFYING.md`
const HISTORY_URL = `${REPO_URL}/commits/main/src/components/PrivacyPolicyPage.jsx`

const LINK = 'font-semibold text-text underline decoration-text/30 underline-offset-[3px] hover:decoration-text'

function A({ href, children }) {
  const external = /^https?:/.test(href)
  return (
    <a href={href} className={LINK} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : null)}>
      {children}
    </a>
  )
}

function Section({ id, title, children }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="m-0 font-display text-[22px] font-bold leading-[1.15] tracking-[-0.01em] text-text max-sm:text-[20px]">
        {title}
      </h2>
      {children}
    </section>
  )
}

function H3({ children }) {
  return <h3 className="m-0 mt-1 font-body text-[16px] font-semibold leading-[1.3] text-text">{children}</h3>
}

function P({ children }) {
  return <p className="m-0">{children}</p>
}

function List({ children }) {
  return <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5 marker:text-text-50">{children}</ul>
}

const SUMMARY = [
  'Tafac n’a pas de compte à lui : vous vous connectez avec les identifiants de votre université',
  'Votre mot de passe n’est enregistré sur aucun serveur de Tafac. Dans les applis, il reste dans le trousseau de votre appareil',
  'Vos notes, mails, emploi du temps et absences ne sont pas enregistrés sur les serveurs de Tafac',
  'Des statistiques anonymes, sans cookie ni adresse IP, que vous pouvez couper à tout moment',
  'Ni publicité ni pistage, et rien n’est vendu',
]

const SUMMARY_BDE = 'Un « J’y vais » à un événement de BDE est gardé sans votre identifiant et effacé après l’événement'
// Where it stands among the others: after the grades, before the statistics.
const SUMMARY_BDE_AT = 3

// `onLogin`: the header's « Se connecter ».
function PrivacyPolicyPage({ onLogin }) {
  const bdeOpen = useBdeEnabled()
  const summary = bdeOpen ? [...SUMMARY.slice(0, SUMMARY_BDE_AT), SUMMARY_BDE, ...SUMMARY.slice(SUMMARY_BDE_AT)] : SUMMARY
  useEffect(() => {
    const previous = document.title
    document.title = `Politique de confidentialité – ${APP_NAME}`
    window.scrollTo(0, 0)
    return () => {
      document.title = previous
    }
  }, [])

  return (
    // A document to read and quote: its text can be selected (the app turns
    // selection off by default, src/index.css).
    <div className="flex min-h-screen select-text flex-col bg-bg">
      {/* The landing's header, its « Confidentialité » marked as this page. */}
      <LandingHeader onLogin={onLogin} page="privacy" />

      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-10 px-6 pt-8 pb-20 font-body text-[16px] font-medium leading-[1.6] text-text-70 max-sm:px-5 max-sm:pt-8">
        <div className="flex flex-col gap-3">
          <h1 className="m-0 font-display text-[40px] font-bold leading-[1.05] tracking-[-0.02em] text-text max-sm:text-[32px]">
            Politique de confidentialité
          </h1>
          <p className="m-0 text-[15px] text-text-60">
            Tafac sur tafac.fr et dans ses applis pour iPhone, Mac et Windows · Mise à jour le {bdeOpen ? UPDATED_WITH_BDE : UPDATED}
          </p>
        </div>

        <section aria-labelledby="en-bref" className="flex flex-col gap-3 rounded-[20px] border border-border/70 bg-widget-bg px-6 py-5 max-sm:px-5">
          <h2 id="en-bref" className="m-0 font-display text-[19px] font-bold leading-[1.2] text-text">En bref</h2>
          <List>
            {summary.map((line) => <li key={line}>{line}</li>)}
          </List>
        </section>

        <Section id="responsable" title="Qui est responsable">
          <P>
            Tafac est un projet étudiant de l’association Papillon (<A href="https://papillon.bzh">papillon.bzh</A>), responsable
            des traitements décrits ici. Pour toute question sur vos données : <A href={`mailto:${CONTACT}`}>{CONTACT}</A>.
          </P>
          <P>
            Tafac est indépendant et n’est affilié à aucune université. Chaque université reste responsable de ses propres
            services (connexion, ENT, emploi du temps, notes, messagerie, Moodle) et des données qu’elle y garde.
          </P>
          <P>
            Cette politique vaut pour tafac.fr et pour les applis Tafac publiées par Papillon. Le code de Tafac est libre : une
            copie hébergée par quelqu’un d’autre a ses propres règles.
          </P>
        </Section>

        <Section id="connexion" title="La connexion et votre session">
          <H3>Sur tafac.fr</H3>
          <P>
            Votre identifiant et votre mot de passe passent par le serveur de Tafac, qui les transmet au service de connexion
            (CAS) de votre université et peut s’en servir pendant la connexion pour ouvrir votre emploi du temps. Le mot de
            passe n’est ni enregistré, ni gardé dans la session, ni écrit dans un journal. Un code de double authentification
            est transmis de la même façon, sans être gardé.
          </P>
          <P>
            Une fois que vous êtes connecté, les cookies que votre université vous donne sont rangés dans un cookie de Tafac
            chiffré (AES-256-GCM), illisible par les scripts de la page (<code>HttpOnly</code>) et envoyé seulement en HTTPS.
            La session dure au plus 30 jours, souvent moins : votre université peut y mettre fin plus tôt.
          </P>

          <H3>Dans les applis</H3>
          <P>
            La partie serveur de Tafac tourne dans l’appli elle-même, sur votre appareil : l’appli parle directement à votre
            université, sans passer par le serveur de Tafac.
          </P>
          <P>
            Pour vous garder connecté quand la session de l’université expire, l’appli garde votre identifiant et votre mot de
            passe dans le trousseau du système (le trousseau d’Apple sur iPhone et Mac, le gestionnaire d’informations
            d’identification sur Windows) et s’en sert seulement pour se reconnecter à votre université. Ils sont effacés quand
            vous vous déconnectez, quand l’université les refuse ou quand un autre compte se connecte. Avec la double
            authentification, rien n’est gardé : vous devez vous reconnecter vous-même.
          </P>
          <P>
            Sur iPhone, l’appli peut vous proposer d’enregistrer vos identifiants pour tafac.fr dans les mots de passe de
            l’iPhone. Si vous acceptez, c’est Apple qui les garde.
          </P>

          <H3>Le compte de démonstration</H3>
          <P>Ses données sont inventées et ne quittent pas votre appareil : rien n’est envoyé ni mesuré.</P>
        </Section>

        <Section id="serveur" title="Ce que fait le serveur de Tafac">
          <P>
            Sur tafac.fr, chaque demande (notes, emploi du temps, mails, Moodle, absences, documents) est relayée par le
            serveur vers les services de votre université, avec votre session. Les réponses ne sont pas écrites sur disque.
            Certaines restent en mémoire pendant votre session pour aller plus vite, comme la connexion au webmail et la
            dernière liste de mails, et s’effacent à la déconnexion. Les pièces jointes passent sans être gardées.
          </P>
          <P>
            Les brouillons et la signature de vos mails sont enregistrés dans votre compte de messagerie de l’université, pas
            par Tafac.
          </P>
          <P>
            Le serveur ne tient pas de journal des requêtes. Il note seulement des messages techniques, comme « session
            expirée », sans votre identifiant.{' '}
            {bdeOpen
              ? 'Il n’écrit sur disque que deux choses : les icônes choisies pour les applications de l’ENT, les mêmes pour tous les étudiants d’une université, et les données des bureaux des étudiants, décrites ci-dessous.'
              : 'La seule chose qu’il écrit sur disque, ce sont les icônes choisies pour les applications de l’ENT, les mêmes pour tous les étudiants d’une université.'}
          </P>
        </Section>

        {bdeOpen ? (
        <Section id="bde" title="Les bureaux des étudiants (BDE)">
          <P>
            Sur tafac.fr, le bureau des étudiants de votre formation ou de votre établissement peut avoir sa page, « Vie
            étudiante », et ses événements dans votre emploi du temps. Les applis ne les affichent pas encore. Pour trouver
            votre BDE, la page envoie au serveur votre établissement et votre formation (par exemple « BUT MMI », d’après le
            groupe choisi dans Tafac). Le serveur s’en sert pour répondre et ne les garde pas.
          </P>

          <H3>Ce que publie un BDE</H3>
          <P>
            Ce qu’un BDE met sur sa page est visible des étudiants connectés à Tafac : son nom, son logo, sa présentation, sa
            photo de couverture, sa couleur, la police de son titre, son compte Instagram et ses événements (titre, dates,
            lieu, description). Pour chaque événement, Tafac garde aussi l’identifiant de la personne qui l’a créé. Il n’est
            jamais affiché.
          </P>

          <H3>Les rôles</H3>
          <P>
            Les responsables, secrétaires et membres d’un BDE et les admins de Tafac ont un rôle. Pour chaque rôle, Tafac
            garde l’université et l’identifiant de la personne, le BDE concerné, qui lui a donné ce rôle et quand. Les admins
            voient toute cette liste ; les responsables d’un BDE voient l’identifiant et le rôle de chaque personne de leur
            BDE. Un rôle retiré est effacé. Une équipe se rejoint aussi par un lien d’invitation : Tafac garde le lien, le
            rôle qu’il donne, qui l’a créé, sa date de fin (7 jours) et combien de personnes l’ont utilisé, jusqu’à ce qu’il
            expire ou soit remplacé.
          </P>

          <H3>« J’y vais »</H3>
          <P>
            Quand vous dites « J’y vais » à un événement, Tafac n’enregistre pas votre identifiant. Il garde une empreinte,
            calculée à partir de l’événement, de votre université, de votre identifiant et d’une clé que seul le serveur
            détient, ainsi que le jour où vous l’avez dit. L’empreinte est différente pour chaque événement : rien ne relie
            deux de vos « J’y vais » dans ce que Tafac garde.
          </P>
          <P>
            Pour un événement ouvert à tout l’établissement, Tafac garde en plus votre formation, celle du groupe choisi dans
            Tafac. C’est la page qui l’envoie : le serveur ne la vérifie pas auprès de votre université.
          </P>
          <P>Le BDE qui organise l’événement et les admins de Tafac voient des nombres, jamais des noms :</P>
          <List>
            <li>Le nombre de participants, exact et à jour, même s’il n’y en a qu’un ou deux</li>
            <li>Pour un événement ouvert à tout l’établissement, le nombre de participants par formation</li>
            <li>Le nombre de « J’y vais » par jour</li>
          </List>
          <P>
            Les nombres par formation et par jour ne sont montrés que par groupes d’au moins trois : un groupe plus petit est
            compté avec d’autres, ou seulement signalé comme « moins de 3 ». Les autres étudiants ne voient pas combien de
            personnes y vont.
          </P>
          <P>
            Sans la clé du serveur, l’empreinte ne permet pas de retrouver votre identifiant. Avec cette clé et la base, on
            pourrait vérifier si un identifiant donné a dit « J’y vais » à un événement : c’est ainsi que Tafac vous réaffiche
            votre choix. Seules les personnes qui administrent le serveur ont accès aux deux, et Tafac n’a aucune fonction qui
            donne la liste des participants.
          </P>
          <P>
            Vous pouvez retirer votre « J’y vais » à tout moment : l’empreinte est aussitôt effacée. Sinon, elle est effacée
            après la fin de l’événement.
          </P>

          <H3>Sauvegardes</H3>
          <P>
            Les données des BDE sont sauvegardées chaque jour. Une sauvegarde est gardée 14 jours au plus : ce qui est
            effacé entre-temps, un rôle ou un « J’y vais », y reste jusque-là.
          </P>
        </Section>
        ) : null}

        <Section id="appareil" title="Ce qui reste sur votre appareil">
          <List>
            <li>
              Vos réglages : thème, couleurs, fond d’écran, groupe d’emploi du temps, cartes de l’accueil. Une image de fond ou
              une photo de profil que vous ajoutez reste sur l’appareil et n’est envoyée nulle part
            </li>
            <li>
              Des copies de ce que Tafac a affiché (notes, emploi du temps, prochain cours
              {bdeOpen ? ', votre BDE et ses événements avec vos « J’y vais »' : ''}), pour s’ouvrir vite. Elles sont
              effacées à la déconnexion
            </li>
            <li>
              Dans l’appli iPhone : les dernières réponses de l’accueil (votre compte, votre photo, les cartes) pour l’afficher
              dès l’ouverture, vos prochains cours pour le widget, et vos choix de notifications avec ce que vous avez déjà vu.
              Tout est effacé quand vous vous déconnectez
            </li>
            <li>
              Les notifications sont vérifiées par l’appli, en arrière-plan, auprès de votre université, et créées sur votre
              iPhone : aucun serveur ne les envoie
            </li>
          </List>
          <P>Tafac ne dépose aucun cookie de suivi. Le seul cookie de tafac.fr est celui de votre session.</P>
        </Section>

        <Section id="statistiques" title="Statistiques anonymes">
          <P>Tafac compte ses visites pour savoir ce qui sert et réparer ce qui casse.</P>
          <H3>Ce qui est envoyé</H3>
          <List>
            <li>Les pages et fonctions utilisées, par exemple « Mes notes ouverte » ou « mail envoyé »</li>
            <li>Le temps de chargement, en tranches (moins d’une seconde, moins de trois…)</li>
            <li>Le type d’erreur quand quelque chose ne charge pas (réseau, délai dépassé…), jamais son message</li>
            <li>
              Le contexte : téléphone, tablette ou ordinateur, famille de navigateur, site ou appli, langue, université,
              établissement, et formation (par exemple « BUT MMI », jamais l’année, le TD ou le TP)
            </li>
          </List>
          <H3>Ce qui n’est jamais envoyé</H3>
          <P>
            Identifiant, nom, adresse mail, numéro étudiant, notes ou moyennes, objet, contenu ou destinataires des mails,
            cours, salles, enseignants, absences, textes recherchés, adresses des pages, adresse IP, position.
          </P>
          <H3>Comment</H3>
          <P>
            Chaque jour, un identifiant anonyme est calculé à partir de votre session avec un secret tiré au hasard, gardé en
            mémoire seulement et remplacé le lendemain. On compte ainsi des visites par jour, sans pouvoir relier deux jours ni
            remonter jusqu’à vous.
          </P>
          <P>
            Les statistiques vont à PostHog, hébergé dans l’Union européenne. Sur tafac.fr, le serveur filtre les événements et
            les envoie lui-même : PostHog ne voit pas votre adresse IP. Dans les applis, l’appli les envoie, et PostHog est
            réglé pour ne pas garder l’adresse IP. Il n’y a ni cookie, ni profil, ni enregistrement de vos sessions, ni carte
            des clics. Les statistiques sont gardées 25 mois au plus.
          </P>
          <P>
            Cette mesure d’audience suit les conditions de la CNIL pour être dispensée de consentement. Elle est active par
            défaut et se coupe dans <strong className="font-semibold text-text">Réglages › Confidentialité › Statistiques anonymes</strong> :
            plus rien n’est envoyé. Le compte de démonstration n’est jamais mesuré. La liste complète des événements est
            publique : <A href={ANALYTICS_DOC}>docs/ANALYTICS.md</A>.
          </P>
        </Section>

        <Section id="services" title="Les services utilisés">
          <List>
            <li>
              <strong className="font-semibold text-text">Votre université</strong> : connexion, ENT, emploi du temps, notes,
              messagerie, Moodle. Tafac les utilise avec votre session ; leurs propres règles s’appliquent
            </li>
            <li>
              <strong className="font-semibold text-text">Hébergement</strong> : le serveur de tafac.fr est un serveur de
              l’association Papillon, en France
            </li>
            <li>
              <strong className="font-semibold text-text">Cloudflare</strong> (Cloudflare, Inc.) : le réseau par lequel passe
              tafac.fr, pour son certificat HTTPS et sa protection. Il reçoit le trafic du site, connexion comprise, avant de le
              transmettre au serveur par un tunnel chiffré. Cela concerne le site, ainsi que les mises à jour et les réglages que
              les applis demandent à tafac.fr, pas ce que les applis échangent avec votre université. Cloudflare est une société
              américaine : ses transferts hors de l’Union européenne reposent sur le cadre de protection des données
              UE–États-Unis
            </li>
            <li>
              <strong className="font-semibold text-text">PostHog</strong> (cloud européen) : les statistiques anonymes,
              ci-dessus
            </li>
            <li>
              <strong className="font-semibold text-text">GitHub</strong> : les applis Mac et Windows y téléchargent leurs
              mises à jour, et « À propos » y demande la liste des contributeurs depuis votre appareil. GitHub voit alors votre
              adresse IP
            </li>
            <li>
              <strong className="font-semibold text-text">Iconify</strong> : une icône que Tafac n’embarque pas est demandée à
              Iconify depuis votre appareil, ce qui reste rare
            </li>
            {bdeOpen ? (
            <li>
              <strong className="font-semibold text-text">Instagram</strong> (Meta) : quand un BDE indique son compte, le
              serveur de Tafac va chercher ses derniers posts avec un compte Instagram de Tafac, et vous les montre depuis
              tafac.fr. Instagram ne reçoit rien de vous, sauf si vous ouvrez un post : vous êtes alors sur Instagram
            </li>
            ) : null}
            {bdeOpen ? (
            <li>
              <strong className="font-semibold text-text">Google Fonts</strong> (Google) : la police du titre d’une page de
              BDE est téléchargée par le serveur de Tafac, puis servie par tafac.fr. Votre appareil ne demande rien à Google,
              et aucune donnée d’étudiant ne lui est envoyée
            </li>
            ) : null}
            <li>
              <strong className="font-semibold text-text">Apple</strong> : l’App Store, et les mots de passe de l’iPhone si
              vous choisissez d’y enregistrer les vôtres
            </li>
            <li>
              <strong className="font-semibold text-text">Un agent IA, si vous en branchez un</strong> (Réglages › Agents IA,
              sur ordinateur, une option avancée) : les données que vous choisissez de partager vont à cet agent et à son
              éditeur, selon leurs règles. Sa session Tafac est gardée sur votre ordinateur
            </li>
          </List>
        </Section>

        <Section id="durees" title="Combien de temps">
          <List>
            <li>Session sur tafac.fr : 30 jours au plus, souvent moins</li>
            <li>Mot de passe dans les applis : jusqu’à votre déconnexion</li>
            <li>Données de l’université sur le serveur : en mémoire, le temps de votre session</li>
            <li>Copies sur votre appareil : jusqu’à votre déconnexion</li>
            {bdeOpen ? <li>Pages et événements des BDE : jusqu’à leur suppression par le BDE ou un admin</li> : null}
            {bdeOpen ? <li>Rôles des BDE : jusqu’à leur retrait</li> : null}
            {bdeOpen ? <li>« J’y vais » : jusqu’à ce que vous le retiriez, sinon jusqu’à la fin de l’événement</li> : null}
            {bdeOpen ? <li>Sauvegardes des données des BDE : 14 jours au plus</li> : null}
            <li>Statistiques anonymes : 25 mois au plus</li>
          </List>
        </Section>

        <Section id="droits" title="Vos droits">
          <P>
            Vous pouvez demander l’accès à vos données, leur rectification, leur effacement, la limitation de leur traitement
            ou vous y opposer, et les recevoir dans un format lisible (RGPD, articles 15 à 21). Écrivez à{' '}
            <A href={`mailto:${CONTACT}`}>{CONTACT}</A>.
          </P>
          <P>
            Tafac ne garde presque rien vous concernant : vous déconnecter efface votre session et les copies de votre
            appareil. Vos notes, mails et emploi du temps sont chez votre université, qui répond aux demandes qui les
            concernent. Les statistiques ne peuvent pas être reliées à vous.
            {bdeOpen
              ? ' Un « J’y vais » se retire dans Tafac, à tout moment. Si vous avez un rôle dans un BDE, ou si vous y avez créé des événements, écrivez-nous pour y accéder ou les faire effacer.'
              : ''}
          </P>
          <P>
            Si vous pensez que vos droits ne sont pas respectés, vous pouvez saisir la CNIL (<A href="https://www.cnil.fr">cnil.fr</A>).
          </P>
        </Section>

        <Section id="securite" title="Sécurité">
          <P>
            Tout passe en HTTPS, la session est chiffrée et le mot de passe n’est jamais gardé par le serveur. Le code de
            Tafac est libre (AGPL-3.0) et public sur <A href={REPO_URL}>GitHub</A>, et ce que sert tafac.fr peut être comparé
            au code publié (<A href={VERIFYING_DOC}>docs/VERIFYING.md</A>).
          </P>
        </Section>

        <Section id="changements" title="Changements">
          <P>
            La date en haut de la page dit quand cette politique a changé pour la dernière fois. Chaque modification est
            visible dans l’<A href={HISTORY_URL}>historique du code</A>.
          </P>
        </Section>
      </main>
    </div>
  )
}

export default PrivacyPolicyPage
