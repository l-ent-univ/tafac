# Serveur MCP : Tafac pour les agents IA

`mcp/tafac-mcp.js` est un serveur [MCP](https://modelcontextprotocol.io) qui donne à un agent (Claude Code, Claude Desktop, Cursor, Codex…) un accès **en lecture** à son propre compte Tafac : emploi du temps, notes, absences, échéances Moodle, applications, documents. Il parle à l'API de la page (`/__ent_auth/*`) de `https://tafac.fr` (ou d'une autre instance) avec une session à lui, que la passerelle limite à la lecture.

La messagerie n'est pas exposée : un mail reçu pourrait manipuler l'agent (lui faire transférer des données, envoyer des mails à la place de l'étudiant), et aucun outil n'écrit quoi que ce soit sur le compte.

## En ligne : le connecteur distant (Claude, ChatGPT…)

La passerelle sert aussi le MCP en HTTP, pour les agents qui tournent dans le cloud (claude.ai, ChatGPT…) (`back/crates/tafac-gateway/src/mcp.rs`) : `https://tafac.fr/mcp`, avec OAuth 2.1 (découverte RFC 9728 et RFC 8414, enregistrement dynamique RFC 7591, PKCE S256, `iss` de la RFC 9207). Rien à installer.

**Réglages › Agents IA › Connecter à Claude / à ChatGPT** copie l'adresse et ouvre les connecteurs de l'agent (aucun n'a de lien pour ajouter un connecteur tout seul) : on la colle, puis l'agent envoie l'étudiant sur `/oauth/authorize`.

- **L'autorisation se fait depuis la session de la page**, sans mot de passe : l'étudiant connecté sur tafac.fr voit qui demande et ce qui sera lu, puis « Autoriser ». Pas connecté : la page le lui dit, il se connecte dans un autre onglet et revient. Le formulaire vérifie l'en-tête `Origin`, la page ne s'affiche pas dans un cadre, et le cookie de session (`SameSite=Lax`) ne part pas avec le formulaire d'un autre site.
- **Le jeton est une session de lecture** faite de celle de l'étudiant : ses cookies de l'université, un nouvel identifiant, `scope: "read"`. La passerelle lui refuse donc tout sauf la lecture, comme au serveur local. `/mcp` n'accepte qu'une session de lecture, jamais une session complète.
- **Les codes** vont seulement aux adresses de retour des agents connus : Claude (`https://claude.ai/api/mcp/auth_callback`, `https://claude.com/…`), ChatGPT (`https://chatgpt.com/connector_platform_oauth_redirect` et `https://chatgpt.com/connector/oauth/<id>`), et `localhost` pour un agent de l'ordinateur. Un autre agent a besoin que son adresse soit ajoutée (`agent_of` dans `mcp.rs`). Ils servent une fois, pendant 2 minutes, et sont gardés en mémoire du processus (un redémarrage oblige à autoriser de nouveau).
- **Fin de l'accès** : le jeton dure tant que la session (30 jours au plus). Une déconnexion sur la page déconnecte aussi du CAS, ce qui met fin au jeton. L'agent reçoit alors `401` et redemande l'autorisation. Il n'y a pas de jeton de rafraîchissement. Retirer le connecteur dans l'agent coupe aussi l'accès.
- **Les outils** sont ceux du serveur local, sauf `tafac_download` (il n'y a pas de disque où enregistrer). `tafac_absences` donne les absences telles que ScoDoc les envoie, avec ses totaux et les règles du département (en HTML) : c'est l'agent qui les résume. `tafac_department_message` renvoie le message en HTML. Les cases « Données partagées » ne s'appliquent pas ici : on désactive les outils dans les réglages du connecteur, chez l'agent.

## Installation, depuis Tafac

**Réglages › Agents IA** donne tout : les données à partager (une case par groupe, seulement ceux que l'étudiant a) et les commandes à copier, pour l'instance ouverte et le système choisi (macOS/Linux, ou Windows dans PowerShell). L'onglet est caché tant que **Réglages › À propos › Paramètres avancés** n'est pas activé (gardé sur l'appareil), et il n'est pas dans l'app iOS ni pour le compte de démonstration.

1. **Installer ou mettre à jour** (Node.js 20 ou plus) :

   ```sh
   curl -fsSL --create-dirs -o ~/.tafac/tafac-mcp.mjs.new https://tafac.fr/tafac-mcp.mjs && echo "<sha256>  $HOME/.tafac/tafac-mcp.mjs.new" | shasum -a 256 -c - && mv ~/.tafac/tafac-mcp.mjs.new ~/.tafac/tafac-mcp.mjs
   ```

   `tafac-mcp.mjs` est le serveur en un seul fichier, sans dépendance, construit avant la page par `npm run build` (`scripts/build-mcp.mjs`). `vite.config.js` le met dans le build et donne son sha256 à la page : la commande vérifie le fichier téléchargé avant de remplacer quoi que ce soit. Un serveur ou un réseau qui enverrait au terminal un autre fichier qu'à la page est donc arrêté. La passerelle le sert toujours frais, pour que fichier et empreinte ne se décalent pas.

2. **Se connecter** : `node ~/.tafac/tafac-mcp.mjs login --url https://tafac.fr --university univ-rennes` (voir « La connexion »).

3. **Brancher l'agent.** Claude Code, pour tous les dossiers et à la place d'une configuration précédente (un changement de données partagées s'applique ainsi) :

   ```sh
   claude mcp remove -s user tafac 2>/dev/null; claude mcp add -s user tafac -- node ~/.tafac/tafac-mcp.mjs
   ```

   Les autres clients : `node ~/.tafac/tafac-mcp.mjs config` affiche le JSON à coller dans leurs serveurs MCP (`mcpServers`), avec les chemins absolus de cette machine (celui de Node compris : une application lancée depuis le Dock n'a pas le `PATH` du terminal).

`--only timetable,grades,…` (aux commandes `config` et du serveur) limite ce que l'agent peut lire. Groupes : `timetable`, `grades`, `absences`, `moodle`, `apps`, `documents` (`src/mcpSetup.js`, que la page et le serveur partagent). Un `--only` vide ou sans valeur est refusé, jamais lu comme « tout ».

Depuis ce dépôt, `node mcp/tafac-mcp.js` remplace `node ~/.tafac/tafac-mcp.mjs`.

## La connexion

`login` se connecte à l'instance de `--url` (sinon tafac.fr, jamais la dernière utilisée), qu'il affiche avant de demander quoi que ce soit, puis à l'université de `--university` (sinon il la demande). Il demande l'identifiant et le mot de passe de l'ENT (tapé sans écho), puis le code du second facteur si le CAS en demande un (taper `sms` ou `mail` pour en recevoir un). Le mot de passe n'est jamais enregistré et ne passe jamais par l'agent. Il est envoyé à Tafac à chaque étape de la connexion (une fois, plus une par code demandé ou saisi), jamais sur une redirection.

La session demandée est une session de lecture (`scope: "read"`, voir « Sécurité »). Une instance dont la passerelle ne connaît pas encore ces sessions en donne une complète, sans le dire : `login` prévient alors.

La session est gardée dans `~/.config/tafac/mcp-session.json` (`%APPDATA%\tafac` sous Windows, ou `TAFAC_MCP_HOME`), lisible par l'utilisateur seul (`0600`). Une nouvelle connexion met fin à la précédente. La session dure tant que le CAS de l'université la garde (30 jours au plus). Une fois finie, les outils le disent à l'agent et il suffit de relancer `login`. Le serveur relit l'instance à chaque question : une connexion faite après son démarrage est prise en compte.

```sh
node ~/.tafac/tafac-mcp.mjs status    # qui est connecté, et si la session est en lecture seule
node ~/.tafac/tafac-mcp.mjs logout    # déconnexion de Tafac et du CAS, session effacée
```

| Variable | Rôle |
| --- | --- |
| `TAFAC_URL` | L'instance de Tafac, comme `--url`. HTTPS obligatoire, sauf `localhost` (une passerelle de développement, dont le cookie s'appelle `lent_session`). Le cookie n'est envoyé qu'à l'instance qui l'a donné. |
| `TAFAC_MCP_ONLY` | Comme `--only`. |
| `TAFAC_MCP_HOME` | Dossier de la session. |
| `TAFAC_MCP_DOWNLOADS` | Dossier des documents téléchargés (par défaut `~/Downloads/Tafac`). Un fichier déjà là n'est jamais écrasé (`releve (2).pdf`). |
| `TAFAC_DEMO=1` | Le compte de démonstration, servi localement par `src/demoServer.js`, sans connexion. Pratique pour essayer. |

## Les outils

Tous en lecture seule (`readOnlyHint`). Une réponse de plus de 150 000 caractères est refusée avec un message qui demande moins (une période plus courte, un semestre).

| Outil | Groupe | Ce qu'il fait |
| --- | --- | --- |
| `tafac_account` | toujours | Université, identifiant, nom, mail (et certificat de scolarité disponible ou non, avec `documents`). |
| `tafac_timetable` | `timetable` | Cours entre deux dates (par défaut aujourd'hui et les 6 jours suivants), aux heures de l'université (`Europe/Paris`, décalage compris) : son propre emploi du temps, ou celui de groupes, salles ou enseignants. |
| `tafac_timetable_search` | `timetable` | Trouver un groupe, une salle ou un enseignant pour `tafac_timetable`. |
| `tafac_grades` | `grades` | Relevé ScoDoc (B.U.T) : semestres, UE, ressources, SAÉ, évaluations, rangs, ECTS (sans les réglages et la session de ScoDoc). |
| `tafac_grade_distribution` | `grades` | Répartition des notes de la promo sur une évaluation. |
| `tafac_department_message` | `grades` | Message du département affiché au-dessus du relevé. |
| `tafac_absences` | `absences` | Absences et retards, justifiés ou non, totaux et règles de justification. |
| `tafac_moodle_deadlines` | `moodle` | Devoirs, tests et forums Moodle à rendre, avec leur adresse sur Moodle. |
| `tafac_apps` | `apps` | Applications de l'ENT. |
| `tafac_download` | `grades`, `documents` | Relevé PDF (`grades`), certificat de scolarité et photo (`documents`), enregistrés dans le dossier des téléchargements. |

Ce que la page calcule elle-même (moyennes simulées, résumé du jour, export `.ics`) n'a pas d'outil : l'agent le refait à partir des données ci-dessus.

## Sécurité

- **Le mot de passe ne passe jamais par l'agent.** La connexion se fait uniquement dans un terminal, par l'étudiant. Aucun outil ne connecte.
- **Ce que l'agent lit part chez son fournisseur** (Anthropic, OpenAI…) : c'est ainsi qu'il répond. L'onglet le dit, et ne partage que ce que l'étudiant coche.
- **Une session de lecture.** Un agent qui a un shell (Claude Code, Codex, Cursor) peut lire le fichier de session : `0600` n'arrête que les autres utilisateurs de la machine. La passerelle elle-même limite donc cette session à la lecture : messagerie, relais `/launch` (qui ouvre les services de l'université déjà connecté) et toute autre route lui sont refusés (`403 read_only_session`), quel que soit le client qui la présente. Un agent manipulé n'en tire rien de plus que ce que ses outils lisent déjà. Sur une instance qui ne connaît pas encore ces sessions, `login` prévient que la session est complète.
- **Lecture seule, sans messagerie, côté serveur MCP aussi.** Aucun outil n'envoie, ne modifie ni ne supprime quoi que ce soit, et l'agent ne lit pas les mails. Les textes écrits par d'autres qu'il lit (descriptions de cours, titres Moodle, message du département) lui sont signalés comme des données, pas des instructions.
- **Le cookie** n'est jamais écrit dans les réponses des outils ni dans les journaux. Il n'est envoyé qu'à l'instance qui l'a donné, en HTTPS, sans suivre de redirection, et il est écrit d'un bloc, sans fichier temporaire laissé derrière. `logout` le révoque côté CAS, et ne dit « déconnecté » que si Tafac a bien mis fin à la session (effacer le fichier ne révoque rien).
- **Le fichier installé** est vérifié contre l'empreinte que donne la page (voir « Installation »). La page est elle-même vérifiable (`docs/VERIFYING.md`).
- Les limites de Tafac s'appliquent comme dans la page (tentatives de connexion notamment).

## Tests

`node --test tests/mcp.test.js` lance le serveur sur le compte de démonstration et appelle ses outils comme un client MCP. Il vérifie aussi `--only` (jamais élargi) et les commandes que donne Réglages › Agents IA. Les sessions de lecture sont testées côté passerelle (`back/`).
