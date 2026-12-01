# Team plan pages

A public, unlisted, phone-first page for one team's month: a calendar (training, games and the PoseTek
sessions), the list of players, and each player's plan with every drill, its dose and its demo video. There is
no sign-in: anyone with the link can read it, nobody can find it without the link.

Only the generic page lives in Git (`index.html`, `plan.css`, `plan.js`). This repository is public, so the
random path segment, the exported data (players' first names and last initials) and the built pages never enter
it. They live in a private folder outside the repository, chosen by whoever builds the pages.

## Files

| File | Role |
|---|---|
| `index.html` | Page template. `{{BASE}}` becomes `/plans/<segment>/` at build time. |
| `plan.css` | The app palette, dark only. 390 pt wide upright is the design width; 760 px and wider adds day labels, 900 px and wider two plan columns. |
| `plan.js` | Pure helpers plus DOM wiring. Requests only its own data file and, when a drill row is opened, that drill's clip. |
| `../../scripts/team-plan-pages.mjs` | Privacy export and page build. |
| `../../scripts/build-team-plan-release.mjs` | Additive release assembly over the exact published deploy. |

Served paths: `/plans/<segment>/varsity/`, `/plans/<segment>/jv/`, their shared `plan.css` and `plan.js`, and
`data/varsity.json`, `data/jv.json`. The address hash keeps the view: `#open=<player id>&video=<drill id>&date=<YYYY-MM-DD>&type=bm|strength|recovery`.

## Build

```sh
# Once. Refuses to overwrite and refuses a path inside the repository. Keep a backup: a new config means a new
# address and new player ids, and every shared link stops working.
node scripts/team-plan-pages.mjs init-config <private-dir>/build-config.json

# Every time the plans are regenerated. <plan-data-dir> holds the generator's varsity.json, jv.json, catalog.json.
node scripts/team-plan-pages.mjs build --config <private-dir>/build-config.json --local <plan-data-dir> --out <private-dir>/build
```

The build writes `<out>/site/plans/<segment>/…`, `<out>/links.txt` (the two addresses) and
`<out>/export-report.json` (what was dropped and which drills have no clip), the last two with mode 600. The same
inputs and config always give the same bytes.

## What the export publishes, and what it guarantees

The export is an allowlist. It writes only the fields the page shows, and fails (nothing is written) when anything
private survives:

- **Names:** first name and last initial (`Sam L.`). Where two players on a team would read the same, both get
  another letter (`Sam Li.`, `Sam Lo.`), up to three and never the whole last name; otherwise the build fails.
  `--full-names` publishes full names; it is off unless passed.
- **Ids:** each local player id becomes `p` + 10 characters of an HMAC of team and id under the config's key:
  stable across rebuilds, and nobody without the key can test a guessed name against it.
- **The player's own words:** lines tagged `Player` are never published, nor any focus chip that follows only
  from them (a chip is kept for a player who answered the form only when some player who answered nothing has it).
- **Position:** from the coach's position line only; the generator's position fields can carry positions taken
  from the player's form.
- **Personal notes and contexts:** a drill note given to fewer than three players on the team is personal
  (weak-foot, calm-touch, crossing and regression cues follow one player's answers) and dropped. A session context
  is kept only when more than half of that day's sessions of that kind share it (`Listed out · …` is dropped).
- **Never published:** grade, `inputs`, ask, weeks, intent, part, server minutes, trimming, structured doses,
  `hasVideo`, catalog paths and other clips, anything from the roster input.
- **Videos:** only the catalog's chosen clip for a drill, behind an existing tokened Firebase download link, for a
  row that is not a draft. Drills without such a link are listed in the report and shown without a play mark.
- **Checks that fail the build:** an unknown or forbidden field anywhere, a name that is not first name and
  initials, a repeated name or id, any surviving local id, last name (accent-insensitive, whole word), a player's
  own line, a config `forbiddenTerms` entry, or a clip that is not the catalog's.

## Release

The pages reach posetek.net only through an additive release over the exact published deploy, never through an
ordinary build: `scripts/build-production.mjs` and the homepage baseline deliberately do not carry `/plans/*`, and
`scripts/reconcile-homepage-baseline.mjs` excludes it, so the segment never enters the committed baseline. Every
later full-site release must carry `/plans/*` forward from the published deploy, as it does every other file
outside its approved change.

1. Capture the published deploy (read only): its file records as `<evidence>/before-inventory.json`, its exact
   files under `<evidence>/previous-artifact/`, its stored configuration as `<evidence>/live-netlify.toml`. The
   branch's `deployment/homepage-baseline.json` must describe that deploy.
2. `node scripts/build-team-plan-release.mjs --evidence <evidence> --pages <out>/site --config <config> --local <plan-data-dir>`
   (`--update` once the namespace is published). It restores every predecessor file byte for byte, adds or
   replaces only the six plan files, re-runs the privacy checks, and writes `production-dist/`, the private
   `artifact-manifest.json`, a `build-receipt.json` with the segment redacted, and `<evidence>/upload/` holding
   the published configuration plus the `team-plans` header block from `netlify.toml`.
3. Upload a draft from `<evidence>/upload` with `--no-build --dir <absolute production-dist>`, check it, then
   promote that exact deploy. Never write the segment into a receipt, a PR or any other committed file.

The `/plans/*` header block in `netlify.toml` sends `X-Robots-Tag: noindex`, `no-store`, `no-referrer`, frame
denial and a CSP that allows only same-origin files and Firebase Storage media.

## Tests

`node --test scripts/team-plan-pages.test.mjs scripts/team-plan-page.test.mjs scripts/build-team-plan-release.test.mjs`
(synthetic players only; part of the `node --test scripts/*.test.mjs` tooling lane).
