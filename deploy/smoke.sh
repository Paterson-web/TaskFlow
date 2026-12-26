#!/usr/bin/env bash
# Usage : bash deploy/smoke.sh <url_de_base> [version_attendue]
set -uo pipefail

BASE="$1"
EXPECTED="${2:-}"

for i in $(seq 1 12); do
  health="$(curl -fsS --max-time 5 "$BASE/api/health" 2>/dev/null || true)"
  home="$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' "$BASE/" || true)"

  ok=1
  [[ "$health" == *'"status":"ok"'* ]] || ok=0
  if [[ -n "$EXPECTED" ]]; then
    needle='"version":"'"$EXPECTED"'"'
    [[ "$health" == *"$needle"* ]] || ok=0
  fi
  [[ "$home" == "200" ]] || ok=0

  if [[ "$ok" == 1 ]]; then
    echo "Smoke test OK (tentative $i)"
    exit 0
  fi

  echo "Smoke test : tentative $i/12 en échec, nouvel essai dans 5 s"
  sleep 5
done

echo "Smoke test KO" >&2
exit 1
