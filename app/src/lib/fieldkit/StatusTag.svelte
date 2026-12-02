<script lang="ts">
  interface Props {
    label: string
    tone?: 'neutral' | 'success' | 'error'
  }

  let { label, tone = 'neutral' }: Props = $props()
</script>

<span class="tag" class:success={tone === 'success'} class:error={tone === 'error'}>
  <span class="symbol" aria-hidden="true">
    {#if tone === 'success'}✓{:else if tone === 'error'}!{:else}•{/if}
  </span>
  {label}
</span>

<style>
  .tag {
    display: inline-flex;
    align-items: center;
    gap: .4em;
    max-inline-size: 100%;
    box-sizing: border-box;
    padding: .22em .65em;
    border: 1px solid var(--pt-line, #688572);
    border-radius: 999px;
    color: var(--pt-muted, #aec2b5);
    background: var(--pt-surface, #082417);
    font: 650 .75rem/1.45 var(--pt-font, Manrope, sans-serif);
    overflow-wrap: anywhere;
  }
  .success { color: var(--pt-accent, #7cff18); }
  .error { color: var(--pt-danger, #ffac9f); }
  .symbol { flex: none; font: 800 1em/1 system-ui, sans-serif; text-align: center; }
</style>
