#!/usr/bin/env bash
# Creates /opt/hula-crm/.env from settings.template. Generates every internal secret on the
# server, and asks for the Google sign-in client and the admin email without echoing secrets.
# Never overwrites an existing file. Run as root on the server.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
target="${HULA_CRM_ENV_FILE:-/opt/hula-crm/.env}"
[ -e "$target" ] && { echo "$target already exists; edit it instead (nano $target)."; exit 1; }

set_value() {
  KEY="$1" VALUE="$2" awk 'BEGIN{k=ENVIRON["KEY"]"="} index($0,k)==1 {print k ENVIRON["VALUE"]; next} {print}' \
    "$target" > "$target.tmp" && mv "$target.tmp" "$target"
}
ask_secret() {
  local value=""
  while [ -z "$value" ]; do read -rsp "$2: " value; echo; done
  set_value "$1" "${value//[[:space:]]/}"
}

umask 077
cp "$here/settings.template" "$target"
app_pw="$(openssl rand -hex 24)"
set_value POSTGRES_PASSWORD "$(openssl rand -hex 24)"
set_value APP_DB_PASSWORD "$app_pw"
set_value EVOLUTION_DB_PASSWORD "$(openssl rand -hex 24)"
set_value DATABASE_URL "postgres://hula_app:$app_pw@postgres:5432/hula_crm"
set_value WS_TICKET_SECRET "$(openssl rand -hex 32)"
set_value TOKEN_ENCRYPTION_KEY "$(openssl rand -base64 32)"
set_value OAUTH_SIGNING_KEY "$(openssl rand -base64 32)"
set_value GARAGE_RPC_SECRET "$(openssl rand -hex 32)"
set_value S3_ACCESS_KEY "$(openssl rand -hex 16)"
set_value S3_SECRET_KEY "$(openssl rand -hex 16)"
set_value EVOLUTION_API_KEY "$(openssl rand -hex 32)"
set_value WHATSAPP_WEBHOOK_TOKEN "$(openssl rand -hex 32)"
unset app_pw

email=""
until [[ "$email" == *@hulaglobal.com ]]; do read -rp "First admin's Google Workspace email: " email; done
set_value SEED_ADMIN_EMAIL "$email"

echo "Paste each value and press Enter (nothing is shown)."
ask_secret GOOGLE_OAUTH_CLIENT_ID "Google OAuth client ID"
ask_secret GOOGLE_OAUTH_CLIENT_SECRET "Google OAuth client secret"

if [ -f /opt/vendor-portal/.env ]; then
  recipient="$(grep -E '^BACKUP_AGE_RECIPIENT=age1' /opt/vendor-portal/.env | cut -d= -f2- || true)"
  [ -n "$recipient" ] && set_value BACKUP_AGE_RECIPIENT "$recipient"
fi

chmod 600 "$target"
echo "Wrote $target (only root can read it). Still empty:"
grep -oE '^[A-Z0-9_]+=$' "$target" | tr -d '=' | sed 's/^/  /'
