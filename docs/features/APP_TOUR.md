# PoseTek iPhone tour

This is a website proposal based on [draft PR #263](https://github.com/posetek/posetek-website/pull/263).
Players, Coaches/Clubs and App share the same bar and Menu. App sits immediately
after Coaches/Clubs. Performance Tests still opens the six recordings on Players.

## Reviewing the page

Build with `npm --prefix app run build:marketing`. With the public reference
available, use `node scripts/serve-homepage-preview.mjs` and open `/app`.

- Start at the U14 skill chart. Switch chapters or step through each screen with
  the arrows, a swipe or the keyboard. Enlarge the center screenshot and check
  that Escape returns to the same screen.
- Check the 43-minute field session, both 15-minute home days and the
  independent 30-minute workout builder. Those are separate choices.
- The App Store link and “Start with evidence” invitation end the tour.
  The player profile, interactive replay viewer and sample workout remain on
  Players. There is no player sign-in, training log or account creation in the gallery.

## Native capture provenance

These 12 screens come from the December 17, 2026 English iPhone 17 Simulator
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

## Routing and release

The Astro entry is `app/astro/pages/app/index.astro`. The preview server and
Netlify resolve `/app`, `/app/` and `/app/index.html` to that document. Keep
the signed-in application at `/application.html` with its existing fallback.

When preserving a deployment from before this page launched, a two-document
marketing snapshot excludes the new route. Once the tour is live, provide
a freshly verified three-document Astro snapshot for preservation releases.
Keep the existing deployment and baseline checks. This change carries no
permission to publish, merge, change authentication or release a native build.
