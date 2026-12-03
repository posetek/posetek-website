# James Logan High School coach schedule

Use this first with the school’s Varsity and JV teams. The production sample is a synthetic report. The school rollout uses a signed-in coach, the school’s current two team grants and server reads. Keep the coach’s contact details, identifiers, activation link, named athlete records and verification receipts in the private operations workspace.

## Release evidence

On December 2, 2026, production had `getClubContext` and `getTeamCalendarEvents`. The four report callables and the separate optional foreground tracker, `recordCoachPageActivity`, were absent from the deployed functions inventory. The signed-in URL displayed a 404 page. Recheck these independently of the sample website. A successful HTTP response for `/coach-report` can be the marketing site’s 404 page. In a signed-out browser, open the route directly, refresh, and verify the coach sign-in action appears and carries the report destination through login.

Nolan’s December 2 school handoff recorded 21 December calendar events for Varsity at calendar revision 1. Only the staff test player then had assigned sessions, 24. These figures describe different records. Verify current counts in the coach session. The handoff does not supply a JV December count or live completion evidence. Keep the individual coach’s invitation and account status in the private preflight receipt.

## Recheck access before issuing a link

An authorized administrator can run this read-only inventory from the website repository. Use the school and team IDs from the verified directory. Pass Varsity first and JV second. Enter the coach’s verified first and last names when prompted.

```sh
python3 ops/club-organization/check-coach-workspace.py \
  --project "$FIREBASE_PROJECT" --organization "$SCHOOL_ID" \
  --team "$VARSITY_ID" --team "$JV_ID"
```

The checker uses the operator’s current Google Cloud CLI credentials and prints metadata only. Exit 0 means the exact active membership, school index, team ownership and school policy checks passed. Exit 1 reports unmet metadata checks. Exit 2 means the inventory was incomplete. A pending or expired activation can coexist with a provisioned sign-in identity. Only a confirmed active membership grants school access. A current coach session must independently verify Firestore permissions, callable authorization, schedule contents and any held or deleted records.

In PoseTek Admin, open **People & organizations → James Logan High School → Staff**. Match the official school contact, existing invitation, staff profile and assignment to the same coach. Check Varsity and JV individually and exclude any other team. If the invitation expired, use **Replace link** on that invitation after the school is ready. For an already active coach, use **Edit access** on the existing member only if a confirmed assignment changed. Reconcile duplicate or mismatched identities with the school before issuing access.

The school uses the standard named staff invitation. It binds the verified email, lets a new coach set a password, and lets a returning coach sign in to the existing account. The Admin action returns a private activation link. It does not send an email. Deliver it directly only when authorized. Activation opens the organization workspace. Alongside the activation link, provide a separate reusable bookmark to `/coach-report?orgId=<school-id>` on the released application origin. The bookmark contains no activation code. Signing in from it returns a managed coach to the report, where the server checks current team grants. A plain sign-in continues to the existing role home.

## Prepare the serving application and backend

