---
name: posetek-marketing-ui
description: Design, implement or review PoseTek’s public Players and Coaches/Clubs pages, Performance Tests explorer, App preview and shared navigation. Use for the marketing site and its recorded demos. Signed-in dashboards and the native app have separate interfaces.
---

# PoseTek public website

Start with the visitor’s next decision. A player or parent should see a soccer example and understand what the result means. A coach should be able to follow one player from a team report to practice and a retest.

## Pick the destination

Use the shared links in `app/src/pages/home/marketing-links.ts` in one navigation bar. Keep all four tabs visible together on phones, with the brand and combined **Sign in / Sign up** link on the other row. Keep only the linked PoseTek mark, wordmark and copyright in the footer.

| Destination | Content and next action |
| --- | --- |
| Players · `/` | Start with a sample player profile. Connect results to a workout and an AI Coach retest. |
| Coaches/Clubs · `/coaches` | Team report, player check-in, follow-up and a team testing enquiry. |
| App · `/app` | Show the [native iPhone gallery](../../../docs/features/APP_TOUR.md), then the shared footer. Keep the workout example on Players at `/#mobile-app`. |
| Performance Tests · `/#tests` | Compare the six public example results, pick one to replay, then book an individual test or arrange team testing. |

Keep the combined account link at `/signin`. Put booking next to the evidence it acts on. Reuse `/bookPerformanceTest.html` for individuals and `TEAM_ENQUIRY_HREF` for teams. Preserve plain fragment links on Players and root-relative links from Coaches.

## Compose a chapter

- Read the neighboring chapter in `app/src/pages/home/HomePage.tsx` or `app/src/pages/coaches/CoachesPage.tsx`. Match the light gray field (#f1f1f3), evergreen ink (#04130e), Inter headings with tight tracking and IBM Plex Mono for short annotations. Reserve lime (#b7f34a) for key actions and evidence against dark artwork.
- Use the open editorial grid in `ShowcaseGallery.tsx` and `showcase-gallery.scss`. Pair a 4:3 visual with concise copy. A chapter with several choices can take its own row. Keep reading order intact when the columns stack. Use thin rules and aligned values for results.
- Render the heading, example, qualification and ordinary links in the Astro document. Label recorded movement, estimates and fictional profiles accurately. Check units against the corresponding rep. Keep private data and authenticated services out of public previews.
- For replay work, see `TestCards.tsx` and `movement/PROVENANCE.md`. Keep the recording bundle lazy. Update the inline viewer in place, keep focus on the selected test and suspend hidden playback. Preserve `#how-it-works` and `#technique` (Shooting).
- Keep the shared header usable before hydration. Preserve keyboard focus, reduced motion and stationary link hit areas on every page. Put visual effects on decorative children.

## Check the interaction

Use the repository’s isolated website workflow. Run focused Vitest tests, build marketing, then run `node --test scripts/marketing-link-activation.browser.mjs` against that build. Check the actual link text in Chromium and WebKit. Inspect a narrow phone and a desktop, direct fragment entry from Coaches, a selected recording and its units, and switching tests in place. Check booking destinations without submitting a booking or sending email.
