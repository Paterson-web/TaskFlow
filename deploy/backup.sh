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
