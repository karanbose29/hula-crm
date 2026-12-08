import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function read(relative: string): string {
  return readFileSync(new URL(relative, import.meta.url), "utf8");
}

const caddyfile = read("./edge/Caddyfile");
const edgeCompose = read("./edge/compose.yaml");
const overlay = read("./crm/compose.prod.yaml");
const roles = read("./crm/initdb/10-roles.sh");
const template = read("./crm/settings.template");
const workflow = read("../../.github/workflows/image.yml");

function block(text: string, marker: string): string {
  const start = text.indexOf(marker);
  expect(start, `block ${marker} not found`).toBeGreaterThanOrEqual(0);
  const end = text.indexOf("\n}", start);
  return text.slice(start, end === -1 ? undefined : end);
}

function service(name: string): string {
  const match = new RegExp(`^ {2}${name}:\\n((?: {4}.*\\n|\\n)*)`, "m").exec(overlay);
  if (match === null) throw new Error(`no such service: ${name}`);
  return match[1] ?? "";
}

describe("edge proxy", () => {
  const portal = block(caddyfile, "{$PORTAL_DOMAIN} {");
  const crm = block(caddyfile, "{$CRM_DOMAIN} {");
  const s3 = block(caddyfile, "s3.{$CRM_DOMAIN} {");

  it("serves the vendor portal exactly as its own proxy did, with its 12MB upload cap", () => {
    expect(portal).toMatch(/max_size 12MB/);
    expect(portal).toMatch(/reverse_proxy vendor-portal-app:8080\s*$/);
  });

  it("sends CRM websocket traffic to the ws server and the rest to the app", () => {
    expect(crm).toMatch(/reverse_proxy @ws hula-crm-ws:8080/);
    expect(crm).toMatch(/reverse_proxy hula-crm-app:3000\s*$/);
    expect(crm).toMatch(/Strict-Transport-Security "max-age=31536000/);
  });

  it("never lets the WhatsApp webhook be reached from the internet", () => {
    expect(crm).toMatch(/@whatsapp path \/api\/whatsapp\/\*/);
    expect(crm).toMatch(/respond @whatsapp 404/);
  });

  it("keeps uploaded files inert on the storage host", () => {
    expect(s3).toMatch(/X-Content-Type-Options "nosniff"/);
    expect(s3).toMatch(/Content-Security-Policy "sandbox/);
    expect(s3).toMatch(/reverse_proxy hula-crm-garage:3900\s*$/);
  });

  it("writes no access log, because portal invitation links carry tokens in the path", () => {
    expect(caddyfile).not.toMatch(/^\s*log\b/m);
  });

  it("reuses the portal's certificate volume so the move does not reissue certificates", () => {
    expect(edgeCompose).toMatch(/name: vendor-portal_caddy_data/);
    expect(edgeCompose).toMatch(/external: true/);
  });
});

describe("CRM production overlay", () => {
  it("publishes no host port, so only the edge proxy is reachable from outside", () => {
    expect(overlay).not.toMatch(/^\s*ports:/m);
  });

  it("keeps the base compose file's own Caddy switched off", () => {
    expect(service("caddy")).toMatch(/profiles: \["own-proxy"\]/);
  });

  it("runs the app, ws server and workers as the restricted role so row-level security applies", () => {
    for (const name of ["app", "ws", "worker"]) {
      expect(service(name)).toMatch(/DATABASE_URL: postgres:\/\/hula_app:/);
    }
  });

  it("runs migrations as the owner role", () => {
    expect(service("migrate")).toMatch(/DATABASE_URL: postgres:\/\/hula_owner:/);
  });

  it("runs the image GitHub built for the released commit instead of building on the server", () => {
    expect(overlay).toMatch(/ghcr\.io\/karanbose29\/hula-crm:\$\{APP_TAG:\?/);
    for (const name of ["migrate", "app", "ws", "worker"]) {
      expect(service(name)).toMatch(/image: \*image/);
    }
  });

  it("gives every proxied service the alias the edge Caddyfile dials", () => {
    expect(service("app")).toMatch(/aliases: \[hula-crm-app\]/);
    expect(service("ws")).toMatch(/aliases: \[hula-crm-ws\]/);
    expect(service("garage")).toMatch(/aliases: \[hula-crm-garage\]/);
  });

  it("keeps the WhatsApp gateway off until it is deliberately enabled", () => {
    expect(service("evolution")).toMatch(/profiles: \["whatsapp"\]/);
  });

  it("keeps the WhatsApp gateway from storing any message or chat itself", () => {
    const evolution = service("evolution");
    for (const key of [
      "DATABASE_SAVE_DATA_NEW_MESSAGE",
      "DATABASE_SAVE_MESSAGE_UPDATE",
      "DATABASE_SAVE_DATA_CONTACTS",
      "DATABASE_SAVE_DATA_CHATS",
      "DATABASE_SAVE_DATA_HISTORIC",
      "DATABASE_SAVE_DATA_LABELS",
    ]) {
      expect(evolution).toMatch(new RegExp(`${key}: "false"`));
    }
  });
});

describe("database roles", () => {
  it("makes the app role unable to bypass row-level security", () => {
    expect(roles).toMatch(/ALTER ROLE hula_app LOGIN NOSUPERUSER NOBYPASSRLS/);
  });

  it("grants tables created by later migrations to the app role", () => {
    expect(roles).toMatch(
      /ALTER DEFAULT PRIVILEGES FOR ROLE hula_owner IN SCHEMA public\s+GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hula_app/,
    );
  });

  it("reads passwords from the environment, never from the script", () => {
    expect(roles).toMatch(/\\getenv app_pw APP_DB_PASSWORD/);
    expect(roles).not.toMatch(/PASSWORD '/);
  });
});

describe("settings template", () => {
  it("leaves every secret empty, so the public repo never holds one", () => {
    for (const key of [
      "POSTGRES_PASSWORD",
      "APP_DB_PASSWORD",
      "DATABASE_URL",
      "WS_TICKET_SECRET",
      "TOKEN_ENCRYPTION_KEY",
      "OAUTH_SIGNING_KEY",
      "S3_SECRET_KEY",
      "GOOGLE_OAUTH_CLIENT_SECRET",
      "EVOLUTION_API_KEY",
      "WHATSAPP_WEBHOOK_TOKEN",
    ]) {
      expect(template).toMatch(new RegExp(`^${key}=$`, "m"));
    }
  });

  it("refuses first-login admin and open client registration in production", () => {
    expect(template).toMatch(/^ALLOW_FIRST_LOGIN_ADMIN=false$/m);
    expect(template).toMatch(/^OAUTH_REGISTRATION=disabled$/m);
  });
});

describe("image workflow", () => {
  it("builds only from main, never from a pull request", () => {
    expect(workflow).not.toMatch(/pull_request/);
    expect(workflow).toMatch(/github\.ref == 'refs\/heads\/main'/);
  });

  it("tags each image with its full commit so a release pulls exactly what was merged", () => {
    expect(workflow).toMatch(/--tag "\$\{IMAGE\}:\$\{\{ github\.sha \}\}"/);
  });

  it("asks for package write access only in the build job", () => {
    expect(workflow.match(/packages: write/g)).toHaveLength(1);
    expect(workflow).toMatch(/^permissions:\n {2}contents: read$/m);
  });
});

describe("one-off tools service", () => {
  it("runs imports and seeds as the owner role from a read-only import folder", () => {
    const tools = service("tools");
    expect(tools).toMatch(/profiles: \["ops"\]/);
    expect(tools).toMatch(/DATABASE_URL: postgres:\/\/hula_owner:/);
    expect(tools).toMatch(/\.\/import:\/import:ro/);
    expect(tools).not.toMatch(/edge/);
  });
});
