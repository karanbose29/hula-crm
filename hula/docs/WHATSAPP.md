# WhatsApp sync

One WhatsApp number (Karan's) is linked to the CRM as a WhatsApp "Linked device", the same
way WhatsApp Web is linked. The Evolution gateway holds that link and posts each message to
the CRM. The CRM keeps a message only when the other person's number belongs to a CRM
contact; everything else is dropped on arrival and never stored.

## What is stored, and where it shows

- Messages to and from CRM contacts, matched by phone number (E.164) through
  `person_phone_index`. The index follows every create and edit of a contact's phone numbers
  (database trigger `persons_sync_phone_index`, migration 0094).
- A number shared by two or more contacts is stored as `ambiguous`, with no contact, and is
  not shown on any page.
- Each matched message is linked to the contact's open deals at the time it arrives.
- Messages show on the contact's timeline and on the timeline of each linked deal.
- Groups, status updates, reactions and edits are ignored. Media is recorded by type only
  (for example `[image]`), never downloaded.
- When the phone is linked, WhatsApp sends the chat history it holds (`syncFullHistory: true`,
  chosen by Karan on 12 Dec 2026 so all records are in one place). How far back it goes is
  WhatsApp's choice, not ours. History goes through the same filter: only chats with CRM
  contacts are stored. A message already stored is never stored twice.
- One webhook call may carry up to 100 MB (`WHATSAPP_WEBHOOK_MAX_BYTES`), so large history
  batches are not refused.
- Evolution itself stores no messages, chats or contacts (`DATABASE_SAVE_*` all `false`).

## How the pieces connect

- Evolution runs under the compose profile `whatsapp`, off by default.
- It posts `messages.upsert` and `messages.set` to `http://app:3000/api/whatsapp/webhook`
  on the internal `whatsapp` network, with the header `x-hula-webhook-token`.
- The app refuses any request without the token (`WHATSAPP_WEBHOOK_TOKEN` in
  `/opt/hula-crm/.env`) and the edge proxy answers 404 for `/api/whatsapp/*`, so the
  webhook cannot be reached from the internet.
- Messages sent from the phone are credited to the device owner set with
  `whatsapp.sh owner`. Without an owner they show as "WhatsApp (unknown sender)".

## Why messages were dropped

Each webhook call logs one line with counts only, never numbers or text:
`whatsapp webhook stored=N group=N broadcast=N hiddenId=N invalidNumber=N ignoredType=N malformed=N notContact=N`.
Read them with `dc logs app | grep "whatsapp webhook"`. `notContact` means the number is on no
CRM contact; `hiddenId` means WhatsApp sent a hidden id with no phone number.

## Turning it on (server, as root)

Each step changes production, so each waits for Karan's yes.

1. Add the webhook token to `/opt/hula-crm/.env` if it is not there yet:
   `grep -q '^WHATSAPP_WEBHOOK_TOKEN=.' /opt/hula-crm/.env || echo "WHATSAPP_WEBHOOK_TOKEN=$(openssl rand -hex 32)" >> /opt/hula-crm/.env`
2. Pin the Evolution image by digest: pull the chosen release, then set
   `EVOLUTION_IMAGE=evoapicloud/evolution-api@sha256:...` in `/opt/hula-crm/.env`.
3. Release the app so it reads the token, then start the gateway:
   `/opt/hula-crm/app/hula/deploy/crm/dc --profile whatsapp up -d evolution`
4. `whatsapp.sh create`, then `whatsapp.sh owner karan@...` (the CRM user's email).
5. `whatsapp.sh qr` saves a QR code to `/opt/hula-crm/state/whatsapp-qr.png`. On the
   phone: WhatsApp, Settings, Linked devices, Link a device, scan it. The code expires in
   about a minute; run `qr` again for a fresh one.
6. `whatsapp.sh status` prints `open` once linked.

## Our gateway image (`hula/deploy/evolution/`)

The CRM runs its own build of Evolution 2.3.8, `ghcr.io/karanbose29/hula-evolution`, made by
the `gateway-image` workflow. Karan chose this on 12 Dec 2026 over Evolution 2.4.0, which
refuses all requests until it is registered with the Evolution Foundation licensing server.

`build.sh` takes the 2.3.8 source at a pinned commit and changes three things:

- **WhatsApp library 7.0.0-rc14** (was rc.9). It fixes advisory GHSA-qvv5-jq5g-4cgg, where any
  sender could make a message look like someone else's or inject fake history.
- **Status acks** (`overlay/patches/baileys+7.0.0-rc14.patch`): the fix Evolution 2.3.8 already
  carried for rc.9, moved to rc14.
- **Phone numbers for hidden ids in history** (`overlay/src/utils/resolveLidRemoteJidAlt.ts`,
  `service.patch`): WhatsApp history often names a chat only by its hidden id (`@lid`). The
  gateway now fills `remoteJidAlt` with the phone number, taken from the contacts in the same
  history batch or from the library's stored mapping, so the CRM can match it. It never
  replaces a number already there. History messages arrive in WhatsApp's wire format, whose key
  prints only four fields as JSON, so the resolver gives such a message a plain key object;
  otherwise the phone number is lost on the way to the CRM (seen on 12 Dec 2026).

`check-image.sh` refuses an image that lacks any of these. Each merge to `main` that touches
`hula/deploy/evolution/` publishes a new image tagged with the commit. To switch, set
`EVOLUTION_IMAGE=ghcr.io/karanbose29/hula-evolution:<commit>@sha256:<digest>` in
`/opt/hula-crm/.env` and run `dc --profile whatsapp up -d evolution`. To go back, set it to the
previous line kept in `/opt/hula-crm/backups/evolution-before-*/README`.

## Pulling in the full history again

WhatsApp sends history only when a device is linked, so this means linking again. Each step
waits for Karan's yes; the last needs his phone.

1. `whatsapp.sh settings` applies the settings in the script (full history on).
2. `whatsapp.sh logout` unlinks the device.
3. `whatsapp.sh qr`, then scan it on the phone as when turning it on.
4. Watch `dc logs evolution | grep "recv "` for history batches arriving, and
   `dc logs app | grep "whatsapp webhook"` for what was stored or dropped.

## Turning it off

`whatsapp.sh logout` unlinks the device (it also disappears from the phone's Linked devices
list), then `dc stop evolution`. Stored messages stay in the CRM.

## Risk

Evolution uses WhatsApp's linked-device protocol, which WhatsApp does not offer for business
integrations. WhatsApp can restrict a number it sees used this way. Karan accepted this risk
for his own number on 2026-12-08.
