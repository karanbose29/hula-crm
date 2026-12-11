# Names and duplicates clean-up

The Bigin and Pipedrive imports left three kinds of mess: deal titles padded with the word
"Deal", the contact's name or a country; names written twice ("ACME-TEX INTERNATIONAL
ACME-TEX INTERNATIONAL"); and the same person imported two or three times. This clean-up fixes
all three, and the board card no longer shows the company name under the deal title (the
title and the company are usually the same).

Code: `src/features/cleanup/`. Command: `dist/cleanup-names.mjs`.

## What it changes

### Deal titles (`dealTitle.ts`)

In this order:

1. A title written twice keeps one copy.
2. The word "Deal" or "Deals" is removed wherever it stands alone. "Dealers" is kept.
3. The deal's contact name and the deal owner's name are removed, including a contact name
   that was itself written twice.
4. A country is removed when it stands apart: in brackets ("(UK)"), between separators
   ("Acme - Germany", "USA | Acme"), or as the last one to three words ("Acme Garments UK",
   "Acme New Zealand"). A country that starts a company name is kept ("India Knits"). A
   two-letter word counts as a country only in capitals, so "us" in a sentence is safe.
5. Leftover separators and spaces are tidied, and a doubled result keeps one copy.
6. If nothing is left (the title was only the contact's name), the deal takes its company
   name. With no company, the contact's name stays, without the word "Deal".

### Names written twice (`undouble.ts`)

A person or company name whose second half repeats the first, ignoring capitals and commas,
keeps one half: "Jane, Roe, jane, roe" becomes "Jane Roe". Whitespace-only differences are not
rewritten.

### Duplicate people (`personMergePlan.ts`)

People are grouped by name (capitals, dots, commas, extra spaces and doubled names ignored).
A group is merged only when nothing in it disagrees:

- no two people have email addresses with none in common,
- no two people have phone numbers with none in common (compared on the last nine digits, so
  "+44 20 7946 0000" and "020 7946 0000" match),
- no two people belong to different companies,
- the name has at least two words ("Sales" or "John" alone never merges).

Any other group is left alone and listed as "same name, needs review", unless the run is
given `--merge-review`. Karan chose that on 11 Dec 2026 after the first clean-up: every
same-name group is merged, including one-word names and people whose emails, phones or
companies differ. With that option the first rule list above no longer applies; only the
survivor rule below decides.

The person kept is the one with the most deals and activities, then one with an email, then
one with a company, then the oldest. Merging uses the CRM's own merge (the same as the Merge
button): everything linked to the duplicate, such as deals and activities, moves to the kept person, emails
and phones are combined, and the duplicate is soft-deleted.

### Emails and phones (`contactPoints.ts`)

When two people are merged, every email and phone from both is kept, in order, as email 1,
email 2 and phone 1, phone 2, and so on. The same address written in different capitals is
kept once, and so is the same phone written differently (last nine digits again). Exactly
one email stays primary: the first one marked primary, or the first one if none is.

The first clean-up (before this rule) listed some emails and phones twice on 132 people.
Each run now also removes those repeats, listed as "repeated email or phone", and records
the old and new lists in the person's History.

A person can belong to one company only. When merged people were at different companies, the
kept person keeps theirs; each deal keeps its own company, and the merge is in History.

## Audit and undo

Every merge, rename and title change is written to the change history against the first
active admin, so each record's History shows the old value. The release script takes an
encrypted backup before each release; take another with `backup.sh before-names-cleanup`
right before applying. Merged people are soft-deleted, not erased.

## Running it (server, as root)

Each step that writes waits for Karan's yes.

```
cd /opt/hula-crm/app/hula/deploy/crm
./dc --profile ops run --rm -T tools node dist/cleanup-names.mjs
./dc --profile ops run --rm -T tools node dist/cleanup-names.mjs --report > review.csv
./backup.sh before-names-cleanup
./dc --profile ops run --rm -T tools node dist/cleanup-names.mjs --apply
```

Add `--merge-review` to every line to include the review groups.

The tools container has no job queue, so the deal search does not pick up merged contacts
by itself. After applying, rebuild it: empty `intercom_search_backfill` and restart the
worker (`./dc restart worker`); the worker rebuilds search for every deal on start.

The first line is a dry run that prints counts only. `--report` also writes every planned
change (before and after) as CSV to standard output; it contains customer names, so it goes
straight to Karan and is deleted afterwards. A second dry run after applying should find no
merges, renames or title changes left.
