# Cahier des Charges & Dossier de Conception Technique — TaskFlow CI/CD

**Projet :** TaskFlow CI/CD — application web collaborative de gestion de tâches, conteneurisée et déployée en continu **Version :** 2.0 (révision DevOps) · **Date :** 25 novembre 2026 · **Statut :** à valider avant le démarrage du Jalon 0

---

## Partie 0 : Synthèse des changements (v1 → v2)

Cette version corrige les incohérences relevées lors de la revue de la v1, comble les manques d’exploitation (cible de déploiement, rollback, migrations, sauvegardes) et fait de la dimension **collaborative** une fonctionnalité réelle (comptes, projets partagés, assignation) au lieu d’un simple qualificatif.

| # | Constat sur la v1 | Décision en v2 | Section |
| --- | --- | --- | --- |
| 1 | Nginx non-root incompatible avec le port 80 ; ports 80 / 8080 mélangés | Image `nginx-unprivileged`, écoute interne **8080**, un seul port documenté (`HTTP_PORT`, 8080 par défaut) | 2.6 |
| 2 | Déclencheurs CI ambigus | `pull_request` vers `main` + `push` sur `main`, rien d’autre | 3.3 |
| 3 | Images poussées sur chaque PR | Les PR **construisent et scannent** sans publier ; seul le `push` sur `main` publie | 3.3 |
| 4 | Déclencheur CD double | Un seul : `workflow_run` du CI réussi sur `main`, code figé sur `head_sha` | 3.4 |
| 5 | EF-04 ambigu (« booléen ou bascule ») | `PATCH` explicite : `done` booléen strict, pas de bascule implicite ; cas `400` ajouté | 1.5 |
| 6 | « Collaboratif » sans utilisateurs | Comptes, projets partagés, membres, assignation, synchronisation | 1.3 – 1.6 |
| 7 | Versions obsolètes (Node 20 en fin de vie) | Node.js 24 LTS, React 19 ; versions à revalider au Jalon 0 | 2.1 |
| 8 | Cible de déploiement non définie | VPS Linux + Docker, déploiement par SSH, GitHub Environment `production` | 3.4 |
| 9 | Authentification à GHCR côté serveur | `GITHUB_TOKEN` éphémère transmis par le pipeline (aucun PAT stocké) | 3.4 |
| 10 | Mécanisme de rollback non décrit | Fichiers d’état `.deployed_tag` / `.previous_tag`, script `deploy.sh`, premier déploiement traité | 3.5 |
| 11 | Pas de gestion des évolutions du schéma | Migrations versionnées (`node-pg-migrate`), service `migrate` one-shot, règle *expand / contract* | 2.3, 3.5 |
| 12 | Aucune sauvegarde malgré « sans perte de données » | `pg_dump` avant chaque déploiement, 7 sauvegardes conservées, restauration testée | 3.7 |
| 13 | Healthchecks et ordre de démarrage incomplets | Healthcheck sur chaque service, `depends_on` conditionnel | 2.6 |
| 14 | Smoke test trop court et trop faible | 12 essais × 5 s ; vérification de la **version déployée**, de l’interface et de la couche d’authentification | 3.5 |
| 15 | Aucune sécurité de la chaîne logicielle | Trivy, `npm audit`, Dependabot, CodeQL, secret scanning, `helmet`, limitation de débit | 1.8, 3.3 |
| 16 | Ni contrôle de concurrence ni délais | `concurrency` et `timeout-minutes` sur tous les workflows | 3.3, 3.4 |
| 17 | Couverture de tests non mesurable | Seuils chiffrés (80 % backend, 70 % frontend) bloquants en CI | 1.8 |
| 18 | Contrat d’API et format d’erreur non définis | Format d’erreur unique, schéma de `/api/health`, fichier OpenAPI | 1.7 |
| 19 | « Temps réel » non quantifié | Statut : 30 s ; synchronisation des tâches : 10 s (pause si onglet masqué) | 1.6 |
| 20 | Pas d’observabilité | Logs JSON (pino), identifiant de requête, rotation des logs Docker | 1.8 |
| 21 | Répartition des secrets floue | Secrets d’exécution **uniquement sur le serveur** ; GitHub ne détient que les secrets de déploiement | 3.6 |
| 22 | Ni traçabilité, ni risques, ni hors-périmètre | Périmètre explicite, matrice de traçabilité, registre des risques, plan par jalons estimé | 1.4, 4.1 – 4.5 |

---

## Partie 1 : Cahier des Charges Fonctionnel et Opérationnel

### 1.1 Contexte et vision

Ce projet est un cas d’étude **DevOps / CI/CD** complet, fidèle aux pratiques de l’industrie : un produit volontairement modeste, mais exploité *comme un vrai service*. L’effort d’ingénierie porte sur :

- la **qualité et la testabilité** du code (tests unitaires, d’intégration, analyse statique, seuils de couverture) ;
- la **reproductibilité** des environnements (Docker, Compose, migrations versionnées) ;
- l’**automatisation de bout en bout** : du commit à la production, avec vérification post-déploiement, sauvegarde et retour arrière ;
- la **sécurité de la chaîne de livraison** (secrets, images, dépendances).

**TaskFlow** est un gestionnaire de tâches **collaboratif** : des utilisateurs authentifiés créent des **projets**, y invitent d’autres utilisateurs, et se partagent une liste de tâches qu’ils peuvent s’assigner et faire avancer ensemble. La collaboration reste volontairement légère (deux rôles, synchronisation par interrogation périodique) afin de préserver le temps consacré à l’infrastructure.

### 1.2 Objectifs pédagogiques et techniques

À l’issue du projet, les mécanismes suivants sont implémentés **et démontrés** :

1. **Intégration continue**
  - vérifications automatiques sur chaque Pull Request et chaque fusion sur `main` ;
  - tests unitaires et d’intégration contre une vraie base PostgreSQL éphémère ;
  - fusion sur `main` impossible tant que les contrôles requis ne sont pas verts.
1. **Artefacts immuables**
  - images Docker multi-stage, exécutées sans privilèges root ;
  - publication sur GitHub Container Registry avec un tag unique `sha-<commit complet>` ;
  - images analysées (Trivy) avant publication.
1. **Déploiement continu résilient**
  - déploiement automatique de chaque commit de `main` sur un serveur réel ;
  - migrations de schéma automatisées, sauvegarde préalable de la base ;
  - smoke test post-déploiement et **rollback automatique** démontré par un déploiement volontairement défaillant.
1. **Sécurité et gouvernance**
  - aucun secret dans Git ; secrets d’exécution confinés au serveur ;
  - branche `main` protégée, flux par branches `feat/*` et `fix/*` ;
  - analyse des dépendances et du code (Dependabot, CodeQL, secret scanning).

### 1.3 Acteurs et modèle collaboratif

| Acteur | Description |
| --- | --- |
| **Visiteur** | Non authentifié. Peut uniquement s’inscrire, se connecter et consulter l’état du système. |
| **Membre** | Utilisateur authentifié appartenant à un projet. |
| **Propriétaire** | Membre ayant créé le projet. Un projet a exactement un propriétaire. |

**Concepts.** Un *utilisateur* possède un compte (e-mail unique, nom d’affichage, mot de passe). Un *projet* regroupe des *membres* et des *tâches*. Une *tâche* appartient à un projet, a un auteur et peut être assignée à un membre de ce projet.

**Matrice des droits :**

| Action | Visiteur | Membre | Propriétaire |
| --- | --- | --- | --- |
| S’inscrire / se connecter | ✔ | — | — |
| Créer un projet (on en devient propriétaire) | ✘ | ✔ | ✔ |
| Voir un projet, ses membres et ses tâches | ✘ | ✔ | ✔ |
| Créer une tâche, la cocher, l’assigner | ✘ | ✔ | ✔ |
| Supprimer une tâche | ✘ | uniquement les siennes | toutes |
| Ajouter / retirer un membre | ✘ | ✘ | ✔ |
| Quitter un projet | ✘ | ✔ | ✘ (supprimer le projet à la place) |
| Supprimer le projet | ✘ | ✘ | ✔ |

**Règle de confidentialité.** Pour un utilisateur qui n’est pas membre, un projet **n’existe pas** : toute ressource d’un projet dont il n’est pas membre répond `404` (jamais `403`), afin de ne pas révéler l’existence du projet.

### 1.4 Périmètre

**Dans le périmètre :** inscription et connexion par session, projets partagés, gestion des membres par le propriétaire (ajout d’un utilisateur **déjà inscrit**, par son e-mail), tâches avec assignation, rafraîchissement périodique, pipeline complet, déploiement sur un serveur unique.

**Hors périmètre (assumé) :** envoi d’e-mails (invitation, réinitialisation de mot de passe, vérification d’adresse), connexion OAuth / SSO, suppression de compte, notifications, WebSocket / SSE (évolution possible), pièces jointes, commentaires, environnement de préproduction, haute disponibilité multi-serveurs, orchestrateur (Kubernetes).

### 1.5 Exigences fonctionnelles — Backend (API REST JSON, préfixe `/api`)

