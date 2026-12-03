# PoseTek Field Kit

Field Kit provides 17 components for responsive training and testing interfaces. The website imports Svelte components directly. HTML prototypes load the same implementations as custom elements. The two design boards use synthetic sprint and training data and run offline.

## Open the catalog

With the website app dependencies installed, run these commands from the repository root.

```sh
npm --prefix app run build:fieldkit
open artifacts/fieldkit/compare.html
```

The build writes the boards, comparison page, runtime, tokens, fonts and notices into `artifacts/fieldkit/`. Copy the whole folder to use it on another computer. The dedicated build runs separately from the website’s five Astro page entries.

## Compare the boards

In `compare.html`, select **Sprint result**, **Split chart**, or **Capture review**, then choose **Replay both**. Use the shared speed control to slow both effects down or turn them off. Choose **Full boards** to scroll the complete sets of studies independently. On narrow screens the boards stack.

The boards use the same values. The four timing gates show cumulative seconds at 5, 10, 15 and 20 metres (1.04, 1.92, 2.71 and 3.42 s). The capture review shows recordings from the start and finish cameras and a missing side-camera recording.

| Full board | Studies to try |
| --- | --- |
| **Motion board** · `index.html#motion` | Select **Roll** or **Crossfade** for a time readout and **Stagger** or **Together** for a bar chart. Try **Slow motion**, **No effects**, or a manual seek through the replay. Each study includes reusable markup and reference links. |
| **Track Notes** · `studio.html#studies` | Compare a directional wipe with a press impression on a race result. Trace the four gates along a timing rail or stamp each checkpoint as the runner arrives. Open the capture sheet to review each camera, or move the photography slider to compare the same image in monochrome and color. |

An operating-system reduced-motion preference takes precedence over optional animation. The result and checkpoint values remain readable with effects disabled.

## Coach and organization rollout

The standalone board is the visual reference for the public Coaches page at `/coaches/`. The page keeps its recorded dribble, team test selector, player practice focus, retest comparison and inquiry links. A green timing rule draws once when the public page opens. Reduced motion shows it in its final position.

