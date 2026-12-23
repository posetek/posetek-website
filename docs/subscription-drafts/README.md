# PoseTek Premium policy review

Open [Subscription terms](terms.html) or [Cancellations and refunds](refunds.html) locally. Both use the same stylesheet. Keep these working copies outside public assets. The product decisions in [mobile PR #196](https://github.com/posetek/posetek-mobile-app/pull/196) cover prices, parent permission, renewal, plan changes, cancellation, refunds and support. The [policy section](https://github.com/posetek/posetek-mobile-app/blob/6313006bd3a14f18b4ac37cd8a210e599acc7b60/docs/plans/FREE_TRIAL_INTEGRATION_PLAN.md#L284-L297) identifies the two missing pages. The full text here is proposed.

## Before publication

- Verify that the iPhone offer and Stripe Checkout both show a 14-day free trial for eligible subscribers, $0 due today and $19.99 USD per month after the trial. Check that the renewal date matches the trial end in Stripe.
- Have the owner and legal reviewer confirm the seller, effective date, eligible markets, how repeat cards can be charged immediately, automatic renewal disclosures, youth permission, support address and refund exceptions. Review the actual payment prompts alongside the [FTC's guidance on trial offers and renewals](https://www.ftc.gov/business-guidance/blog/2020/09/10-million-abcmouse-settlement-avoiding-auto-renewal-traps). Verify both plan changes and cancellation in the configured Portal.
- Review the privacy updates below with the existing privacy owner. Keep the SMS terms, liability release, AI consent and guardian checks separate.
- Publish approved copies through the reviewed website release process at `/terms` and `/refunds`. Use public asset paths and canonical links in the published versions. Verify public page contents, mobile layout and navigation, including `/privacy` and `/billing/return/`. A successful HTTP status can still serve the application fallback.
- After publication, update Stripe public details, Checkout refund information, the Portal and App Store Connect. Test [Stripe's consent prompt](https://docs.stripe.com/payments/checkout/custom-components?ui=full-page#collect-a-terms-of-service-agreement) with Apple Pay in test mode. Check the links on the signed iOS app before enabling the release.

## Proposed privacy additions

**Subscription billing.** Stripe processes payments. We send Stripe your account identifier, email and plan choice. We use Stripe customer and subscription identifiers, payment status, renewal dates and trial history to restore and manage your access. To check whether a card has received a trial, we store a coded identifier derived from Stripe’s card fingerprint. This record contains no PoseTek account ID and can remain after account deletion to prevent repeat trials.

**Activity and cleanup.** We use sign-in activity and AI usage records to apply usage limits and identify inactive accounts. If the cleanup program is enabled, eligible accounts may be scheduled for deletion after 365 days of inactivity if they have never paid or 730 days if they have paid. Active subscriptions and qualifying club or existing-client access are excluded. We send an advance warning at least 30 days before an eligible registered account is deleted. Raw trial videos may be removed 90 days after an unpaid trial ends.

**Review before use.** Reconcile this text with the current privacy policy and release switches. The cleanup program is held for separate review. If anonymous coaching is offered, cover the anonymous usage record and the 30-day inactivity cleanup separately. Confirm payment processor disclosures, retention exceptions, deletion rights, child-account practices, data transfers and the approved contact before incorporating this text.
