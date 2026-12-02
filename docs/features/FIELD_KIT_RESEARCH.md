# PoseTek Field Kit component research

The Field Kit offers two visual treatments of the same synthetic training data. The Motion board carries forward PoseTek's Manrope typography, forest surfaces, lime actions and cyan measurements. Track Notes uses slab numerals and editorial rules informed by Onextrapixel’s design magazine. The approved PoseTek treatment translates the original indigo and paper palette into forest greens and white. Both boards use PoseTek's synthetic sprint artwork and original Svelte components with native HTML interactions wherever practical.

## Six libraries and the decisions they informed

| Library | Finding | Use in the Field Kit |
| --- | --- | --- |
| Radix UI | Tabs link each trigger to its panel. The package distinguishes selection from focus and supports automatic or manual activation. | In the catalog's usage examples, a reader can use the keyboard to select a tab and reveal its linked panel. [Tabs guidance](https://www.radix-ui.com/primitives/docs/components/tabs) |
| React Aria Components | Its radio control uses a native input inside a label and styles keyboard focus separately from selection. | `SegmentControl` uses a named fieldset and native radios for mutually exclusive choices. A focus outline remains visible on the selected option. [Radio group guidance](https://react-aria.adobe.com/RadioGroup) |
| Material Web | The published progress element supplies an accessible name and omits the current value when the amount of work is unknown. | `ProgressMeter` associates a visible label with native `progress`. A measured value gets a percentage. Omitting the value gives the user an indeterminate indicator. [Progress guidance](https://material-web.dev/components/progress/) |
| IBM Carbon | Inline loading has distinct active, finished and error states, supports a description, and uses different icons for the two outcomes. The guidelines recommend describing the current action and preventing duplicate activation. | `ActionButton` keeps its label visible and disables activation while busy. `StatusTag` pairs the caller's outcome text with a distinct mark. Callers can supply action-specific wording such as “Saving session.” [Inline loading guidance](https://www.carbondesignsystem.com/building-blocks/core/components/inline-loading/guidelines) |
| Bootstrap | Its collapse control updates the trigger's expanded state. An accordion can close sibling panels when grouped. | Each `Disclosure` is independent. The native `details` and `summary` elements handle activation and expose the state, and a chevron indicates the direction visually. [Accordion guidance](https://getbootstrap.com/docs/5.3/components/accordion/) |
| GOV.UK Frontend | The input template associates both the hint and the error with the field. Its separate error-summary control can take focus and send the user to the relevant input. | `TextField` keeps the label, hint and corrective error with the input, marks it invalid on error, and exposes a focus method. The catalog demonstrates inline correction. [Error message](https://design-system.service.gov.uk/components/error-message/) · [Error summary](https://design-system.service.gov.uk/components/error-summary/) |

## Coverage, settings, replay and motion

| Public observation | PoseTek design decision |
| --- | --- |
| On a harvest-dashboard concept, a commenter asked which sensor accounted for an 11-of-12 coverage figure. On a separate finance-screen concept, a commenter spotted two controls that appeared to lead to the same Activity view. These are critiques of individual mockups. [Harvest dashboard discussion](https://www.reddit.com/r/UIUX/comments/1x3sl10/i_designed_a_harvest_dashboard_to_help_farm_teams/) · [Activity discussion](https://www.reddit.com/r/UIUX/comments/1wombpm/something_doesnt_sit_right/) | `CaptureCoverage` shows a count and gives the whole summary one activation target. Opening it reveals each expected capture with the word “Recorded” or “Missing.” A short chevron turn marks the change. Radix Collapsible exposes expanded state and measured dimensions for optional motion. [Radix example](https://www.radix-ui.com/primitives/docs/components/collapsible#animating-content-size) · [W3C disclosure pattern](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) |
| W3C demonstrates a switch built with a native checkbox, a persistent label and Space activation. Radix’s published design example moves the thumb between positions with a CSS transform. [W3C switch example](https://www.w3.org/WAI/ARIA/apg/patterns/switch/examples/switch-checkbox/) · [Radix switch styles, pinned revision](https://github.com/radix-ui/website/blob/402e749613ab2e7ab7139c65b0029842b0360f07/components/demos/switch/css/styles.css#L22-L35) | `PreferenceSwitch` preserves its label, displays On or Off, and moves the thumb to the matching end of the track. The state remains readable with the transition disabled. |
| Media Chrome documents separate controls for seeking and playback. W3C’s seek example supplies a readable time and keyboard navigation. A live REA check on that example observed Home reset to 0:00 and Right Arrow advance to 0:01 with reduced motion enabled. REA `ev_8faf69fa9b009f7dab8601a07d8f0cc929f5203a649dddeba3450f96e0224d3e`. [Time range](https://www.media-chrome.org/docs/en/components/media-time-range) · [Play button](https://www.media-chrome.org/docs/en/components/media-play-button) · [W3C seek example](https://www.w3.org/WAI/ARIA/apg/patterns/slider/examples/slider-seek/) | `ReplayScrubber` reports a time in seconds, separately from the catalog’s playback control. PoseTek uses 0.1-second arrow steps for short sprint recordings, a visible time readout, and a spoken time value. |
| Adobe Spectrum leaves a notification with an action available until the user responds. Its implementation treats invoking the action and closing the notice as separate choices. [Spectrum Toast actions and dismissal](https://react-spectrum.adobe.com/Toast) | `UndoNotice` places confirmation beside the edited item, keeps Undo and Dismiss available, and announces the message politely. The application supplies the operation that restores the previous state. |
| NumberFlow’s examples transition between displayed numbers and let authors adjust digit movement and opacity separately. The component respects the user’s motion preference by default. [NumberFlow documentation and demos](https://number-flow.barvian.me/) | `AnimatedMetric` lets a reviewer compare a roll with a fade using the same formatted sprint measurement. Both treatments display the same value and unit. |
| Motion’s `stagger` helper offsets the starts of a series of animations. Its examples show how the delay and starting position change the sequence. [Motion stagger documentation](https://motion.dev/docs/stagger) | `SplitChart` compares a sequential reveal with a simultaneous reveal on the same split times. Replaying the animation lets a reviewer compare the two treatments without changing the data. |

The optional effects run when the user permits motion. The OS setting and an embedding page’s zero-duration token both preserve the final visual state. W3C documents this static-first CSS approach. The durations and colors are PoseTek design choices. [W3C reduced-motion technique](https://www.w3.org/WAI/WCAG22/Techniques/css/C39)

## Track Notes and Onextrapixel

On December 2, 2026, REA inspected the live magazine homepage in Chromium and observed the college-font and number-font articles as headings. REA `ev_da679ba9ff318281383c4ab4c9d963b4d0cf1fc972f97b79cd8af645d5c9fe3d`. The magazine's indigo masthead and article grid informed the visual hierarchy of Track Notes and its camera capture sheet. The sheet uses the same three-camera record as the Motion board, so a reviewer can compare the presentation of a missing side-camera recording. [Onextrapixel homepage](https://onextrapixel.com/)

| Onextrapixel article and publication date | Observation and application |
| --- | --- |
| Number fonts · March 28, 2026 | Anna Monus compares display faces made for numerals with full-character families that have distinctive digits. `PrintResult` gives the measured time typographic priority and keeps the unit in a smaller, stable position. [Number fonts](https://onextrapixel.com/best-number-fonts/) |
| College fonts · April 24, 2026 | The survey discusses slab figures and condensed lettering for jerseys, scores and sports posters. Track Notes pairs locally bundled Montagu Slab figures with Manrope for controls and camera names. [College fonts](https://onextrapixel.com/best-college-fonts-for-creating-academic-inspired-designs/) |
| Brush-stroke navigation · February 5, 2010 | Marko Randjelovic's tutorial reveals a painted overlay across a link in a particular direction. Track Notes adapts that idea as a short ink wipe across a changed sprint result. [Brush-stroke navigation tutorial](https://onextrapixel.com/how-to-build-a-jquery-brush-stroke-navigation/) |
| Scroll-triggered animation examples · May 24, 2020 | Nataly's review describes a drawn line leading readers through a sequence of checkpoints. `CheckpointTrace` uses a horizontal rail with four always-visible splits. Its replay reaches each checkpoint at the corresponding fraction of cumulative sprint time. [Scroll-triggered animation examples](https://onextrapixel.com/scroll-triggered-animations-web-design/) |
| Filters and transparency layers · November 6, 2014 | Carol Francis illustrates how overlays change the appearance of the same photograph, including an example that reveals full color. `PhotoCompare` applies a monochrome treatment to the same sprint image and puts the comparison under the reader's control. [Filters and transparency layers](https://onextrapixel.com/the-use-of-filters-and-transparency-layers-in-website-design/) |
| Split layouts · September 29, 2016 | Nataly Birch examines how two adjacent regions can give material equal visual weight. The photography study lets the reader move the boundary between two treatments with a labeled range control. [Split-layout survey](https://onextrapixel.com/new-web-design-trend-exciting-websites-with-split-layouts/) |

The 2010–2020 articles are historical references. Their observations describe the examples at publication. PoseTek supplies the board's implementation, timings and synthetic measurements. In the built catalog, `compare.html` places `index.html#motion` and `studio.html#studies` side by side, with the same selectable sprint result, checkpoint times and recording list.

## Live motion references

The board links to these working examples, checked December 2, 2026. The time update and split chart have local implementations. The three links on the reference shelf are options to try in a future screen.

| Reference | Observation and possible use |
| --- | --- |
| NumberFlow | The Svelte demo animates individual digits when a value changes. A Chromium observation of the demo’s Shuffle action captured the transition and settled value, REA `ev_e930bd597d095d29e9d81beb9780223d93c38521ca396f09459792578d93ece0`. Field Kit rolls changed digits or crossfades a full time. [NumberFlow demo](https://number-flow.barvian.me/svelte) |
| Motion stagger | Each item in the published example begins at a different time. Field Kit lets the reader compare delayed starts and simultaneous starts using identical data. [Live stagger example](https://examples.motion.dev/js/stagger) |
| Motion shared layout | The selected tab’s underline moves to its next position. A coach report could use this to make the active section easier to follow. [Live tabs and source](https://motion.dev/examples/react-shared-layout-animation) |
| Base UI | The drawer example snaps between a compact view and a larger sheet. A phone could show a rep note at either height. [Snap-point demo](https://base-ui.com/react/components/drawer#snap-points) |
| Animate UI | The sidebar example coordinates changes in label visibility, icon state, and selection. It offers a reference for a collapsible coach navigation rail. [Sidebar demo](https://animate-ui.com/docs/primitives/radix-ui/sidebar) |

## Evidence and scope

REA statically inspected selected JavaScript modules from the following npm releases. Each archive SHA-256 covers the compressed tarball linked beside it. The module SHA-256 values cover individual extracted package files. REA evidence IDs identify the corresponding analysis records. For Bootstrap and GOV.UK, separate local Chromium fixtures exercised the stated behaviors using the published code. Screen-reader behavior and package-wide accessibility remain unverified.

### Radix UI · `@radix-ui/react-tabs@1.2.1`

- Archive SHA-256 `0165087c805911d0eae8025529ad170ebbd06c4409f132e76c54081d0473e759`. [Published archive](https://registry.npmjs.org/@radix-ui/react-tabs/-/react-tabs-1.2.1.tgz)
- `dist/index.mjs` · SHA-256 `add042d623442590b3b54de2a5ed9840a8461314a193737414498860e0c49ac8` · REA `ev_7a72f3ae180610896038a63d614f8f5dfc2f6c47fc7f383480c694aeb4bdda2b`.

### React Aria Components · `react-aria-components@1.23.0`

- Archive SHA-256 `c18fe3641d19d3caa610f7f65349fd1b7090fdd9c145afafc09d01aa51cd4498`. [Published archive](https://registry.npmjs.org/react-aria-components/-/react-aria-components-1.23.0.tgz)
- `dist/private/RadioGroup.mjs` · SHA-256 `c139338f85f35da02e51a99a744c77498e54cfd4a2a11ba3b2638dd5849eb9bf` · REA `ev_e9dd6477301af6fc29eca7268e93059408c978271791d0a25cc2a50f1627eb4e`.
- `dist/private/Tabs.mjs` · SHA-256 `260e63c15dd1ac7ffe67c2a74519feb1b224db7c6c45cd805210288bd36ee5cb` · REA `ev_c586023156b20ee93c5997631c96948b410acb3241f25b61d4f080f73c3e124d`. This second module distinguishes focused and selected tabs and makes force-mounted inactive panels inert. [Tabs guidance](https://react-aria.adobe.com/Tabs)

### Material Web · `@material/web@2.5.0`

- Archive SHA-256 `d2974cfab7e8249774c39d9cab22cd24cae9204a74c62b7cb40106c7bac798ed`. [Published archive](https://registry.npmjs.org/@material/web/-/web-2.5.0.tgz)
- `progress/internal/progress.js` · SHA-256 `d33e56a800012775da55017973749c2651174a5a006d237b16461c5513b4b328`. `progress/internal/linear-progress.js` · SHA-256 `9cf83a518f4ecfbf75c1e5f612a0fb018754a188869e9b77ca4678acde741fc2`. Both were selected in REA `ev_44d89b97b39f25a9fbbc4096148f6f982084a8311d13ed3dd12ed1094308a636`.

### IBM Carbon · `@carbon/react@1.122.0`

- Archive SHA-256 `d3d5b3eca7fdb2048be302a4da503cb3b360019a0b0dbc1380092b2618fd808c`. [Published archive](https://registry.npmjs.org/@carbon/react/-/react-1.122.0.tgz)
- `es/components/InlineLoading/InlineLoading.js` · SHA-256 `e8965657aada15d3aa1ba9a6947266301cb536ca0eff1a5130d94e4af9ca4d2d` · REA `ev_bc95fff9d254b3b18393da1b91e30563309c72f3246a15e343845d2fa0b7e159`.

### Bootstrap · `bootstrap@5.3.9`

- Archive SHA-256 `06bdf78289c3c12ea99d40df84eedf6278c724c73eebf38f11f3a65b44ec8c94`. [Published archive](https://registry.npmjs.org/bootstrap/-/bootstrap-5.3.9.tgz)
- `js/dist/collapse.js` · SHA-256 `911f8b7c1620e8b966af94a946557dfb80c5999bc7cf761c77704cd22eaaf269` · REA `ev_d7bd802c7351f04b06e2f9b4bdccec6662fb88a8e715e154b8f434311e5630da`.
- In the grouped Chromium fixture, activating the second trigger expanded its panel and collapsed the first in the accessibility tree. The independent disclosure decision draws on the package and documentation. REA `ev_b6eda7cf04536d615885e1f2a36437cd04f91ed0b6210fe3e6116e7b78f9dc8f`.

### GOV.UK Frontend · `govuk-frontend@6.6.0`

- Archive SHA-256 `52c4eb554e54d8a6e4ba801e9da5ec3a5b930fd2f117a39677f0b6296e954751`. [Published archive](https://registry.npmjs.org/govuk-frontend/-/govuk-frontend-6.6.0.tgz)
- `dist/govuk/components/error-summary/error-summary.mjs` · SHA-256 `ae7bcd91fa9d7ec24de299d051adfff5e316c116a598b2a06055ce644ddce8ad` · REA `ev_371ce34ceb2e612258f72badcfc3dbca6938bbd6acebe5b656384fbf9419d3c1`. Direct inspection of `dist/govuk/components/input/template.njk` in that release established how the inline descriptions are linked.
- In the Chromium fixture, the summary received initial focus, and activating its link moved focus to the named field. REA `ev_e525c290cfde8e34c197ab94d6fd22098515651bcc0b26bf84ccc184fdc928ef`.

### Adobe Spectrum 2 · `@react-spectrum/s2@1.9.0`

- Archive SHA-256 `c507974707a50d9dd260c3855acb7e4f93e822295575b20d44be66ca95e24a27`. [Published archive](https://registry.npmjs.org/@react-spectrum/s2/-/s2-1.9.0.tgz)
- `dist/private/Toast.mjs` · SHA-256 `8e1cc2365e4151f6c7a91692e4dbb881e9496723c1092bf30fe3fbc4fe9683b2` · REA `ev_59b369e4396486c9ed956ae816c481aac638dc64b14ecd6607bd961594f7906d`. Static inspection confirmed the package removes the timeout when the toast has an action label.

### Radix UI · `@radix-ui/react-collapsible@1.2.1`

- Archive SHA-256 `3f16791aac1306cd033e755bba3f8271a45f45176bd80d83eed744e94493f1fd`. [Published archive](https://registry.npmjs.org/@radix-ui/react-collapsible/-/react-collapsible-1.2.1.tgz)
- `dist/index.mjs` · SHA-256 `0915ed5caf62ed46cfa341eaa079bf2925fc565ab40942f0868f9c14250fcf8b` · REA `ev_830009fb235ad9734c9a5c6d2084e3f92b14ace45aaedb29952c58528cdcbc6d`. Static inspection confirmed the trigger exposes the current expanded state and the content exposes measured dimensions for CSS to use.
