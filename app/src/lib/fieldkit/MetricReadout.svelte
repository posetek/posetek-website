<script lang="ts">
  interface Props {
    label: string
    value?: string | number | null
    unit?: string
    note?: string
  }

  let { label, value, unit, note }: Props = $props()
  const hasValue = $derived(
    typeof value === 'number' ? Number.isFinite(value) : Boolean(value?.trim()),
  )
</script>

<dl class="metric">
  <dt>{label}</dt>
  <dd>
    {#if hasValue}
      <span class="reading">{value}</span>{#if unit}{' '}<span class="unit">{unit}</span>{/if}
    {:else}
      <span class="missing">No measurement</span>
    {/if}
    {#if note}<span class="note">{note}</span>{/if}
  </dd>
</dl>

<style>
  :host { display: block; }
  .metric {
    margin: 0;
    min-inline-size: 0;
    font-family: var(--pt-font, Manrope, sans-serif);
    color: var(--pt-text, #f8fafc);
    overflow-wrap: anywhere;
  }
  dt { margin: 0 0 .4rem; color: var(--pt-muted, #aec2b5); font-size: .875rem; line-height: 1.4; font-weight: 600; }
  dd { margin: 0; }
  .reading {
    font-size: clamp(2.125rem, 6vw, 3.25rem);
    line-height: 1.08;
    font-weight: 750;
    letter-spacing: -.045em;
    font-variant-numeric: tabular-nums;
  }
  .unit {
    color: var(--pt-measure, #20c8dc);
    font-size: .9375rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .missing { color: var(--pt-muted, #aec2b5); font-size: 1.125rem; font-weight: 600; }
  .note { display: block; margin-top: .4rem; color: var(--pt-muted, #aec2b5); font-size: .8125rem; line-height: 1.5; }
</style>
