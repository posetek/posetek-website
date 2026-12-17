# Parent phone verification for team workout texts

This release candidate is inactive. Publishing the public guide has not enabled verification or family reminders.

## Signed-in players

On the existing athlete workspace, both returning and new account holders can get a dismissible prompt after sign-in. Account settings keeps the option after a skip. The server selects eligibility. Start with Vacaville United Soccer Club only. Keep Fremont Rush and James Logan High School disabled until their own rollout. The website never picks a player from a public link. The player sees only the team, organization and last four digits. Existing linked guardian account instructions remain available when the phone flow is disabled.

The player can skip or create a private QR code. Where the device supports sharing, the player can open the system share sheet for a parent. Creating a new link replaces the previous one. The server expires it after 15 minutes. Neither creating nor opening the link sends a text. The player cannot request recurring reminders from this control.

## Private verification page

Deploy only the three files under `deployment/parent-verification/` at `/team-reminders/verify/` via a separate protected release. Keep `index.html`, `verify.css` and `verify.mjs` together. Serve the module as JavaScript. The public example stays separate and inactive. No query parameters, analytics, remote fonts or third-party scripts belong on the private page. Match the site's private report headers, including no-store, no-referrer, nosniff, frame denial and no indexing. Keep the content policy restricted to the single callable, same-origin style and script, with no form submission or base URL. Check the exact production URL and trailing slash before enabling links. Never put the token in logs or test receipts.

The parent opens the fragment link on their own phone. The page strips the fragment and confirms the team, disclosure version and policies with the server. The parent enters their own number matching the team contact and explicitly requests one verification text. After verifying the six-digit code, they can still skip. To request recurring reminders they enter a full name, select their relationship, accept the separate recurring reminder disclosure and acknowledge privacy. Staff see a pending phone verification record for the selected player. Phone verification does not link a login, approve messaging or authorize access to player records.

## Review, withdrawal and sending

Under **Admin → Messaging → Inbox → Guardian SMS permissions**, select the team and player. During enrollment, Admin can only see pending evidence, hold or revoke. When the server allows review, compare the name, relationship, phone suffix and disclosure to the current team record. Confirm the adult and contact with staff, verify the explicit reminder choice, then check all outreach holds. Approval submits the reviewed revision and evidence. A conflict requires reloading the request. Paper evidence cannot stand in for a phone request.

For a pending or approved phone request, the player can open **Account settings → Manage parent reminders**. The parent scans a fresh code, requests one verification text and confirms withdrawal. The management link offers no signup action. If verification is paused, team staff can revoke permission. Replying STOP to a reminder remains available.

Signed-in coaches open **Athlete Follow Up**, compose a reminder, check eligible households and excluded players, then confirm. The preview expires after ten minutes. Queued, sent and delivered statuses remain separate. The provider, verification spending limits, staff review and delivery controls are server-owned. Loading a prompt, generating the link and opening the page consume no verification texts. No public, offline or shared viewer can send a message.

## Release checks

- Keep `[skip netlify]` on source, merge and receipt commits. Preserve the deployed application and isolated sign-in runtime using the current protected release procedure. Build the player and Admin changes from that runtime and reconcile every new file against the live inventory. No ordinary full-site publish.
- Apply only this PR’s application hunks to the serving runtime. The December 17 rehearsal used `17a28e02` and `git diff -U1 <base> <head> -- app/src`, retaining the Vacaville-only coach scope and the separately released player sign-in entry. Confirm the latest protected baseline before any deployment.
- Run `node --test scripts/parent-verification.test.mjs scripts/team-reminders.test.mjs`, the app unit suite and type checking. Confirm the exact public and private disclosure text with the server. Use synthetic records for all preflight checks.
- Check valid and ineligible players, account switches, preview, skip, rotation, expiry, cancellation, duplicate taps, invalid numbers, incorrect codes, STOP, prior requests and staff review. Confirm the form never contacts a real provider during these checks.
- Release the callable and its fail-closed controls before enabling the athlete prompt. Confirm carrier authorization for both verification and recurring messages. Coach dispatch is a separate decision. Do not enable production sends from this change.
- To roll back, disable the player handoff in the backend, then restore the previous verified deployment and its recovery records. Preserve linked guardian choices, holds, opt-outs and pending evidence.