Toutes les routes sauf `EF-01`, `EF-02` et `EF-03` exigent une session valide (`401` sinon).

| ID | Endpoint | Méthode | Description | Règles de gestion et validation | Réponses |
| --- | --- | --- | --- | --- | --- |
| **EF-01** | `/api/health` | GET | État du service et connectivité réelle à la base | Exécute `SELECT 1`. Renvoie la version déployée (voir 1.7). Public. | `200` sain · `503` base injoignable |
| **EF-02** | `/api/auth/register` | POST | Crée un compte et ouvre une session | `email` valide (≤ 254, normalisé en minuscules), `displayName` de 2 à 50 caractères, `password` de 10 à 72 caractères. Mot de passe haché (bcrypt). Réponse sans hash. | `201` · `400` · `409` e-mail déjà utilisé |
| **EF-03** | `/api/auth/login` | POST | Ouvre une session | Message d’erreur **identique** pour e-mail inconnu et mot de passe faux. Limité à 10 tentatives / 15 min / IP. | `200` · `400` · `401` · `429` |
| **EF-04** | `/api/auth/logout` | POST | Ferme la session | Efface le cookie de session. | `204` |
| **EF-05** | `/api/auth/me` | GET | Utilisateur courant | Sert à restaurer la session côté interface. | `200` · `401` |
| **EF-06** | `/api/projects` | GET | Projets dont l’utilisateur est membre | Tri par date de création décroissante ; inclut le rôle et le nombre de tâches ouvertes. `[]` si aucun. | `200` |
| **EF-07** | `/api/projects` | POST | Crée un projet | `name` de 3 à 80 caractères après `trim`. L’auteur devient propriétaire (insertion du projet et du membre dans **une transaction**). | `201` · `400` |
| **EF-08** | `/api/projects/:projectId` | DELETE | Supprime le projet et ses tâches | Propriétaire uniquement. Suppression en cascade en base. | `204` · `403` membre non propriétaire · `404` |
| **EF-09** | `/api/projects/:projectId/members` | GET | Liste des membres | Tout membre. Renvoie identifiant, nom d’affichage, rôle. | `200` · `404` |
| **EF-10** | `/api/projects/:projectId/members` | POST | Ajoute un membre | Propriétaire uniquement. Corps : `email` d’un compte existant. | `201` · `400` · `403` · `404` (projet ou utilisateur inconnu) · `409` déjà membre |
| **EF-11** | `/api/projects/:projectId/members/:userId` | DELETE | Retire un membre / quitter le projet | Le propriétaire retire n’importe quel membre ; un membre peut se retirer lui-même ; le propriétaire ne peut pas être retiré. Les tâches du membre retiré redeviennent non assignées. | `204` · `403` · `404` · `409` tentative de retirer le propriétaire |
| **EF-12** | `/api/projects/:projectId/tasks` | GET | Tâches du projet | Tri par création décroissante. Filtres optionnels : `done` (`true` ou `false`) et `assignee=me`. `[]` si aucune. | `200` · `404` |
| **EF-13** | `/api/projects/:projectId/tasks` | POST | Crée une tâche | `title` obligatoire, chaîne, `trim`, 3 à 100 caractères ; `done=false` par défaut ; `assigneeId` optionnel (doit être membre du projet). | `201` · `400` · `404` |
| **EF-14** | `/api/projects/:projectId/tasks/:taskId` | PATCH | Modifie l’avancement et/ou l’assignation | Corps avec au moins un champ parmi `done` (**booléen strict**, pas de bascule implicite) et `assigneeId` (identifiant d’un membre, ou `null` pour désassigner). `taskId` entier positif. | `200` · `400` (identifiant invalide, corps vide ou champ invalide) · `404` |
| **EF-15** | `/api/projects/:projectId/tasks/:taskId` | DELETE | Supprime une tâche | Auteur de la tâche ou propriétaire (voir la matrice des droits). | `204` · `400` · `403` · `404` |

**Identifiants imbriqués.** Les routes `/projects/:projectId/tasks/...` rendent la vérification d’appartenance explicite et testable : un `taskId` n’est valable que dans son projet.

### 1.6 Exigences fonctionnelles — Frontend (Single Page Application)

- **EF-16 — Indicateur de statut.** Pastille verte « Système opérationnel » ou rouge « Service indisponible », alimentée par `/api/health` toutes les **30 secondes**.
- **EF-17 — Authentification.** Formulaires d’inscription et de connexion avec validation côté client et affichage des messages d’erreur de l’API ; restauration de la session au chargement (`/api/auth/me`) ; bouton de déconnexion ; redirection vers la connexion si une requête répond `401`.
- **EF-18 — Projets.** Liste des projets de l’utilisateur (avec son rôle) et formulaire de création.
- **EF-19 — Membres.** Vue des membres d’un projet ; le propriétaire peut en ajouter (par e-mail) et en retirer ; un membre peut quitter le projet.
- **EF-20 — Consultation des tâches.** Liste avec distinction visuelle entre tâches en cours et terminées, nom de l’assigné, filtres « Toutes », « À faire », « Assignées à moi ».
- **EF-21 — Ajout de tâche.** Formulaire avec validation côté client (3 à 100 caractères), choix optionnel de l’assigné, messages d’erreur de l’API affichés explicitement.
- **EF-22 — Interaction.** Cocher / décocher, assigner / désassigner, supprimer (si autorisé), avec mise à jour immédiate de l’affichage ; les actions interdites par la matrice des droits ne sont pas proposées.
- **EF-23 — Synchronisation collaborative.** La liste des tâches et des membres du projet ouvert est rafraîchie toutes les **10 secondes** ; l’interrogation est suspendue lorsque l’onglet est masqué et reprise à son retour. Une modification faite par un collègue apparaît sans rechargement manuel.

### 1.7 Contrat d’API

**Format d’erreur unique** (toutes les réponses `4xx` et `5xx`) :

```
{ "error": { "code": "VALIDATION_ERROR", "message": "Le titre doit contenir entre 3 et 100 caractères.", "details": [{ "field": "title", "issue": "too_short" }] } }
```

Codes stables : `VALIDATION_ERROR` (400), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404, y compris route inconnue), `CONFLICT` (409), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500, sans détail technique), `UNAVAILABLE` (503).

**Réponse de `/api/health` :**

```
{ "status": "ok", "db": "up", "version": "sha-3f2a9c1e...", "uptime": 1234 }
```

Si la base est injoignable : statut HTTP `503` et `{ "status": "degraded", "db": "down", ... }`. Le champ `version` provient de la variable `APP_VERSION` (égale à `IMAGE_TAG`) : le smoke test s’en sert pour **prouver que la bonne version tourne**.

**Contrat formel.** Le fichier `docs/openapi.yaml` décrit toutes les routes ; il est validé en CI (lint OpenAPI) et sert de référence aux tests d’intégration.

### 1.8 Exigences non fonctionnelles

| ID | Domaine | Exigence | Vérification |
| --- | --- | --- | --- |
| **ENF-01** | Reproductibilité | `docker compose up --build` démarre toute la pile (frontend, backend, migrations, base) sur toute machine disposant de Docker, **sans configuration préalable** : le fichier Compose de développement fournit des valeurs par défaut non sensibles. | Job CI `compose-smoke` + essai sur machine vierge |
| **ENF-02** | Images | Dockerfiles multi-stage : ni outils de build ni dépendances de développement dans l’image finale. Tailles maximales, mesurées par `docker image inspect` : backend 300 Mo (l’image officielle `node:24-alpine` en occupe déjà environ 240), frontend 60 Mo. | Contrôle de taille en CI |
| **ENF-03** | Moindre privilège | Aucun processus Node.js ou Nginx en `root`. Conteneurs applicatifs : système de fichiers en lecture seule, `cap_drop: [ALL]`, `no-new-privileges`. (PostgreSQL : l’image officielle abandonne les privilèges root au démarrage.) | Contrôle `id -u` dans `compose-smoke` + revue du Compose |
| **ENF-04** | Tests | Logique métier : tests unitaires sans base. Chaque route : test d’intégration contre PostgreSQL réel, **y compris la matrice des droits** (401 / 403 / 404). **Couverture minimale : 80 % backend, 70 % frontend**, bloquante en CI. | Seuils dans la configuration Jest / Vitest |
| **ENF-05** | Arrêt gracieux | Interception de `SIGTERM` / `SIGINT` : arrêt de l’écoute HTTP, attente des requêtes en cours, fermeture du pool PostgreSQL, sortie forcée après 10 s. Processus lancé directement par `node` (pas `npm start`), `init: true` et `stop_grace_period: 15s`. | Test d’intégration + essai manuel |
| **ENF-06** | Sécurité applicative | Mots de passe : bcrypt (coût ≥ 12). Session : cookie `HttpOnly`, `SameSite=Strict`, `Secure` en production HTTPS. En-têtes `helmet`. Limitation de débit sur l’authentification. Corps JSON limité à 10 Ko. Requêtes SQL **exclusivement paramétrées**. | Tests d’intégration + revue |
| **ENF-07** | Chaîne logicielle | Scan Trivy des images (échec sur vulnérabilité HIGH ou CRITICAL corrigeable), `npm audit --omit=dev` (niveau high), Dependabot (npm, Docker, GitHub Actions), CodeQL, secret scanning avec *push protection*. Actions tierces épinglées sur leur SHA de commit. | Jobs CI |
| **ENF-08** | Observabilité | Logs JSON structurés sur stdout (pino), identifiant de requête propagé, niveau réglable (`LOG_LEVEL`), rotation des logs Docker (10 Mo × 3 fichiers). Aucune donnée sensible dans les logs (mots de passe, cookies). | Revue + test |
| **ENF-09** | Données | Volume nommé pour PostgreSQL ; sauvegarde `pg_dump` avant chaque déploiement ; 7 sauvegardes conservées ; procédure de restauration **testée** au moins une fois. | Jalons 2 et 6 |
| **ENF-10** | Performance CI | Pipeline complet d’une PR en moins de 8 minutes grâce aux caches (npm, couches Docker). | Durée mesurée |
| **ENF-11** | Compatibilité | Deux dernières versions majeures de Chrome, Firefox, Edge et Safari ; accessibilité de base (labels de formulaires, contrastes, navigation clavier). | Revue manuelle |
| **ENF-12** | Documentation | `README` (démarrage), runbook d’exploitation (déploiement, rollback, restauration, rotation des secrets), `docs/openapi.yaml`. | Jalon 6 |

