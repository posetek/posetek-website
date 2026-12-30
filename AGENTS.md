# PoseTek website context

## Website checkout and local validation policy

Start sessions in the primary checkout read-only; opening a session or checking
status must not acquire or reserve the primary. Preserve existing live claims.
An authorized primary mutation requires atomic acquisition when free and exact
current-session live ownership before the action.

Use an isolated feature worktree for website development. Worktree-local
dependency setup, tests, lint, typechecks, builds, localhost servers and isolated
browser tests are allowed without the primary claim. Keep mutable dependencies,
caches and outputs isolated from other checkouts, use verified development
storage under machine-local policy, and choose nonconflicting ports. Localhost
access does not authorize production writes. Native build/simulator restrictions,
PR requirements and release/deployment holds remain unchanged. Runtime tool
approval is separate from this policy; report exact tool rejections and never
switch wrappers to bypass them. See [the local lane](docs/engineering/WORKFLOW.md#website-worktree-local-lane).

## Website and one-pager releases

Check Netlify's currently published deploy before assembling a whole-site
artifact. Capture that deploy's inventory and preserve the files and routing
outside the approved change. The latest production receipt below identifies the protected baseline and application runtime. One-pager releases
also use the current published deploy to carry forward the app and sign-in
entry. Keep `[skip netlify]` on every source and receipt merge.

## Player Stats and sign-in — December 30, 2026

Production `6b3548fbee1adaed93dae2b7` serves the [player update](https://github.com/posetek/posetek-website/pull/281) and its isolated sign-in entry with [backend #354](https://github.com/posetek/posetek-backend/pull/354). The [release receipt](docs/releases/receipts/PLAYER_STATION_STATS_PRODUCTION.json) records the scoped build, preserved routes and remaining signed-in checks. Keep the 3,713 baseline files and 50 local recovery mappings. The runtime includes selected changes from #276 and #281. Other merged work still needs its own release check.

## Coaches page Safari click fix — December 29, 2026

Production `6b3406f48b41be0ba8235477` restores clicks on the [Coaches page](https://posetek.net/coaches/) in Safari, from [PR #279](https://github.com/posetek/posetek-website/pull/279). Only `/coaches/index.html` changed, with three hashed assets added; the other three marketing documents, routing and application runtime `b36eea16` are the December 25 deploy's. The baseline protects 3,633 files with 50 recovery mappings. Roll back by restoring `6b2ea4d87b5d04cbe571ed70`. [Production receipt](docs/releases/receipts/COACHES_SAFARI_CLICK_FIX_PRODUCTION.json)

Safari computes `position: static` for table rows, on macOS 18.6 and on iOS 26.1. Never position anything against a `tr`, `thead`, `tbody` or `tfoot`: an `inset: 0` layer there is placed against the page and takes every click. Chromium and Playwright's WebKit honor the row, so `scripts/marketing-link-activation.browser.mjs` applies Safari's rule before it clicks. Main also holds unreleased #276 and #277, so this release was built from the previous deploy's source plus the fix.

## Performance Tests replay and email enquiries — December 25, 2026

Production `6b2ea4d87b5d04cbe571ed70` serves the [scrolling Performance Tests page](https://posetek.net/performance-tests/) with Technique Lab first. Keep the shared enquiry form on Coaches and Performance Tests, preserve all four marketing documents and the protected inventory of 3,630 files with 50 recovery mappings. [Production receipt](docs/releases/receipts/PERFORMANCE_TESTS_PORTAL_PRODUCTION.json)

## Public Performance Tests stations — December 25, 2026

Production `6b2e9acbf8f602906cfedcc1` serves [Performance Tests](https://posetek.net/performance-tests/) separately from Players. Preserve all four marketing documents during future releases, including `/performance-tests/index.html`. The protected baseline now contains 3,611 files and all 50 recovery mappings, including the prior app runtime, isolated sign-in, privacy policy and public analytics configuration. [Production receipt](docs/releases/receipts/PERFORMANCE_TESTS_PRODUCTION.json)

## Public landing-page analytics — December 25, 2026

Production deploy 6b2e9140d7ed2d86d6126242 adds opt-in PostHog analytics to the four public tabs. The guarded build preserves the public privacy policy and browser SDK configuration at their pinned paths. PostHog measures campaign visits, Coaches enquiries, App Store and booking clicks, App tour starts and Performance Tests activity. [Event guide](docs/features/LANDING_PAGE_ANALYTICS.md) · [Production receipt](docs/releases/receipts/LANDING_PAGE_ANALYTICS_PRODUCTION.json)

## Public website tabs — December 24, 2026

Production `6b2dc0daa249f248cac860b6` combines Players, Coaches/Clubs, App and Performance Tests from [PR #267](https://github.com/posetek/posetek-website/pull/267). The [Coaches landing page](https://posetek.net/coaches/) is the public destination for coaches, trainers and clubs. The protected baseline now lists 3,584 files and 50 local recovery mappings. It carries forward all 3,521 previous protected files, including application runtime `b36eea16` and the isolated sign-in entry. [Production receipt](docs/releases/receipts/PUBLIC_WEBSITE_TABS_PRODUCTION.json)

## Guided iPhone walkthrough and Performance Tests — December 24, 2026

Production `6b2dba4f34e437f4a5e8f423` adds the public [App walkthrough](https://posetek.net/app/) and the shared navigation from [PR #265](https://github.com/posetek/posetek-website/pull/265). Future preservation releases need the Players, Coaches and App documents. Keep the isolated sign-in route and application runtime `b36eea16` unchanged. The baseline protects 3,521 files with 49 local recovery mappings. [Production receipt](docs/releases/receipts/APP_TOUR_PRODUCTION.json)

## MGA Camp baseline in Admin — December 19, 2026

Production `6b26cd31839ae764050d0e8f` shows the December 13 G6 reference on approved MGA Camp profiles and in the focused Admin planner. The 30-yard sprint uses seconds and the best vertical jump uses inches. Preserve the separate read-only callable and keep these results out of automated plan inputs and native scores. Application runtime `b36eea16` extends `17a28e02` with the Admin changes from [PR #251](https://github.com/posetek/posetek-website/pull/251). Preserve the December 17 sign-in entry and its seven dependencies. The protected baseline contains 3,471 files and 49 local recovery mappings. [Production receipt](docs/releases/receipts/MGA_ADMIN_BASELINE_PRODUCTION.json)

## Player invitation app download — December 17, 2026

Production `6b243fbb843b06d5315c5b66` offers the [PoseTek iPhone app](https://apps.apple.com/app/id6744976472)
or web access after [personal player-code signup](docs/features/PLAYER_INVITATION_LINKS.md)
or a player password sign-in from a code. Ordinary sign-in and restored sessions
are unchanged. Preserve the isolated sign-in entry, all seven dependencies and
the existing application runtime `17a28e02`. The protected baseline contains
3,462 files and 49 local recovery mappings. [Production receipt](docs/releases/receipts/PLAYER_APP_DOWNLOAD_PRODUCTION.json)

## Parent phone verification examples — December 16, 2026

Production `6b23361217d13705f1a6cfbd` updates the [team reminders guide](https://posetek.net/team-reminders/), terms and privacy pages and adds a static blank example for carrier review. The private phone flow remains inactive. The previous application and sign-in runtime are unchanged. The protected baseline contains 3,460 files with 49 local recovery mappings. [Production receipt](docs/releases/receipts/GUARDIAN_VERIFICATION_MATERIALS_PRODUCTION.json)

## Guardian workout reminder enrollment — December 16, 2026

Production `6b232ec5368ef76f4a97fa04` adds optional reminder requests for verified, linked guardian accounts at [sign-in](https://posetek.net/signin). Admin can check parent access for one selected player and see pending requests. Coach sending controls and the isolated staff test remain unchanged. Preserve both the application runtime `runtime/guardian-enroll-20261216` at `17a28e02` and the isolated sign-in entry. The protected baseline contains 3,459 files with 48 local recovery mappings. [Production receipt](docs/releases/receipts/GUARDIAN_ENROLLMENT_PRODUCTION.json)

## Guardian workout reminder guide — December 16, 2026

Production 6b2321f937173223268ff1a4 adds five public files under [team reminders](https://posetek.net/team-reminders/) for Vacaville United Soccer Club, Fremont Rush and James Logan High School. All previous bytes and the staff runtime are unchanged. The protected baseline contains 3,424 files with 48 recovery mappings. This release does not enable enrollment or dispatch. [Production receipt](docs/releases/receipts/TEAM_REMINDER_MATERIALS_PRODUCTION.json)

## Isolated staff reminder test — December 16, 2026

Production `6b22ff9bd26d73f1ebe5e292` adds a separate staff test for an authorized Admin. Staff replies stay in the Admin inbox. The test uses a server-issued permit and gives no additional family access. The serving runtime is `runtime/coach-staff-test-20261216` at `805947b`. The protected baseline contains 3,419 files with 43 local recovery mappings. [Production receipt](docs/releases/receipts/ISOLATED_STAFF_REMINDER_PRODUCTION.json)

## Admin parent inbox — December 16, 2026

Production `6b22fc58a5a9158ca623652a` adds the Vacaville parent inbox under Admin Messaging and retains the single-player controls from the preceding coach release. The server controls sending eligibility. The serving runtime is `runtime/admin-guardian-inbox-20261216` at `5db022f`. The protected baseline contains 3,373 files with 43 local recovery mappings. [Production receipt](docs/releases/receipts/ADMIN_PARENT_INBOX_PRODUCTION.json)

## Signed-in reminder pilot — December 16, 2026

Production `6b22fa7f0b343c7d67ce6e33` limits restricted coach reminders to one authorized player. The server controls sending eligibility. The serving runtime is `runtime/coach-sms-pilot-20261216` at `76b1184`. The protected baseline contains 3,347 files with 43 local recovery mappings. [Production receipt](docs/releases/receipts/COACH_REMINDER_PILOT_PRODUCTION.json)

## Guardian workout reminder materials — December 11, 2026

Production `6b1c57e98ed2b89d590d1e7a` serves the blank Vacaville guardian permission form and its SMS terms and privacy policy at [/guardian-sms/](https://posetek.net/guardian-sms/). It adds six static resources. The protected baseline contains 3,344 files with 43 local recovery mappings. [Production receipt](docs/releases/receipts/GUARDIAN_SMS_MATERIALS_PRODUCTION.json)

## Every planned session on the leader calendar — December 11, 2026

Production `6b1c2aefacd039ad52aafcaf` shows every planned session of a confirmed team program on the organization leader calendar, planned or delivered, and reads delivered players as a share of the team ("4 of 15 players"). It was built from the serving runtime `runtime/calendar-planned-20261211` (the previous runtime plus #232), not from main. Schedule version 4 of the backend reader was released first. The protected inventory contains 3,338 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/LEADER_CALENDAR_ALL_PLANNED_PRODUCTION.json)

## Signed-in coach reminder staging — December 10, 2026

Production `6b1b27557f4f5cebf8d623a0` adds a reminder composer in Athlete Follow Up for signed-in Vacaville coaches. The server keeps family texting paused. No dispatch worker or sender credentials were activated. Staff testing remains separate. The protected inventory contains 3,335 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/SIGNED_IN_COACH_REMINDERS_STAGED.json)

## Weekly coach reminders — December 10, 2026

Production `6b1b0e096c8ba74fbf9346d9` adds weekly reminders under Admin Accounts and Coach activity in the organization leader dashboard. The report separates staff tests from family outreach. The coach page and SMS sending controls remain unchanged. The protected inventory contains 3,325 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/WEEKLY_COACH_REMINDERS_PRODUCTION.json)

## Organization leader signup email choice — December 9, 2026

Production `6b19fac35cbadff7ac64f747` allows a recipient to keep the prefilled email or choose a new dedicated email during an individually approved private signup. The chosen address is used for future sign-in to the assigned club. The protected inventory contains 3,301 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/LEADER_SIGNUP_EMAIL_CHOICE_PRODUCTION.json)

## Private organization leader signup links — December 9, 2026

Production `6b19f37bc75f30b6c4b8c3b0` lets PoseTek Admin create private signup links for an organization leader. Each shared link is bound to its invited email and requires verification before the leader can open the club. The protected inventory contains 3,292 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/LEADER_PRIVATE_SIGNUP_LINK_PRODUCTION.json)

## Organization leader coach page time — December 9, 2026

Production `6b19f17f470e0514b6483a10` shows Coach page time under Coach activity for both club and team views. The protected inventory contains 3,283 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/LEADER_COACH_TIME_PRODUCTION.json)

## Team calendar, change requests and Admin Inbox — December 8, 2026

Production `6b18bff42a5954857726f9c2` serves the per-team calendar and change-request box at `/organization/leader`, which opens on Schedule with Overview second, and the Admin Inbox at `/admin/inbox`, which replaces Schedule requests. The backend packages `coach-schedule-requests` and `organization-leader` were released first. The protected inventory contains 3,280 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/TEAM_CALENDAR_AND_INBOX_PRODUCTION.json)

## PoseTek Admin Track Notes — December 7, 2026

Production `6b174258ea45bded5a6f8a25` serves the green-and-white Track Notes design on the deployed Admin tools and the administrator’s Club overview. The protected inventory contains 3,230 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/ADMIN_TRACK_NOTES_PRODUCTION.json)

## Organization leader active players — December 6, 2026

Production `6b160d3857f3251696dd7009` serves the expandable Active players list and readable report tabs at `/organization/leader`. The list follows the selected team and reporting period. The protected inventory contains 3,206 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/ORGANIZATION_LEADER_ACTIVE_PLAYERS_PRODUCTION.json)

## Organization leader dashboard — December 6, 2026

Production `6b1600bb836de17e7738fb51` serves organization leader sign-in, read-only Admin preview, and weekly schedules. The protected baseline contains 3,202 application files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/ORGANIZATION_LEADER_DASHBOARD_PRODUCTION.json)

## Signed-in coach follow-up — December 6, 2026

[Production receipt](docs/releases/receipts/COACH_LIVE_FOLLOW_UP_PRODUCTION.json) for deployment `6b15fd381da87a58a68b2864`. Athlete Follow Up reads current sign-in, completion and timer evidence for the coach’s authorized roster. The signed-in page checks every minute while open. Testing and offline reports retain their publication snapshots.

## Coach results and staff SMS policies — December 6, 2026

Production `6b15c5ba5d2e135d7a4f9c1f` serves the signed-in Team Results opening and the two public staff SMS pilot policies. The protected baseline contains 3,110 files and 37 recovery mappings. [Production receipt](docs/releases/receipts/COACH_RESULTS_AND_STAFF_SMS_POLICIES_PRODUCTION.json)

## Coach schedule requests and texting availability — December 3, 2026

Production `6b120c9ad3a27e27546c5bc1` serves team-scoped schedule requests, the staff review queue and disabled family texting controls. The protected baseline contains 3,102 files and 37 recovery mappings. [Production receipt](docs/releases/receipts/COACH_SCHEDULE_REQUESTS_AND_TEXTING_STATUS_PRODUCTION.json)

## Signed-in coach report — December 2, 2026

Production `6b10d4ea75a045188a148c37` serves [the coach report](https://posetek.net/coach-report) on runtime `1f5ade8`. The protected baseline contains 3,070 files and 37 local recovery mappings. [Source PR #198](https://github.com/posetek/posetek-website/pull/198) · [Production receipt](docs/releases/receipts/SIGNED_IN_COACH_REPORT_PRODUCTION.json)

## Players and Coaches website — November 27, 2026

Production `6b0a72c5ef66d82681227a7b` serves the public Players and Coaches pages. The protected baseline contains 3,041 files and 37 local recovery mappings. [Source PR #184](https://github.com/posetek/posetek-website/pull/184) · [Production receipt](docs/releases/receipts/CLUB_PLAYER_MARKETING_PRODUCTION.json)

## Admin directory and club reporting — November 24, 2026

Production `6b0628df406fa1fc2213ad25` serves runtime `5d6afaa` from website PR #179. Administrators can select a club directly, combine directory filters, and open report scope and dates on phones. The forest-green navigation groups the existing tools and preserves keyboard focus. The release updated the application entry and added 16 hashed assets. The protected baseline contains 3,016 files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/ADMIN_DIRECTORY_AND_CLUB_REPORTING_PRODUCTION.json)

## Player Stats team comparisons — November 23, 2026

Production `6b04fd8896e9795b3e78fca2` serves runtime `acb1e65` from website PR #177 with the backend comparison update from PR #200. Player Stats uses the saved score for the selected side and the report’s authorized team average. Signed-in checks covered six side selections across three players. The protected baseline contains 3,000 files and 37 local recovery mappings. [Production receipt](docs/releases/receipts/PLAYER_STATS_TEAM_COMPARISONS_PRODUCTION.json)

## Usage and Journey fixes — November 17, 2026

Deployment `6afc9a00df67a95b26d453b0` was published at
`2026-11-17T18:16:34.788Z` from runtime `7e49414`, with source PR #173 merged as
`108eda5`. Normal CI and current-revision reviews passed. The release contains
only the four approved application files over accepted runtime `c3ae5fe`.

Usage/Journey controls and tables remain contained on phones. Known weekly
activity stays visible when prior coverage is missing; native Journey shows
pending app-build coverage instead of zero activity. Control focus changes no
longer generate redundant foreground delivery batches. Native page journeys
still require an instrumented app build; no native or backend release is included.

The artifact has 2,999 served files. It preserves 2,970 predecessor files,
including all 114 encrypted reports, the exact `score-cards-v2` reader and the
isolated sign-in entry. Only `/application.html` is replaced, with 28 hashed
assets added. The reconciled baseline protects 2,997 files and retains all
37 local recovery mappings. Keep `[skip netlify]` on source and receipt merges.
[Release handoff](docs/releases/ADMIN_USAGE_JOURNEY_FIXES.md) ·
[Production receipt](docs/releases/receipts/ADMIN_USAGE_JOURNEY_FIXES_PRODUCTION.json)

## Player Stats landing — November 12, 2026

Deployment `6af626e37d3ff00c50b761d9` makes ordinary player sign-in and signup
explicitly open the resolved athlete's Stats tab. Explicit Training links still
open Workouts. Only the isolated `/player-signin.html` changed, with one new
hashed script. The athlete application, marketing and all private report files
were preserved.
[Production receipt](docs/releases/receipts/PLAYER_STATS_LANDING_PRODUCTION.json)

## Athlete workspace — November 12, 2026

Deployment `6af598a062c763422296510e` was published at `2026-11-12T10:56:25.482Z`
from runtime `c86fb8f` on `runtime/player-workspace`: accepted runtime `cb70512`,
with reviewed results removed (the founder's decision), plus the `app/` changes of
PRs #148 to #152 and main's coach memory envelope.

- Athletes get the app's four tabs: Home, Coach, Workouts and Stats. Staff open the
  same workspace for an athlete from "Player view".
- Stats: radar, score cards, pose player, three next-step buttons, and a club
  comparison read from `benchmarks/club-<organizationId>` (Vacaville United only).
- Workouts: Build Workout and plan setup use the app's connections (`workout_chat`,
  `apply_workout_draft`, `generate_training_plan`).

It preserves the prior live deploy `6af5027b` (the report project's November 12
one-pagers) byte for byte except `/application.html`, and adds 44 hashed assets. All
2,845 artifact files match 2,846 provider records. The reconciled baseline protects
2,843 files with all 37 recovery mappings. The AI transport (`gateway.ts`,
`ai-sharing.ts`, `AiCoachView.tsx`) is still the released one; held main candidates
remain excluded.

`getAthleteRepMedia` version 3 followed at 17:19Z the same day (backend's
`deployments/testing-results-media` package), so athletes get sprint, shuttle and
dribbling replays where an attempt has a tracking file. Signed-in checks used the
admin test account and the synthetic demo athlete; a real athlete's session is not
claimed.
[Release handoff](docs/releases/PLAYER_WORKSPACE.md) ·
[Production receipt](docs/releases/receipts/PLAYER_WORKSPACE_PRODUCTION.json)

**The live report reader uses `score-cards-v2`.** Its exact `render.mjs` and
`report.css` hashes are pinned in `deployment/homepage-baseline.json`. Preserve
those bytes in source reconciliation and use them as the predecessor for the
next reader transition. Existing report payloads keep their layout.

## Admin reporting fixes and one-pager time on page — November 10, 2026

Deployment `6af39c12b5d6443ec57767ec` was published at `2026-11-10T22:40:04.431Z`
from runtime `e0cc95d` on `runtime/admin-reporting-fixes`: accepted runtime
`691db60` plus the `app/` changes of PRs #141, #143, #146 and #142.

- Admin cards: "Last week" is the whole previous Monday–Sunday week, and cumulative
  cards compare with the total at the end of it.
- Workouts: sessions recorded on the phone count as workouts, with a by-type chart
  and per-player lists.
- One-pager tracking: reports sent, time on page, accounts created through the
  Workouts button and a trend chart, per cohort. The report page sends a
  time-on-page heartbeat.
- Web personal workouts can save a skip and finish.

It preserves the prior live deploy `6af3761a` (the report project's November 9
broad jump correction) byte for byte except three files: `/application.html`,
`/report/loader.mjs`, and `/report/render.mjs`, which is the live file with one
notice sentence changed. **The live report reader is newer than this repository's
copy; never ship the repository's `render.mjs` or `report.css` over it.** 15 hashed
assets were added. All 2,776 artifact files match 2,777 provider records. The
reconciled baseline protects 2,774 files with all 37 recovery mappings.

Backend `functions:one-pager-tracking` (version 3) went out before the website and
`functions:expanded-insights` (`getClubInsightsV2` version 14) after it, from
backend main `d96edbe`. Hosted backend CI did not start (GitHub billing); the owner
instructed the merge and deployment. Signed-in hosted acceptance is not claimed.
[Release handoff](docs/releases/ADMIN_REPORTING_FIXES.md) ·
[Production receipt](docs/releases/receipts/ADMIN_REPORTING_FIXES_PRODUCTION.json)

At the time, the report project deployed the reader from its own source (PR #140,
since merged), and its next production deploy would have overwritten `loader.mjs` and
`render.mjs` unless that source merged main first. The reader's current state is in
the athlete workspace section above. Keep `[skip netlify]` on every source and receipt
merge.

## Database-first catalog compatibility release — November 7, 2026

Deployment `6aeffb31ae4da62a62fc6356` was published at
`2026-11-08T04:34:35.550Z` from runtime `dbb380f` on
`runtime/catalog-db-first-compat`. That runtime is accepted runtime `51106ec`
plus PR #134's six commits. The admin drill editor follows the catalog validation
gate and refuses stale saves. The workout picker is uncapped. Coaches see published
drills only, and the athlete workout player shows the v2 how-to.

It preserves the prior live deploy `6aeff48b` byte for byte. That deploy is Dylan
Keller's November cohort reports, including `/player-signin.html` and its `/signin`
rewrite and headers. All 2,697 artifact files match 2,698 provider records; only
`/application.html` changed, with 20 hashed assets added. The reconciled baseline
protects 2,695 files with all 37 recovery mappings. Signed-in hosted acceptance is
not claimed.
[Release handoff](docs/releases/CATALOG_DB_FIRST_COMPAT_RELEASE.md) ·
[Production receipt](docs/releases/receipts/CATALOG_DB_FIRST_COMPAT_PRODUCTION.json)

The #134 merge lacked `[skip netlify]` and auto-published Git build `6aefe7d5`.
That build rebuilt the marketing pages, with only the astro-island uid changing.
**Every merge to main must carry `[skip netlify]`.** No backend, rules, indexes,
gateway, catalog data or native release. Held candidates and report outreach remain held.

## Admin result validation release — November 6, 2026

Deployment `6aedefb93ea542305e9f49da` was published at
`2026-11-06T15:22:23.567Z` from runtime `e4c6403` on `runtime/result-validation`.
It adds **Review tools → Result validation**: validate, adjust or flag each rep in a
testing session, with reviewer notes, undo, per-drill evidence, focus mode and the
organization age curve. Saved tracking playback (PR #128) ships with it.

All 2,603 artifact files match 2,604 provider records; only `/application.html`
changed, with 20 hashed assets added. Marketing, feedback, coach enrollment and
private reports remain exact. The reconciled baseline protects 2,601 files with all
37 recovery mappings. Signed-in hosted acceptance is not claimed.
[Release handoff](docs/releases/RESULT_VALIDATION_RELEASE.md) ·
[Production receipt](docs/releases/receipts/RESULT_VALIDATION_PRODUCTION.json)

Website PR #132 is merged. No backend, rules, indexes, gateway, catalog or native
release. Keep `[skip netlify]` on source/receipt integration; held candidates and
report outreach remain held.

## Admin reporting refresh release — November 5, 2026

Deployment `6aecbf94751cf215f811865f` was published at
`2026-11-05T19:06:24.045Z` with runtime `bc6ed7c` and
`getClubInsightsV2` version 12. Organization reports now show six comparison
cards, age-by-drill Testing, station analytics and daily usage lines. Shared
summaries persist across tab transitions; player tables finish Workouts and Usage.

Candidate and live signed-in Chromium/WebKit checks passed, as did all 27 deployed
API assertions. All 2,583 artifact files match 2,584 provider records. The
reconciled baseline protects 2,581 files and retains all 37 recovery mappings.
[Release handoff](docs/releases/ADMIN_REPORTING_REFRESH.md) ·
[Production receipt](docs/releases/receipts/ADMIN_REPORTING_REFRESH_PRODUCTION.json)

Website PR #127 and Backend PR #94 are merged. Backend hosted CI remained blocked
by billing; the owner authorized a one-release exception backed by seven passing
local lanes. Website hosted CI passed. New workout funnel wiring/UI remains a
[separate follow-up](docs/features/WORKOUT_REPORTING_FUNNEL_HANDOFF.md). Keep
`[skip netlify]` on source/receipt integration; held candidates and outreach remain held.

## Admin tab persistence release — November 5, 2026

Deployment `6aec430f45bc0d0841566ba7` was published at
`2026-11-05T09:00:17.782Z` with runtime `6ea75c7`. People & organizations
offers only current numeric-version-2 organizations and reuses fresh scoped
context, roster and exact report responses across tab roundtrips for up to
60 seconds. Refresh, expiry and Auth/scope boundaries invalidate reuse.
The reconciled baseline protects 2,568 files with all 37 recovery mappings.
[Release handoff](docs/releases/ADMIN_TAB_PERSISTENCE.md) ·
[Production receipt](docs/releases/receipts/ADMIN_TAB_PERSISTENCE_PRODUCTION.json)

Source [PR #124](https://github.com/posetek/posetek-website/pull/124) and
[PR #125](https://github.com/posetek/posetek-website/pull/125) are merged. Only
`application.html` changed among prior served files; 17 hashed assets were added.
Marketing, feedback, coach enrollment and all six private-report files remain exact.

The [broader backend plan](docs/engineering/ADMIN_REPORT_EFFICIENCY_PLAN.md)
remains proposed. Held policy, session and Ball Striking candidates and report
outreach remain held. Keep `[skip netlify]` on source/receipt integration.

Earlier entries are historical release records.

## Admin Usage release — November 4, 2026

Deployment `6aeb76624e362b0c48f30421` is live with runtime `6d105a7` and `getClubInsightsV2` version 11. Admin Usage shows each displayed player's last observed feature and its 15-minute activity window. The baseline protects 2,551 files and retains 37 recovery mappings. [Release handoff](docs/releases/ADMIN_LAST_OBSERVED_FEATURE.md) · [Production receipt](docs/releases/receipts/ADMIN_LAST_OBSERVED_FEATURE_PRODUCTION.json)

Earlier entries are historical release records.

## Safari marketing link activation release — November 3, 2026

Exact deployment `6aea6ecaca4a6743660ac238` is live. Animated public labels now
leave pointer activation to their enclosing controls, restoring first-click Sign in
navigation in WebKit while preserving native destinations and keyboard behavior.
PR #118 is merged as `f9cf233`; source integration used `[skip netlify]`.

All 2,544 artifact files match 2,545 provider records. Every prior protected file
remains exact; the reconciled baseline protects 2,542 files and retains all 37
local recovery mappings. Application runtime `c33a9c8`, feedback, coach enrollment
and private reports remain unchanged. Held application candidates and report
outreach remain held. Keep `[skip netlify]` on source/receipt integration.

Read [the release handoff](docs/releases/HOMEPAGE_LINK_ACTIVATION.md) and
[production receipt](docs/releases/receipts/HOMEPAGE_LINK_ACTIVATION_PRODUCTION.json) for exact-artifact, browser and recovery evidence.
Earlier release sections are historical.

## Private parent report review release — November 3, 2026

Exact deployment `6aea5e0ceb047cc53ae49efc` is live for private review. One encrypted
phone report adds a team chart, sample practice, PDF download and an exact-athlete
HTTPS Workouts button. The prior Revamp application and all 2,466 served files
remain exact; only six report files and dedicated routing/privacy headers were added.
The reconciled baseline protects 2,470 files.

All parent/coach report texts stay held after merge, deployment and review; fresh
explicit send authorization is required. Native app opening remains pending.
Keep `[skip netlify]` on source/receipt integration and preserve approved runtime
`c33a9c8`; held main candidates remain excluded. Read [the release handoff](docs/releases/PRIVATE_PARENT_REPORTS.md)
and [production receipt](docs/releases/receipts/PRIVATE_PARENT_REPORTS_PRODUCTION.json)
for access limits and verification. Earlier release sections are historical.


## Admin activity reporting release — November 3, 2026

Exact deployment `6aea3d1459da561c7113e606` is live. Admin organization/team
reporting now keeps the selected scope visible and provides distinct Overview,
Teams, Workouts, Usage and Testing evidence. Only Backend `getClubInsightsV2`
was updated (version 10); existing admin/manager/coach reporting remains compatible.

All 2,466 artifact files match 2,467 provider records. The reconciled baseline
protects 2,464 files. Players, Coaches, feedback, coach enrollment and prior assets
remain exact. Runtime `c33a9c8` extends approved `f4ce1a8`; it is separate from
source main. Held policy, session and Ball Striking candidates remain excluded.
Keep `[skip netlify]` on source and receipt integration.

Read [the release handoff](docs/releases/ADMIN_ACTIVITY_REPORTING.md) and [the production receipt](docs/releases/receipts/ADMIN_ACTIVITY_REPORTING_PRODUCTION.json) for exact artifacts, verification,
measurement limits and cleanup. Earlier release sections are historical.

## Current planner preview context guard release — November 1, 2026

Exact deployment `6ae7cb8d2a05c4dbbbd9b7e5` is live. **Preview priorities** now
requires the same completed training context as generation, with visible guidance
when schedule or equipment confirmation is missing. Candidate and production
signed-in synthetic assessments completed; no real player profile or plan changed.

All 2,436 artifact files match 2,437 provider records. The reconciled baseline
protects 2,434 files and passes the ordinary preservation build. Only the existing
application entry changed; seven runtime assets were added. Marketing, feedback,
coach enrollment and prior accepted results remain preserved. Read [the release
handoff](docs/releases/PLANNER_PREVIEW_CONTEXT_GUARD.md) and [production receipt](docs/releases/receipts/PLANNER_PREVIEW_CONTEXT_GUARD_PRODUCTION.json) for exact scope and limits.

Runtime `f4ce1a8` extends approved `757cf1b`; it is separate from source main.
Held policy, session and Ball Striking candidates remain excluded. Keep
`[skip netlify]` on source/receipt integration. No backend, rules, indexes,
gateway, catalog or native release is included. Earlier sections are historical.

## Admin jump recovery release — October 30, 2026

Exact deployment `6ae4fc4e990d28e8d584e696` was published on October 30 and byte-verified. Admin
Rep Tools reviews original jump recordings using manual marker selection or
flight-time brackets. Recovered values remain labeled ESTIMATE, stored apart
from legacy height fields, excluded from verified rankings and restorable.

The 2,383-file artifact preserves public pages, enrollment, feedback and prior
assets. The reconciled baseline protects 2,381 files. Runtime `63bae636` contains
only approved `bb3274c` plus this feature and the re2js 2.8.7 patch; held policy,
session, Ball Striking and shared AI transport candidates remain excluded. Five
scoped Backend callables were coordinated; no native release or real athlete
result change is included. Source PR #109 stayed unmerged while Backend hosted
CI was billing-blocked; its source was reconciled with main on
November 4. Keep `[skip netlify]` on integration.

Read [the release handoff](docs/releases/ADMIN_JUMP_RECOVERY.md),
[production receipt](docs/releases/receipts/ADMIN_JUMP_RECOVERY_PRODUCTION.json)
and [review workflow](docs/features/ADMIN_JUMP_REVIEW.md). Earlier release
sections are historical checkpoints. Do not publish the full current main
application or merge the separate runtime branch.

## Preserved web AI-sharing recovery release — October 24, 2026

Exact reviewed deployment `6adc6d7bf370755a2aabc65b` was published October 24.
Its preserved behavior lets players review
AI sharing from Coach, personal Workouts and their own Profile, explicitly allow
or decline, and retry a blocked AI request after allowing sharing. Opening the
control never saves consent or starts generation. No real account choice was
changed during release verification.

All 2,292 artifact files match the provider inventory (2,293 records including
routing metadata). The reconciled baseline protects 2,290 files. Marketing,
feedback, coach enrollment and historical assets remain exact. Runtime `bb3274c` contains approved `499dc815` plus this fix; held
policy, session and Ball Striking candidates remain excluded. Keep runtime
branches separate and retain `[skip netlify]` on source and receipt integration.

For consent behavior, release verification or the next application release, read
[the handoff](docs/releases/WEB_AI_SHARING_RECOVERY.md) and
[the production receipt](docs/releases/receipts/WEB_AI_SHARING_PRODUCTION.json).
No backend, rules, indexes, gateway, catalog or native release is included.
Earlier sections remain historical checkpoints of preserved behavior.

Earlier release-by-release notes (October 3–22, 2026 and before) live in
[docs/releases/HISTORY.md](docs/releases/HISTORY.md); receipts are in `docs/releases/receipts/`
and handoffs in `docs/releases/`. Use the latest applicable handoff, and treat
older checkpoints as records of their releases.

## Current backend ownership — migration branch

Shared Firebase/runtime source moved to `posetek/posetek-backend`. Read
[docs/features/BACKEND_MIGRATION.md](docs/features/BACKEND_MIGRATION.md) and use the exact
`backend-source.json` pin. This current ownership note supersedes historical
Mobile rules/Web Functions paths below. Production behavior is unchanged;
Backend publication remains held until release qualification. Client application,
site/native delivery and historical production evidence stay in this repository.



For the staged engineering pipeline, start at
`docs/engineering/README.md`, then read `WORKFLOW.md` and the approved plan in
that directory. The pipeline remains separate from the current production
release below until staged integration and hosted verification. Current policy
allows authors to merge their own PRs after passing CI and a completed
latest-revision advisory AI review; private protection and paid reviewer
activation remain pending. Preserve the published release records and use
isolated worktrees.


Read `POSETEK_PROJECT_CONTEXT.md` before working on this website. It records the
source version, project background, key files, release workflow, and review results.

`README.md` contains fresh-clone setup, preview, validation, and collaboration steps.

The shared website repository is `https://github.com/dk242/posetek_website.git`.
The user requires website changes to be committed here and the repository updated
for collaborators. Preserve teammates' commits, include required source and assets,
and update the handoff docs with confirmed project decisions. Keep generated output,
local reference captures, dependencies, and credentials out of Git.

## Agent gateway

**The agent-gateway lives only in `python-video-processor/Services/agent-gateway`.**
This repository's `services/agent-gateway/` copy was retired and deleted; do not
re-add it, and do not edit or deploy a gateway from here. Gateway changes go to
that repository.

**The gateway is released only through
`python-video-processor/Services/agent-gateway/scripts/release.sh`, from a pushed
commit on its `main`.** No `gcloud run deploy --source`, no `git archive` of a
website directory, no branch or dirty-tree deploys. `scripts/release-training-expansion.cjs`,
which deployed `git archive HEAD:services/agent-gateway` to Cloud Run, was deleted
with the copy; a website script or doc that deploys the gateway is a defect.

The website's half of the contract — the capabilities it calls, the server-written
public projection, and the delivery/recovery guarantees — is in
`docs/features/PERSONALIZED_PLANNER_WEB_CONTRACT.md`. Gateway revision names in the release
notes below and in `deployment/*.json` are historical records of what was serving
at the time, not instructions or a current source pointer.

## Firebase rules

**Firestore and Storage rules live only in `PoseTek-mobile-app/firebase/`**
(`firestore.rules`, `storage.rules`). They are published only by
`python firebase/operations.py publish` in that repo, and never from here.
This repository has no rules files, and `firebase.json` carries Firestore
*indexes* only, so no form of `firebase deploy` from this checkout can publish
rules. Do not re-add a `rules` key to `firebase.json` or to any other config here,
and do not add a rules file. A rules change is a change to the mobile repo.

The suites in `app/rules-tests/` test the canonical files. Run them with
`node scripts/run-rules-tests.mjs` (see `app/rules-tests/README.md`). They
default to a sibling `../PoseTek-mobile-app` checkout, and `RULES_PATH` /
`STORAGE_RULES_PATH` override that. Rules, receipts and releases in
`deployment/*.json`, including the composed `whole-body-firestore.rules`
(deleted), are historical records of past publishes, not instructions.

## Build, preview and release

The feed feature stack is available in `app/src/pages/feed/` and `functions/`.
Read `docs/releases/FEED_SOURCE_HANDOFF.md` for setup, API contracts and provenance. The
frontend is recovered editable JSX; the backend is original deployed source.
Feed development uses the Vite app at `/feed?preview=1` and requires no reference
capture. Source recovery did not deploy or change the application baseline.

At the initial September 15 review, GitHub main was older than the live homepage.
The user chose the deployed site as the reference. Recovered modules have provenance
beside their code; the other computer's original authored source remains unavailable.
The unchanged deployment `6aa9b6f0d8faf6177db8fd97` remains the tabbed comparison
reference. The current application release and protected files are recorded in
`deployment/homepage-baseline.json`. On a fresh clone, run
`node scripts/capture-deployed-reference.mjs` before using either preview server.
The ignored capture lives in `.netlify/deployed-reference/6aa9b6f0d8faf6177db8fd97/`.

Run `npm --prefix app run build:marketing` and
`node scripts/serve-homepage-preview.mjs` to review current source at port 4174.
Run `node scripts/serve-deployed-reference.mjs` for the unchanged reference at
port 4173. The ordinary production build preserves every application/public file
recorded in `deployment/homepage-baseline.json` byte-for-byte,
including `/application.html` and its navigation bridge. Keep the live-application
guard enforced and verify the baseline again before another release.

Deliberate full-site application releases use `node scripts/build-astro-release.mjs`.
`--preserve-marketing <manifest-path>` retains freshly verified Players/Coaches
documents while updating the application and isolated feedback entries; their
runtime assets must already be in the protected baseline.
`build-application-release.mjs` delegates to that build by default; its historical
`--marketing-snapshot` mode retains verified marketing bytes for compatible older
releases. Follow the web handoff
for preparation, preview, verification and baseline reconciliation; keep local
snapshots and generated output outside Git.

Not-yet-ported legacy pages and their scripts live in `legacy/` (see its README); served URLs are unchanged.

Homepage work primarily belongs in `app/src/pages/home/`; Coaches source is in
`app/src/pages/coaches/`. Astro document entries live in `app/astro/pages/` with
shared metadata in `app/astro/layouts/Document.astro`. Root `index.html` and
`coaches/index.html` remain Vite compatibility entries. Both public audiences
share `MarketingHeader.tsx`.
Use the latest applicable release notes,
preserve existing routes and data contracts, and treat mobile source as reference-only.

Update the context guide as the source discrepancy is resolved and new project
decisions are confirmed. Do not infer current offers or production behavior from
older experiment pages or historical test receipts. Preserve historical receipts
as records of their releases.
