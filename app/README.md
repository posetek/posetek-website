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

## Reviewed passing on localhost

Use the mobile worktree’s `tools/stats-handoff/REVIEWED_PASS.md` to prepare the synthetic event and start the local emulators. Set `FIXTURE` to that export directory, then run these commands from `app`.

```sh
cp "$FIXTURE/context.json" context.json.local
cp "$FIXTURE/reference.json" reference.json.local
npm run dev -- --host 127.0.0.1 --port 5520 --strictPort
```

Open [Passing](http://127.0.0.1:5520/reviewed-pass.html). The standalone development page signs the demo athlete in to the local Auth emulator. It loads the reviewed summary and replay from local Firestore and Storage. The ignored files supply only the manual timing ranges, alignment and D1 reference. Leave them out of production builds and commits.

Pass 3 opens at box entry. Check 0.50–0.58 s, 14.84 m/s and 94/100. Turn off **Show D1 ghost** to hide both D1 layers without changing frames. Under **Pass details**, box to gate should read 0.82 s. The ordinary athlete preview and shared links do not request station results. Signed-in players and authorized staff see reviewed passes only when present.
