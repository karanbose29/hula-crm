# ADR 0001: Record type and function-based access scope

Status: accepted
Date: 2026-12-07

## Context

Hula sells to buyers (brands) and buys from vendors (factories). Access is by function. The vendor onboarding team and its AI agent work with vendor companies, their contacts and an onboarding pipeline, and must never see buyer companies, buyer contacts, buyer deals, leads, presales work, pricing or reports built on buyer data. Sales and presales (people and the agent-sales and agent-presales agents) must never see vendor onboarding or vendor records. Only admins see both sides.

Warpdrive's access model before this change:

- Admins see everything.
- Permission sets grant capabilities (edit, delete, export) but say nothing about which records a user may see.
- Record visibility is additive: owner, named group, or everyone. A record shared with everyone is visible to every user. Nothing can withhold a class of records from a role.
- Visibility rules are built in about 50 places in application code. The database had no row-level security, and the app connected as the database superuser.

Hiding menus or filtering in some queries would leave the next forgotten query, export or tool as a leak.

## Decision

1. **Record type.** Organizations and persons carry `record_type`: `buyer`, `vendor`, `other` or `unclassified`. `unclassified` is the explicit "not decided" state and never counts as vendor. Pipelines carry `record_type`: `buyer` or `vendor`. A deal's side is its pipeline's side. Existing rows start as `unclassified` and change only through approved rules or a person's choice. No record is dropped or merged by classification.

2. **Record scope on the role.** Permission sets carry `record_scope`: `all`, `buyer` (the default, and every existing set) or `vendor`. Admins are always `all`; a non-admin with no permission set is `buyer`; an actor ID that matches no user sees nothing. `buyer` scope sees every record that is not vendor-side: buyer, other and unclassified records, leads, email and the buyer pipelines. Unclassified records stay visible to sales until they are classified (Karan's decision, 2026-12-07); the vendor team never sees them. The vendor onboarding role and the vendor onboarding agent's user use a `vendor` permission set. The agent is a user with `actor_type = ai_agent`, reached through an OAuth client bound to that user (ADR context: agent-bound clients), so its scope comes from its identity and never from its prompt.

3. **Enforcement in the database.** Postgres row-level security policies on every table that holds or points at customer records. A policy passes when the actor has scope `all`, or scope `vendor` and the row is vendor-side, or scope `buyer` and the row is not vendor-side. The actor comes from `app.actor_id`, which the actor-aware pool sets on every connection from the request's signed-in user or OAuth token. Tables that vendor work never needs (leads, email, Intercom, Brevo, X, enrichment, import, goals) are closed to vendor scope and open to `all` and `buyer`. Identity and metadata tables (users, labels, stages metadata, settings) stay open. A test fails when a new table is neither covered by a policy nor on the reviewed open list.

   The application connects as a role that is not the table owner and not a superuser, so policies apply. Migrations run as the owner, which bypasses policies, and the policy helper functions run as the owner (`SECURITY DEFINER`) so they can read parent rows without recursion.

4. **Application gates in front of the database.** For vendor scope, tRPC routers and MCP tools run through allowlists (`VENDOR_SCOPE_TRPC_ROUTERS`, `VENDOR_SCOPE_MCP_TOOLS`); a router outside the list answers "not found", and a tool outside the list does not exist for that session. The existing `canSee` and deal visibility predicates are unchanged; record-side filtering is left to the database, so there is one rule to keep correct. A buyer record asked for by ID returns the same "not found" as a missing record, because the row is invisible to the query.

5. **Vendor pipeline rules in the database.** The vendor pipeline's closing stages set the deal status (Approved is won; Declined and Not interested are lost), the existing trigger stops AI agents from closing deals, vendor deals carry no value, and a vendor deal may only link vendor organizations and persons.

6. **Audit.** Changes are already attributed (actor type, actor, label, OAuth client). Views of vendor records by vendor-scope actors (organization, person and deal pages, and the agent's `get_deal`) are written to `record_access_log` with record IDs and action only, never record contents, document contents, codes or tokens. Export, import and reports are not open to vendor scope, so there is nothing of theirs to log yet. Vendor-scope actors cannot read the log.

## Consequences

- One missed query cannot leak buyer data to vendor scope: the database returns no rows.
- Background jobs run without an actor and keep full access. Anything they deliver to a person (notifications, notification emails) is filtered for the recipient's scope when it is created, in both directions.
- New companies and contacts take the creator's side: `vendor` for vendor scope, `buyer` for buyer scope, `unclassified` for admins and jobs.
- Existing non-admin users lose sight of vendor records the moment the migration runs. Admins keep everything.
- Every request path must bind the actor. Server actions, tRPC procedures, the MCP route and server-rendered pages do; a test checks that every `createContext` call site binds.
- Production must create the non-owner application role before go-live (Phase 3 deployment step).
- Vendor scope users have no email, lead, stats or import features in the pilot. These can be opened later with their own policies.
