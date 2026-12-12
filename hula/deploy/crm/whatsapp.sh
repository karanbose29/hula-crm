#!/usr/bin/env bash
# Links one WhatsApp number to the CRM through the Evolution gateway, as a WhatsApp "Linked device".
# Runs on the server as root, after the gateway is started (dc --profile whatsapp up -d evolution).
#   whatsapp.sh create          create the instance and point its webhook at the app
#   whatsapp.sh qr              save a fresh QR code to /opt/hula-crm/state/whatsapp-qr.png
#   whatsapp.sh settings        re-apply the settings above to the existing instance
#   whatsapp.sh status          print the link state (open = linked)
#   whatsapp.sh owner EMAIL     credit messages sent from the phone to this CRM user
#   whatsapp.sh logout          unlink the device
# Secrets stay inside the app container: the script reads EVOLUTION_API_KEY and
# WHATSAPP_WEBHOOK_TOKEN from its environment and never prints them.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
dc="$here/dc"
root="${HULA_CRM_ROOT:-/opt/hula-crm}"
instance="${WHATSAPP_INSTANCE:-hula}"

evolution() {
  "$dc" exec -T -e EVO_CMD="$1" -e EVO_INSTANCE="$instance" app node --input-type=module - <<'JS'
const base = "http://evolution:8080";
const cmd = process.env.EVO_CMD;
const instance = process.env.EVO_INSTANCE;
const apikey = process.env.EVOLUTION_API_KEY ?? "";
const token = process.env.WHATSAPP_WEBHOOK_TOKEN ?? "";
if (apikey === "" || token === "") {
  console.error("EVOLUTION_API_KEY and WHATSAPP_WEBHOOK_TOKEN must be set in /opt/hula-crm/.env");
  process.exit(1);
}
async function call(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { apikey, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`${method} ${path} failed with HTTP ${res.status}`);
    process.exit(1);
  }
  return json;
}
const webhook = {
  enabled: true,
  url: "http://app:3000/api/whatsapp/webhook",
  byEvents: false,
  base64: false,
  headers: { "x-hula-webhook-token": token },
  events: ["MESSAGES_UPSERT", "MESSAGES_SET"],
};
const settings = {
  rejectCall: false,
  groupsIgnore: true,
  alwaysOnline: false,
  readMessages: false,
  readStatus: false,
  syncFullHistory: true,
};
if (cmd === "create") {
  await call("POST", "/instance/create", {
    instanceName: instance,
    integration: "WHATSAPP-BAILEYS",
    qrcode: false,
    ...settings,
  });
  await call("POST", `/webhook/set/${instance}`, { webhook });
  await call("POST", `/settings/set/${instance}`, settings);
  console.log(`instance ${instance} created; webhook and settings applied`);
} else if (cmd === "qr") {
  const r = await call("GET", `/instance/connect/${instance}`);
  const data = typeof r.base64 === "string" ? r.base64.replace(/^data:image\/png;base64,/, "") : "";
  if (data === "") {
    console.error("no QR code returned (already linked? run status)");
    process.exit(1);
  }
  process.stdout.write(data);
} else if (cmd === "settings") {
  await call("POST", `/settings/set/${instance}`, settings);
  console.log(`settings applied to ${instance}; they take effect at the next link`);
} else if (cmd === "status") {
  const r = await call("GET", `/instance/connectionState/${instance}`);
  console.log(r?.instance?.state ?? "unknown");
} else if (cmd === "logout") {
  await call("DELETE", `/instance/logout/${instance}`);
  console.log("unlinked");
}
JS
}

case "${1:-}" in
  create | settings | status | logout) evolution "$1" ;;
  qr)
    out="$root/state/whatsapp-qr.png"
    umask 077
    evolution qr | base64 -d > "$out"
    echo "QR code saved to $out (valid for about a minute; run qr again for a fresh one)"
    ;;
  owner)
    email="${2:?usage: whatsapp.sh owner EMAIL}"
    "$dc" exec -T postgres psql -U hula_owner -d hula_crm -v ON_ERROR_STOP=1 \
      -v instance="$instance" -v email="$email" <<'SQL'
INSERT INTO whatsapp_device_owners (instance, device_source, user_id)
SELECT :'instance', src, u.id FROM users u CROSS JOIN (VALUES ('phone'), ('linked_device')) s(src)
 WHERE lower(u.email) = lower(:'email')
ON CONFLICT (instance, device_source) DO UPDATE SET user_id = EXCLUDED.user_id;
SELECT count(*) AS owner_rows FROM whatsapp_device_owners WHERE instance = :'instance';
SQL
    ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
