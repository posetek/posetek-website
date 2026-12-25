# PoseTek iPhone tour

The guided tour builds on [draft PR #263](https://github.com/posetek/posetek-website/pull/263).
Players, Coaches/Clubs and App share the same navigation bar. App sits immediately
after Coaches/Clubs. Performance Tests still opens the six recordings on Players.

## Reviewing the page

Build with `npm --prefix app run build:marketing`. With the public reference
available, use `node scripts/serve-homepage-preview.mjs` and open `/app`.

- Start at the U14 skill chart. Switch chapters or step through each screen with
  the arrows, a swipe or the keyboard. Enlarge the center screenshot and check
  that Escape returns to the same screen.
- Check the 43-minute field session, both 15-minute home days and the
  independent 30-minute workout builder. Those are separate choices.
- The App Store link ends the tour. The footer contains only the linked PoseTek mark and copyright.
  The player profile, interactive replay viewer and sample workout remain on
  Players. There is no player sign-in, training log or account creation in the gallery.

## Walkthrough and motion

Follow the highlighted controls from the left-course dribble to All attempts,
Session 1 and the turn breakdown. Use Play tour to follow all 16 screens.
Manual navigation stops automatic stepping. Visitors can pause, scrub and
enlarge each sample, or return to the original app screen. Reduced motion
leaves the native screens in place until the visitor requests a replay.

The four labeled sample replays draw the public Performance Tests sequences
from `movement/recorded-movement.json` on a separate canvas. They use their own
metrics and frame rates. The demo player's simulator screenshots are stills.
Keep their numbers separate from the recorded examples. The dribble runs at
normal speed and sprint, broad jump and vertical jump run at half speed.

## Native capture provenance

These 16 screens come from the December 17, 2026 English iPhone 17 Simulator
session on iOS 26.3 with the Release build of [PoseTek 1.1 (52)](https://github.com/posetek/posetek-mobile-app/pull/182),
commit `19770b8ee8bdf34e06135ada1ebf96df40da243f`. They show the app's
synthetic Demo Player on U14 Girls Blue. The version label identifies the
captures. App Store distribution is verified separately by the mobile team.

The gallery in `app/src/pages/home/NativeAppGallery.tsx` uses 603 × 1311 WebP
previews and opens lossless 1206 × 2622 WebP versions from `app-screens/`.
The decoded RGBA pixels of each full-size asset matched its original PNG.
Keep raw capture sessions outside Git. To refresh this set, use the same
synthetic account, verify the Xcode build number and review the screens for
personal data before updating captions and assets together.

| Original capture | SHA-256 of source PNG |
| --- | --- |
| demoStats.png | `4b0d440599e185787f48dc1b134fe451db39de1de1e9994c3f82c8e25e55ad94` |
| tests.png | `d5b8ac5f3943672dca59931a404c3837371da66230839ac376d1fe07a3aacf5f` |
| turnSplit.png | `a7c9e6322bafc9195784e21577f9c371be6332b2c47d8cc57d9c7ee1127bab51` |
| visibleNow.png | `926a53919dc8d5ba84e586a6940f8d7e92e428b9c03b99fe97541148a1ee327d` |
| air1.png | `5938640297cda6dfa3943b91c0cdfa59d828df2071397d97b2de092b93cca5e6` |
| jumpPeak.png | `28b7af7b2b9680dc7d8cb7bf77d75c586dcf1c075da82ccc7430c2f53709a0a4` |
| workouts.png | `56d7f062bce79471c6f03638028478f714c2b8f549b6baa7b52d385cdc9c78b6` |
| week.png | `c71d4be477f2071b8bd412e6d6f1e399497c7c2efb029ebb43a7f7e97a434a27` |
| weekDetail.png | `0fde8c1b92341aa6a5da694132efef3f44c7379fd191a3160e2360b8124d99a1` |
| assigned.png | `6a0ef89b5cf7d4d1f55d659e1a98c5f36981db56c54d1b05815b74fe5d708152` |
| custom30.png | `3ed3e4ea82ea323c8c3612a695be34872adcc682d4b48b30d638ef1fa86b81e0` |
| ballMastery.png | `be26ef2698ce20c934de9d3da2ae60a644d8649dbc3c475cce14af1ad93364c5` |
| reposition.png | `74aac29d82a641e16b82669a0d483e6b6f73572720343866240b8dfa7df6d8fd` |
| attempts.png | `3bd373e2ef4e44fe065d8e9c9436475573c924f1fdf99eecf211e6b370610447` |
| assignedBig.png | `1a7b70ae7a5fd502662cd4bf5e9f5ff24000e9195044d121fe32e9bda29d0bd5` |
| builder.png | `0b5d45adb4fc3d822059dbc5c7aa55d9c7cb7375b000aff39634c47cb4e26358` |

## Routing and release

The Astro entry is `app/astro/pages/app/index.astro`. The preview server and
Netlify resolve `/app`, `/app/` and `/app/index.html` to that document. Keep
the signed-in application at `/application.html` with its existing fallback.

When preserving a deployment from before this page launched, a two-document
marketing snapshot excludes the new route. Once the tour is live, provide
a freshly verified three-document Astro snapshot for preservation releases.
Keep the existing deployment and baseline checks. This change carries no
permission to publish, merge, change authentication or release a native build.
