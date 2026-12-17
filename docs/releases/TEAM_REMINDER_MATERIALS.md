# Guardian workout texts · Public materials

The public guide explains an optional guardian request for recurring workout reminders at Vacaville United Soccer Club, Fremont Rush and James Logan High School. The linked-account example uses a fictional player. Both examples have disabled controls and unchecked boxes. The guide collects no personal information. Publishing these files grants no messaging permission, enrolls no household and sends no texts.

## Static website release

Keep `[skip netlify]` on source, merge and receipt commits. Follow the [protected release procedure](../engineering/RELEASE_AND_OPERATIONS.md). Use the [earlier Vacaville release receipt](receipts/GUARDIAN_SMS_MATERIALS_PRODUCTION.json) as a reference for verification. Preserve the existing Vacaville pages, original paper proof and staff policies.

1. Run `node --test scripts/team-reminders.test.mjs scripts/astro-release.test.mjs scripts/production-baseline.test.mjs`. The tests compare the original guardian files against the repository baseline and check the exact opt-in text, privacy acknowledgment and inactive controls.
2. Capture a fresh inventory of the published deployment and verify the protected baseline, recovery mappings and effective routing. Pause on drift. Start from those verified bytes. Update only the approved subset of these paths from `app/astro/public/` for the static release.

   | File | Route to verify |
   | --- | --- |
   | `team-reminders/index.html` | `/team-reminders/` |
   | `team-reminders/terms/index.html` | `/team-reminders/terms/` |
   | `team-reminders/privacy/index.html` | `/team-reminders/privacy/` |
   | `team-reminders/consent.png` | `/team-reminders/consent.png` |
   | `team-reminders/parent-verification.png` | `/team-reminders/parent-verification.png` |
   | `team-reminders/style.css` | `/team-reminders/style.css` |

3. Use the exact reviewed files in the `/team-reminders/` subset of `SMS_PUBLIC_FILES` in `scripts/astro-assets.mjs`. Compare the complete draft inventory against the fresh published inventory. Require zero changes outside the approved files and unchanged platform configuration. Avoid rebuilding the application or changing redirects for these additions.
4. Check both the clean URLs and the HTML file paths on the draft. Verify status, content type and matching bytes, including the stylesheet. Check links to the program terms, SMS privacy notice and sign-in page. Verify the existing sign-in route, application, private reports and protected paths. Recheck the published baseline before promoting the approved draft. Verify the same results on production, reconcile the baseline and save a release receipt.

## Before a carrier update

Verify the signed-in parent experience separately with synthetic records on supported entry points. Compare both blank, optional choices and the exact disclosure to the public example. Confirm child selection, review, skip, withdrawal and independent staff verification. Confirm that a player login alone cannot authorize a phone.

The [Telnyx verification guide](https://support.telnyx.com/en/articles/10729979-toll-free-verification-request-guide) asks for evidence of the branded opt-in and instructions for reaching it. Supply a verified public proof URL matching the approved backend profile. The illustration describes the process. The linked-account proof shows the web component in Safari with synthetic data and blank fields. The phone verification proof illustrates all three proposed steps. Review it again when the form changes. Never include an account link, real participant, signature, consent receipt or credential in public material.

Coordinate resubmission with the sender owner. Reapplying on an approved number temporarily interrupts verification. Leave dispatch disabled pending carrier approval, valid guardian permission, current coach and roster checks and a separately verified release.

## December 16 phone verification revision

The new static examples explain the optional parent phone path alongside the linked guardian account. A player can show a short-lived QR code or link. The parent must request the one verification text, prove phone access, then separately choose recurring texts and acknowledge privacy. The example cannot send, enroll, verify or create a login.

The [release receipt](receipts/GUARDIAN_VERIFICATION_MATERIALS_PRODUCTION.json) records the three HTML changes and the new blank [illustration](https://posetek.net/team-reminders/parent-verification.png). The protected copies are under `app/astro/public/team-reminders/`. The private verification page, API and mobile sign-in changes require separate review and release.
