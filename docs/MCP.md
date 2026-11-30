# Serveur MCP : Tafac pour les agents IA

`mcp/tafac-mcp.js` est un serveur [MCP](https://modelcontextprotocol.io) qui donne à un agent (Claude Code, Claude Desktop, Cursor, Codex…) un accès **en lecture** à son propre compte Tafac : emploi du temps, notes, absences, échéances Moodle, applications, documents. Il parle à l'API de la page (`/__ent_auth/*`) de `https://tafac.fr` (ou d'une autre instance) avec le cookie de session, comme le fait le navigateur.

La messagerie n'est pas exposée : un mail reçu pourrait manipuler l'agent (lui faire transférer des données, envoyer des mails à la place de l'étudiant), et aucun outil n'écrit quoi que ce soit sur le compte.

## Installation, depuis Tafac

**Réglages › Agents IA** donne tout : les données à partager (une case par groupe) et les commandes à copier, pour l'instance ouverte et le système choisi.

1. Installer et se connecter, dans un terminal (Node.js 20 ou plus) :

   ```sh
   curl -fsSL --create-dirs -o ~/.tafac/tafac-mcp.mjs https://tafac.fr/tafac-mcp.mjs && node ~/.tafac/tafac-mcp.mjs login
   ```

   `tafac-mcp.mjs` est le serveur en un seul fichier, sans dépendance, construit par `npm run build` (`scripts/build-mcp.mjs`) et servi par l'instance comme le reste de la page. Relancer la commande le met à jour.

2. Brancher l'agent. Claude Code :

   ```sh
   claude mcp add tafac -- node ~/.tafac/tafac-mcp.mjs
   ```

   Les autres clients : `node ~/.tafac/tafac-mcp.mjs config` affiche le JSON à coller dans leurs serveurs MCP (`mcpServers`), avec les chemins absolus de cette machine (celui de Node compris : une application lancée depuis le Dock n'a pas le `PATH` du terminal).

`--only timetable,grades,…` (aux commandes `config` et du serveur) limite ce que l'agent peut lire. Groupes : `timetable`, `grades`, `absences`, `moodle`, `apps`, `documents` (`src/mcpSetup.js`, que la page et le serveur partagent).

Depuis ce dépôt, `node mcp/tafac-mcp.js` remplace `node ~/.tafac/tafac-mcp.mjs`.

## La connexion

`login` demande l'université, l'identifiant et le mot de passe de l'ENT (tapé sans écho), puis le code du second facteur si le CAS en demande un (taper `sms` ou `mail` pour en recevoir un). Le mot de passe est envoyé une seule fois à Tafac, jamais enregistré, et ne passe jamais par l'agent. Une autre instance que tafac.fr : `login --url https://…`, retenue ensuite.

La session est gardée dans `~/.config/tafac/mcp-session.json` (`%APPDATA%\tafac` sous Windows, ou `TAFAC_MCP_HOME`), lisible par l'utilisateur seul (`0600`). Elle dure tant que le CAS de l'université la garde (30 jours au plus). Une fois finie, les outils le disent à l'agent et il suffit de relancer `login`.

```sh
node ~/.tafac/tafac-mcp.mjs status    # qui est connecté
node ~/.tafac/tafac-mcp.mjs logout    # déconnexion de Tafac et du CAS, session effacée
```

| Variable | Rôle |
| --- | --- |
| `TAFAC_URL` | L'instance de Tafac, à la place de celle retenue au `login` (par défaut `https://tafac.fr`). HTTPS obligatoire, sauf `localhost`. Le cookie n'est envoyé qu'à l'instance qui l'a donné. |
| `TAFAC_MCP_ONLY` | Comme `--only`. |
| `TAFAC_MCP_HOME` | Dossier de la session. |
| `TAFAC_MCP_DOWNLOADS` | Dossier des documents téléchargés (par défaut `~/Downloads/Tafac`). Un fichier déjà là n'est jamais écrasé (`releve (2).pdf`). |
| `TAFAC_DEMO=1` | Le compte de démonstration, servi localement par `src/demoServer.js`, sans connexion. Pratique pour essayer. |

## Les outils

Tous en lecture seule (`readOnlyHint`).

| Outil | Groupe | Ce qu'il fait |
| --- | --- | --- |
| `tafac_account` | toujours | Université, identifiant, nom, mail (et certificat de scolarité disponible ou non, avec `documents`). |
| `tafac_timetable` | `timetable` | Cours entre deux dates (par défaut aujourd'hui et les 6 jours suivants) : son propre emploi du temps, ou celui de groupes, salles ou enseignants. |
| `tafac_timetable_search` | `timetable` | Trouver un groupe, une salle ou un enseignant pour `tafac_timetable`. |
| `tafac_grades` | `grades` | Relevé ScoDoc (B.U.T) : semestres, UE, ressources, SAÉ, évaluations, rangs, ECTS. |
| `tafac_grade_distribution` | `grades` | Répartition des notes de la promo sur une évaluation. |
| `tafac_department_message` | `grades` | Message du département affiché au-dessus du relevé. |
| `tafac_absences` | `absences` | Absences et retards, justifiés ou non, totaux et règles de justification. |
| `tafac_moodle_deadlines` | `moodle` | Devoirs, tests et forums Moodle à rendre. |
| `tafac_apps` | `apps` | Applications de l'ENT. |
| `tafac_download` | `grades`, `documents` | Relevé PDF (`grades`), certificat de scolarité et photo (`documents`), enregistrés dans le dossier des téléchargements. |

Ce que la page calcule elle-même (moyennes simulées, résumé du jour, export `.ics`) n'a pas d'outil : l'agent le refait à partir des données ci-dessus.

## Sécurité

- **Le mot de passe ne passe jamais par l'agent.** La connexion se fait uniquement dans un terminal, par l'étudiant. Aucun outil ne connecte.
- **Lecture seule, sans messagerie.** Aucun outil n'envoie, ne modifie ni ne supprime quoi que ce soit, et l'agent ne lit pas les mails : un texte écrit pour le manipuler n'a pas de chemin jusqu'à lui.
- **Le cookie de session vaut une session ouverte dans un navigateur** (messagerie comprise, même si l'agent n'y a pas accès). Il reste dans un fichier `0600` du dossier de configuration, n'est jamais montré à l'agent ni écrit dans les journaux, et n'est envoyé qu'à l'instance qui l'a donné, en HTTPS, sans suivre de redirection. `logout` le révoque côté CAS, et ne dit « déconnecté » que si Tafac a bien mis fin à la session (effacer le fichier ne révoque rien).
- **Pas de relais de connexion.** Le relais `/launch` de Tafac, qui ouvre les services de l'université déjà connecté, n'est pas exposé.
- **Le fichier servi** est construit par la CI avec le reste de la page, et vérifiable comme elle (`docs/VERIFYING.md`).
- Les limites de Tafac s'appliquent comme dans la page (tentatives de connexion notamment).

## Tests

`node --test tests/mcp.test.js` lance le serveur sur le compte de démonstration et appelle ses outils comme un client MCP, avec `--only`, et vérifie les commandes que donne Réglages › Agents IA.
