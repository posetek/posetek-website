# PoseTek Field Kit

Field Kit provides seven controls for responsive training and testing interfaces. The website imports Svelte components directly. HTML prototypes load the same implementations as custom elements. The catalog uses synthetic sprint and training data and runs offline.

## Open the catalog

With the website app dependencies installed, run these commands from the repository root.

```sh
npm --prefix app run build:fieldkit
open artifacts/fieldkit/index.html
```

The build writes the catalog, runtime, tokens, fonts and notices into `artifacts/fieldkit/`. Copy that folder to another computer or open its `index.html` directly. The dedicated build runs separately from the website’s five Astro page entries.

## Use in a Svelte page

The following import path is relative to a component in `app/src/pages/`. All seven components are named exports of `app/src/lib/fieldkit/index.ts`.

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

Place `fieldkit.js` and `tokens.css` beside the page. Keep `BUNDLE-LICENSES.md` with the distributed JavaScript. The runtime includes Svelte and registers seven custom element names. Each element accepts attributes or JavaScript properties and renders in its own shadow root.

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

## Theme and assets

Apply `.pt-theme` to a containing element and override CSS custom properties on that element to adapt the kit. Use `--pt-accent` for primary actions, `--pt-measure` for units and progress, `--pt-danger` for errors, and `--pt-focus` for keyboard focus. The stylesheet also defines surface, text, border, control size, radius, and font variables. The default control height is 44 CSS pixels. The catalog bundles two Manrope weights and the font license. Applications can set `--pt-font` to their own typeface. The sprint image is a resized PoseTek-generated training illustration.

## Verification and references

Run `npm --prefix app run test:fieldkit` to rebuild and exercise both the custom elements and an ordinary Svelte consumer in Chromium. The six-library comparison records the inspected package versions, SHA-256 hashes, REA evidence IDs, and which interactions informed this implementation. [Read the research](FIELD_KIT_RESEARCH.md)