---

## Partie 2 : Dossier de Conception Technique

### 2.1 Choix technologiques

| Couche | Technologie retenue | Justification |
| --- | --- | --- |
| **Backend** | Node.js 24 LTS + Express | Léger, démarrage rapide en CI, écosystème mature. Node 20 est en fin de vie depuis avril 2026. |
| **Validation** | zod | Schémas déclaratifs pour corps, paramètres et variables d’environnement ; messages d’erreur homogènes. |
| **Authentification** | bcryptjs, jsonwebtoken, cookie-parser | `bcryptjs` (JavaScript pur) évite les modules natifs sous Alpine ; le jeton signé voyage dans un cookie `HttpOnly`. |
| **Sécurité HTTP et logs** | helmet, express-rate-limit, pino | En-têtes de sécurité, limitation de débit, logs JSON structurés. |
| **Migrations** | node-pg-migrate | Migrations SQL versionnées, exécutées par un job dédié avant le démarrage de l’API. |
| **Frontend** | React 19 + Vite | Vraie phase de build, de lint et de tests dans la CI avant génération des actifs statiques. |
| **Serveur web / proxy** | Nginx (image `nginxinc/nginx-unprivileged`) | Sert les fichiers statiques, fait office de reverse proxy vers l’API (pas de CORS) et s’exécute nativement sans root. |
| **Base de données** | PostgreSQL 16 (Alpine) | Supporté jusqu’en novembre 2028 ; clés étrangères composites avec `ON DELETE SET NULL (colonne)` (PostgreSQL ≥ 15), `RETURNING`, `pg_isready`. |
| **Tests et qualité** | ESLint, Jest, Supertest ; Vitest + Testing Library | Style homogène, tests unitaires isolés, tests HTTP contre une vraie base ; tests de composants côté interface. |
| **Conteneurisation** | Docker Engine + Compose v2 | Isolation, réseaux séparés, volume nommé, healthchecks et dépendances conditionnelles. |
| **CI/CD et registre** | GitHub Actions, GHCR (`ghcr.io`) | Intégré au dépôt, runners éphémères, registre rattaché au dépôt. |
| **Sécurité de la chaîne** | Trivy, CodeQL, Dependabot | Scan des images, analyse statique, mises à jour automatisées. |
| **Hébergement** | VPS Linux (Ubuntu LTS), 2 vCPU / 2 Go de RAM minimum, Docker Engine | Cible de déploiement unique (voir 3.4). |

Les versions majeures sont épinglées (`.nvmrc`, champ `engines`, instructions `FROM` des Dockerfiles) et **revalidées au Jalon 0** : ce tableau reflète l’état de l’art à la date du document.

### 2.2 Architecture logique et réseau

Trois services permanents et un job ponctuel (`migrate`) sont répartis sur **deux réseaux** : `edge` (accessible de l’extérieur) et `internal` (sans aucun accès à Internet). Seul le port du frontend est publié.

```
                    [ Utilisateur / Navigateur ]
                                 │  HTTP :8080  (HTTPS via Caddy en option)
                                 ▼
┌─ réseau « edge » ───────────────────────────────────────────────────┐
│  frontend · nginx-unprivileged · écoute 8080                        │
│    /       → fichiers statiques React                               │
│    /api/*  → reverse proxy vers http://backend:3000                 │
└───────────────────────────────┬─────────────────────────────────────┘
                                │  (le frontend est aussi sur « internal »)
┌─ réseau « internal » · internal: true · aucun accès Internet ───────┐
│  backend  · Node 24 · utilisateur node · port 3000                  │
│  migrate  · job unique · même image que backend · migrate:up        │
│  postgres · 16-alpine · volume pg_data · healthcheck pg_isready     │
└─────────────────────────────────────────────────────────────────────┘
```

**Ordre de démarrage garanti par Compose :**`postgres` (sain) → `migrate` (terminé avec succès) → `backend` (sain) → `frontend`.

**Bénéfices :**

1. **Surface d’attaque minimale** : base et API n’ont ni port publié ni route vers Internet.
1. **Une seule image frontend** pour tous les environnements : l’interface appelle toujours `/api/...` en chemin relatif.
1. **Migrations avant l’application** : l’API ne démarre jamais sur un schéma obsolète.
1. **Option TLS** : un service `caddy` (profil Compose `tls`, ports 80 et 443, réseau `edge`, configuré par `deploy/Caddyfile`) peut terminer HTTPS ; il suppose un nom de domaine. Sans domaine : HTTP et `COOKIE_SECURE=false`, risque accepté et documenté (démonstration uniquement).

### 2.3 Conception de la base de données

Quatre tables : `users`, `projects`, `project_members`, `tasks`. Le schéma est créé par la migration `backend/migrations/001_init.sql` (format `node-pg-migrate`).

```
-- Up Migration
CREATE TABLE users (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email         VARCHAR(254) NOT NULL,
  display_name  VARCHAR(50)  NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 50),
  password_hash TEXT         NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_users_email_lower ON users (lower(email));

CREATE TABLE projects (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 3 AND 80),
  owner_id   BIGINT      NOT NULL REFERENCES users (id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_members (
  project_id BIGINT      NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  user_id    BIGINT      NOT NULL REFERENCES users (id)    ON DELETE CASCADE,
  role       VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_members_user ON project_members (user_id);

CREATE TABLE tasks (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id  BIGINT       NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  title       VARCHAR(100) NOT NULL CHECK (char_length(btrim(title)) >= 3),
  done        BOOLEAN      NOT NULL DEFAULT FALSE,
  created_by  BIGINT       NOT NULL REFERENCES users (id),
  assignee_id BIGINT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  -- l'assigné doit être membre du projet ; s'il est retiré, seule assignee_id passe à NULL
  FOREIGN KEY (project_id, assignee_id)
    REFERENCES project_members (project_id, user_id) ON DELETE SET NULL (assignee_id)
);
CREATE INDEX idx_tasks_project_created ON tasks (project_id, created_at DESC);

-- Down Migration
DROP TABLE tasks;
DROP TABLE project_members;
DROP TABLE projects;
DROP TABLE users;
```

**Contraintes d’intégrité clés :**

- unicité de l’e-mail **insensible à la casse** (`lower(email)`) ;
- le propriétaire est aussi inséré dans `project_members` avec le rôle `owner`, ce qui simplifie toutes les vérifications de droits ;
- la clé étrangère composite garantit **au niveau de la base** qu’un assigné est membre du projet de la tâche (en complément de la validation applicative) ;
- `ON DELETE CASCADE` : supprimer un projet supprime ses membres et ses tâches.

**Règles de migration :**

1. Les migrations sont **immuables** une fois fusionnées sur `main` : toute correction passe par une nouvelle migration.
1. **Expand / contract** : une migration doit rester compatible avec la version précédente de l’application (ajout de colonne nullable, de table, d’index ; jamais de renommage ni de suppression dans la même livraison). C’est ce qui rend le rollback applicatif sûr.
1. Les migrations `Down` servent uniquement au développement local : **en production, on revient en arrière en redéployant l’image précédente, jamais en rejouant un `Down`**.
1. Elles sont exécutées par le service `migrate` (`npm run migrate:up`), jamais au démarrage de l’API.

### 2.4 Architecture logicielle du backend

