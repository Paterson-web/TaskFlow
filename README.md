# TaskFlow CI/CD

Application web collaborative de gestion de tâches, conteneurisée et déployée en continu.

> Document de référence : [CAHIER_DES_CHARGES_CONCEPTION.md](./CAHIER_DES_CHARGES_CONCEPTION.md)

## Décisions validées au Jalon 0

- **Stack technique** :
  - Backend : **Node.js 24 LTS** (Maintenance LTS jusqu'en avril 2028) + Express + Zod + Pino
  - Frontend : **React 19** + Vite + `nginxinc/nginx-unprivileged` (port interne `8080`)
  - Base de données : **PostgreSQL 16** (Alpine, supporté jusqu'en novembre 2028) + `node-pg-migrate`
- **Cible de déploiement** : VPS Linux (Ubuntu LTS) accessible en SSH (`Environment: production` GitHub).
- **Exposition réseau (démonstration)** : HTTP sur le port `8080` (`COOKIE_SECURE=false`, risque documenté en l'absence de nom de domaine ; option HTTPS via Caddy disponible dans `deploy/Caddyfile`).

## Démarrage rapide (développement local)

```bash
docker compose up --build
# L'interface est accessible sur http://localhost:8080
# Si le port 8080 est déjà utilisé sur votre poste :
HTTP_PORT=18080 docker compose up --build
```

## Feuille de route par jalons

- [x] **Jalon 0** — Fondations et gouvernance (dépôt, conventions, Dependabot, modèle de PR, décisions d'architecture)
- [x] **Jalon 1** — Squelette de bout en bout (`/api/health`, migration 001, page de statut React, Dockerfiles, Compose dev, CI complète)
- [ ] **Jalon 2** — Déploiement continu et rollback (`docker-compose.prod.yml`, `deploy.sh`, `smoke.sh`, `backup.sh`, `cd.yml`)
- [ ] **Jalon 3** — Comptes et sécurité applicative (`EF-02` à `EF-05`, `EF-17`, auth, rate limit, helmet)
- [ ] **Jalon 4** — Projets et membres (`EF-06` à `EF-11`, `EF-18`, `EF-19`, matrice des droits)
- [ ] **Jalon 5** — Tâches collaboratives (`EF-12` à `EF-15`, `EF-20` à `EF-23`, synchronisation 10 s)
- [ ] **Jalon 6** — Durcissement et livraison (CodeQL, OpenAPI complet, runbook, test de restauration, mesure CI)
