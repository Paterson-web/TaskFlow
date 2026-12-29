# Runbook d'exploitation de TaskFlow

Sauf mention contraire, les commandes s'exécutent **sur le serveur**, avec l'utilisateur `deploy`, dans `/opt/taskflow`.

- [1. Préparer le serveur](#1-préparer-le-serveur-une-seule-fois)
- [2. Raccorder GitHub](#2-raccorder-github-une-seule-fois)
- [3. Déployer](#3-déployer)
- [4. Revenir en arrière](#4-revenir-en-arrière)
- [5. Sauvegarder et restaurer](#5-sauvegarder-et-restaurer)
- [6. Diagnostiquer](#6-diagnostiquer)
- [7. Renouveler les secrets](#7-renouveler-les-secrets)
- [8. Activer HTTPS](#8-activer-https)

## 1. Préparer le serveur (une seule fois)

Prérequis : Ubuntu LTS, 2 vCPU, 2 Go de RAM, Docker Engine 25 ou plus récent avec Compose v2 ([installation officielle](https://docs.docker.com/engine/install/ubuntu/)).

**Sur votre poste**, créer une clé réservée au pipeline (sans phrase secrète, car GitHub l'utilise sans intervention) :

```bash
ssh-keygen -t ed25519 -N '' -C taskflow-deploy -f ~/.ssh/taskflow_deploy
cat ~/.ssh/taskflow_deploy.pub
```

**Sur le serveur, en root**, en remplaçant `CLE_PUBLIQUE` par la ligne affichée :

```bash
adduser --disabled-password --gecos '' deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
echo 'CLE_PUBLIQUE' > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys
install -d -m 750 -o deploy -g deploy /opt/taskflow

ufw allow 22/tcp
ufw allow 8080/tcp
ufw enable
```

> Le groupe `docker` équivaut à des droits root : cette clé ne doit servir à rien d'autre.
>
> **Docker contourne ufw** pour les ports qu'il publie. C'est le fichier Compose qui protège PostgreSQL et l'API, en ne publiant pas leurs ports.

**Sur le serveur, avec `deploy`** (`su - deploy`), créer le `.env` avec des secrets générés sur place :

```bash
cd /opt/taskflow
umask 077
cat > .env <<EOF
POSTGRES_USER=taskflow
POSTGRES_PASSWORD=$(openssl rand -hex 24)
POSTGRES_DB=taskflow_db
JWT_SECRET=$(openssl rand -base64 48)
COOKIE_SECURE=false
LOG_LEVEL=info
HTTP_PORT=8080
IMAGE_REPO=ghcr.io/paterson-web/taskflow
EOF
```

`COOKIE_SECURE=false` n'est acceptable que pour une démonstration en HTTP. Avec un nom de domaine, suivre aussi la section 8.

## 2. Raccorder GitHub (une seule fois)

**Sur votre poste**, à la racine du dépôt, en remplaçant `ADRESSE_DU_VPS` :

```bash
VPS=ADRESSE_DU_VPS

# Environnement « production », réservé à la branche main
gh api -X PUT repos/Paterson-web/TaskFlow/environments/production --input - <<'EOF'
{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
EOF
gh api -X POST repos/Paterson-web/TaskFlow/environments/production/deployment-branch-policies -f name=main

# Identité du serveur : comparer l'empreinte affichée avec celle du serveur
ssh-keyscan -t ed25519 "$VPS" > /tmp/taskflow_known_hosts
ssh-keygen -lf /tmp/taskflow_known_hosts
```

Sur le serveur, depuis la console de l'hébergeur, `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` doit afficher la même empreinte. Si c'est le cas :

```bash
gh secret set SSH_HOST --env production --body "$VPS"
gh secret set SSH_USER --env production --body deploy
gh secret set SSH_PRIVATE_KEY --env production < ~/.ssh/taskflow_deploy
gh secret set SSH_KNOWN_HOSTS --env production < /tmp/taskflow_known_hosts

# Contrôle final : doit afficher la version de Docker sans demander de mot de passe
ssh -i ~/.ssh/taskflow_deploy -o UserKnownHostsFile=/tmp/taskflow_known_hosts deploy@"$VPS" docker version --format '{{.Server.Version}}'
```

## 3. Déployer

Chaque fusion sur `main` se déploie seule : CI verte, puis workflow **CD**. `deploy.sh` enchaîne :

1. le téléchargement des images ;
2. la sauvegarde de la base ;
3. la migration, pendant que l'ancienne version sert encore ;
4. la bascule, avec quelques secondes d'interruption ;
5. le smoke test, puis le retour arrière automatique en cas d'échec.

Vérifier la version en service : `curl -s http://127.0.0.1:8080/api/health`.

| Message | Service | Action |
| --- | --- | --- |
| `Déploiement réussi` | Nouvelle version | Aucune |
| `Migration en échec` | Ancienne version, sans interruption | Corriger la migration dans une nouvelle PR |
| `Rollback réussi` | Ancienne version | Lire les journaux du job CD, corriger dans une nouvelle PR |
| `ROLLBACK EN ÉCHEC` | Probablement arrêté | Intervenir : sections 6, puis 5 si les données sont touchées |

Le retour arrière change les images, pas `docker-compose.prod.yml` : une modification de ce fichier doit rester compatible avec la version précédente.

## 4. Revenir en arrière

Les images de la version précédente restent sur le serveur :

```bash
bash deploy.sh "$(cat .previous_tag)"
```

La base n'est pas modifiée : le schéma reste compatible grâce à la règle *expand / contract*. La prochaine fusion sur `main` redéploiera la version la plus récente ; annuler aussi le commit fautif avec `git revert`.

## 5. Sauvegarder et restaurer

`bash backup.sh` crée une sauvegarde dans `backups/`. Une sauvegarde précède aussi chaque déploiement, et les 7 plus récentes sont conservées. Elles sont sur le même serveur que la base : en copier régulièrement une ailleurs.

Préparer les commandes suivantes :

```bash
export IMAGE_TAG="$(cat .deployed_tag)"
C="docker compose -f docker-compose.prod.yml"
ls -1t backups/
DUMP=backups/NOM_DU_FICHIER.dump
```

**Tester une sauvegarde sur une base vierge** (sans risque pour la production) :

```bash
$C exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" taskflow_restore_test'
$C exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d taskflow_restore_test --no-owner --exit-on-error' < "$DUMP"
for t in users projects project_members tasks; do
  $C exec -T postgres sh -c "psql -U \"\$POSTGRES_USER\" -d taskflow_restore_test -Atc 'SELECT count(*) FROM $t'" < /dev/null
done
$C exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" taskflow_restore_test'
```

**Restaurer la production.** Les données créées depuis la sauvegarde seront perdues : lancer d'abord `bash backup.sh avant-restauration`.

```bash
$C stop frontend backend
$C exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner --exit-on-error --single-transaction' < "$DUMP"
$C up -d --no-deps --wait backend frontend
bash smoke.sh http://127.0.0.1:8080 "$IMAGE_TAG"
```

La restauration est faite en une transaction : si elle échoue, la base reste inchangée. Ne pas utiliser `$C start`, qui échoue faute de conteneur `migrate`.

## 6. Diagnostiquer

```bash
export IMAGE_TAG="$(cat .deployed_tag)"
C="docker compose -f docker-compose.prod.yml"
$C ps
$C logs --tail=100 backend
$C logs --tail=100 postgres
df -h / && docker system df
```

Après chaque déploiement réussi, seules les images en service et précédentes sont conservées.

PostgreSQL n'est pas mis à jour par les déploiements. Pour appliquer un correctif de la version 16 (courte interruption) :

```bash
bash backup.sh avant-maj-postgres
$C pull postgres && $C up -d --wait postgres
```

## 7. Renouveler les secrets

Modifier `.env`, puis relancer la version en service avec `bash deploy.sh "$(cat .deployed_tag)"`.

- **`JWT_SECRET`** : `openssl rand -base64 48`. Déconnecte tous les utilisateurs.
- **`POSTGRES_PASSWORD`** : changer d'abord le mot de passe dans la base, avec une valeur issue de `openssl rand -hex 24` : `$C exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'`, puis `\password`. Reporter ensuite la même valeur dans `.env` et relancer aussitôt.
- **Clé SSH** : refaire la clé (section 1), remplacer `authorized_keys`, puis le secret `SSH_PRIVATE_KEY` (section 2). À faire au départ de chaque membre.

## 8. Activer HTTPS

Prérequis : un nom de domaine pointant vers le serveur. En root : `ufw allow 80/tcp`, `ufw allow 443/tcp`, `ufw delete allow 8080/tcp`.

Dans `.env` :

```bash
COMPOSE_PROFILES=tls
DOMAIN=taskflow.example.com
COOKIE_SECURE=true
HTTP_BIND=127.0.0.1
```

Puis `bash deploy.sh "$(cat .deployed_tag)"`. Caddy obtient et renouvelle le certificat automatiquement.
