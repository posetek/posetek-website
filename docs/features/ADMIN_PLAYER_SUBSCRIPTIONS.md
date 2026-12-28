# Player subscriptions and existing clients in PoseTek Admin

Source candidate for the website and the Backend revision in `backend-source.json`.
Production publication is separate.

## Give or remove access

1. Open **Admin → People & organizations → Subscriptions**. Choose an organization
   or team, or search the loaded profiles by name or email. In the global view,
   use **Load more** to include the next 500 profiles. Organization views use
   the existing roster and display any roster limits.
2. Select up to 20 eligible players across searches and pages. **Select page**
   includes both Free and individually complimentary players on the current
   page. Changing scope clears the selection.
3. Choose **Review** to see each player’s plan and expiry. The count under
   each button shows who will change. For **Give Full access**, leave **No expiry**
   selected or choose **Set expiry date**. Today or a later date is the last
   day of access for all new grants in this selection. The website saves the
   end of that day in the administrator’s local time zone. A missing or past
   date blocks the grant. **Give Full access** affects only Free players.
   **Remove** ignores the date and returns
   only the individually complimentary players to Free. An action with no
   eligible players is disabled. Neither action creates a charge.
4. Choosing either action submits only those players and clears the selection.
   **Cancel** returns to the selection without saving. **Clear** deselects everyone.

The **Plan** column includes monthly or annual billing when recorded. The
date column distinguishes recurring renewals, trial ends, scheduled expiries
and club coverage. Dates use the admin’s local time zone. A missing Stripe
date appears as **Date unavailable**. Indefinite grants display **No expiry**.

## Existing clients at launch

[POS-120 / FT-11](https://linear.app/posetek/issue/POS-120/ft-11-put-existing-clients-on-the-paid-plan)
covers all eligible existing sign-in accounts across PoseTek. It runs separately
from player selection and ignores the current search, organization and team.

1. Open **Existing clients → Launch setup → Preview access**. Review the counts
   for clubs, independent coaches and their players, legacy premium unlocks and
   other existing clients. The preview shows no names and makes no changes.
   It also reports clubs to activate, existing groups and live subscriptions
   skipped. Resolve any missing creation dates first. Compare unlinked legacy
   subscriptions with the proposed accounts before approving a launch. If a
   subscriber is included, stop and resolve the missing link. Preview again
   and confirm the subscriber is excluded.
2. The authorized launch operator reviews the dry run before enabling checkout
   (FT-10 step 2). Checking **I reviewed the counts** enables **Apply access**.
   The server recomputes the plan, requires the same plan hash, checks linked
   Stripe customers, and records the launch cutoff. Affected clients receive
   the paid tier at no charge, with no expiry. This can replace a previously
   dated individual grant. No Stripe subscription is created.
3. After applying, preview again to verify the remaining counts. An interrupted
   run may have saved earlier pages. Review a fresh preview before resuming.
   Once completed, reruns at the same cutoff leave newer accounts out.

**Existing clients → Group plans** lists existing groups and their account counts.
Choose a group, check its current expiry, choose **No expiry**, **Set expiry date**
or **End now**, then **Review group → Update group**. For a club this updates
club coverage too. Renewing a club whose plan ended also cancels its players’ own
subscriptions and refunds their unused time. The server rejects an outdated review or unresolved billing.
New club or coach joiners inherit active coverage under FT-11. Group membership
continues to protect the account from trial cleanup even after the plan ends.
Moving groups to Stripe is a later step outside this control.

## Paid plans and safety

**Manage paid plans in Stripe** opens the [Stripe subscription dashboard](https://dashboard.stripe.com/subscriptions).
Use an authorized Stripe account to manage billing. The link has no player
identifiers. The roster displays the last subscription state recorded by
PoseTek, so recent billing changes can take time to appear.
Only customer links recorded for the player’s access account or checkout
are checked. PoseTek does not match Stripe customers by email. Older waitlist
subscriptions and one-time premium purchases remain separate.

The two individual player callables require a current verified administrator. The website
requests status for visible player IDs from `getAdminPlayerSubscriptions`.
Only individual Free and complimentary accounts with a unique player login and
matching roster assignment can be selected. Paid and trial plans, open billing
flows, club and group access, missing logins and ambiguous identities stay
read-only. The browser never reads or writes private billing records directly.

On confirmation, `updateAdminPlayerSubscriptions` checks the affected account
versions. For linked customers it checks Stripe for open Checkout sessions
and current subscriptions, then revalidates the entire selection before the
database commit. A conflict, incomplete Stripe check or changed account blocks
the batch. The Stripe reads and database commit are separate operations.
A lost response can leave the outcome uncertain. Check refreshed statuses
before trying again. The website never retries a submitted action on its own.

## Local verification

Use Node 22 and the isolated website checkout. Run `npm --prefix app test`,
`npm --prefix app run lint` and `npm --prefix app run build`. For the synthetic
journey, start Vite on loopback and run the browser checks in a second terminal
with Playwright's Chromium and WebKit installed.

```sh
npm --prefix app run dev -- --host 127.0.0.1 --port 4195 --strictPort
```

```sh
node app/scripts/admin-subscriptions-acceptance.mjs
ADMIN_SUBSCRIPTIONS_ENGINE=webkit node app/scripts/admin-subscriptions-acceptance.mjs
```

The browser checks replace authentication, directory reads and callables with
synthetic fixtures and block external requests. Screenshots go to a temporary
directory. The Backend handoff in `deployments/access-billing/README.md`
covers server tests, release scope and Stripe configuration.

## Release order

Review and integrate [Backend #349](https://github.com/posetek/posetek-backend/pull/349)
first. No backend release package covers `getAdminPlayerSubscriptions`,
`updateAdminPlayerSubscriptions` or `listGroupPlans` yet, so add one before
publishing these screens. Qualify the individual callables, updated grant writer, `listGroupPlans`,
`setGroupPlan` and `planExistingClients` with the existing Stripe server
configuration. Verify with synthetic accounts and Stripe test mode before a
separately approved website release. Preserve the production baseline and
keep `[skip netlify]` on source integration. No rules, indexes, native app,
gateway or production changes accompany this source work. Neither a deployment
nor opening Subscriptions runs the launch migration.

To roll back, restore the previous website artifact before retiring the
callables. Existing confirmed grants persist. Review them individually before
any reversal.
