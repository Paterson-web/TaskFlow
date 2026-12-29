# TaskFlow CI/CD

Application web collaborative de gestion de tâches, conteneurisée et déployée en continu.

> Document de référence : [CAHIER_DES_CHARGES_CONCEPTION.md](./CAHIER_DES_CHARGES_CONCEPTION.md)

## Décisions validées au Jalon 0

- **Stack technique** :
  - Backend : **Node.js 24 LTS** (Maintenance LTS jusqu'en avril 2028) + Express + Zod + Pino
  - Frontend : **React 19** + Vite + `nginxinc/nginx-unprivileged` (port interne `8080`)
  - Base de données : **PostgreSQL 16** (Alpine, supporté jusqu'en novembre 2028) + `node-pg-migrate`
- **Cible de déploiement** : VPS Linux (Ubuntu LTS) accessible en SSH (`Environment: production` GitHub).
- **Exposition réseau (démonstration)** : HTTP sur le port `8080` (`COOKIE_SECURE=false`, risque documenté en l'absence de nom de domaine ; option HTTPS via Caddy décrite dans le [runbook](./docs/runbook.md)).

## Démarrage rapide (développement local)

```bash
docker compose up --build
# L'interface est accessible sur http://localhost:8080
# Si le port 8080 est déjà utilisé sur votre poste :
HTTP_PORT=18080 docker compose up --build
```

## Tests et qualité

Prérequis : **Node.js 24** (`nvm use` lit `.nvmrc`).

```bash
# Backend : lint et tests unitaires (sans base de données)
cd backend && npm ci && npm run lint && npm run test:unit

# Backend : tests d'intégration et couverture (seuil 80 %), contre un PostgreSQL jetable
docker run -d --rm --name taskflow-test-db -p 5432:5432 \
  -e POSTGRES_USER=taskflow -e POSTGRES_PASSWORD=test -e POSTGRES_DB=taskflow_test postgres:16-alpine
export DATABASE_URL=postgresql://taskflow:test@localhost:5432/taskflow_test
export JWT_SECRET=test-only-jwt-secret-0123456789abcdef
npm run migrate:up && npm run test:coverage
docker stop taskflow-test-db

# Frontend : lint, tests avec couverture (seuil 70 %) et build
cd ../frontend && npm ci && npm run lint && npm run test:coverage && npm run build
```

## Déploiement

Chaque fusion sur `main` est déployée automatiquement sur le VPS une fois la CI verte, avec sauvegarde, smoke test et retour arrière automatique. Préparation du serveur, restauration et dépannage : [docs/runbook.md](./docs/runbook.md).

## Feuille de route par jalons

- [x] **Jalon 0** — Fondations et gouvernance (dépôt, conventions, Dependabot, modèle de PR, décisions d'architecture)
- [x] **Jalon 1** — Squelette de bout en bout (`/api/health`, migration 001, page de statut React, Dockerfiles, Compose dev, CI complète)
- [ ] **Jalon 2** — Déploiement continu et rollback (`docker-compose.prod.yml`, `deploy.sh`, `smoke.sh`, `backup.sh`, `cd.yml`)
- [ ] **Jalon 3** — Comptes et sécurité applicative (`EF-02` à `EF-05`, `EF-17`, auth, rate limit, helmet)
- [ ] **Jalon 4** — Projets et membres (`EF-06` à `EF-11`, `EF-18`, `EF-19`, matrice des droits)
- [ ] **Jalon 5** — Tâches collaboratives (`EF-12` à `EF-15`, `EF-20` à `EF-23`, synchronisation 10 s)
- [ ] **Jalon 6** — Durcissement et livraison (CodeQL, OpenAPI complet, runbook, test de restauration, mesure CI)
