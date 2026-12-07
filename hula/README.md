# Hula CRM additions

This repository is based on [warpdrive](https://github.com/sneg55/warpdrive) (MIT, see `LICENSE`). It adds the work needed to move a Pipedrive and Zoho Bigin CRM onto a self-hosted Warpdrive instance with two human users and two AI agents.

**This repository is public. It holds code only.** CRM exports, canonical data, real reconciliation reports, deployment host details and secrets are never committed. `.gitignore`, `scripts/public-tree-forbidden.txt` and the gitleaks CI job (`.github/workflows/public-tree.yml`) enforce this.

| Path | What it is |
|---|---|
| `src/features/mcp/tools/untrustedFraming.ts` | Wraps every MCP tool result in a randomly-tagged untrusted-data envelope and strips hidden-instruction characters (indirect prompt-injection defense) |
| `hula/docs/SECURITY_AUDIT.md` | Security and prompt-injection audit of the MCP, OAuth, storage and inbound-data surfaces |
| `hula/migrations-draft/` | Draft migrations: actor attribution (human / AI agent / system), two-way WhatsApp message and call events, legacy currency values and source-record mappings. They apply cleanly on Postgres 17 after the upstream migrations. The Drizzle TS schema and journal entries are still to come |
| `hula/scripts/reconcile_crm.py` | Read-only, standard-library-only reconciliation and dedup of Pipedrive (.xlsx) and Bigin (.zip/.csv) exports. Run `python3 -I hula/scripts/test_reconcile_crm.py` for its tests, which use invented data |
| `hula/docs/DEDUP_REPORT.synthetic-sample.md` | Report format, generated from the synthetic test data |
| `hula/deploy/docker-compose.prod.yml` | Draft production overlay: no published database or bridge ports, required secrets, Evolution API on a private network |
