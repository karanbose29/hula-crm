import { afterAll, beforeAll, expect, it } from "vitest";
import { makeTestDb, type TestDb } from "@/test/db";

const OPEN_TABLES_REVIEWED = [
  "activity_types",
  "app_release_status",
  "channel_versions",
  "custom_field_defs",
  "hidden_builtin_fields",
  "labels",
  "lost_reasons",
  "mail_labels",
  "notification_preferences",
  "oauth_access_tokens",
  "oauth_auth_codes",
  "oauth_clients",
  "oauth_refresh_tokens",
  "permission_sets",
  "saved_filters",
  "sessions",
  "settings",
  "team_members",
  "teams",
  "user_identities",
  "user_preferences",
  "users",
  "visibility_group_members",
  "visibility_groups",
  "ws_tickets",
];

let h: TestDb;
beforeAll(async () => {
  h = await makeTestDb();
});
afterAll(async () => {
  await h.close();
});

it("every table either enforces record scope or is on the reviewed open list", async () => {
  const result = await h.pool.query<{ name: string; rls: boolean }>(
    `select c.relname as name, c.relrowsecurity as rls
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`,
  );
  const unprotected = result.rows
    .filter((row) => !row.rls && !OPEN_TABLES_REVIEWED.includes(row.name))
    .map((row) => row.name);
  expect(unprotected).toEqual([]);
});

it("the open list holds only tables that exist and are not protected", async () => {
  const result = await h.pool.query<{ name: string }>(
    `select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
  );
  const open = result.rows.map((row) => row.name).sort();
  expect(open).toEqual([...OPEN_TABLES_REVIEWED].sort());
});
