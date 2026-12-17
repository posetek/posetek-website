# Local admin activity acceptance

Run Vite on loopback, then from the repository root:

```sh
POSETEK_ADMIN_PREVIEW_URL=http://127.0.0.1:4195 node app/scripts/admin-activity-acceptance.mjs
```

Optional environment variables:

- `ADMIN_ACTIVITY_ENGINE=chromium` or `webkit` selects one engine.
- `ADMIN_ACTIVITY_ONLY='retry|previous account'` selects named cases.
- `ADMIN_ACTIVITY_ARTIFACTS=artifacts/admin-activity/acceptance` chooses an ignored evidence directory.

The driver leaves existing admin browser suites unchanged. It covers six widths
(360, 390, 430, 768, 1440, 1920), three activity views, scope/history, complete-cohort
rankings, distinct follow-up groups, pagination/search, explicitly expanded
workout history, exact-session observation reads, failures/retry, missing additive
data, empty reports, and delayed old-account/old-scope responses. Explicit keyboard
cases use actual Tab, Shift-Tab, arrow, Home/End, Enter and Escape input to reach
report tabs, change a native select, contain/restore dialog focus, and activate
summary navigation. They do not substitute programmatic focus or clicks.
On macOS, WebKit's default Tab policy skips native buttons and links; the driver
uses real Option+Tab input for that engine's page traversal. Dialog trap checks
still use Tab/Shift-Tab, and all selection/activation uses arrow/Enter/Escape keys.
Native Division selection uses the select's keyboard type-ahead (`b` for Boys).
The data-ink cases exercise the report’s measured zeros, live reduced-motion
preference and one-shot behavior across tab changes. An unfiltered run has
46 cases across the two engines. Use a fresh evidence
directory for each run, and keep focused correction receipts distinct from the
earlier failed attempts.

`install.mjs` substitutes only the Firebase browser module and the local fixture
document. The actual admin workspace, directory, report transport/validation,
read-only report hook, history adapter and observation presentation remain in use.
`runtime.ts` supplies invented records and logs every read. It rejects unmocked
or mutating data operations. External HTTP, WebSockets and same-origin network
writes are blocked. No Firebase Auth account or database fixture is created.

The fixture explicitly bypasses the production authentication guard. Its mutable
identity tests establish client-side invalidation only, not server authorization.
Backend semantic tests must separately validate the real endpoint; this independent
client fixture does not prove parity with deployed Functions. Other admin-tool
destinations are URL-only surrogates. Headless viewport/touch emulation is not
physical-device acceptance. External fonts are blocked, so exact hosted font
rendering is not established by these local screenshots.

For a normal interactive browser preview, keep the Vite process running and start
the loopback proxy in a second terminal:

```sh
npm --prefix app run dev -- --host 127.0.0.1 --port 4196 --strictPort
# In another terminal:
ADMIN_ACTIVITY_VITE=http://127.0.0.1:4196 ADMIN_ACTIVITY_PREVIEW_PORT=4197 node app/scripts/admin-activity-fixtures/preview.mjs
```

Open `http://127.0.0.1:4197`. The proxy serves the same fixture document and
canonical Firebase adapter; all other reads go only to the specified loopback
Vite server. It rejects writes, service endpoints, upstream redirects and sockets.
A content security policy blocks connections to external data services. This
preview is source-only, does not log in, and is never a production build input.
Stop both processes with Ctrl-C when finished.

For an interactive review of the rest of the admin workspace, append
`--workspace` to the proxy command. Open `/admin/accounts` for the directory
or `/insights` for the club overview. The sidebar links work in both directions.
The workspace mode supplies invented organizations, players, drills and an
incident. Routes with no sample evidence show their empty states. It uses the
same loopback restrictions and does not persist edits.

Regular tools use Material Symbols Outlined. To preview their icon ligatures
offline, place the matching WOFF2 and its license under the ignored
`artifacts/admin-preview-fonts` directory before starting the proxy:

```sh
revision=10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7
source_url="https://raw.githubusercontent.com/google/material-design-icons/$revision"
mkdir -p artifacts/admin-preview-fonts
curl -fgSL "$source_url/variablefont/MaterialSymbolsOutlined%5BFILL%2CGRAD%2Copsz%2Cwght%5D.woff2" -o artifacts/admin-preview-fonts/material-symbols-outlined.woff2
curl -fSL "$source_url/LICENSE" -o artifacts/admin-preview-fonts/LICENSE
```

The workspace proxy verifies the font's SHA-256 digest on startup and serves
that one file from loopback. Fonts are optional. The proxy never fetches them.

Reports include the full request log, network blocks, screenshots, and original
failures. Do not silently rerun over a failed evidence directory. This local lane
never certifies a hosted or production candidate.
