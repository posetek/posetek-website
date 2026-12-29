# Subscription return, terms, refund and privacy pages

Status: source only. Allen approved the return, terms and refund wording on December 28, 2026. The privacy update needs its own approval. Publication needs separate approval. Merging does not publish.

| File under `app/astro/public/` | Address | Opened by |
| --- | --- | --- |
| `billing/return/index.html` | `/billing/return/` | Stripe Checkout and the Customer Portal |
| `terms/index.html` | `/terms` | The iPhone app and Stripe |
| `refunds/index.html` | `/refunds` | The iPhone app and Stripe |
| `billing/policy.css` | `/billing/policy.css` | The terms and refund pages |

The billing backend accepts only `https://posetek.net/billing/return/`. The 7-day trial comes from
`TRIAL_DAYS` in the backend's `functions/access-checkout.js`. Change the policies and that value together.

Ordinary release builds leave these files out until they are in `deployment/homepage-baseline.json`, so an
unrelated release cannot publish them first.

## Privacy policy

The [privacy policy](../../app/src/pages/privacy/PrivacyPage.tsx) covers plans bought in the app and links to `/terms` and
`/refunds`, so publish it with those pages, never before them. It is already public and in the baseline, so an ordinary
release keeps the old policy. It needs two built files:

| File from `app/astro-dist/` after `npm --prefix app run build:marketing` | Change |
| --- | --- |
| `privacy.html` | Replaces the published file |
| `_astro/PrivacyPage.<hash>.js`, the one `privacy.html` names | New file. Without it the page has no working script |

Every other script and style `privacy.html` loads must already be in the baseline with the same bytes. Pause if one isn't.

- Before publishing, confirm the backend's
  [account deletion functions](https://github.com/posetek/posetek-backend/blob/main/deployments/account-deletion-functions/README.md)
  are live. The policy says deleting an account cancels its plan, and the earlier functions don't do that.
- Do not make a full application release (`build-astro-release.mjs`) from this source until these pages are live. It would
  publish the new policy inside the application, with links to missing terms and refund pages.
- The application has its own copy of the policy, which this release does not change. The privacy links on `/support` open
  that older copy until the next application release. Reloading the page, or opening `/privacy` directly, shows the new one.
- The policy promises notice in the app or by email before a material change takes effect. Decide whether this needs notice
  before publishing.
- The policy says inactive accounts may be deleted after 24 months. Update it before enabling `config/accessRetention`,
  which deletes never-paid accounts after 12 months and unpaid-trial videos after 90 days.

## Wording to check at launch

- Keep the repeat-card warning in bold directly after the $0 trial offer. A card used for a trial on any
  account may be charged $19.99 USD immediately for the first month.
- The refund page promises to cancel a player's own plan and refund its unused time when their club starts
  paying. [Backend #348](https://github.com/posetek/posetek-backend/pull/348) automates that. Until it is
  deployed, staff must cancel and refund those players by hand in Stripe.
- #348 does not cancel or refund a player who joins a club that is already paying, or a parent's or coach's plan.
  The refund page tells all of them to cancel their own plan.

## Publish

Keep `[skip netlify]` on source and receipt merges. Follow the
[protected release procedure](../engineering/RELEASE_AND_OPERATIONS.md).

1. Capture the inventory of the currently published deployment. Pause if it differs from
   `deployment/homepage-baseline.json`.
2. Start from those exact files in `production-dist`. Copy in only the four files above, the two privacy files
   and the matching redirects and headers from `netlify.toml`. Do not copy any other built file or rebuild the application.
3. Upload a draft: `netlify deploy --no-build --dir production-dist --site b1ccf990-286c-4367-bb67-ca0d9ea2a020`.
4. On the draft, open each address with and without the trailing slash, then `/privacy`, `/signin` and `/`.
   On `/privacy`, check that "Last updated" is December 29, 2026 and stays that way after the page finishes loading.
   Check the page titles: the application answers unknown addresses with HTTP 200 and shows Page Not Found.
5. With the owner's approval, promote that exact draft. Repeat the checks on `posetek.net`, reconcile the
   baseline and save a receipt.
6. Then set the Stripe return addresses and policy links, and turn on `SubscriptionPoliciesPublished` in the
   iPhone app build.

To recover, restore the previous deployment. Keep `/billing/return/` available while any checkout is open.
