<script lang="ts">
  interface Props {
    label: string
    value?: number
    max?: number
  }

  let { label, value, max = 100 }: Props = $props()
  let limit = $derived(Number.isFinite(max) && max > 0 ? max : 100)
  let measured = $derived(typeof value === 'number' && Number.isFinite(value)
    ? Math.min(limit, Math.max(0, value))
    : undefined)
</script>

<label>
  <span class="caption">
    <span>{label}</span>
    {#if measured !== undefined}
      <span class="percent" aria-hidden="true">{Math.round(measured / limit * 100)}%</span>
    {/if}
  </span>
  {#if measured === undefined}
    <progress max={limit}></progress>
  {:else}
    <progress max={limit} value={measured}></progress>
  {/if}
</label>

<style>
  :host { display: block; }
  label {
    display: grid;
    gap: .55rem;
    color: var(--pt-text, #f8fafc);
    font: 600 .875rem/1.4 var(--pt-font, Manrope, sans-serif);
  }
  .caption { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
  .percent { color: var(--pt-measure, #20c8dc); font-variant-numeric: tabular-nums; }
  progress {
    display: block;
    inline-size: 100%;
    block-size: .5rem;
    border: 0;
    border-radius: 999px;
    overflow: hidden;
    appearance: none;
    background: var(--pt-line, #688572);
    accent-color: var(--pt-measure, #20c8dc);
  }
  progress::-webkit-progress-bar { background: transparent; }
  progress::-webkit-progress-value { border-radius: inherit; background: var(--pt-measure, #20c8dc); }
  progress::-moz-progress-bar { border-radius: inherit; background: var(--pt-measure, #20c8dc); }
  progress:indeterminate {
    background-image: repeating-linear-gradient(120deg, transparent 0 6px, var(--pt-measure, #20c8dc) 6px 12px);
    background-size: 28px 100%;
  }
  progress:indeterminate::-moz-progress-bar { background: transparent; }
  @media (prefers-reduced-motion: no-preference) {
    progress:indeterminate { animation: stripes 1s linear infinite; }
    @keyframes stripes { to { background-position: 28px 0; } }
  }
  @media (forced-colors: active) {
    progress { appearance: auto; }
  }
</style>
