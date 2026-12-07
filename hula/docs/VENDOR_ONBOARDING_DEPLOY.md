# Vendor onboarding: deployment steps

These steps belong to Phase 3 and need Karan's approval before each one runs against production. Karan runs them himself. None of them prints or needs a secret in chat.

## 1. Application database role (required before vendor users sign in)

Row-level security does not apply to the table owner or a superuser. The app must connect as a separate role:

- a login role that owns no tables and is not a superuser and has no `BYPASSRLS`;
- `SELECT, INSERT, UPDATE, DELETE` on all tables in `public`, `USAGE, SELECT` on all sequences, and `EXECUTE` on functions;
- default privileges so tables created by later migrations get the same grants;
- migrations keep running as the owner role (`db:migrate`), which bypasses the policies by design.

`DATABASE_URL` for the web app, WS server and workers points at the application role; the migration job uses the owner role. Check after deploy: as the application role, `SELECT current_setting('is_superuser'), rolbypassrls FROM pg_roles WHERE rolname = current_user` must return `off`, `false`.

On the Hula VPS this is done by `hula/deploy/crm/initdb/10-roles.sh` and `hula/deploy/crm/compose.prod.yaml` (see `DEPLOY_PHASE3.md`, step 6, for the check). Until it is done, vendor scope is enforced only by the tRPC and MCP allowlists, not by the database. Do not give anyone the vendor onboarding role before it is done.

## 2. Pipeline and role

Run once after migrations (safe to repeat):

```
pnpm db:seed:vendor-onboarding
```

In the container the built file is `dist/seed-vendor-onboarding.mjs`; on the VPS run it through the `tools` service (`DEPLOY_PHASE3.md`, step 9). It creates the "Vendor onboarding" pipeline with its eight stages and the "Vendor onboarding" permission set with `record_scope = vendor`, and prints their IDs.

## 3. People

Access is by function. An admin assigns the "Vendor onboarding" permission set to each vendor onboarding team member in user settings. Every other non-admin user, including the agent-sales and agent-presales agent users, is on the sales side (`buyer` scope): they see buyer, other and unclassified records, leads and buyer pipelines, and never vendor records. Only admins see both. Make sure nobody who needs both sides is a non-admin.

## 4. Vendor onboarding agent

- Create a user with `actor_type = ai_agent`, `actor_label = agent-vendor-onboarding`, and the "Vendor onboarding" permission set. It never signs in with a password or Google.
- Register an OAuth client for the agent and set its `agent_user_id` to that user. An admin completes the consent once; the issued tokens act as the agent user, and the approving admin is recorded.
- The agent's MCP session then exposes only the vendor tool list, and every query runs as the agent under row-level security.

## 5. Classification

Existing companies and contacts are `unclassified` until rules approved by Karan are applied (`hula/scripts/classify_record_types.py`). Unclassified records are hidden from vendor scope and stay visible to sales and admins. The unclassified list goes to a person to decide; nothing is guessed.
