# Proposal: linking the vendor portal to the CRM

Status: proposal only, not built. Needs Karan's yes before any work.

The vendor portal (vendors.hulaglobal.com) stays the system of record for vendor applications. The CRM only mirrors where each application stands, so the vendor onboarding team can see it beside their notes and tasks.

## Direction and content

One way, portal to CRM. The CRM sends nothing back.

Per application the portal sends:

- portal application ID (the key);
- status: `invited`, `draft`, `submitted`, `under_review`, `corrections_requested`, `approved`, `declined`, `withdrawn`;
- the time of the status change, and the application's created and submitted dates;
- company name as entered on the portal.

Never sent: uploaded documents or their names, bank or tax details, certificates, contact phone numbers or emails, passwords, codes or tokens.

## CRM side

- New column `deals.portal_application_id` (unique, nullable), only on vendor pipeline deals.
- Status maps to stages: invited to Invited, draft to Started (draft), submitted to Submitted, under_review to Under review, corrections_requested to Corrections requested, approved to Approved, declined to Declined, withdrawn to Not interested / no response.
- An unknown application ID creates a vendor organization (record type vendor) and a vendor onboarding deal; a known one moves its deal. A status older than the deal's last change is ignored, so out-of-order delivery is safe.
- Changes are attributed to a system actor labelled `vendor-portal`, so the existing guard that stops AI agents closing deals does not block approvals that come from the portal.
- A person can still move the deal by hand; the next portal update wins, and the change log shows both.

## Transport

Preferred: the portal posts a signed webhook (HMAC over the body with a shared secret, timestamp within five minutes, replay IDs kept for a day) to `/api/integrations/vendor-portal`. The CRM answers 2xx after the change is stored, and the portal retries with backoff. A nightly reconcile job pulls the list of applications changed in the last two days from a read-only portal endpoint to catch missed webhooks.

Alternative with no portal change: a CRM job polls the portal's read-only endpoint every few minutes. Simpler on the portal side, slower to update.

## Work it would need

- Portal (karanbose29/vendor-portal, Django): a signal on application status change that queues the webhook; a read-only "changed since" endpoint behind a token.
- CRM: the column and migration, the webhook route with signature checks, the status-to-stage mapping, the reconcile job, and tests with synthetic applications only.
- Secrets: one shared webhook secret and one read token, created by Karan and stored in each server's environment, never in either repository.
