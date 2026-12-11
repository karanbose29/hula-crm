# Hula CRM additions

This repository is based on [warpdrive](https://github.com/sneg55/warpdrive) (MIT, see `LICENSE`). It adds the work needed to move a Pipedrive and Zoho Bigin CRM onto a self-hosted Warpdrive instance with two human users and two AI agents.

**This repository is public. It holds code only.** CRM exports, canonical data, real reconciliation reports, deployment host details and secrets are never committed. `.gitignore`, `scripts/public-tree-forbidden.txt` and the gitleaks CI job (`.github/workflows/public-tree.yml`) enforce this.

| Path | What it is |
|---|---|
| `src/features/mcp/tools/untrustedFraming.ts` | Wraps every MCP tool result in a randomly-tagged untrusted-data envelope and strips hidden-instruction characters (indirect prompt-injection defense) |
| `hula/docs/SECURITY_AUDIT.md` | Security and prompt-injection audit of the MCP, OAuth, storage and inbound-data surfaces |
| `src/db/schema/actors.ts`, `src/db/schema/whatsapp.ts`, `drizzle/0089_actor_functions.sql` | Actor attribution (human / AI agent / system) taken from the users row of the connection's actor, and two-way WhatsApp message and call events |
| `src/db/actorPool.ts` | Database pool that stamps the signed-in user or OAuth agent onto every connection it hands out |
| `drizzle/0091_agent_close_guard_and_audit_view.sql` | Trigger that stops AI agents from marking deals won or lost, the actor audit view, and actor backfill for existing rows |
| `hula/scripts/reconcile_crm.py` | Read-only, standard-library-only reconciliation and dedup of Pipedrive (.xlsx) and Bigin (.zip/.csv) exports. Run `python3 -I hula/scripts/test_reconcile_crm.py` for its tests, which use invented data |
| `src/features/hula-audit/`, `hula/docs/CRM_AUDIT.md` | Read-only audit of the live CRM against the Bigin pipeline definitions: stage mapping, order, won/lost settings and aggregate data-quality counts |
| `src/features/hula-sales-pilot/`, `hula/docs/SALES_PILOT.md` | Pilot sample of one pipeline's deals, and evidence-backed fills of empty company domain, industry and LinkedIn fields with source, date, confidence and rollback |
| `src/features/hula-stage-repair/`, `hula/docs/STAGE_REPAIR.md` | Gives one pipeline the stage list, order and won/lost settings of its Bigin sub-pipeline, without touching deals; dry run, change log and rollback |
| `hula/docs/DEDUP_REPORT.synthetic-sample.md` | Report format, generated from the synthetic test data |
| `hula/deploy/docker-compose.prod.yml` | Draft production overlay: no published database or bridge ports, required secrets, Evolution API on a private network |