| Fichier | Responsabilité |
| --- | --- |
| `src/config/env.js` | Lit et valide les variables d’environnement avec zod. **Le serveur refuse de démarrer** si `JWT_SECRET` fait moins de 32 caractères ou si `DATABASE_URL` est absente. |
| `src/config/db.js` | Pool PostgreSQL, `query()`, `withTransaction(fn)`, `checkConnection()`. |
| `src/config/logger.js` | Instance pino ; niveau via `LOG_LEVEL` ; masquage (`redact`) des en-têtes `cookie` et `authorization` et des champs `password`. |
| `src/middlewares/requestId.js` | Génère ou propage `X-Request-Id` et l’ajoute à chaque ligne de log. |
| `src/middlewares/auth.js` | `requireAuth` : vérifie le cookie de session, charge `req.user`, sinon `401`. |
| `src/middlewares/membership.js` | `loadMembership` : charge le rôle de l’utilisateur dans `:projectId`, sinon `404`. |
| `src/middlewares/rateLimit.js` | Limiteurs de débit (authentification : 10 requêtes / 15 min / IP). |
| `src/middlewares/errorHandler.js` | `notFound` et gestionnaire global ; produit le format d’erreur unique (1.7) ; ne renvoie jamais de pile d’appels. |
| `src/services/*.js` | Règles métier. Les **fonctions pures** (validation, `canDeleteTask(role, task, userId)`) sont testées unitairement sans base ; l’accès SQL est isolé dans des fonctions dédiées. |
| `src/controllers/*.js` | Traduction HTTP vers services et services vers réponses (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `429`, `503`). |
| `src/routes/*.js` | Routage imbriqué `/api/projects/:projectId/...`. |
| `src/app.js` | Assemble `helmet`, `express.json({ limit: '10kb' })`, `cookie-parser`, `requestId`, routes et gestion d’erreurs ; règle `trust proxy` à 1 (2 avec Caddy) ; **exporte `app` sans écouter**, ce qui permet à Supertest d’exécuter les tests en mémoire. |
| `src/server.js` | Importe `app`, écoute `PORT` et gère l’arrêt gracieux. |

**Principes :** aucune logique métier dans les contrôleurs ; SQL exclusivement paramétré ; transaction pour toute opération multi-tables (création de projet) ; les erreurs métier sont des exceptions typées converties en réponses par le gestionnaire global.

**Arrêt gracieux (ENF-05) :**

```
const server = app.listen(config.port);

const shutdown = (signal) => {
  logger.info({ signal }, 'arrêt demandé');
  const force = setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await pool.end();
    clearTimeout(force);
    process.exit(0);
  });
  server.closeIdleConnections();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

### 2.5 Sécurité applicative (modèle de menaces léger)

| Menace | Contre-mesure |
| --- | --- |
| Vol de session par XSS | Cookie `HttpOnly` ; en-tête `Content-Security-Policy` restrictive posée par Nginx ; React échappe le contenu par défaut. |
| CSRF | `SameSite=Strict`, même origine (pas de CORS), et seules les requêtes `application/json` sont acceptées. |
| Force brute sur la connexion | Limitation de débit par IP et coût bcrypt ≥ 12. |
| Énumération de comptes | Message de connexion identique pour e-mail inconnu et mot de passe faux (le `409` à l’inscription est un compromis assumé, faute de vérification par e-mail). |
| Injection SQL | Requêtes paramétrées uniquement ; contraintes `CHECK` en base. |
| Accès à la ressource d’autrui (IDOR) | Vérification d’appartenance au projet sur chaque route imbriquée ; réponse `404` pour les non-membres. |
| Fuite de secrets | Secrets d’exécution uniquement sur le serveur ; secret scanning avec push protection ; journaux expurgés. |
| Image ou dépendance compromise | Trivy, `npm audit`, Dependabot, `npm ci` sur lockfile, exécution non-root en lecture seule. |
| Jeton de session volé | Durée de vie de 8 h et secret rotatif ; limite connue : un JWT n’est pas révocable avant expiration (évolution : table de sessions). |

**Cookie de session :** nom `taskflow_session`, `HttpOnly`, `SameSite=Strict`, `Secure` selon `COOKIE_SECURE`, `Max-Age` de 8 heures.

### 2.6 Conteneurisation

#### Dockerfile du backend (multi-stage)

```
# syntax=docker/dockerfile:1
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS runtime
# Remplacer OWNER/REPO : rattache l'image au dépôt (droits du GITHUB_TOKEN sur le paquet)
LABEL org.opencontainers.image.source="https://github.com/OWNER/REPO"
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
```

`node-pg-migrate` figure dans les `dependencies` (et non `devDependencies`) puisque l’image l’exécute. Le processus est lancé par `node` directement (et non `npm start`) pour recevoir `SIGTERM`.

#### Dockerfile du frontend (multi-stage)

```
# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
LABEL org.opencontainers.image.source="https://github.com/OWNER/REPO"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
```

#### `frontend/nginx.conf`

```
server {
    listen 8080;
    server_name _;
    server_tokens off;
    root /usr/share/nginx/html;
    index index.html;

    gzip on;

    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;
    add_header Referrer-Policy no-referrer always;
    add_header Content-Security-Policy "default-src 'self'; frame-ancestors 'none'" always;

    location /api/ {
        # Adresse résolue à l'exécution (DNS interne de Docker) : sans cela, nginx garde
        # l'ancienne IP et répond 502 si le backend redémarre avec une autre adresse.
        resolver 127.0.0.11 valid=5s ipv6=off;
        set $backend_url http://backend:3000;
        proxy_pass $backend_url;
        proxy_set_header Host $host;
        proxy_set_header X-Request-Id $request_id;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }

    location / {
        try_files $uri /index.html;
    }
}
```

#### `docker-compose.prod.yml`

```
# Production : images publiées sur GHCR, pilotées par deploy/deploy.sh.
# Sur le serveur, ce fichier et ceux de deploy/ sont à plat dans /opt/taskflow.
name: taskflow

x-logging: &logging
  driver: json-file
  options:
    max-size: 10m
    max-file: '3'

x-hardening: &hardening
  cap_drop: [ALL]
  security_opt: ['no-new-privileges:true']

services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:?requis}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?requis}
      POSTGRES_DB: ${POSTGRES_DB:?requis}
    volumes:
      - pg_data:/var/lib/postgresql/data
    networks:
      - internal
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}']
      interval: 5s
      timeout: 3s
      retries: 10
      start_period: 10s
    logging: *logging

  migrate:
    image: ${IMAGE_REPO:?requis}/backend:${IMAGE_TAG:?requis}
    # npm est absent de l'image : node-pg-migrate est lancé directement par node.
    command: ['node', 'node_modules/node-pg-migrate/bin/node-pg-migrate.js', 'up', '-m', 'migrations']
    <<: *hardening
    restart: 'no'
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - internal
    logging: *logging

  backend:
    image: ${IMAGE_REPO:?requis}/backend:${IMAGE_TAG:?requis}
    <<: *hardening
    read_only: true
    tmpfs:
      - /tmp
    init: true
    restart: unless-stopped
    stop_grace_period: 15s
    environment:
      NODE_ENV: production
      PORT: '3000'
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}
      JWT_SECRET: ${JWT_SECRET:?requis}
      COOKIE_SECURE: ${COOKIE_SECURE:-true}
      LOG_LEVEL: ${LOG_LEVEL:-info}
      APP_VERSION: ${IMAGE_TAG}
    depends_on:
      migrate:
        condition: service_completed_successfully
    networks:
      - internal
    healthcheck:
      test: ['CMD', 'wget', '-q', '--spider', 'http://127.0.0.1:3000/api/health']
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 15s
      start_interval: 1s
    logging: *logging

  frontend:
    image: ${IMAGE_REPO:?requis}/frontend:${IMAGE_TAG:?requis}
    <<: *hardening
    read_only: true
    tmpfs:
      - /tmp
    restart: unless-stopped
    ports:
      # Docker contourne ufw : avec TLS, HTTP_BIND=127.0.0.1 réserve ce port à la machine.
      - '${HTTP_BIND:-0.0.0.0}:${HTTP_PORT:-8080}:8080'
    depends_on:
      backend:
        condition: service_healthy
    networks:
      - edge
      - internal
    healthcheck:
      test: ['CMD', 'wget', '-q', '--spider', 'http://127.0.0.1:8080/']
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 15s
      start_interval: 1s
    logging: *logging

  # Option HTTPS : COMPOSE_PROFILES=tls et DOMAIN dans le .env du serveur.
  caddy:
    image: caddy:2-alpine
    profiles: [tls]
    <<: *hardening
    cap_add: [NET_BIND_SERVICE]
    restart: unless-stopped
    environment:
      DOMAIN: ${DOMAIN:-}
    ports:
      - '80:80'
      - '443:443'
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    networks:
      - edge
    logging: *logging

networks:
  edge: {}
  internal:
    internal: true

volumes:
  pg_data: {}
  caddy_data: {}
  caddy_config: {}
