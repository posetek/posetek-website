# AI consent version 2 — source candidate

**December 1 review publication:** commit `8445fb6` contains the parent-form copy
and tests; no website runtime changed in this follow-up. The owner authorized
commit/push/PR preparation and directed us to assume Nolan's permission/provider
work complete for this scope. That assumption does not record independent evidence
verification or enable a production flow. Coordinated backend/native release and
signed-device acceptance remain required. Keep `[skip netlify]` on the commit and
PR title to suppress branch deployment and Deploy Preview creation; no deployment
or App Store action is authorized.

**December 1 dependency qualification:** the review branch raises the React
Router minimum to 7.18.5 (locked at 7.18.7), and patches transitive
`websocket-driver`/`websocket-extensions` to 0.8.3/0.3.0. This resolves the new
router and websocket audit findings without adding exceptions or changing
Firebase SDK versions. A clean Node 22 install, all 2,985 website unit tests and
TypeScript and the application/Astro build pass; the dependency gate reports
zero findings. All seven local Chromium guest checks pass, including sign-in,
account-dialog navigation and privacy reload, with external traffic blocked. The
initial hosted application/marketing compile checks passed, but hosted browser
checks did not start because Ubuntu downloads exhausted the job timeout. Final validation
belongs to draft PR #188; no hosted or signed-device acceptance is claimed.

**Current status (November 21):** the owner approved a temporary represented-athlete
AI restriction for the release candidate. The account control now says permission
covers the caller's own canonical athlete profile; staff, coaches and linked parents
or guardians cannot authorize another athlete's AI. Backend/native enforcement is
prepared on matching `worktree-app-store-fixes` branches. Ordinary authorized records,
saved-workout actions and privacy controls retain their existing permissions.

Current web checks: 26 consent/privacy/support tests passed; TypeScript passed;
scoped lint has only the two existing effect-ref warnings. Public summary and
detailed policy sections both remove the earlier staff exception. These are local
source checks, not hosted acceptance. PostHog remains disabled in App Store and
TestFlight builds. The owner approved and pushed `d77ff3c`; no deployment,
App Store field change, upload or submission is authorized.

The following version-2 implementation notes and counts describe the earlier
November 19 source checkpoint; its staff/guardian deferral is superseded.
The owner approved pushing item 1 on 2026-11-19 to `worktree-app-store-fixes`
in each repository. Deployment remains held; later checklist items retain the
requested push-approval checkpoints. Keep `[skip netlify]` on source integration.

The shared account consent endpoint now requires version 2 for new grants.
The web control discloses TypeSafe (Jev) voice routing and OpenAI live speech in
the native app, including the text each processes, alongside Google Vertex AI
and Anthropic. It sends version 2 and requires a matching receipt. It never
caches a grant. Existing browser withdrawal keys remain effective; a stale
version-1 response cannot clear one. The gateway continues to accept old
clients' version-1 revocation, but refuses version-1 grants.

This is the web compatibility portion of App Store checklist item 1. Public
privacy-policy changes are tracked in item 2. The November 21 restriction closes
the represented-athlete source path; live enforcement, minor/unknown-age owners
and provider/secondary-use evidence remain separate release gates.

Validation: all 49 consent/control/gateway tests and the full TypeScript project
check passed. Scoped lint passed with two pre-existing effect-ref warnings in
`AISharingControl.tsx`. Hosted authentication, full site build and browser/device
acceptance remain unrun.

Release together with the matching native disclosure, canonical backend and
qualified Firestore rule predicate, and updated public policy. Older clients
cannot re-grant until updated; no receipt backfill is permitted. Existing
version-1 grants fail closed once enforcement changes. Compose web changes onto
the then-approved runtime and preserve the freshly inventoried served files;
the full main tree contains unrelated held candidates. This source note does
not approve publication or supersede earlier production receipts.

## Parental permission follow-up — local source, November 22, 2026

Consent, privacy and Support copy now describe the user-selected under-13 and
explicit-requirement policy, birth-date resolution, and native Account settings →
Children's AI sharing. New gateway age/parent/verification refusal codes map to
specific recovery messages. The website has no parent-account management shell;
parents use the existing native parent account. Opening the web consent control
still does not grant anything, and a child's own choice cannot replace parental
approval. Backend `release/PARENTAL_AI_CONSENT_2026-11-22.md` defines the trusted
records and coordinated release requirements. This source is not deployed.

## Verification intake follow-up — local source, November 23, 2026

Support and privacy copy now match the native missing-date entry, per-child
verification request and parent-form review process in the November 30 local
patch. Form evidence must be
matched to the current parent and child; it does not itself grant AI permission.
Email/payment confirmation is deferred. A server-authorized
reviewer records completed verification; the parent then separately approves AI
sharing. Copy explains the account bindings, method, reviewer, case reference,
disclosure/provider scope and decision history retained by this process.
No identity documents or call recordings are collected by this flow. Native
screens and backend operations remain unpublished; company approval, reviewer
training/authorization, private case retention, provider evidence and signed
device acceptance remain release prerequisites. Keep `[skip netlify]` and do
not publish these descriptions ahead of the coordinated flow.
