# Repairing a pipeline's stages to match Bigin

`dist/repair-stages.mjs` gives one CRM pipeline the stage list of the Bigin sub-pipeline its deals came from: Bigin's stage names, Bigin's order, and won/lost on Bigin's Closed Won and Closed Lost stages. Run the read-only audit first (`CRM_AUDIT.md`).

## What it changes and what it never changes

- Changes: the order of existing stages, the won/lost setting of existing stages, and new stages for Bigin stages the CRM lacks. Every change is written to `change_logs` (entity type `stage`) with the run id, the old value and the new value.
- Never changes deals. A deal keeps its stage, status, value, dates, stage-entered time and history, so the repair adds no deal events and resets no deal ages. It never renames, merges or deletes a stage.
- Refuses, and changes nothing, when the mapping is not certain: the pipeline name matches more than one pipeline, any deal lacks the Bigin sub-pipeline value or deals carry several, or any CRM stage name is not exactly a Bigin stage name.
- A closed Bigin stage whose name is not "Closed Won" or "Closed Lost" (for example Vendor's "Closed Hold", which Bigin counts as won) keeps no won/lost setting and is listed under `review`.

Everything runs in one transaction. After applying, the tool plans again inside that transaction and aborts the whole run if anything would still change, so a successful run is complete and a second run reports no changes.

## Running it (Karan only)

Hostinger server terminal, in this order:

1. Backup: `/opt/hula-crm/app/hula/deploy/crm/backup.sh manual`
2. Dry run (writes nothing):

   `/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/repair-stages.mjs --bigin /import/bigin_pipeline_definitions.json --pipeline Sales`

3. Apply, with the same command plus `--apply`. The last line gives the rollback command with the run id.
4. Run the dry run again: it must list no changes.

## Rollback

`/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/repair-stages.mjs --rollback <run id>`

It restores each logged order and won/lost value and deletes each stage the run created. A value someone changed after the repair, or a created stage that now holds deals, is kept and listed under `conflicts`. Running it twice changes nothing the second time. The backup from step 1 is the fallback for anything else.