```

**Points d’attention :**

- le mot de passe PostgreSQL entre dans `DATABASE_URL` : il doit être **sûr dans une URL** (générer avec `openssl rand -hex 24`) ;
- `${VAR:?requis}` fait échouer immédiatement le déploiement si une variable obligatoire manque, au lieu de démarrer avec une valeur vide ;
- `COOKIE_SECURE` vaut `true` par défaut : sans HTTPS, le fichier `.env` du serveur doit le passer explicitement à `false`, sinon la connexion échoue silencieusement dans le navigateur ;
- le système de fichiers en lecture seule (avec `tmpfs` sur `/tmp`) est validé au Jalon 1 ; si un composant a besoin d’écrire ailleurs, on ajoute un `tmpfs` ciblé plutôt que de retirer `read_only`.

#### `docker-compose.yml` (développement)

Même topologie (réseaux, `migrate`, healthchecks, ordre de démarrage) pour garantir la **parité dev / prod**, avec ces seules différences :

- `build:` vers `./backend` et `./frontend` à la place de `image:` ;
- valeurs par défaut non sensibles (`${POSTGRES_PASSWORD:-taskflow_local_pwd}`, `JWT_SECRET` de développement d’au moins 32 caractères, `COOKIE_SECURE: 'false'`, `LOG_LEVEL: debug`) afin que `docker compose up --build` fonctionne sans `.env` ;
- port publié `8080:8080`, pas de durcissement obligatoire.

---

## Partie 3 : Industrialisation CI/CD et exploitation

### 3.1 Arborescence du dépôt

```
taskflow-cicd/
├── .github/
│   ├── workflows/
│   │   ├── ci.yml                  # Intégration continue (PR et push sur main)
│   │   ├── cd.yml                  # Déploiement continu (après CI réussi sur main)
│   │   └── codeql.yml              # Analyse statique de sécurité (PR + hebdomadaire)
│   ├── dependabot.yml              # npm, docker, github-actions
│   ├── CODEOWNERS
│   └── pull_request_template.md    # Checklist « Definition of Done »
├── backend/
│   ├── src/
│   │   ├── config/                 # env.js, db.js, logger.js
│   │   ├── middlewares/            # requestId, auth, membership, rateLimit, errorHandler
│   │   ├── services/               # authService, projectService, taskService
│   │   ├── controllers/            # authController, projectController, taskController
│   │   ├── routes/                 # authRoutes, projectRoutes, taskRoutes, healthRoutes
│   │   ├── app.js                  # Instance Express testable (sans listen)
│   │   └── server.js               # Écoute + arrêt gracieux
│   ├── migrations/
│   │   └── 001_init.sql
│   ├── tests/
│   │   ├── unit/                   # validation, permissions, services purs
│   │   └── integration/            # health, auth, projects, members, tasks, shutdown
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── eslint.config.js
│   ├── jest.config.js              # seuil de couverture : 80 %
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── api/                    # client HTTP, gestion centralisée du 401
│   │   ├── hooks/                  # useSession, useAutoRefresh
│   │   ├── components/             # HealthBadge, AuthForms, ProjectList, MemberPanel, TaskForm, TaskList
│   │   ├── App.jsx
│   │   ├── App.css
│   │   └── main.jsx
│   ├── tests/                      # un fichier de test par composant et par hook
│   ├── .dockerignore
│   ├── Dockerfile
│   ├── nginx.conf
│   ├── vitest.config.js            # seuil de couverture : 70 %
│   └── package.json
├── deploy/
│   ├── deploy.sh                   # Déploiement, smoke test, rollback (exécuté sur le serveur)
│   ├── smoke.sh                    # Smoke test partagé par la CI et le CD
│   ├── backup.sh                   # Sauvegarde pg_dump + rotation
│   └── Caddyfile                   # Option TLS (profil Compose « tls »)
├── docs/
│   ├── openapi.yaml                # Contrat d'API
│   └── runbook.md                  # Déploiement, rollback, restauration, rotation des secrets
├── .env.example                    # Modèle des variables (sans secret réel)
├── .gitignore
├── .nvmrc
├── docker-compose.yml              # Développement local
├── docker-compose.prod.yml         # Production (images GHCR)
├── CAHIER_DES_CHARGES_CONCEPTION.md
└── README.md
```

### 3.2 Gouvernance Git

- **Branches :**`main` (production, protégée) ; branches de travail courtes `feat/<nom>`, `fix/<nom>`, `chore/<nom>`, supprimées après fusion.
- **Commits :** convention *Conventional Commits* (`feat:`, `fix:`, `ci:`, `docs:`, `chore:`).
- **Protection de `main`** (rulesets GitHub) :
  - Pull Request obligatoire, aucun push direct, aucun force-push, suppression interdite ;
  - contrôles requis : `backend-ci`, `frontend-ci`, `images (backend)`, `images (frontend)`, `compose-smoke` ;
  - branche à jour avant fusion, historique linéaire (*squash merge*), conversations résolues ;
  - règles applicables aux administrateurs ;
  - une approbation requise dès que l’équipe compte au moins deux personnes (`CODEOWNERS`) ; en travail individuel, la relecture s’appuie sur la checklist du modèle de PR.
- **Sécurité du dépôt :** secret scanning avec *push protection*, alertes Dependabot, CodeQL actif.
- **Environnement `production`** : déploiements limités à la branche `main`.

### 3.3 Pipeline 1 — Intégration continue (`.github/workflows/ci.yml`)

| Événement | Contrôles | Publication d’images |
| --- | --- | --- |
| `pull_request` vers `main` | Tous | **Non** : construction et scan uniquement |
| `push` sur `main` (après fusion) | Tous | **Oui** : tag `sha-<commit complet>` |
| `push` sur une branche de travail | Aucun (la PR suffit) | — |

```
   [ pull_request vers main  ·  push sur main ]
            │                          │
            ▼                          ▼
 ┌──────────────────────┐   ┌──────────────────────┐
 │ backend-ci           │   │ frontend-ci          │
 │ 1. checkout + cache  │   │ 1. checkout + cache  │
 │ 2. npm ci            │   │ 2. npm ci            │
 │ 3. lint + OpenAPI    │   │ 3. lint              │
 │ 4. npm audit         │   │ 4. npm audit         │
 │ 5. tests unitaires   │   │ 5. tests + couverture│
 │ 6. migrate:up        │   │    (≥ 70 %)          │
 │ 7. tests intégration │   │ 6. npm run build     │
 │    + couverture 80 % │   │                      │
 └──────────┬───────────┘   └──────────┬───────────┘
            └─────────────┬────────────┘
                          ▼  (si les deux réussissent)
          ┌───────────────┴────────────────┐
          ▼                                ▼
 ┌─────────────────────────┐   ┌─────────────────────────┐
 │ images (backend, front) │   │ compose-smoke           │
 │ build → taille → Trivy  │   │ compose up --build      │
 │ → push si main          │   │ smoke.sh + id -u != 0   │
 └─────────────────────────┘   └─────────────────────────┘
```

Les actions tierces sont épinglées sur leur SHA de commit (`<SHA>` ci-dessous, avec la version en commentaire) ; Dependabot les met à jour.

```
name: CI
on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  backend-ci:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    defaults:
      run:
        working-directory: backend
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_USER: taskflow
          POSTGRES_PASSWORD: ci_only_password
          POSTGRES_DB: taskflow_test
        ports: ['5432:5432']
        options: >-
          --health-cmd pg_isready --health-interval 5s
          --health-timeout 3s --health-retries 10
    env:
      NODE_ENV: test
      DATABASE_URL: postgresql://taskflow:ci_only_password@localhost:5432/taskflow_test
      JWT_SECRET: ci-only-jwt-secret-0123456789abcdef0123456789
    steps:
      - uses: actions/checkout@<SHA> # v4
      - uses: actions/setup-node@<SHA> # v4
        with:
          node-version-file: .nvmrc
          cache: npm
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npx @redocly/cli lint ../docs/openapi.yaml
      - run: npm audit --omit=dev --audit-level=high
      - run: npm run test:unit
      - run: npm run migrate:up
      - run: npm run test:coverage   # unitaires + intégration, seuil de 80 % bloquant

  frontend-ci:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    defaults:
      run:
        working-directory: frontend
    steps:
      - uses: actions/checkout@<SHA> # v4
      - uses: actions/setup-node@<SHA> # v4
        with:
          node-version-file: .nvmrc
          cache: npm
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - run: npm audit --omit=dev --audit-level=high
      - run: npm run test:coverage   # seuil de 70 % bloquant
      - run: npm run build

  images:
    name: images (${{ matrix.component }})
    needs: [backend-ci, frontend-ci]
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
      packages: write
    strategy:
      fail-fast: false
      matrix:
        include:
          - { component: backend, max_bytes: 314572800 }
          - { component: frontend, max_bytes: 62914560 }
    steps:
      - uses: actions/checkout@<SHA> # v4
      - name: Nom d'image en minuscules (exigé par GHCR)
        run: echo "IMAGE=ghcr.io/${GITHUB_REPOSITORY,,}/${{ matrix.component }}" >> "$GITHUB_ENV"
      - uses: docker/setup-buildx-action@<SHA> # v3
      - name: Build local (pour analyse)
        uses: docker/build-push-action@<SHA> # v6
        with:
          context: ${{ matrix.component }}
          load: true
          tags: ${{ env.IMAGE }}:sha-${{ github.sha }}
          cache-from: type=gha,scope=${{ matrix.component }}
          cache-to: type=gha,mode=max,scope=${{ matrix.component }}
      - name: Contrôle de taille
        run: test "$(docker image inspect "$IMAGE:sha-$GITHUB_SHA" --format '{{.Size}}')" -le "${{ matrix.max_bytes }}"
      - name: Scan Trivy
        uses: aquasecurity/trivy-action@<SHA> # v0.x
        with:
          image-ref: ${{ env.IMAGE }}:sha-${{ github.sha }}
          severity: HIGH,CRITICAL
          ignore-unfixed: true
          exit-code: '1'
      - name: Connexion à GHCR
        if: github.event_name == 'push'
        uses: docker/login-action@<SHA> # v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - name: Publication (main uniquement)
        if: github.event_name == 'push'
        uses: docker/build-push-action@<SHA> # v6
        with:
          context: ${{ matrix.component }}
          push: true
          tags: ${{ env.IMAGE }}:sha-${{ github.sha }}
          provenance: true
          sbom: true
          cache-from: type=gha,scope=${{ matrix.component }}

  compose-smoke:
    needs: [backend-ci, frontend-ci]
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<SHA> # v4
      - run: docker compose up -d --build
      - run: bash deploy/smoke.sh http://127.0.0.1:8080
      - name: Vérifier l'exécution sans root
        run: |
          test "$(docker compose exec -T backend id -u)" != 0
          test "$(docker compose exec -T frontend id -u)" != 0
      - name: Journaux en cas d'échec
        if: failure()
        run: docker compose logs --no-color --tail=100
      - name: Nettoyage
        if: always()
        run: docker compose down -v
