<script lang="ts">
  interface Props {
    label: string
    items?: { label: string; value: number }[]
    effect?: 'stagger' | 'together'
    replay?: number
  }

  let { label, items = [], effect = 'stagger', replay = 0 }: Props = $props()
  const labelId = $props.id()
  const seconds = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 3 })
  const measured = (value: number) => Number.isFinite(value) && value >= 0
  const limit = $derived(items.reduce((max, item) =>
    measured(item.value) ? Math.max(max, Math.ceil(item.value)) : max, 1))
</script>

<figure aria-labelledby={labelId}>
  <figcaption id={labelId}>{label}</figcaption>
  {#if items.length}
    <dl class="series">
      {#each items as item, index}
        <div class="row">
          <dt>{item.label}</dt>
          <dd>
            <div class="rail" aria-hidden="true">
              {#if measured(item.value) && item.value > 0}
                {#key effect + ':' + replay}
                  <span class="bar" style:--width={item.value / limit * 100 + '%'}
                    style:--delay-factor={effect === 'stagger' ? Math.min(index, 6) * 0.32 : 0}></span>
                {/key}
              {/if}
            </div>
            <span class="time">
              {#if measured(item.value)}{seconds.format(item.value)} <span class="unit">s</span>{:else}Unavailable{/if}
            </span>
          </dd>
        </div>
      {/each}
    </dl>
    <div class="axis" aria-hidden="true">
      <div><span>0</span><span>{limit} s</span></div>
    </div>
  {:else}
    <p>No split times recorded.</p>
  {/if}
</figure>

<style>
  figure {
    display: grid;
    grid-template-columns: minmax(0, 24%) minmax(0, 1fr) minmax(3.5rem, max-content);
    column-gap: 0.65rem;
    box-sizing: border-box;
    margin: 0;
    padding: 1rem;
    border: 1px solid var(--pt-line, #688572);
    border-radius: 0.8rem;
    background: var(--pt-surface, #082417);
    color: var(--pt-text, #f8fafc);
    font: 500 0.875rem/1.4 var(--pt-font, Manrope, sans-serif);
  }
  figcaption, p { grid-column: 1 / -1; }
  figcaption { font-size: 1rem; font-weight: 700; margin-block-end: 0.65rem; }
  .series, dd, p { margin: 0; }
  .series, .axis { display: grid; grid-template-columns: subgrid; grid-column: 1 / -1; }
  .row, dd { display: grid; grid-template-columns: subgrid; align-items: center; }
  .row { grid-column: 1 / -1; min-block-size: 2.3rem; }
  dd { grid-column: 2 / -1; }
  dt, .time { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  dt { color: var(--pt-muted, #aec2b5); font-weight: 650; }
  .rail {
    position: relative;
    display: flex;
    align-items: center;
    min-height: 2.3rem;
    border-inline: 1px solid var(--pt-line, #688572);
    background-image: repeating-linear-gradient(90deg, transparent 0 calc(25% - 1px),
      color-mix(in srgb, var(--pt-line, #688572) 45%, transparent) calc(25% - 1px) 25%);
  }
  .bar {
    box-sizing: border-box;
    display: block;
    inline-size: var(--width);
    block-size: 0.65rem;
    border-inline-end: 2px solid var(--pt-text, #f8fafc);
    border-start-end-radius: 2px;
    border-end-end-radius: 2px;
    background: var(--pt-measure, #20c8dc);
    transform-origin: left center;
  }
  .bar:dir(rtl) { transform-origin: right center; }
  .time { text-align: end; font-weight: 700; }
  .unit, p, .axis { color: var(--pt-muted, #aec2b5); }
  .unit { font-size: 0.75em; }
  .axis { font-size: 0.6875rem; font-variant-numeric: tabular-nums; }
  .axis div { grid-column: 2; display: flex; justify-content: space-between; padding-block-start: .25rem; }
  @media (prefers-reduced-motion: no-preference) {
    .bar {
      animation: draw calc(var(--pt-motion-short, 160ms) * 2)
        cubic-bezier(.2,.7,.2,1) calc(var(--pt-motion-short, 160ms) * var(--delay-factor)) both;
    }
    @keyframes draw { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  }
  @media (forced-colors: active) {
    .bar { background: Highlight; forced-color-adjust: none; border-color: Highlight; }
  }
</style>
