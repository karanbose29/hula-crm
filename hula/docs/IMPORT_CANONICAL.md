# Importing the merged CRM export

Part of Phase 3. Karan runs every step himself, against the production database only after he approves it. No step prints record contents; output is counts, owner names and record IDs.

## Inputs

- The merged export folder written by `hula/scripts/reconcile_crm.py` (`organizations.csv`, `people.csv`, `deals.csv`, `notes.csv`, `activities.csv`, `stage_history.csv`).
- `record_types.csv` written by `hula/scripts/classify_record_types.py classify`.
- `owners.json`: maps each owner name used in the old CRMs to the email of a CRM user, for example `{"Karan": "karan@<domain>"}`. Every email must belong to an existing user.

## What it does

- Companies, contacts and deals get the buyer or vendor side from `record_types.csv`. A record with no side stops the import before anything is written.
- Buyer deals go into pipelines named after the old pipeline, with the old stages in the order they first appear. Vendor deals go into a vendor pipeline called "Vendor (Bigin import)" with their old stages; they carry no deal value, and the original amount is kept in the legacy currency field.
- Amounts are in USD. Converted deals keep the original currency and rate in the legacy currency field. Deals with no usable amount get the `amount-review` label.
- Deals that Pipedrive marked won but Bigin left open are imported as won with the `recovered-won` label. Recovered lost deals keep the `recovered-lost` label.
- Contacts keep every email and phone. Valid E.164 numbers are indexed for WhatsApp matching. Review flags from the merge (`needs_enrichment`, `possible_duplicate`, `no_email`, `no_phone`, `no_company`) become contact labels so they can be filtered.
- Old fields with no built-in place (Bigin custom fields, job title, LinkedIn, website, region, course type and so on) become custom fields.
- Notes go on their company, contact or deal. Tasks keep their links, due date, done state and type; unknown types are created. Stage history goes into the deal change log.
- Owners not listed in `owners.json` fall back to the importing admin and are counted in the output so the mapping can be fixed.
- Notes and stage history rows with no parent record are counted and left out. They remain in the merged export files.

## Steps

1. Take a database backup. A full restore of that backup is the way to undo an import.
2. Copy the merged export folder, `record_types.csv` and `owners.json` to the server, into `/opt/hula-crm/import` (root only). On the VPS every command below runs through the `tools` service, which sees that folder read-only as `/import` and connects as the owner role (`DEPLOY_PHASE3.md`, step 11).
3. Dry run (writes nothing, prints counts, unmapped owners and skipped rows):

   `node dist/import-canonical.mjs --dir <folder> --record-types <folder>/record_types.csv --owners <folder>/owners.json --as <admin email>`

4. If the output lists unmapped owners, add them to `owners.json` and repeat the dry run.
5. Check the counts against the classification summary, then run the same command with `--apply`. Everything is written in one transaction: either all of it lands or none of it does.
6. Delete the copied files from the server.

Running `--apply` again only adds records that are not already imported, so an interrupted or repeated run does not create duplicates.
