# Read-only CRM audit

`dist/audit-crm.mjs` compares every CRM pipeline with the Zoho Bigin pipeline definitions and counts data-quality problems. It writes nothing: all queries run in one `READ ONLY` transaction with a statement timeout, and a test proves a write inside that transaction is rejected.

The output holds counts, pipeline names, stage names and Bigin sub-pipeline names only. It never prints a company, contact, deal title, email address, phone number or label name.

## Input

`bigin_pipeline_definitions.json`, read from Bigin's Settings > Stages and kept privately, never in this repository. Shape: `src/features/hula-audit/biginDefinitions.ts`. Each Bigin sub-pipeline has its own stage order. Stage IDs are shared across sub-pipelines, and Bigin shows a display name that can differ from the stored value (for example a stage shown as "Lead In" is stored as "Qualification"), so the audit treats a stored value as an alias of the displayed stage.

## What it reports

- Per CRM pipeline: deals per stage and status, the Bigin sub-pipeline it most likely came from and why (the deals' `Sub-pipeline` field, the pipeline name, or stage evidence), CRM stages Bigin does not define, Bigin stages missing from the CRM, whether the stage order matches Bigin, stages whose won/lost setting differs from Bigin, and deals whose status disagrees with their stage.
- Totals, deal status gaps, organization and contact gaps, duplicate candidates (counts of groups), orphaned links, label variants, email and WhatsApp coverage.

A pipeline whose deals carry more than one sub-pipeline value, or whose stage evidence ties, is left unmatched for review.

## Running it (Karan only)

The command exists in the image after this change is merged and released (`DEPLOY_PHASE3.md`, "After a PR merges").

1. Mac Terminal: copy the definitions to the server's import folder.
2. Hostinger server terminal:

   `/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/audit-crm.mjs --bigin /import/bigin_pipeline_definitions.json`

3. The last line is `READ-ONLY AUDIT: nothing was written.` The JSON above it is the report.