```

**Points clés :**

- `permissions` minimales au niveau du workflow ; `packages: write` n’est accordé qu’au job `images`, et la connexion et la publication ne s’exécutent que sur `push` : les PR (y compris depuis un fork) ne publient jamais rien ;
- la fusion est bloquée si l’un des cinq contrôles requis échoue ;
- le tag `sha-<commit complet>` est identique au `IMAGE_TAG` calculé par le CD : l’artefact testé est **exactement** l’artefact déployé ;
- `provenance` et `sbom` attachent une attestation de provenance et une liste des composants à chaque image publiée.

### 3.4 Pipeline 2 — Déploiement continu (`.github/workflows/cd.yml`)

**Cible de déploiement (décision).** Un VPS Linux unique (Ubuntu LTS, 2 vCPU / 2 Go de RAM minimum) exécutant Docker Engine. Le fournisseur est libre ; il est arrêté au Jalon 0. **Plan B** si aucun VPS n’est disponible : une machine virtuelle avec un *runner GitHub auto-hébergé* ; le pipeline reste identique, seuls `runs-on` et le transport (commandes locales au lieu de SSH) changent.

**Préparation du serveur (une fois, documentée dans le runbook) :**

1. Utilisateur dédié `deploy`, membre du groupe `docker`, connexion SSH par clé uniquement. L’appartenance au groupe `docker` équivaut à des droits root : la clé est **dédiée** au pipeline et jamais réutilisée.
1. Dossier `/opt/taskflow` appartenant à `deploy` et contenant le fichier `.env` de production (permissions `600`).
1. Pare-feu (ufw) : seuls le port 22 et le port web (`HTTP_PORT`, ou 80 et 443 avec TLS) sont ouverts ; PostgreSQL n’est jamais publié.
1. La clé d’hôte du serveur est enregistrée dans le secret `SSH_KNOWN_HOSTS` : le pipeline vérifie l’identité du serveur au lieu de lancer un `ssh-keyscan` aveugle.
1. GitHub Environment `production` : déploiement limité à `main`, secrets `SSH_*` rattachés à l’environnement. Une approbation manuelle est optionnelle : désactivée, on pratique le *Continuous Deployment* ; activée, le *Continuous Delivery*.

**Authentification à GHCR.** Les images restent privées. Le pipeline transmet son `GITHUB_TOKEN` au serveur par l’entrée standard de la session SSH (durée de vie : celle du job, permission `packages: read`) ; `deploy.sh` s’en sert pour `docker login` puis se déconnecte en fin de script. **Aucun jeton longue durée n’est stocké sur le serveur.** Le paquet doit autoriser le dépôt (réglage « Manage Actions access » du paquet), ce que le label `org.opencontainers.image.source` des Dockerfiles prépare.

```
name: CD

on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]

permissions:
  contents: read
  packages: read

concurrency:
  group: production-deploy
  cancel-in-progress: false

jobs:
  deploy:
    if: github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    environment: production
    env:
      IMAGE_TAG: sha-${{ github.event.workflow_run.head_sha }}
      DEPLOY_DIR: /opt/taskflow
      SSH_TARGET: ${{ secrets.SSH_USER }}@${{ secrets.SSH_HOST }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          ref: ${{ github.event.workflow_run.head_sha }}
          persist-credentials: false
      - name: Préparer SSH
        env:
          SSH_KEY: ${{ secrets.SSH_PRIVATE_KEY }}
          KNOWN_HOSTS: ${{ secrets.SSH_KNOWN_HOSTS }}
        run: |
          install -m 700 -d ~/.ssh
          umask 077
          printf '%s\n' "$SSH_KEY" > ~/.ssh/id_ed25519
          printf '%s\n' "$KNOWN_HOSTS" > ~/.ssh/known_hosts
          printf '%s\n' 'Host *' '  BatchMode yes' '  StrictHostKeyChecking yes' \
            '  ConnectTimeout 15' '  ServerAliveInterval 15' > ~/.ssh/config
      - name: Transférer les fichiers de déploiement
        run: >-
          scp docker-compose.prod.yml deploy/deploy.sh deploy/smoke.sh deploy/backup.sh deploy/Caddyfile
          "$SSH_TARGET:$DEPLOY_DIR/"
      - name: Déployer (sauvegarde, migration, smoke test, rollback)
        env:
          GHCR_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          GH_ACTOR: ${{ github.actor }}
        run: |
          # shellcheck disable=SC2029  # développement voulu côté runner
          printf '%s\n' "$GHCR_TOKEN" |
            ssh "$SSH_TARGET" "bash '$DEPLOY_DIR/deploy.sh' '$IMAGE_TAG' '$GH_ACTOR'"
```

**Comportement :**

- `workflow_run` exécute toujours la version de `cd.yml` présente sur la branche par défaut ; le code déployé est figé sur `head_sha`, c’est-à-dire le commit précis que la CI vient de valider ;
- `concurrency` sans annulation : deux merges rapprochés sont déployés **l’un après l’autre**, jamais en parallèle ;
- le job échoue (`exit 1` de `deploy.sh`) si le smoke test échoue, même quand le rollback a réussi : l’équipe est alertée alors que le service reste sur la version stable.

### 3.5 Déploiement, smoke test et rollback

**Déroulé de `deploy.sh` (exécuté sur le serveur) :**

1. Lecture de la version en service (`.deployed_tag`) : `PREVIOUS_TAG`. Elle est vide au tout premier déploiement.
1. Connexion à GHCR avec le jeton éphémère reçu sur l’entrée standard, puis téléchargement des images.
1. **Sauvegarde** de la base (`backup.sh`) si un déploiement existe déjà. Sans sauvegarde réussie, le déploiement s’arrête.
1. **Migration**, pendant que l’ancienne version continue de servir. En cas d’échec, le déploiement s’arrête sans interruption de service.
1. **Bascule** du backend, puis du frontend, en attendant que chacun soit sain.
1. **Smoke test** (12 essais espacés de 5 s) : `/api/health` renvoie `status: ok` **et** la version attendue ; `/` répond `200` ; à partir du Jalon 3, `/api/auth/me` répond `401`.
1. **Succès :** mise à jour de `.previous_tag` et `.deployed_tag`, puis suppression des images plus anciennes.
1. **Échec :** les 50 dernières lignes de logs du backend sont affichées, puis les services applicatifs repartent sur `PREVIOUS_TAG` (la base n’est pas touchée), un second smoke test valide le retour arrière, et le script sort en erreur pour alerter.

La migration est lancée séparément, et non par un `docker compose up -d` global : Compose remplace les anciens conteneurs **avant** d’attendre `migrate`, si bien qu’une migration en échec couperait le service. Grâce à la règle *expand / contract* (2.3), le retour sur l’image précédente reste compatible avec un schéma déjà migré.

**`deploy/deploy.sh`**

```
#!/usr/bin/env bash
# Déploie une version, la vérifie et revient à la précédente en cas d'échec.
#
# Pipeline : printf '%s\n' "$GHCR_TOKEN" | bash deploy.sh <IMAGE_TAG> <GHCR_USER>
# Manuel   : bash deploy.sh <IMAGE_TAG>   (images déjà présentes sur le serveur)
set -euo pipefail

NEW_TAG="${1:?Usage : bash deploy.sh <IMAGE_TAG> [GHCR_USER]}"
GHCR_USER="${2:-}"
cd "$(dirname "$0")"

exec 9> .deploy.lock
flock -n 9 || { echo "Un autre déploiement est en cours" >&2; exit 1; }

[ -f .env ] || { echo "Fichier .env absent de $PWD" >&2; exit 1; }
set -a
# shellcheck source=/dev/null
. ./.env
set +a
: "${IMAGE_REPO:?requis dans .env}"

case "${JWT_SECRET:-}${POSTGRES_PASSWORD:-}" in
  *dev-only*|*taskflow_local_pwd*)
    echo "Le .env contient encore des secrets d'exemple : générez-les (docs/runbook.md)" >&2
    exit 1 ;;
