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
