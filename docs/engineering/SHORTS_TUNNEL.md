# Keep the PoseTek Shorts team link available

The team uses a standalone dashboard at `https://shorts.posetek.net`. Its hostname and private sign-in link survive connector restarts. The public website, sign-in system and deployment stay separate. When the Mac hosts the desk, it must stay signed in, awake and online. An always-on server can take over the same route. Merging this guide leaves DNS, Netlify and the running desk unchanged.

## Prepare a Mac while the pilot stays live

The Mac launcher must already start one desk with a separate shared listener (`--port 8787 --share-port 8789`). From the website checkout, set `PRIVATE` to the owner-only Shorts directory outside Git and `VIDEO` to the [video-production checkout](https://github.com/posetek/video-production/pull/1).

1. Check that the hostname is free before initial setup. Reuse the dedicated tunnel on subsequent installs. For a new site, create a [remotely managed Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/create-remote-tunnel/). Route only `shorts.posetek.net` to the shared listener at `http://127.0.0.1:8789`, preserving the public Host header. Verify HTTP redirects to HTTPS and the edge respects the desk’s no-store responses. Keep loopback port 8787 private.
2. Save only the connector token in `$PRIVATE/cloudflared.token` (mode 600). Keep `$PRIVATE/bin`, its `cloudflared` executable and `Start PoseTek Shorts.command` owner-only. Keep tokens and team links out of Git, command arguments, logs and screenshots.
3. Stage the two user LaunchAgents. Staging starts no services.

```sh
BUNDLE="$(python3 -B ops/shorts/prepare_mac.py "$PRIVATE")" &&
  plutil -lint "$BUNDLE"/*.plist
```

Install the tunnel agent first. Check that these names are unused before installation. Leave the manual desk running.

```sh
agents="$HOME/Library/LaunchAgents"
domain="gui/$(id -u)"
file=net.posetek.shorts.tunnel.plist
test ! -e "$agents/$file" &&
  install -m 600 "$BUNDLE/$file" "$agents/$file" &&
  launchctl bootstrap "$domain" "$agents/$file"
```

## Switch once

1. Confirm the pilot works. Request `https://shorts.posetek.net/state` without credentials or redirects. Proceed only on HTTP 403 with the desk's exact `Invalid desk address.` JSON error and `Cache-Control: no-store`. This checks that the new route reaches the listener still bound to the pilot hostname.
2. Wait for uploads and edits to finish. Rotate the active link once into an unused file. Use `issue` only if no link exists.

```sh
"$PRIVATE/venv/bin/python" -B "$VIDEO/tools/desk_access.py" rotate "$PRIVATE/team" \
  --origin https://shorts.posetek.net --output "$PRIVATE/next-team-link.txt" &&
  node scripts/check-shorts-tunnel.mjs
```

3. Require the Shorts shell and two anonymous 401 responses, all with `no-store`. In a fresh Safari session open the new link. Verify **Shared link**, Library, Queue and the publishing account without posting. Confirm old access fails and the pilot connector exits.
4. Replace `PoseTek Team Link.txt` with the verified file. Share its complete contents privately. The address bar drops the sign-in fragment. Re-pair shared editors. Anyone holding the link can edit, approve and publish. Each post requires approval.
5. When idle, stop the manual desk and install and bootstrap the desk plist as above. Run only one desk. Check `net.posetek.shorts.desk` and `net.posetek.shorts.tunnel` after sign-in and repeat both access checks without rotating.

## Pause and resume

For the default `~/Library/Application Support/PoseTek Shorts` folder, back up any previous pilot controls outside Git. Install [the sharing control](../../ops/shorts/sharing.zsh) under both names below. Each operation targets only this Mac’s dedicated connector.

```sh
for action in Start Stop; do
  install -m 700 ops/shorts/sharing.zsh "$PRIVATE/$action Sharing PoseTek Shorts.command"
done
```

**Stop Sharing** disables the tunnel agent across logins. **Start Sharing** enables it again. Neither operation rotates the link, invalidates signed-in browsers, or pauses scheduled posts. After restarting, run `node scripts/check-shorts-tunnel.mjs` and reopen the same private link. If local DNS remembers an earlier missing record, compare the authoritative response and another resolver before changing the route.

## Move the existing link to an always-on server

Keep the named tunnel, shared listener and hostname. Use the [Linux coordinator instructions](https://github.com/posetek/video-production/blob/feature/soccer-shorts-desk/docs/desk-hosting.md#run-a-linux-coordinator-with-a-named-tunnel) from the video repository. The server runs the library, exports, queue and scheduler. Editors can pair their own computer for AI ranking and chat. When no helper is available, the Linux host can still select highlights by movement.

1. Rehearse a private restore with discovery and publishing disabled. Verify source and render checksums, SharePoint access, the account identity and the calendar. Keep the connector stopped on the destination. The database stores the shared link hash. Leave the plaintext private link with its owner.
2. Check the queue and delivery times. After transfers and jobs finish, use **Stop Sharing** and disable the Mac desk agent across logins. Take a final consistent backup. Verify that both agents are stopped before transferring the latest changes. Running two connectors against separate copies can split edits across hosts and duplicate deliveries.
3. Follow the video repository’s activation sequence. Run `node scripts/check-shorts-tunnel.mjs` from this checkout, then open the original private link and verify that the same queue, media and calendar are available. Repeat after restarting the server services. Keep both Mac agents disabled while the server is active.
4. To roll back, stop and disable both server units. Reconcile newer data and check delivery receipts before reactivating the Mac. Keep one live calendar throughout.

Moving the desk leaves the main website and its public authentication unchanged. There is no need to add a redirect, publish a new team link or change the website deploy target.

## Retire Mac sharing

Before rotation, retain the pilot by removing only the new tunnel agent and route, including its DNS record. After rotation, revoke shared access first.

```sh
"$PRIVATE/venv/bin/python" -B "$VIDEO/tools/desk_access.py" revoke "$PRIVATE/team"
```

Boot out the tunnel agent and move its plist out of LaunchAgents. Verify external access is closed. Review the calendar separately because local access and previously approved posts remain active. Retire the revoked file and use a fresh link for any replacement pilot.
