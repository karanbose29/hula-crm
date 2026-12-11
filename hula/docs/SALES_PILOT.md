# Sales pilot: sample, website checks and evidence-backed fills

`dist/sales-pilot.mjs` runs the record pilot on one pipeline after its stages match Bigin (`STAGE_REPAIR.md`).

## Sample

`--pipeline Sales` picks up to 40 deals (`--size`, at most 50): every stage that holds deals gets at least one place, the rest is split by stage size, and within a stage deals are taken in a fixed pseudo-random order (an md5 of the deal id), so the same data gives the same sample. It runs in a read-only transaction and prints, per deal: stage, status, company id, name and current domain, industry, LinkedIn page and country, the number of contacts and of contacts with a phone, the work email domains of its contacts (free mail such as Gmail left out, addresses never printed), whether it has a value, activity and WhatsApp counts, and flags:

- `no_company_or_contact`, `no_company`, `no_value`, `legacy_currency`, `no_history`: reported for review, never changed by this tool.
- `no_domain_evidence_in_crm`: the company has no domain and none of its contacts has a work email.
- `several_work_email_domains`: contacts use more than one work domain, so the domain is not obvious.

The output contains company names. It goes to Karan only and is not committed, attached to a PR or pasted into CI.

## Whole pipeline (rollout)

After the pilot was approved, `--scope pipeline` replaces the sample with the whole pipeline: it lists every company linked to a live deal in the pipeline that has an empty domain, industry or LinkedIn field, with its deal count, current values and its contacts' work email domains (free mail left out), and evidence is accepted for any company linked to the pipeline. Every other rule below is the same.

## Evidence file

The website checks produce a JSON file kept outside the repository:

```json
{
  "checkedOn": "2026-12-11",
  "items": [
    {
      "orgId": "<company id from the sample>",
      "field": "domain",
      "value": "example.com",
      "sourceUrl": "https://www.example.com/contact",
      "confidence": "high",
      "basis": "fact",
      "note": "optional"
    }
  ]
}
```

`field` is `domain`, `industry` or `linkedin_url`. `confidence` is `high` or `medium`; anything weaker is not written down at all. `basis` is `fact` (the company states it on its own site or page) or `inference` (concluded from other evidence, for example a matching work email domain). Sources must be `https://` pages.

## What gets written

A value is written only when all of these hold; otherwise it is listed under `skipped` with the reason and nothing changes:

- the company belongs to a deal in the sample (`not_in_scope`),
- the field is empty; a value already there is never overwritten (`already_set`, or `kept_existing_different` when the evidence disagrees, for review),
- the value is well formed: a bare domain, or a `linkedin.com/company/...` page (`invalid_value`),
- a domain given as fact comes from a page on that same domain (`source_not_on_domain`),
- no two evidence items disagree about the field (`conflicting_evidence`).

Each fill is written with a change-history row whose new value carries the value, "public website check" as its source (shown in the company's History), the source page, the check date, confidence, fact or inference, and the run id. No deal, contact, stage, status or date is touched, and no email, message or notification is sent.

## Running it (Karan only)

Hostinger server terminal:

1. Sample: `/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/sales-pilot.mjs --pipeline Sales`
2. Put the evidence file in `/opt/hula-crm/import/` with the same ownership and mode as the Bigin definitions (group 1000, mode 640).
3. Dry run: add `--evidence /import/<file>.json` to step 1.
4. Backup: `/opt/hula-crm/app/hula/deploy/crm/backup.sh manual`, then add `--apply` to step 3. The last line gives the rollback command.
5. Run step 3 again: it must list no fills.

Rollback: `/opt/hula-crm/app/hula/deploy/crm/dc --profile ops run --rm tools node dist/sales-pilot.mjs --rollback <run id>` clears each value the run wrote, unless someone has changed it since, which is kept and listed under `conflicts`. A second rollback changes nothing.