1. Qualify the signed-in website candidate using synthetic teams on desktop and phone. Exercise direct navigation, refresh, the coach-only sign-in return, both team tabs, week navigation, player expansion, switching during a load, sign-out and reduced motion. Confirm the deployed application serves its own report reader and the referenced asset set.
2. Use the reports-only backend package from [backend PR #231](https://github.com/posetek/posetek-backend/pull/231). Follow `deployments/coach-team-reports/README.md` to build into an empty private directory and run the packaged Auth, Firestore and Functions emulator smoke. Its four callable names are `getCoachReportTeams`, `getCoachTeamReport`, `saveCoachTeamNote` and the administrator/manager coverage read `getCoachWorkspaceCoverage`. Inspect the deployed package and callable health independently. Foreground coach-time collection is optional. Set `VITE_COACH_REPORT_ACTIVITY=1` at website build time only for a release that includes the verified `recordCoachPageActivity` service. The school pilot keeps it off. Athlete activity in Follow Up comes from the approved report.
3. The authorized release owner stages only the school’s reviewed `coachWorkspacePolicies/{organizationId}` under the existing hold policy. It requires schema version 1, the exact organization ID and the reviewed `teamHolds` map. A person-specific or whole-team hold must remain effective. Do not copy another club’s policy or replace holds with an empty map to make a selector appear. The server checks the school, team owner, active coach, assignment and holds on each report read.
4. The Schedule can open for an authorized team whose testing report is pending. If scores and private coach notes will also launch, qualify the current account-erasure worker’s report and note handling before storing real records. Prepare one private reviewed report candidate per approved team. From the backend checkout run `node deployments/coach-team-reports/snapshots.cjs check "$PRIVATE_DIRECTORY"` and then `node deployments/coach-team-reports/snapshots.cjs review "$PRIVATE_DIRECTORY" "$FIREBASE_PROJECT" "$NEW_PRIVATE_RECEIPT"`. The second command checks the live roster and prior report version. The authorized publication step is `snapshots.cjs publish` with the same directory, project and reviewed receipt as positional arguments. Confirm the readback for each team. A private offline fall report alone cannot establish current eligibility for publication.

## Verify with an assigned coach

| Check | Expected result |
| --- | --- |
| Signed-out and first activation | Sign in from the report bookmark. Every school team offered by the chooser belongs to the current coach. The school’s pilot shows exactly Varsity and JV. An expired activation cannot grant access. |
| Team calendar | Open Schedule on Varsity. Read the selected week through `getTeamCalendarEvents` with a verified roster player document ID. Check the returned team and local dates. Switch to JV and repeat. Keep the teams and their own calendars distinct. |
| Supplementary work | Expand a day, then an assignment. Compare its list of assigned players with that week’s standalone delivered workouts. A scheduled practice or event does not imply an assignment for the roster. A player without an active program retains the no-program state. |
| Completion | Confirm a known receipt against the correct player, program, week, assignment, delivery revision and execution window. A matched finished receipt counts as Done. A partial execution counts as Ended early, including an abandoned execution with recorded work. A finished execution supersedes a partial one. An offline log without an assignment document appears as missing assignment details. A denied receipt query leaves completion unconfirmed. Do not infer completion from app activity, a scheduled event or a planned workout. |
| Pending and unavailable data | Open a team without an approved testing projection. Check the pending testing notice and open Schedule separately. Preserve empty weeks, unavailable calendar and unavailable receipt reads as distinct states. |
| Access change | In the synthetic acceptance environment, exercise a held team, revoked membership, unauthorized team URL, team switch during a read and sign-out. Confirm stale names and results disappear. Preserve the school’s real assignments during qualification. |

School sign-off requires the assigned coach session to read `getClubContext`, the team calendar and the player’s `teamProgram`, matching `plannedWorkouts` and `workoutLogs` under the deployed rules. A service-account read cannot prove the coach has these permissions. A denied query belongs with the backend rules owner. Keep raw player data and private program internals out of the website and check-in evidence.

Before a production website release, capture the current published Netlify deploy ID, serving application runtime, full file/hash inventory and redirects using the website release workflow in `AGENTS.md`. Start from its protected baseline, apply the reviewed signed-in route and matching runtime assets, and compare the complete candidate against the captured inventory. Preserve the current sign-in entry, public pages, server routing and all unrelated serving assets. Preview that artifact and read back the selected `/coach-report` route, live application entry and unchanged controls. Keep the frozen baseline available for rollback. The ordinary source merge and a whole-site build from main are insufficient evidence for this step.

Record the website and backend versions, verification time, the two team outcomes, available event/assignment counts, completion evidence and outstanding coverage privately. Leave a team labelled pending when the owner cannot confirm its data. A subsequent school can reuse the same workflow with its own reviewed organization, assignments, policy and roster.
