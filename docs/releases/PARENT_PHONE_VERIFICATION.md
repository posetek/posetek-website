# Parent phone verification for team workout texts

This release candidate is inactive. Publishing the public guide has not enabled verification or family reminders.

## Signed-in players

On the existing athlete workspace, both returning and new account holders can get a dismissible prompt after sign-in. Account settings keeps the option after a skip. The server selects eligibility for Vacaville United Soccer Club, Fremont Rush and James Logan High School. The website never picks a player from a public link. The player sees only the team, organization and last four digits. Existing linked guardian account instructions remain available when the phone flow is disabled.

The player can skip or create a private QR code. Where the device supports sharing, the player can open the system share sheet for a parent. Creating a new link replaces the previous one. The server expires it after 15 minutes. Neither creating nor opening the link sends a text. The player cannot request recurring reminders from this control.

## Private verification page

Deploy only the three files under `deployment/parent-verification/` at `/team-reminders/verify/` via a separate protected release. Keep `index.html`, `verify.css` and `verify.mjs` together. Serve the module as JavaScript. The public example stays separate and inactive. No query parameters, analytics, remote fonts or third-party scripts belong on the private page. Match the site's private report headers, including no-store, no-referrer, nosniff, frame denial and no indexing. Keep the content policy restricted to the single callable, same-origin style and script, with no form submission or base URL. Check the exact production URL and trailing slash before enabling links. Never put the token in logs or test receipts.

The parent opens the fragment link on their own phone. The page strips the fragment and confirms the team, disclosure version and policies with the server. The parent enters their own number matching the team contact and explicitly requests one verification text. After verifying the six-digit code, they can still skip. To request recurring reminders they enter a full name, select their relationship, accept the separate recurring reminder disclosure and acknowledge privacy. Staff see a pending phone verification record for the selected player. Phone verification does not link a login, approve messaging or authorize access to player records.

## Release checks

- Keep `[skip netlify]` on source, merge and receipt commits. Preserve the deployed application and isolated sign-in runtime using the current protected release procedure. Build the player and Admin changes from that runtime and reconcile every new file against the live inventory. No ordinary full-site publish.
- Run `node --test scripts/parent-verification.test.mjs scripts/team-reminders.test.mjs`, the app unit suite and type checking. Confirm the exact public and private disclosure text with the server. Use synthetic records for all preflight checks.
- Check valid and ineligible players, account switches, preview, skip, rotation, expiry, cancellation, duplicate taps, invalid numbers, incorrect codes, STOP, prior requests and staff review. Confirm the form never contacts a real provider during these checks.
- Release the callable and its fail-closed controls before enabling the athlete prompt. Confirm carrier authorization for both verification and recurring messages. Coach dispatch is a separate decision. Do not enable production sends from this change.
- To roll back, disable the player handoff in the backend, then restore the previous verified deployment and its recovery records. Preserve linked guardian choices, holds, opt-outs and pending evidence.
