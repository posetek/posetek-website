# PoseTek web application

See the [repository README](../README.md) for fresh-clone setup, homepage preview,
validation, production assembly, and collaboration instructions. Read the
[project context](../POSETEK_PROJECT_CONTEXT.md) before changing the website.

This directory contains the React/TypeScript/Vite application and the isolated
homepage, including Svelte/Threlte hero components.

From this directory:

```powershell
npm ci --no-audit --no-fund
npm run dev
```

The development server runs application source. For the public homepage, use
the separate marketing build and preview commands in the repository README.
`npm run build` creates the ordinary application output; the preservation-based
homepage release is assembled by `node scripts/build-production.mjs` from the
repository root.

- [Player architecture and mobile parity](../docs/features/PLAYER_EXPERIENCE.md)
- [Porting and routing conventions](PORTING.md)
- [Latest homepage release receipt](../docs/releases/receipts/ANNOTATION_UPDATE_PRODUCTION.json)

## Reviewed Technique and Ball Mastery on localhost

Use the mobile worktree’s `tools/stats-handoff/REVIEWED_PASS.md` to prepare the synthetic event and start the local emulators. Set `FIXTURE`, `RUN` and `SHOT` to the passing, dribbling and shooting export directories, then run these commands from `app`.

```sh
cp "$FIXTURE/context.json" context.json.local
cp "$FIXTURE/reference.json" reference.json.local
cp "$RUN/context.json" run-context.json.local
cp "$RUN/reference.json" run-reference.json.local
cp "$SHOT/context.json" shot-context.json.local
cp "$SHOT/reference.json" shot-reference.json.local
npm run dev -- --host 127.0.0.1 --port 5520 --strictPort
```

Open [Ball Mastery](http://127.0.0.1:5520/reviewed-pass.html?drill=mastery), [Shooting](http://127.0.0.1:5520/reviewed-pass.html?drill=shooting), [Dribbling](http://127.0.0.1:5520/reviewed-pass.html?drill=dribbling) or [Passing](http://127.0.0.1:5520/reviewed-pass.html). The standalone development page signs the demo athlete in to the local Auth emulator. It loads the reviewed summaries from local Firestore and any available recordings from local Storage. The ignored files supply only the review notes, alignment and D1 recordings. Leave them out of production builds and commits.

Seed the synthetic Ball Mastery set using the mobile instructions. No additional local files are needed. Check **Toe Taps** for 64 touches, 30 s and 2.13 touches/s. This set has no video or 3D track. The review format allows a separately approved camera recording.

Shot 14 opens paused at estimated impact. D1 shot 18 is mirrored to match the right-footed strike. The goal stays fixed. Use **Replay approach** to start from the feed and **Impact** or **Goal line** to jump. Both are goals. Compare 18.42 and 20.41 m/s and placement accuracy of 69 and 96 out of 100. **Shot details** keeps the combined scores of 66 and 85 separate. Without a single supported strike, known foot and ball center on each track, comparison is unavailable.

Run 11 and D1 run 10 start together at box entry. Tap the middle gate, outer gate and center buttons. The player should show 4, 5 and 6 touches at 1.93, 2.37 and 3.31 s. D1 shows 5, 6 and 7 touches at those same moments. The live speeds should change as you seek. Median speeds stay at 2.81 and 2.65 m/s. Estimated checkpoints leave path efficiency ungraded.

Pass 3 opens at box entry. Check 0.50–0.58 s, 14.84 m/s and 94/100. Turn off **Show D1 ghost** to hide both D1 layers without changing frames. Under **Pass details**, box to gate should read 0.82 s. The ordinary athlete preview and shared links do not request station results. Signed-in players and authorized staff see the drills with reviewed results.
