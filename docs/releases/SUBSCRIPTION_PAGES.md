# Subscription return, terms and refund pages

Status: source only. Allen approved the wording on December 28, 2026. Publication needs separate approval. Merging does not publish.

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
2. Start from those exact files in `production-dist`. Copy in only the four files above and the matching redirects and headers
   from `netlify.toml`. Do not rebuild the application.
3. Upload a draft: `netlify deploy --no-build --dir production-dist --site b1ccf990-286c-4367-bb67-ca0d9ea2a020`.
4. On the draft, open each address with and without the trailing slash, then `/privacy`, `/signin` and `/`.
   Check the page titles: the application answers unknown addresses with HTTP 200 and shows Page Not Found.
5. With the owner's approval, promote that exact draft. Repeat the checks on `posetek.net`, reconcile the
   baseline and save a receipt.
6. Then set the Stripe return addresses and policy links, and turn on `SubscriptionPoliciesPublished` in the
   iPhone app build.

To recover, restore the previous deployment. Keep `/billing/return/` available while any checkout is open.
