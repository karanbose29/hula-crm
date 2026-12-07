#!/usr/bin/env bash
# Encrypted CRM database backup: pg_dump -> age (public key only on this server) -> local copy.
# Only Karan's private key can decrypt. Uses the same age key as the vendor portal's backups.
# Usage: hula/deploy/crm/backup.sh [label]   (label: nightly, before-<release>, before-import ...)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="${HULA_CRM_ROOT:-/opt/hula-crm}"
dir="${BACKUP_DIR:-$root/backups}"
label="${1:-manual}"
recipient="$(grep -E '^BACKUP_AGE_RECIPIENT=' "$root/.env" | cut -d= -f2- || true)"
[[ "$recipient" == age1* ]] || { echo "BACKUP_AGE_RECIPIENT is not set in $root/.env"; exit 1; }

umask 077
mkdir -p "$dir"
name="hula_crm-$(date -u +%Y%m%dT%H%M%SZ)-$label.dump.age"
"$here/dc" exec -T postgres pg_dump -U hula_owner -d hula_crm --format=custom \
  | age -r "$recipient" > "$dir/$name.partial"
mv "$dir/$name.partial" "$dir/$name"
size="$(du -h "$dir/$name" | cut -f1)"
echo "$(date -Is) backup $name ($size) sha256 $(sha256sum "$dir/$name" | cut -c1-16)"

ls -1t "$dir"/hula_crm-*.dump.age 2>/dev/null | tail -n +15 | xargs -r rm -f
