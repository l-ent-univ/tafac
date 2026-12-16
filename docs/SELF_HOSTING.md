# Auto-héberger Tafac avec Docker

> Tafac s'appelait auparavant l'ent. L'image Docker garde l'ancien nom (`ghcr.io/l-ent-univ/l-ent`) pour que les installations existantes continuent de recevoir les mises à jour.

Chaque merge sur `main` publie une release GitHub et une image Docker multi-architecture (amd64 et arm64) :

```
ghcr.io/l-ent-univ/l-ent:latest     # dernière version
ghcr.io/l-ent-univ/l-ent:0.4.1      # version précise
ghcr.io/l-ent-univ/l-ent:0.4        # dernière 0.4.x
```

L'image contient le serveur, la passerelle Rust de `back/` (un seul binaire), et la page, un seul build pour toutes les universités. Par défaut elle les sert toutes, comme tafac.fr (`MULTI_UNIVERSITY=1` : page neutre avec le choix de l'université, puis l'université de la session). Elle écoute sur le port 3000 et tourne avec un utilisateur non root (uid 1000, comme l'image Node d'avant : un volume `/app/data` qu'elle a créé reste accessible). Elle n'écrit sur le disque que dans `/app/data` (icônes automatiques des applications, voir plus bas ; et `tafac.db`, la base des bureaux des étudiants, à sauvegarder : [BDE.md](BDE.md#backups)), monté en volume par `docker-compose.yml`.

## Prérequis

- Un serveur avec Docker et Docker Compose.
- Un nom de domaine dont l'enregistrement A/AAAA pointe vers ce serveur.
- Les ports 80 et 443 ouverts : **HTTPS est obligatoire** (cookie de session `Secure`, PWA, service worker).

## Installation

1. Copier le dossier [`deploy/`](../deploy) sur le serveur.
2. Créer `.env` à partir de `deploy/example.env` et y mettre un secret de session :
   ```sh
   cp example.env .env
   echo "SESSION_SECRET=$(openssl rand -base64 32)" >> .env
   ```
   Le serveur refuse de démarrer sans ce secret. Gardez-le : le changer déconnecte tout le monde.
3. Remplacer `tafac.example.fr` par votre domaine dans `Caddyfile`. Caddy obtient et renouvelle le certificat TLS tout seul.
4. Lancer :
   ```sh
   docker compose up -d
   docker compose logs -f lent
   ```

Derrière un autre reverse proxy (nginx, Traefik…), il suffit de transmettre `X-Forwarded-Proto` et `X-Forwarded-Host` au conteneur.

### Une seule université

Pour une instance dédiée à votre université (pas de liste, sa config dès le chargement, ses textes SEO), dans `.env` :

```sh
MULTI_UNIVERSITY=0
UNIVERSITY=univ-rennes
```

Hors Docker : `npm ci && npm run build` (la page), `cargo build --release -p tafac-gateway` dans `back/` (le serveur), puis `SESSION_SECRET=… TAFAC_GATEWAY_DIST=dist TAFAC_GATEWAY_LISTEN=127.0.0.1:3000 UNIVERSITY=<id> back/target/release/tafac-gateway`, derrière un reverse proxy HTTPS. Le binaire et `dist/` suffisent, rien d'autre du dépôt.

## Mettre à jour

```sh
docker compose pull && docker compose up -d
```

