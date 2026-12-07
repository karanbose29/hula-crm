# Phase 3: deploying the CRM on the Hula VPS

The CRM runs on the same Hostinger VPS as the vendor portal, as its own Docker Compose project. Karan runs every step himself and approves each production change before it runs. No step prints a secret; the secrets are generated on the server and stay in `/opt/hula-crm/.env` (root only).

## How it fits together

- **Shared proxy (`edge`).** One Caddy container serves `vendors.hulaglobal.com`, `crm.hulaglobal.com` and `s3.crm.hulaglobal.com`. It is the only container with public ports. Its config is `hula/deploy/edge/`. It reuses the vendor portal's certificate volume, so the portal keeps its certificate.
- **CRM project (`hula-crm`).** Postgres, Garage (file storage), the app, the WS server and the worker, from `docker-compose.yml` plus `hula/deploy/crm/compose.prod.yaml`. Always run it through `hula/deploy/crm/dc`.
- **Images.** GitHub Actions (`.github/workflows/image.yml`) builds `ghcr.io/karanbose29/hula-crm:<commit>` after each merge to `main`. The server only pulls.
- **Database roles.** `hula_owner` runs migrations, imports and seeds. `hula_app` (no superuser, no `BYPASSRLS`, owns no tables) runs the app, WS server and workers, so row-level security applies. `evolution` is confined to its own database for the WhatsApp gateway. `hula/deploy/crm/initdb/10-roles.sh` creates them.
- **Server folders.** `/opt/hula-crm/app` (clone of this repo), `/opt/hula-crm/.env`, `/opt/hula-crm/state` (running commit), `/opt/hula-crm/backups`, `/opt/hula-crm/import` (temporary, for the import only).

## Steps

Each step says where it runs. Send back only the output the step names.

### 1. Make the image public (GitHub, once)

After this PR merges, the "image" workflow builds the first image. Then on GitHub: your profile → Packages → `hula-crm` → Package settings → Change visibility → Public. The image holds only code from this public repo, no settings or data. Expected: the package page shows "Public".

### 2. DNS (GoDaddy, where hulaglobal.com's DNS lives)

Add two `A` records pointing at the VPS's public IP (the one `vendors.hulaglobal.com` already uses), TTL 1 hour: `crm` and `s3.crm`. Check from the Mac Terminal:

```bash
dig +short crm.hulaglobal.com s3.crm.hulaglobal.com vendors.hulaglobal.com @8.8.8.8
```

Expected: the same IP three times.

### 3. Google sign-in client (Google Cloud console)

Create an OAuth client of type "Web application" in a Hula Google Cloud project, with the consent screen set to Internal. Authorised redirect URIs:

- `https://crm.hulaglobal.com/auth/callback`
- `https://crm.hulaglobal.com/api/gmail/oauth/callback`

Keep the client ID and secret open; step 5 asks for them on the server. Do not paste them in chat.

### 4. Folders, network and code (Hostinger server terminal)

```bash
install -d -m 700 /opt/hula-crm /opt/hula-crm/state /opt/hula-crm/backups /opt/hula-crm/import
```

```bash
git clone https://github.com/karanbose29/hula-crm.git /opt/hula-crm/app
```

```bash
docker network inspect edge >/dev/null 2>&1 || docker network create edge
```

Expected: no errors.

### 5. Settings (Hostinger server terminal)

```bash
/opt/hula-crm/app/hula/deploy/crm/setup-env.sh
```

It generates every internal secret, asks for the first admin's Google Workspace email, then the Google client ID and secret (hidden while typing), and copies the backup public key from the vendor portal's settings. Expected last lines: "Wrote /opt/hula-crm/.env" and a "Still empty" list with nothing under it (`BACKUP_AGE_RECIPIENT` appears there only if the portal has no backup key). Send back the "Still empty" list.

### 6. First release (Hostinger server terminal)

```bash
/opt/hula-crm/app/hula/deploy/crm/release.sh
```

It pulls the image for the latest `main`, starts Postgres (which creates the roles), runs the migrations, sets up storage, and starts the app, WS server and worker. Nothing is public yet. Expected last line: "Release … is live." Then check the app role:

```bash
/opt/hula-crm/app/hula/deploy/crm/dc exec -T postgres psql -U hula_owner -d hula_crm -c "select rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('hula_app', 'evolution')"
```

Expected: both rows show `f` and `f`.

### 7. Proxy switchover (Hostinger server terminal, about a minute of portal downtime)

Needs karanbose29/vendor-portal#15 merged first (its own Caddy off on the server, its app on the `edge` network as `vendor-portal-app`). Then:

```bash
cd /opt/vendor-portal/app && git fetch --quiet origin && deploy/vps/release.sh
```

```bash
docker rm -f vendor-portal-caddy-1
```

```bash
docker compose -p edge -f /opt/hula-crm/app/hula/deploy/edge/compose.yaml up -d
```

From the Mac Terminal:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://vendors.hulaglobal.com/healthz https://crm.hulaglobal.com/api/health
```

Expected: `200` twice. The CRM certificates are issued on the first request, which can take up to a minute. To undo: `docker compose -p edge -f /opt/hula-crm/app/hula/deploy/edge/compose.yaml down`, then start the portal's previous release, which brings its own Caddy back.

### 8. First sign-in (browser)

Open `https://crm.hulaglobal.com` and sign in with the admin email from step 5. That account becomes the only admin.

### 9. Vendor onboarding pipeline and role (Hostinger server terminal)

```bash
/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/seed-vendor-onboarding.mjs
```

Expected: the pipeline and permission set IDs. Safe to repeat.

### 10. Nightly backup (Hostinger server terminal)

```bash
printf 'SHELL=/bin/bash\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\n45 2 * * * root /opt/hula-crm/app/hula/deploy/crm/backup.sh nightly >> /var/log/hula-crm-backup.log 2>&1\n' > /etc/cron.d/hula-crm
```

```bash
/opt/hula-crm/app/hula/deploy/crm/backup.sh manual
```

Expected: one line with the file name, size and a checksum prefix. Backups are encrypted with the same key as the portal's and kept on the server (14 newest). Copying them off the server is a separate, later change.

### 11. Import (Mac Terminal, then Hostinger server terminal)

Follows `IMPORT_CANONICAL.md`. The files go in `/opt/hula-crm/import` on the server, which the `tools` service mounts read-only at `/import`. Take a `before-import` backup first, run the dry run, fix owners, then `--apply`, then delete the files. The exact copy and run commands are given at that step, with the real folder names.

### 12. Later, each with its own approval

Sales user accounts (Riya on the sales side), the agents' OAuth clients, and the WhatsApp gateway (`EVOLUTION_IMAGE` pinned by digest, then the `whatsapp` profile).

## Releasing a new version

After a PR merges and the image workflow finishes (Hostinger server terminal):

```bash
/opt/hula-crm/app/hula/deploy/crm/release.sh
```

It backs up first, migrates, starts the new version and goes back to the previous one if it is unhealthy. If a release changes `hula/deploy/edge/Caddyfile`, restart the proxy afterwards: `docker compose -p edge -f /opt/hula-crm/app/hula/deploy/edge/compose.yaml restart`.
