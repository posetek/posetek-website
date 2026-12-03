<script lang="ts">
  interface Props {
    label: string
    items?: { label: string; recorded: boolean }[]
    open?: boolean
  }
  let { label, items = [], open = $bindable(false) }: Props = $props()
  const count = $derived(items.filter(item => item.recorded).length)
</script>

{#if items.length}
  <details bind:open>
    <summary>
      <span class="caption">{label}</span>
      <span class="count"><b>{count}</b> / {items.length} <small>recorded</small></span>
      <span class="stamp" aria-hidden="true">{open ? '−' : '+'}</span>
    </summary>
    <ul>
      {#each items as item}
        <li><span>{item.label}</span><strong class:absent={!item.recorded}>{item.recorded ? '✓ Recorded' : '– Missing'}</strong></li>
      {/each}
    </ul>
  </details>
{:else}
  <p>{label} · No records expected</p>
{/if}

<style>
  :host { display: block; }
  details, p {
    margin: 0; border-block: 2px solid var(--tn-ink, #103a29); color: var(--tn-ink, #103a29);
    font: 600 .9rem/1.45 var(--pt-font, var(--tn-font, Manrope, system-ui, sans-serif)); background: var(--tn-paper, #fff);
  }
  summary { display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: .1rem .7rem; padding: .8rem; cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary:focus-visible { outline: 3px solid var(--tn-green, #14643e); outline-offset: -3px; }
  .caption { grid-column: 1; font-size: .8rem; }
  .count { grid-column: 1; font: 700 clamp(1.5rem,5vw,2.5rem)/1.1 var(--tn-display, "Montagu Slab", Georgia, serif); font-variant-numeric: tabular-nums; }
  .count b { color: var(--tn-green, #14643e); }
  small { font: 600 .8rem/1.2 var(--pt-font, var(--tn-font, Manrope, system-ui, sans-serif)); }
  .stamp { grid-column: 2; grid-row: 1/3; display: grid; place-items: center; width: 2rem; height: 2rem; border: 1px solid currentColor; border-radius: 50%; font-size: 1.1rem; }
  ul { margin: 0; padding: 0 .8rem .3rem; list-style: none; }
  li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .2rem .6rem; padding: .55rem 0; border-top: 1px solid var(--tn-rule, #b8cbbf); }
  strong { color: var(--tn-green, #14643e); font-size: .78rem; }
  .absent { color: var(--tn-muted, #476255); }
  @media (prefers-reduced-motion: no-preference) {
    details[open] ul { animation: print-in var(--pt-motion-short,160ms) ease-out; }
    @keyframes print-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
  }
</style>
