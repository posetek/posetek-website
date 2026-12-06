<script lang="ts">
  interface Props {
    label: string
    items?: { label: string; recorded: boolean }[]
  }

  let { label, items = [] }: Props = $props()
  const captured = $derived(items.filter(item => item.recorded).length)
</script>

{#if items.length}
  <details class="coverage">
    <summary>
      <span class="heading">{label}</span>
      <span class="count">{captured} of {items.length} recorded</span>
      <span class="chevron" aria-hidden="true"></span>
    </summary>
    <ul>
      {#each items as item}
        <li>
          <span>{item.label}</span>
          <span class="availability" class:recorded={item.recorded}>
            <span aria-hidden="true">{item.recorded ? '✓' : '–'}</span>
            {item.recorded ? 'Recorded' : 'Missing'}
          </span>
        </li>
      {/each}
    </ul>
  </details>
{:else}
  <p class="coverage empty">
    <span class="heading">{label}</span>
    <span class="count">No records expected</span>
  </p>
{/if}

<style>
  .coverage {
    box-sizing: border-box;
    min-inline-size: 0;
    margin: 0;
    border: 1px solid var(--pt-line, #688572);
    border-radius: 0.75rem;
    background: var(--pt-surface, #082417);
    color: var(--pt-text, #f8fafc);
    font: 500 0.875rem/1.45 var(--pt-font, Manrope, sans-serif);
    overflow-wrap: anywhere;
  }

  summary, .empty {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.375rem 0.75rem;
    min-block-size: 48px;
    box-sizing: border-box;
    padding: 0.75rem 0.875rem;
  }

  summary { list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary:focus-visible {
    outline: 2px solid var(--pt-focus, #7cff18);
    outline-offset: -2px;
    border-radius: 0.75rem;
  }

  .heading { flex: 1 1 6rem; font-weight: 700; }
  .count, .availability { color: var(--pt-muted, #aec2b5); font-size: 0.8125rem; }
  .count { font-variant-numeric: tabular-nums; }
  .chevron {
    box-sizing: border-box;
    inline-size: 0.55rem;
    block-size: 0.55rem;
    margin-inline: 0.2rem;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    color: var(--pt-accent, #7cff18);
    transform: rotate(-45deg);
  }
  details[open] .chevron { transform: rotate(45deg); }

  @media (prefers-reduced-motion: no-preference) {
    .chevron { transition: transform var(--pt-motion-short, 160ms) ease-out; }
  }

  ul {
    margin: 0 0.875rem 0.25rem;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.125rem 1rem;
    padding: 0.55rem 0;
    border-top: 1px solid var(--pt-line, #688572);
  }
  .availability { display: inline-flex; align-items: center; gap: 0.375rem; }
  .recorded { color: var(--pt-accent, #7cff18); }
</style>
