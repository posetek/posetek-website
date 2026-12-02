# PoseTek Field Kit component research

The Field Kit pairs common interaction patterns with PoseTek's own visual design. The sprint image comes from PoseTek's synthetic v3 artwork. Manrope, forest surfaces, lime actions and cyan measurements carry through from that design. The components are implemented in Svelte, with native HTML interactions wherever practical.

## Six libraries and the decisions they informed

| Library | Finding | Use in the Field Kit |
| --- | --- | --- |
| Radix UI | Tabs link each trigger to its panel. The package distinguishes selection from focus and supports automatic or manual activation. | In the catalog's usage examples, a reader can use the keyboard to select a tab and reveal its linked panel. [Tabs guidance](https://www.radix-ui.com/primitives/docs/components/tabs) |
| React Aria Components | Its radio control uses a native input inside a label and styles keyboard focus separately from selection. | `SegmentControl` uses a named fieldset and native radios for mutually exclusive choices. A focus outline remains visible on the selected option. [Radio group guidance](https://react-aria.adobe.com/RadioGroup) |
| Material Web | The published progress element supplies an accessible name and omits the current value when the amount of work is unknown. | `ProgressMeter` associates a visible label with native `progress`. A measured value gets a percentage. Omitting the value gives the user an indeterminate indicator. [Progress guidance](https://material-web.dev/components/progress/) |
| IBM Carbon | Inline loading has distinct active, finished and error states, supports a description, and uses different icons for the two outcomes. The guidelines recommend describing the current action and preventing duplicate activation. | `ActionButton` keeps its label visible and disables activation while busy. `StatusTag` pairs the caller's outcome text with a distinct mark. Callers can supply action-specific wording such as “Saving session.” [Inline loading guidance](https://www.carbondesignsystem.com/building-blocks/core/components/inline-loading/guidelines) |
| Bootstrap | Its collapse control updates the trigger's expanded state. An accordion can close sibling panels when grouped. | Each `Disclosure` is independent. The native `details` and `summary` elements handle activation and expose the state, and a chevron indicates the direction visually. [Accordion guidance](https://getbootstrap.com/docs/5.3/components/accordion/) |
| GOV.UK Frontend | The input template associates both the hint and the error with the field. Its separate error-summary control can take focus and send the user to the relevant input. | `TextField` keeps the label, hint and corrective error with the input, marks it invalid on error, and exposes a focus method. The catalog demonstrates inline correction. [Error message](https://design-system.service.gov.uk/components/error-message/) · [Error summary](https://design-system.service.gov.uk/components/error-summary/) |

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