esac

BASE="http://127.0.0.1:${HTTP_PORT:-8080}"

compose() { docker compose -f docker-compose.prod.yml "$@" < /dev/null; }

# Remplace les services applicatifs par ceux de la version $1, sans toucher à la base.
# Le backend passe en premier : la nouvelle interface ne parle jamais à une ancienne API.
switch_to() {
  export IMAGE_TAG="$1"
  compose up -d --no-deps --wait --wait-timeout 90 backend || return 1
  compose up -d --no-deps --wait --wait-timeout 60 frontend || return 1
  if [[ ",${COMPOSE_PROFILES:-}," == *,tls,* ]]; then
    compose up -d --no-deps --force-recreate caddy || return 1
  fi
}

PREVIOUS_TAG="$(cat .deployed_tag 2>/dev/null || true)"
echo "Déploiement de $NEW_TAG (version en service : ${PREVIOUS_TAG:-aucune})"
export IMAGE_TAG="$NEW_TAG"

# 1. Images. Les tags sha-<commit> sont immuables : inutile de retélécharger une image présente.
if [ -n "$GHCR_USER" ]; then
  read -r GHCR_TOKEN || true
  [ -n "$GHCR_TOKEN" ] || { echo "Jeton GHCR absent de l'entrée standard" >&2; exit 1; }
  trap 'docker logout ghcr.io > /dev/null 2>&1 || true' EXIT
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "$GHCR_USER" --password-stdin
  unset GHCR_TOKEN
fi
for component in backend frontend; do
  image="$IMAGE_REPO/$component:$NEW_TAG"
  docker image inspect "$image" > /dev/null 2>&1 || docker pull -q "$image"
done

# 2. Sauvegarde, s'il existe déjà un déploiement. Un échec arrête tout ici.
if [ -n "$PREVIOUS_TAG" ]; then
  bash backup.sh "$PREVIOUS_TAG"
fi

# 3. Migration, pendant que la version précédente continue de servir.
compose up -d --wait --wait-timeout 60 postgres
if ! compose run --rm -T --no-deps migrate; then
  echo "Migration en échec : déploiement abandonné, ${PREVIOUS_TAG:-aucune version} reste en service" >&2
  exit 1
fi

# 4. Bascule et vérification
if switch_to "$NEW_TAG" && bash smoke.sh "$BASE" "$NEW_TAG"; then
  if [ -n "$PREVIOUS_TAG" ] && [ "$PREVIOUS_TAG" != "$NEW_TAG" ]; then
    echo "$PREVIOUS_TAG" > .previous_tag
  fi
  echo "$NEW_TAG" > .deployed_tag

  # Ne conserver que les images en service et précédentes, pour ne pas saturer le disque.
  KEEP="$(cat .previous_tag 2>/dev/null || true)"
  for component in backend frontend; do
    docker image ls --format '{{.Repository}}:{{.Tag}}' "$IMAGE_REPO/$component" | while read -r image; do
      case "${image##*:}" in
        "$NEW_TAG"|"$KEEP") ;;
        *) docker image rm "$image" > /dev/null 2>&1 || true ;;
      esac
    done
  done
  echo "Déploiement réussi : $NEW_TAG"
  exit 0
fi

# 5. Échec : retour arrière
echo "Vérification en échec : retour arrière" >&2
compose logs --no-color --tail=50 backend || true
if [ -z "$PREVIOUS_TAG" ]; then
  echo "Premier déploiement : aucune version antérieure vers laquelle revenir" >&2
elif switch_to "$PREVIOUS_TAG" && bash smoke.sh "$BASE" "$PREVIOUS_TAG"; then
  echo "Rollback réussi : $PREVIOUS_TAG est de nouveau en service"
else
  echo "ROLLBACK EN ÉCHEC : intervention manuelle requise" >&2
fi
exit 1
```

**`deploy/smoke.sh`** (partagé par la CI et le CD)

```
#!/usr/bin/env bash
# Usage : bash smoke.sh <url_de_base> [version_attendue]
set -uo pipefail

BASE="$1"
EXPECTED="${2:-}"

for i in $(seq 1 12); do
  health="$(curl -fsS --max-time 5 "$BASE/api/health" 2>/dev/null || true)"
  home="$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' "$BASE/" || true)"
  auth="$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' "$BASE/api/auth/me" || true)"

  ok=1
  [[ "$health" == *'"status":"ok"'* ]] || ok=0
  if [[ -n "$EXPECTED" ]]; then
    needle='"version":"'"$EXPECTED"'"'
    [[ "$health" == *"$needle"* ]] || ok=0
  fi
  [[ "$home" == "200" ]] || ok=0
  [[ "$auth" == "401" ]] || ok=0

  if [[ "$ok" == 1 ]]; then
    echo "Smoke test OK (tentative $i)"
    exit 0
  fi
  echo "Smoke test : tentative $i/12 en échec, nouvel essai dans 5 s"
  sleep 5
done

echo "Smoke test KO" >&2
exit 1
```

**`deploy/backup.sh`**

```
#!/usr/bin/env bash
# Sauvegarde la base de production et conserve les 7 sauvegardes les plus récentes.
# Usage : bash backup.sh [étiquette]
set -euo pipefail
umask 077
cd "$(dirname "$0")"

export IMAGE_TAG="${IMAGE_TAG:-backup}"   # requis par l'interpolation du fichier Compose
mkdir -p backups
FILE="backups/taskflow_$(date +%Y%m%d_%H%M%S)_${1:-manuelle}.dump"
PARTIAL="$FILE.partial"
trap 'rm -f "$PARTIAL"' EXIT

in_postgres() { docker compose -f docker-compose.prod.yml exec -T postgres "$@"; }

# Écriture sous un nom temporaire : un dump interrompu ne remplace jamais une bonne sauvegarde.
# shellcheck disable=SC2016  # variables développées dans le conteneur
in_postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' < /dev/null > "$PARTIAL"
in_postgres pg_restore --list < "$PARTIAL" > /dev/null || {
  echo "Sauvegarde illisible : abandon" >&2
  exit 1
}
mv "$PARTIAL" "$FILE"

