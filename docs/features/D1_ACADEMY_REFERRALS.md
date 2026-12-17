# D1 consistency and academy referrals — local review

December 1, 2026. The complete reviewed workflow now shares one implementation
between the fictional demo and production admin route. Production operations use
protected backend callables. Source is prepared for review on
`feat/d1-academy-referrals`; no website/backend deployment, push or academy message
was performed. The companion backend's `release/D1_PRODUCTION_READINESS.md`
records read-only production findings and the release gates.

## Current interface

`/admin/academy-referrals` opens Candidates with Qualifying selected. Rounded
folder tabs select All candidates, Qualifying, and Close to qualifying. The selected
filter survives navigation to Decisions and player review. Refresh is a labelled
arrow at the table's top right, with a delayed native hover tooltip. Six skeleton
rows preserve the table while requests run.

Candidates show athlete, current standing, remaining requirements, latest
assessment and actions. Qualifying hides the remaining-requirements column.
Close candidates have five complete assessments and at least three D1 scores;
they are sorted by fewest unmet requirements first. The table lists each gap.
Dates do not expand here. Clicking a player row opens
`/admin/academy-referrals/player/:playerId`; the name remains a keyboard link.
Qualifying candidates have an acceptance icon; rejection opens a reason popout.
Accepted and rejected players leave all candidate filters, even after archive.

The top selector switches between Candidates and Decisions. Decisions and History
use rounded folder tabs without a count on the Decisions folder tab. The top
selector counts athletes with active acceptance or rejection, once each. Rows have aligned actions, a download icon for approved
players, Archive, and Remove approval or Return to candidates. Download all exports
only unarchived accepted recommendations. Archive all handles every active athlete.
History searches names and decision reasons; it has no outcome filter tabs. Active
athletes do not appear in both lists. An archived current approval stays downloadable;
a current rejection stays recoverable. Decision receipts show the saved reviewer
name and UTC date/time in both lists. New decisions capture the verified caller
display name alongside the existing account ID; older decisions fall back to that saved
ID or “Reviewer not recorded.” Reviewer identity stays out of academy downloads.

Archive persists in the backend. A small eight-second Undo popup survives navigation
and restores only its exact decision/archive versions. A newer admin action makes
an old undo invalid. Batch archive retains Undo for completed batches if a later
batch fails. Switching accounts stops subsequent batches. History/search and
candidate filters remain selected while navigating; reload starts the view defaults.

The sidebar badge counts qualifying athletes awaiting a decision. It loads from
the backend on entry, after successful mutations, and every minute. Zero is hidden.
Failure hides the count rather than presenting a false zero.

## Player review

The review shows a compact Team, Age and Organization summary, followed by
current standing and the latest five complete
assessment dates/scores. Candidates, Decisions and History tables show athlete
names without team, age or organization details. The review summary and downloads
retain those details. Team and organization names come from linked records; age
uses the existing demographic rules, with missing or stale age shown as unrecorded.
Dates expand here into compact measurement/D1-score rows.
The six measured values and five category scores share one aligned layout. Missing
older measurement detail is explicit. Excluded open/incomplete assessments have
reasons. An approved player's Download button sits beside the name.

Accept and Reject remain side by side. Nonqualifying players require an explicit
manual override and internal reason. The server preserves real testing status,
validates fresh evidence and decision version, and records the decision. Approval
or rejection conflicts refresh evidence before another deliberate action.

Academy notes are limited to 5,000 characters, saved explicitly or before an action.
A conflicting edit is rejected. If saving succeeds but a later download or rejection
fails, the saved note baseline is retained; unsaved drafts survive a failed save.
Individual and bulk downloads include the saved name and endorsement, the same
recorded team, age and organization shown in review, and academy notes. Missing
player details are explicitly marked “Not recorded.” Internal rejection and
override reasons and assessment evidence are excluded. No email is sent.

Approval removal returns an athlete to Candidates and records history. Recovery
clears rejection without reinstating an old approval. Saved recommendations remain
available when the athlete's current testing status later changes.

## Scoring and production data

Four of the latest five complete formal assessments must reach 100, including the
latest; all five must be within 90 days, span 28 days, and the latest be within
14 days. Qualification uses unrounded values and the same generation-2 dataset
and formula as the player UI. Existing scores and measurements are not overwritten.

The read-only production audit inspected all 820 players with zero evaluator
failures. None had a complete formal assessment under the six-measurement rule.
All 68 committed kicking attempts in closed events were failed and lacked ball
speed. Thus Qualifying and Close both start empty. This is not a lost-score
migration; complete assessments are needed. Admins can still open player profiles
from the directory and explicitly override with a reason.

The backend must ship before this UI. Production currently has no D1 endpoints
or projection documents. The new global History index is also not live. The local
package includes protected persistent APIs and narrow deletion-worker overlays;
see the backend readiness/runbook for reviewed release order. Before integrated
release, reconcile source and update `backend-source.json` to the reviewed backend
commit. Keep `[skip netlify]` on source/receipt merges and preserve the currently
published website's inventory, `score-cards-v2`, sign-in and unrelated routes.

## Demo and validation

The earlier public demo remains separate:
https://posetek-academy-referrals-demo.headycrayon5.chatgpt.site
It is fictional, requires no sign-in, and resets on reload. This local production
preparation has not republished it. `D1Demo.tsx` now renders the same workspace;
`d1-referrals.fixture.mjs` supplies fictional APIs and labels demo downloads.

Use Node 22.23.3:

```sh
npm --prefix app test
npm --prefix app run build
node --test scripts/backend-contracts.test.mjs
node app/scripts/d1-referrals.browser.mjs
node app/scripts/d1-referrals.browser.mjs --preview
```

The browser test blocks external traffic and starts its own localhost server.
It covers multiple athletes, filters, conflicts, notes, downloads, rejection and
recovery, archive/undo, history/search, keyboard actions and phone containment.
The browser dependency needs Chromium (the local run used installed Chrome).
`D1_PREVIEW_PORT` optionally fixes the preview port. Screenshots stay in
`/private/tmp/posetek-d1-browser`. The standalone demo builder writes only
`demo-site/dist`; it does not package the whole production website.

Current validation: all 3,004 website tests in 261 files, TypeScript, Astro build,
focused lint, contract hash/allowlist checks and the browser regression pass.
Backend Node 22 tests cover real Firestore/Storage evidence, actual callable/Auth
transport, account deletion locks and automatic player projection. These are local
checks, not hosted cold-start or production load certification. Five simultaneous
fresh reviews of one athlete now reach 184–269 ms after the backend stopped
rewriting unchanged projections (previously 12.6 seconds). Evidence is still read
fresh. The backend's subsequent conditional-publication fix reduced expired
candidate pages from 3.7 seconds (7.7 seconds on reproduction) to 1.5–1.6 seconds;
recent pages reached 49 ms. The shared-refresh follow-up now measures 794 ms for
expired pages and 1,200 Storage operations instead of 6,000, with one evaluation
per candidate across backend instances. These are local emulator measurements.
D1 references remain provisional.

## Design direction

The user approved light polish using [unslop](https://heydamir.design/unslop),
created by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.
PoseTek's type family, forest-green palette, navigation and layout are preserved.
Spacing, contrast, clear labels, accessible touch targets, keyboard focus and
aligned tabular scores carry the polish. Green/yellow/red indicate recommendation
status. Folder-tab motion respects reduced motion; there are no new dependencies
or decorative visuals.
