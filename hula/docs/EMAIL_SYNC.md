# Gmail sync rules (personal mailboxes)

Karan and Riya each connect their own Gmail under Settings, then Email sync. These rules
apply to those personal mailboxes. Shared team mailboxes keep their own settings and are not
changed by them. Chosen by Karan on 18 Dec 2026.

## Rule 1: emails with CRM contacts always sync

- After a mailbox is connected, the CRM imports its whole Gmail history once, in the
  background (`runPersonalHistoryPage`, queue `email.team.backfill`). It reads every thread
  outside Spam, Trash, Chats and Drafts, newest first, one page at a time, and resumes from
  the saved page if the job stops.
- Each thread is read as headers only (From, To and Cc). A thread is imported only when one
  of its addresses belongs to a CRM contact the mailbox owner can see. Every other thread is
  skipped and never stored.
- Imported history goes to the Archive folder, so it does not fill the inbox, and shows on
  the contact's timeline and on its deal when the contact has exactly one open deal. A thread
  that is already in the CRM keeps its place.
- Old imported emails do not raise "new email on deal" notifications.
- Mailboxes connected before this change get the same one-off import on their next sync.

## Matching an email to a contact

- The sender is checked first, then every other address on the email that is outside the
  company's own domain. The first address that matches a contact decides.
- An address matches a contact's email 1 or any other email (email 2, email 3), ignoring
  capital letters.
- So an email Karan or Riya sent to a contact links to that contact, and so does an email
  from someone else that copies a contact.
- An address shared by two or more contacts links to none of them, as before.

## Rule 2: unlinked emails leave the CRM inbox after 14 days

- A thread linked to no contact, deal or lead is removed from the CRM when its latest
  message is more than 14 days old (`UNLINKED_THREAD_RETENTION_DAYS`). A job runs hourly at
  quarter past (`email.unlinked-purge`).
- Linking a thread to a contact, deal or lead within the 14 days keeps it. A new reply
  restarts the 14 days.
- Removal is from the CRM only. Gmail is never touched, so the email stays in Gmail.
- A thread is kept when it has a saved draft, or an email sent or scheduled from the CRM, or
  email tracking, so no CRM work is lost.
- Team mailboxes are not affected.
