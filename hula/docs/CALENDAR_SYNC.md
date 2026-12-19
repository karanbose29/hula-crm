# Google Calendar sync (part 1 of 3: connect and import)

Each person connects their own Google Calendar under Settings, then Calendar. Design approved
by Karan on 19 Dec 2026: two-way sync, built in three pull requests.

1. Connect and import (this part): meetings come from Google into the CRM.
2. Create: scheduling a meeting in the CRM creates the Google event with a Meet link.
3. Two-way updates: edits and cancellations made in the CRM go back to Google.

Until part 2 ships, the activity form has a plain "Video call link" box for pasting a Meet link.
The old button that made up meet.warpdrive.app addresses is gone: those links never led to a
real meeting.

## What syncs

- Only the person's main calendar.
- A meeting is added when at least one guest or the organizer is a CRM contact the person can
  see. Contacts are matched the same way as email (see EMAIL_SYNC.md): addresses outside the
  company domain, email 1 or any other email, ignoring capital letters. An address shared by
  two contacts matches neither.
- Out of office, focus time, working location and birthdays never sync.
- The window is 90 days back to 90 days ahead. Each meeting of a repeating series is its own
  activity.
- The activity is a Meeting, owned by and assigned to the calendar's owner, on the matched
  contact and on their open deal when they have exactly one. Other contacts on the invite are
  added as guests.
- Copied: title, start, end, length, location and the Google Meet link.
  Never copied: the description, which often holds internal notes.
- A meeting that has already ended is added as done.

## Keeping in step (Google to CRM)

- The sync runs every 2 minutes (`calendar.sync`), asking Google only for events changed since
  the last run, and reads the whole window again once a day.
- A meeting moved or renamed in Google is updated in the CRM. Google wins for the copied
  fields until part 3.
- A meeting cancelled in Google removes its activity from the CRM. The sync removes only
  activities it created that still belong to the calendar's owner, so this works for people
  without the "delete activities" permission. An activity handed to someone else is left
  alone and no longer follows Google.
- Disconnecting forgets the Google token and stops the sync. Activities already added stay.

## Google Cloud setup (one time, by an admin of Hula's Google Cloud project)

1. APIs and Services, Library: enable the Google Calendar API.
2. OAuth consent screen, Data access (scopes): add
   `https://www.googleapis.com/auth/calendar.events`. With the app set to Internal for the
   Workspace, Google does not review it.
3. Credentials: open the OAuth client the CRM already uses and add this authorized redirect URI:
   `https://crm.hulaglobal.com/api/calendar/oauth/callback`
4. No new secrets or environment variables are needed. The CRM uses the same Google client as
   sign-in and Gmail.

## Errors

| ID | Meaning |
| --- | --- |
| E_CAL_001 | Google sign-in is not set up on this server |
| E_CAL_002 | The Google account is not the signed-in person's own Workspace account |
| E_CAL_003 | The calendar permission was unticked on Google's screen |
| E_CAL_004 | Google Calendar returned an error; the next run tries again |
| E_CAL_005 | Google withdrew access; the person needs to reconnect |
| E_CAL_006 | A reply from Google could not be read |
| E_CAL_007 | The stored token could not be read; the person needs to reconnect |
