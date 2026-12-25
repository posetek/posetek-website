# Public landing-page analytics

Clarity supports visual review of the existing public pages. PostHog tracks campaign traffic and actions across Players, Coaches/Clubs, App and Performance Tests in the Posetek Inc. project. The dedicated Performance Tests page is at /performance-tests/.

PostHog starts after a visitor allows website analytics. Visitors can change their choice from the public privacy policy. Global Privacy Control and Do Not Track prevent capture. Website analytics uses anonymous, per-tab session identifiers and excludes session recording, form contents, account information, arbitrary URL parameters and ad click IDs. The protected sign-in, app and reports have no website capture.

Use tagged links for campaigns, for example `https://posetek.net/coaches/?utm_source=meta&utm_medium=paid_social&utm_campaign=club_testing`. PostHog Web Analytics reports traffic and campaign attribution for visitors who allow analytics. For a Coaches funnel, filter `$pageview` to `marketing_page = coaches`, then measure `marketing_coaches_enquiry_submitted` by `utm_campaign`. A successful form response is the conversion. A form error, email draft or a click on Learn more does not count.

| Event | What it measures |
| --- | --- |
| `$pageview`, `$pageleave` | Public page visits and exits, grouped by page and campaign |
| `marketing_tab_selected` | Selection of one of the four public tabs |
| `marketing_account_link_clicked` | Click on the public account link |
| `marketing_app_store_clicked` | Click from Players or the App tour to the App Store |
| `marketing_performance_tests_viewed` | The dedicated Performance Tests page entered view |
| `marketing_performance_station_selected` | Selection of Athletic, Ball Mastery, Technique Lab or Test day in the station links |
| `marketing_performance_test_selected` | Selection of a test across the three stations. Technique Lab uses the lab_ prefix |
| `marketing_performance_booking_clicked` | Click on an individual or team booking link |
| `marketing_coaches_overview_clicked` | Click on the Coaches overview video |
| `marketing_coaches_enquiry_submitted` | Successful form response, with hero or contact placement |
| `marketing_app_tour_started` | Starting or restarting the App tour |

## Build and verification

Use the PostHog project’s public browser configuration for `PUBLIC_POSTHOG_KEY` and `PUBLIC_POSTHOG_HOST`. During the initial production build, the guarded builder writes these values to `/marketing/posthog-config.json`. Later deployments carry that public configuration through the protected inventory. For local work use an ignored `app/.env.local`. The landing pages work with or without PostHog configuration. Test the analytics with a fixture key and intercepted requests so synthetic events stay outside the live reports.

The public privacy policy is served at `/privacy` using the existing policy content and anchors. Releases carry the published policy forward with the protected inventory.