Pour figer une version, remplacer `latest` par un numéro (`ghcr.io/l-ent-univ/l-ent:0.4.1`) dans `docker-compose.yml`. Les notes de chaque version sont sur la page [Releases](https://github.com/l-ent-univ/tafac/releases).

## Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `SESSION_SECRET` | Secret de session (au moins 32 octets) | **obligatoire** |
| `MULTI_UNIVERSITY` | `1` : toutes les universités (choix à la connexion) ; `0` : `UNIVERSITY` seule. Ancien nom : `MULTI_TENANT` | `1` dans l'image ; hors Docker, `1` sauf si `UNIVERSITY` est définie |
| `UNIVERSITY` | L'université servie (`MULTI_UNIVERSITY=0`), sinon celle par défaut : compte démo depuis la page neutre, anciennes adresses inconnues | `univ-rennes` |
| `UNIVERSITIES` | Universités servies (ids séparés par des virgules). Ancien nom : `TENANTS` | toutes |
| `POSTHOG_PROJECT_KEY` | Mesure d'audience anonyme ([ANALYTICS.md](ANALYTICS.md)) | désactivée |
| `TAFAC_GATEWAY_LISTEN` | Adresse et port d'écoute | `0.0.0.0:3000` dans l'image, `127.0.0.1:3100` sinon |
| `TAFAC_GATEWAY_DIST` | Le build de la page (`dist/`) | `/app/dist` dans l'image |
| `SESSION_SECRET_PREVIOUS` | Anciens secrets, séparés par des virgules, encore lus pendant un changement de `SESSION_SECRET` (les sessions restent ouvertes) | aucun |
| `DATA_DIR` | Dossier des icônes automatiques des applications et de `tafac.db`, la base des bureaux des étudiants ([BDE.md](BDE.md)) | `/app/data` dans l'image, `./data` sinon |
| `BDE_ENABLED` | `1` : les bureaux des étudiants sont ouverts ([BDE.md](BDE.md), « The switch »). Sinon rien d'eux ne répond ni ne s'affiche, et leur base n'est pas créée. Lu au démarrage du serveur | fermés |
| `TAFAC_ADMINS` | Premiers admins du panneau des BDE (`/bde/admin`) : `université:identifiant`, séparés par des virgules | aucun |
| `BDE_ATTENDANCE_SECRET` | Secret des « J'y vais » des événements de BDE (au moins 32 octets). À fixer une fois : le changer rend orphelins les « J'y vais » déjà gardés | `SESSION_SECRET` |
| `TRUST_PROXY` | Proxys dont l'en-tête `X-Forwarded-For` donne l'IP de l'étudiant (`true` : tous, `false` : aucun, un nombre : autant de proxys devant le serveur ; une liste d'adresses, qu'Express acceptait, n'est pas lue : le serveur le dit au démarrage et s'en tient aux réseaux privés) | adresses locales et privées (Caddy, réseau Docker) |

## Abonnements au planning

Quand un étudiant s’abonne à son planning (Réglages › Agenda), le serveur garde `$DATA_DIR/calendar-feeds/<empreinte du jeton>.ics` : l’emploi du temps seul, aucun compte ni identifiant. La page le renvoie quand l’étudiant ouvre Tafac ; il est effacé après 120 jours sans visite. L’adresse d’abonnement vaut mot de passe : évitez de journaliser les chemins `/__ent_auth/calendar/` sur votre proxy.

## Icônes automatiques des applications

Le serveur donne à chaque application du portail une icône et une couleur (voir [ADDING_A_UNIVERSITY.md](ADDING_A_UNIVERSITY.md#icônes-des-applications)) et mémorise ce choix pour que tous les étudiants d'une université voient la même tuile, d'un jour à l'autre. Pour les icônes, c'est la seule donnée que le serveur écrit :

- un fichier JSON par université : `$DATA_DIR/app-icons/<université>.json` (dans le conteneur : `/app/data/app-icons/univ-rennes.json`…), sur le volume `lent_data` ;
- par service : son identifiant de portail, le concept d'icône, la teinte, le titre et la date du premier passage. **Aucune donnée d'étudiant** : ce sont les mêmes services pour tout le monde ;
- écriture atomique (fichier temporaire puis renommage), 500 services au plus par université. Le compte démo n'y écrit rien : la page choisit elle-même les icônes de ses tuiles (`src/appIconPicks.js`), sans le serveur.

Sans volume, ou si le dossier n'est pas accessible en écriture, tout continue de fonctionner : les icônes sont choisies en mémoire (de façon déterministe) et un avertissement `[app-icons]` apparaît dans les logs ; elles ne sont simplement pas gardées d'un redémarrage à l'autre.

**Corriger ou réinitialiser** (le fichier est relu dès qu'il change, sans redémarrage) :

```sh
docker compose exec lent cat /app/data/app-icons/univ-rennes.json
docker compose exec lent vi /app/data/app-icons/univ-rennes.json   # ou docker cp aller-retour
```

```json
"moodle-foad": { "icon": "course", "color": "blue", "title": "Moodle - FOAD", "assignedAt": "2026-10-12" }
```

- **Changer une tuile** : remplacer `icon` par un autre concept (`library`, `sport`… : liste dans `src/appIconPicks.js`, dessiné dans le style de l'université) ou par un nom Iconify précis (`ph:basketball`, utilisé tel quel), et/ou `color` par une teinte (`red`, `orange`, `yellow`, `lime`, `green`, `teal`, `cyan`, `sky`, `blue`, `indigo`, `violet`, `fuchsia`, `pink`). Une entrée invalide est ignorée et choisie à nouveau.
- Le style d'icônes et le mode de couleur se règlent par université dans le code (`appIcons` dans `universities/<id>/shared.js`, voir [ADDING_A_UNIVERSITY.md](ADDING_A_UNIVERSITY.md#style-des-icônes-et-couleurs-serverjs--appicons)).
- **Refaire le choix d'un service** : supprimer son entrée. **Tout réinitialiser** : supprimer le fichier.
- Un fichier JSON illisible n'est jamais écrasé : le serveur passe en mémoire seule jusqu'à ce qu'il soit réparé.
- Les icônes faites main (`services.getAppIcon`, dans le code de l'université) restent prioritaires.

## Changer de domaine

Une PWA installée est liée à son domaine : déménager Tafac vers un nouveau domaine oblige les utilisateurs à réinstaller l'app et leur fait perdre leurs réglages locaux. Prévoir une période de transition où l'ancien domaine reste en ligne.

## Publication (mainteneurs)

Le workflow [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) :

- sur chaque pull request : lint, tests, build (un seul pour toutes les universités), tests du serveur (`cargo test` dans `back/`) et build Docker (sans publication) ;
- sur chaque push sur `main` : la même vérification, puis une release `vX.Y.Z` avec des notes générées depuis les PR, puis l'image Docker.

Le numéro de version suit les messages de commit depuis la dernière release : `feat` incrémente la mineure, `type!:` ou `BREAKING CHANGE` la majeure (la mineure tant qu'on est en 0.x), le reste le correctif. Une ligne `Release-As: x.y.z` dans l'un de ces commits impose la version (la plus récente l'emporte). Mettre `[skip release]` dans le message du commit de tête pour ne rien publier.

Après la toute première publication, rendre le paquet public : organisation GitHub → **Packages** → `l-ent` → **Package settings** → **Change visibility** → Public. Sinon il faut un `docker login ghcr.io` pour le télécharger.
