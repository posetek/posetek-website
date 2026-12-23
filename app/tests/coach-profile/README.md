# Coach profile walkthrough

An assigned coach can open **Team Insights → My players → View profile** without waiting for a published team report. The roster is also available at `/insights?view=profiles` after sign-in. The coach uses their own account throughout.

## Run a local review

From an isolated checkout of this branch with Node 22.23.3, run

```sh
npm --prefix app ci --ignore-scripts --no-audit --no-fund
npm --prefix app run preview:coach
```

Open [My players in Safari](http://127.0.0.1:4516/insights?view=profiles). This starts at the roster after sign-in. The preview uses fictional names, results, motion and comparison trials. Its two sample players have six attempts each. Set `VITE_PREVIEW_TEAM` before running the second command to change just the sample team label.

1. Choose **View profile**. Check the name and **Coach view · Read only**.
2. In **Stats → Technique**, switch between Pass, Dribble and Shot. Select either numbered attempt and press Play. The D1 ghost toggle controls a synthetic reference.
3. Select **Shot → 2**, then **Rep details**. Check that Shooting, Rep 2 and the same speed appear. **Open reviewed profile** should return to Shot 2. Camera controls require an approved recording. These examples have pose replays only.
4. Open **Workouts**. This example has no plan or completed sessions. With records, the coach sees training plans, published workouts and history.
5. Choose **Back to roster**, open the other player, and verify that the name, attempts and measurements changed.

The isolated Vite build renders the roster, coach shell, station reader, reviewed viewer, replay controls and workout summary from the app. It substitutes a local data source, omits live account navigation and uses a simple empty state for Athletic Performance. It blocks outbound connections. The preview does not test hosted sign-in, rules or private media access.

## Before rollout

- Coordinate the reviewed station reader in [website #256](https://github.com/posetek/posetek-website/pull/256) with the overlapping replay work in [#259](https://github.com/posetek/posetek-website/pull/259). Verify compatibility with the [reviewed results contract](https://github.com/posetek/posetek-backend/pull/326).
- Use an approved test account to check sign-in and roster return, an unrelated team and a revoked assignment. Confirm the coach sees only their assigned team and that a pasted link cannot expand access. Check a signed-in player separately. Confirm camera availability, Storage permissions and CORS in the intended environment.
- Confirm the read-only view excludes AI conversations, unpublished drafts, account settings and actions that modify the player's records. Existing prescribing stays in Team Insights.
- Keep the production release and any invitation separate from review. Follow the website release workflow, preserve the current site inventory and retain the previous verified artifact for rollback.
- After approval, an administrator can use **People & organizations → organization → Staff → Add staff**, choose **Coach**, confirm the recipient's identity and assign only the intended team. Deliver the activation link privately. After activation confirm access with the coach. A team report, elevated role or public results link is unnecessary.
