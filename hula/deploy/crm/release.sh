#!/usr/bin/env bash
# Release a commit to the VPS: pull its image from GHCR, back up, migrate, start, health-check.
# If the new version is unhealthy, the previous version is started again.
# Usage: hula/deploy/crm/release.sh            (latest main)
#        hula/deploy/crm/release.sh 1c011d8    (a specific commit; its image must exist)
set -euo pipefail
main() {
  local here; here="$(cd "$(dirname "$0")" && pwd)"
  local repo; repo="$(cd "$here/../../.." && pwd)"
  local root="${HULA_CRM_ROOT:-/opt/hula-crm}"
  local state="$root/state"
  local ref="${1:-origin/main}"
  dc() { "$here/dc" "$@"; }

  cd "$repo"
  git fetch --quiet origin
  local sha; sha="$(git rev-parse "${ref}^{commit}")"
  local previous; previous="$(cat "$state/current" 2>/dev/null || true)"
  echo "== Releasing ${sha:0:12} (running now: ${previous:0:12})"
  docker pull --quiet "ghcr.io/karanbose29/hula-crm:$sha" >/dev/null \
    || { echo "No image for ${sha:0:12} yet. Wait for the image workflow on GitHub, then re-run."; exit 1; }
  git checkout --quiet --detach "$sha"

  export APP_TAG="$sha"
  dc up -d --wait postgres garage
  if [ -n "$previous" ]; then
    echo "== Backup before migrating"
    "$here/backup.sh" "before-${sha:0:12}"
  fi

  echo "== Migrations and storage"
  dc up --no-build --exit-code-from migrate migrate
  dc up --no-build --exit-code-from storagecors storagecors

  echo "== Starting ${sha:0:12}"
  if dc up -d --no-build --wait --wait-timeout 180 app ws worker; then
    [ -n "$previous" ] && [ "$previous" != "$sha" ] && echo "$previous" > "$state/previous"
    echo "$sha" > "$state/current"
    echo "Release ${sha:0:12} is live."
  else
    echo "!! ${sha:0:12} did not become healthy. Recent app logs:"
    dc logs --tail 40 app || true
    if [ -n "$previous" ]; then
      echo "== Starting the previous version ${previous:0:12} again"
      git checkout --quiet --detach "$previous"
      APP_TAG="$previous" dc up -d --no-build --wait app ws worker
      echo "Back on ${previous:0:12}. The database keeps the new migrations."
    fi
    exit 1
  fi

  docker images ghcr.io/karanbose29/hula-crm --format '{{.CreatedAt}}\t{{.Repository}}:{{.Tag}}' \
    | sort -r | tail -n +6 | cut -f2 | xargs -r docker rmi >/dev/null 2>&1 || true
}
main "$@"
exit