# shellcheck disable=SC2012  # noms générés par ce script, sans caractère spécial
ls -1t backups/*.dump | tail -n +8 | xargs -r rm --
echo "Sauvegarde créée : $FILE"
```

### 3.6 Gestion des configurations et des secrets

| Variable | Développement | CI (GitHub Actions) | Production (`/opt/taskflow/.env`, permissions `600`) | Rôle |
| --- | --- | --- | --- | --- |
| `POSTGRES_USER` | `taskflow` (défaut Compose) | `taskflow` (valeur jetable, dans le workflow) | `taskflow` | Utilisateur PostgreSQL |
| `POSTGRES_PASSWORD` | `taskflow_local_pwd` | `ci_only_password` (jetable) | généré : `openssl rand -hex 24` | Mot de passe PostgreSQL |
| `POSTGRES_DB` | `taskflow_db` | `taskflow_test` | `taskflow_db` | Nom de la base |
| `DATABASE_URL` | construite par Compose | définie dans le job | construite par Compose à partir des trois variables ci-dessus | Connexion de l’API |
| `JWT_SECRET` | valeur de développement (≥ 32 caractères) | valeur jetable | généré : `openssl rand -base64 48` | Signature des sessions |
| `COOKIE_SECURE` | `false` | — | `true` (HTTPS) ou `false` (HTTP, risque accepté) | Drapeau `Secure` du cookie |
| `LOG_LEVEL` | `debug` | — | `info` | Verbosité des logs |
| `PORT` | `3000` | — | `3000` | Port interne de l’API |
| `HTTP_PORT` | `8080` | — | `8080` | Port publié par le frontend |
| `IMAGE_REPO` | — (build local) | — | `ghcr.io/<propriétaire>/<dépôt>` en minuscules | Préfixe des images |
| `IMAGE_TAG` / `APP_VERSION` | `local` | — | injectés par `deploy.sh` (`sha-<commit>`) | Version exacte déployée |
| `GITHUB_TOKEN` | — | fourni automatiquement | transmis de façon éphémère par le pipeline | Lecture des images sur GHCR |

**Secrets GitHub (rattachés à l’Environment `production`) :**`SSH_HOST`, `SSH_USER`, `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`.

**Principes :**

- les secrets d’exécution (mot de passe PostgreSQL, `JWT_SECRET`) n’existent **que sur le serveur** : la compromission d’un workflow ne les expose pas ;
- les valeurs utilisées en CI sont jetables et sans lien avec la production ;
- `.env` est dans `.gitignore` ; `.env.example` ne contient aucun secret réel ;
- **rotation** documentée dans le runbook : `JWT_SECRET` (invalide toutes les sessions), clé SSH de déploiement (périodiquement et à chaque départ d’un membre), mot de passe PostgreSQL (`ALTER USER`, mise à jour du `.env`, redéploiement).

### 3.7 Sauvegarde et restauration

- **Quand :** automatiquement avant chaque déploiement ; manuellement avec `bash backup.sh`.
- **Format et rétention :**`pg_dump -Fc` (format personnalisé) dans `/opt/taskflow/backups`, permissions restreintes, **7 sauvegardes** conservées.
- **Limite assumée :** les sauvegardes résident sur le même serveur que la base. Une copie hors serveur (stockage objet) est une évolution (4.5).

**Restauration** (procédure du runbook) :

```
cd /opt/taskflow
export IMAGE_TAG="$(cat .deployed_tag)"
docker compose -f docker-compose.prod.yml stop frontend backend
docker compose -f docker-compose.prod.yml exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --exit-on-error --single-transaction' < backups/<fichier>.dump
docker compose -f docker-compose.prod.yml up -d --no-deps --wait backend frontend
```

Au Jalon 2, la restauration est d’abord **testée sur une base vierge** (`createdb taskflow_restore_test`) pour ne jamais risquer la base de production, puis le nombre de lignes de chaque table est comparé.

---

## Partie 4 : Plan, qualité et pilotage

### 4.1 Plan de développement par jalons

**Principe du squelette de bout en bout (*walking skeleton*).** La chaîne complète (CI → image → déploiement → rollback) est livrée sur un produit minimal **avant** les fonctionnalités. Chaque fonctionnalité collaborative est ensuite déployée par le pipeline lui-même, ce qui le valide en continu et garantit une démonstration possible à tout moment.

| Jalon | Intitulé | Livrables | Critère d’acceptation | Estimation (jours-personne) |
| --- | --- | --- | --- | --- |
| **0** | Fondations et gouvernance | Dépôt, protection de `main`, Environment `production`, Dependabot, secret scanning, modèle de PR, README initial, choix de l’hébergeur, serveur provisionné, versions validées | Un push direct sur `main` est refusé ; connexion SSH par clé depuis le poste de l’équipe | 1 |
| **1** | Squelette de bout en bout | `/api/health`, migration 001, `env.js`, logger, arrêt gracieux, page de statut React, Dockerfiles, Compose de développement, CI complète (cinq contrôles) | `docker compose up --build` fonctionne sans configuration ; une PR avec un test cassé est bloquée ; un merge publie les deux images `sha-<commit>` après scan Trivy | 4 |
| **2** | Déploiement continu et rollback | `docker-compose.prod.yml`, `deploy.sh`, `smoke.sh`, `backup.sh`, `cd.yml`, serveur opérationnel | Un merge déploie automatiquement et `/api/health` renvoie le SHA du commit ; **un déploiement volontairement défaillant déclenche le rollback** (service toujours en `200`, job en échec) ; une sauvegarde est restaurée avec succès sur une base vierge | 4 |
| **3** | Comptes et sécurité applicative | EF-02 à EF-05, EF-17, middlewares `auth` et `rateLimit`, `helmet`, tests dédiés | Inscription, connexion, session et déconnexion fonctionnent **en production** ; le 11e essai de connexion en 15 min répond `429` ; seuils de couverture respectés | 4 |
| **4** | Projets et membres | EF-06 à EF-11, EF-18, EF-19, matrice des droits testée | Deux comptes : l’un crée un projet et y ajoute l’autre ; un tiers reçoit `404` ; le propriétaire ne peut pas être retiré | 4 |
| **5** | Tâches collaboratives | EF-12 à EF-15, EF-20 à EF-23 | Deux navigateurs sur le même projet voient les modifications de l’autre en 10 s au plus ; assignation et filtres fonctionnent ; une assignation à un non-membre est refusée | 4 |
| **6** | Durcissement et livraison | CodeQL, `openapi.yaml` complet, seuils de couverture, runbook, test de restauration final, mesure de la durée du pipeline | Checklist 4.4 satisfaite ; démonstration complète : PR bloquée → merge → déploiement → rollback ; pipeline de PR sous 8 minutes | 3 |

Total indicatif : **24 jours-personne**, hors aléas. Les jalons 3 à 5 sont indépendants du pipeline : si le temps manque, on réduit le périmètre fonctionnel, jamais la chaîne DevOps.

### 4.2 Traçabilité exigences → vérification → jalon

| Exigence | Vérification | Jalon |
| --- | --- | --- |
| EF-01, EF-16 | Test d’intégration `health`, test `HealthBadge`, smoke test | 1 |
| EF-02 à EF-05, EF-17 | Tests d’intégration `auth` (dont 401, 409, 429), tests unitaires `authService`, tests `AuthForms` | 3 |
| EF-06 à EF-11, EF-18, EF-19 | Tests d’intégration `projects` et `members` (matrice des droits), tests `ProjectList` et `MemberPanel` | 4 |
| EF-12 à EF-15, EF-20 à EF-23 | Tests d’intégration `tasks`, tests `TaskForm`, `TaskList`, `useAutoRefresh` (minuteurs simulés), démonstration à deux navigateurs | 5 |
| ENF-01, ENF-03 | Job `compose-smoke` (démarrage sans configuration, `id -u`) | 1 |
| ENF-02 | Contrôle de taille en CI, revue des Dockerfiles | 1 |
| ENF-04 | Seuils de couverture bloquants (Jest, Vitest) | 1 à 6 |
| ENF-05 | Test d’intégration d’arrêt (`SIGTERM`) et essai manuel | 1 |
| ENF-06 | Tests d’intégration (cookie, limitation de débit) et revue | 3 |
| ENF-07 | Trivy, `npm audit`, CodeQL ; Dependabot actif | 1 et 6 |
| ENF-08 | Test d’expurgation des logs, revue | 1 |
| ENF-09 | Sauvegarde automatique, restauration testée | 2 |
| ENF-10 | Durée du pipeline mesurée | 6 |
| ENF-11, ENF-12 | Revue manuelle, relecture du runbook | 6 |

### 4.3 Registre des risques

| Risque | Impact | Parade |
| --- | --- | --- |
| Aucun serveur disponible ou budget insuffisant | Bloque les jalons 2 à 6 | Décision au Jalon 0 ; plan B : VM locale avec runner auto-hébergé (3.4) |
| Migration incompatible avec la version précédente | Rollback impossible ou données corrompues | Règle *expand / contract*, revue de chaque migration en PR, sauvegarde avant déploiement |
| Fuite d’un secret | Compromission de la base ou du serveur | Secrets d’exécution limités au serveur, push protection, rotation documentée |
| Dérive du périmètre collaboratif | Retard sur la chaîne DevOps | Hors-périmètre figé (1.4), fonctionnalités livrées après le déploiement continu opérationnel |
| Compromission d’une action ou d’une dépendance | Exécution de code malveillant dans la CI | Actions épinglées par SHA, Dependabot, permissions minimales par job, scan Trivy |
| Disque saturé (images, logs, sauvegardes) | Arrêt du service | Rotation des logs, 7 sauvegardes, nettoyage des images orphelines, vérification de l’espace disque dans le runbook |
| Session volée (JWT non révocable) | Accès illégitime jusqu’à 8 h | Cookie `HttpOnly`, durée courte ; évolution : table de sessions |
| Échec en cours de migration | Base dans un état intermédiaire | Une transaction par migration, sauvegarde préalable, procédure de restauration testée |

### 4.4 Definition of Done (checklist du modèle de PR)

- Les tests couvrant le changement sont ajoutés ; la CI est entièrement verte.
- Les seuils de couverture (80 % backend, 70 % frontend) sont respectés.
- `docs/openapi.yaml` est à jour si l’API change.
- Toute migration est **rétrocompatible** (*expand / contract*) et ne modifie pas une migration existante.
- Aucun secret, jeton ou mot de passe n’apparaît dans le code, les tests ou les logs.
- Le README ou le runbook est mis à jour si l’exploitation est impactée.
- La PR est fusionnée en *squash* avec un titre au format Conventional Commits.

### 4.5 Évolutions possibles (hors périmètre actuel)

- **Temps réel** : SSE ou WebSocket à la place de l’interrogation périodique.
- **Invitations par e-mail** et réinitialisation de mot de passe (service d’envoi à intégrer).
- **Environnement de préproduction** déployé par le même pipeline avec un autre jeu de variables, et promotion de la même image vers la production.
- **Déploiements progressifs** (bleu / vert ou canari) derrière le reverse proxy.
- **Supervision** : métriques (Prometheus), tableaux de bord (Grafana), alertes.
- **Signature des images** (cosign) et vérification de la signature au déploiement.
- **Sauvegardes hors serveur** (stockage objet chiffré) et test de restauration automatisé.
- **Sessions révocables** (table de sessions) et authentification multifacteur.