The organization leader dashboard, read-only Admin preview, sign-in and invitation use the same Track Notes theme on `main`. The first visible row of measured figures plays a checkpoint trace once per dashboard visit. Reduced motion displays the settled values. In Overview, the Workouts chart and Team participation table provide the team breakdown. [Leader presentation PR #195](https://github.com/posetek/posetek-website/pull/195)

The authenticated coach report, standalone one-pager and demos have a tested design branch awaiting the combined reader changes in [#175](https://github.com/posetek/posetek-website/pull/175), [#186](https://github.com/posetek/posetek-website/pull/186) and [#191](https://github.com/posetek/posetek-website/pull/191). The general staff workspace follows #186. The coach role in Insights has shared dependencies on the active roster and reporting branches.

## Use in a Svelte page

The following import path is relative to a component in `app/src/pages/`. All 17 components are named exports of `app/src/lib/fieldkit/index.ts`.

```svelte
<script lang="ts">
  import { SegmentControl, MetricReadout } from '../lib/fieldkit'
  import '../lib/fieldkit/tokens.css'

  const options = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }]
  let period = $state('week')
</script>

<section class="pt-theme">
  <SegmentControl label="Reporting period" {options} bind:value={period} />
  <MetricReadout label="Training time" value={period === 'day' ? 0 : 126} unit="min" />
</section>
```

## Use in an HTML preview

Place `fieldkit.js` and `tokens.css` beside the page. Keep `BUNDLE-LICENSES.md` with the distributed JavaScript. The runtime includes Svelte and registers the custom element names below. Each element accepts attributes or JavaScript properties and renders in its own shadow root.

```html
<link rel="stylesheet" href="./tokens.css">
<script defer src="./fieldkit.js"></script>

<section class="pt-theme">
  <pt-segment-control id="period" label="Reporting period" value="week"
    options='[{"value":"day","label":"Day"},{"value":"week","label":"Week"}]'>
  </pt-segment-control>
  <pt-metric-readout id="minutes" label="Training time" value="126" unit="min">
  </pt-metric-readout>
</section>
<script>
  document.getElementById('period').addEventListener('pt-change', (event) => {
    document.getElementById('minutes').value = event.detail.value === 'day' ? 0 : 126
  })
</script>
```

Use attributes for initial HTML. When setting properties from an independent script that can run before the bundle, await `customElements.whenDefined('pt-segment-control')` first. HTML boolean attributes use presence for true and omission for false.

## Components

| Svelte export / HTML tag | Inputs and behavior |
| --- | --- |
| `ActionButton` / `pt-action-button` | Give it a `label`. Choose `variant="primary"` or `"secondary"`. Both `disabled` and `busy` prevent user activation. Pass `onclick` in Svelte or listen for the native `click` in HTML. The inner button has `type="button"`. Set the label to describe the pending action when applicable. |
| `SegmentControl` / `pt-segment-control` | Supply a group `label`, unique `{ value, label, disabled? }` options, and the selected `value`. Pass an array in Svelte or JSON in the HTML attribute. Svelte supports `bind:value` and `onchange(value)`. A user selection emits a bubbling, composed `pt-change` event with `detail.value`. |
| `TextField` / `pt-text-field` | Supply `label`, optional `hint`, `placeholder`, `error`, and `value`. Use `bind:value` or `onvaluechange(value)` in Svelte, and `pt-change` in HTML. Call the instance’s `focus()` after validation. Submit the bound value from your form handler. |
| `ProgressMeter` / `pt-progress-meter` | Set a visible `label`, an optional numeric `value`, and a positive `max` (default 100). Omit `value` for unknown duration. Zero is a measured 0%. |
| `StatusTag` / `pt-status-tag` | Pair a descriptive `label` with `tone="neutral"`, `"success"`, or `"error"`. The mark and text identify the state. For dynamic announcements, update a status region near the action. |
| `MetricReadout` / `pt-metric-readout` | Supply `label`, optional `value`, `unit`, and `note`. A number or formatted string can be displayed. Numeric zero is preserved. An absent or blank value displays “No measurement” and hides the unit. Format locale-specific values before passing them. |
| `Disclosure` / `pt-disclosure` | Supply a `summary` and plain-text `description`. Use `bind:open` in Svelte or the reflected `open` property/attribute in HTML. Each disclosure opens independently. |
| `CaptureCoverage` / `pt-capture-coverage` | Supply a `label` and an `items` array of `{ label, recorded }` objects. Expand the count to see which captures are missing. Pass an empty array when no records are expected. HTML accepts a JSON array or the `items` property. |
| `PreferenceSwitch` / `pt-preference-switch` | Use a stable `label`, `checked` (default false), and optional `disabled`. Space toggles the switch. In Svelte, use `bind:checked` or `onchange(checked)`. In HTML, read `event.detail.checked` on `pt-change`. |
| `ReplayScrubber` / `pt-replay-scrubber` | Supply `label`, `duration` in seconds, and the current `value`. Arrow keys seek 0.1 s, Page Up/Down seek 1 s, and Home/End seek the clip boundaries. In Svelte, use `bind:value` or `onchange(value)`. In HTML, use `pt-change` and read `detail.value` to set the media player's time. |
| `UndoNotice` / `pt-undo-notice` | Set `message` and `open` to report a reversible action. The inline notice persists until a choice or an external state change. `action` defaults to “Undo.” Handle reversal with `onundo()` or `pt-undo` and Dismiss with `onclose()` or `pt-close`. Each choice closes the notice. Svelte supports `bind:open`. |
| `AnimatedMetric` / `pt-animated-metric` | Increment numeric `replay` to repeat the previous change using the selected effect. Supply `label`, a formatted string `value`, and a `unit`. Change the value to compare the `roll` and `fade` effects. Use the same precision when comparing two attempts. |
| `SplitChart` / `pt-split-chart` | Supply `label` and `items` as an array of `{ label, value }`, with numeric times in seconds. Set `effect` to `stagger` or `together`. Increment the numeric `replay` property to repeat the reveal with the same data. HTML accepts the items array as JSON. |
| `PrintResult` / `pt-print-result` | Supply `label`, a formatted string `value` and optional `unit`. Set `effect="wipe"` (default) or `"press"`. A value change animates from the previous reading. Increment numeric `replay` to repeat that transition. A blank reading displays “No measurement.” |
| `CheckpointTrace` / `pt-checkpoint-trace` | Supply `label` and an array of `{ label, value }` items in checkpoint order, with cumulative seconds in `value`. Choose `effect="trace"` (default) or `"stamp"`. Increment `replay` from its default of 0 for one pass timed to the recorded splits. A recorded zero displays as 0.00 s. Missing, invalid or decreasing times display “No time.” |
| `CaptureSheet` / `pt-capture-sheet` | Set `label` and an `items` array of `{ label, recorded }` objects. The summary gives the count and opens into individual recording states. Use `bind:open` in Svelte or the boolean `open` property in HTML. An empty array displays “No records expected.” |
| `PhotoCompare` / `pt-photo-compare` | Supply a single image `src` and descriptive `alt`. Set the range’s optional `label` (default “Color split”) and its numeric `value` from 0 to 100 (default 50). This is the percentage shown in monochrome. Use `bind:value` in Svelte or listen for `pt-change` and read `detail.value` in HTML. |

## Theme and assets

Apply `.pt-theme` to a containing element and override CSS custom properties on that element to adapt the kit. Use `--pt-accent` for primary actions, `--pt-measure` for units and progress, `--pt-danger` for errors, and `--pt-focus` for keyboard focus. The stylesheet also defines surface, text, border, control size, radius, and font variables. The default control height is 44 CSS pixels. The catalog bundles two Manrope weights and Montagu Slab Bold with their font licenses. Track Notes uses a white canvas, forest-green type, green rules and slab numerals. Its shared color and type values live in `app/src/styles/track-notes.css`. Apply `.track-notes` to a page or section to use them. The board and public Coaches page load the same bundled fonts from `app/fieldkit/assets/track-notes-fonts.css`. Applications can set `--pt-font` to their own typeface. The sprint image is a resized PoseTek-generated training illustration.

The coverage chevron, switch thumb, pressed scrubber thumb and undo notice use short optional motion. To display these state changes instantly in one embed, apply `--pt-motion-short: 0ms` to its container. The operating system’s reduced-motion preference also suppresses these effects. The replay time stays under the caller’s control, and the undo action remains available regardless of motion settings.

## Verification and references

Run `npm --prefix app run test:fieldkit` to rebuild and exercise both the custom elements and an ordinary Svelte consumer in Chromium. The research notes connect each design decision to public component packages, accessibility examples or community feedback and identify the behaviors observed with REA. [Read the research](FIELD_KIT_RESEARCH.md)
