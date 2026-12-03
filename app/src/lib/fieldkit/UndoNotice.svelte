<script lang="ts">
  interface Props {
    message: string
    open?: boolean
    action?: string
    onundo?: () => void
    onclose?: () => void
  }

  let { message, open = $bindable(false), action = 'Undo', onundo, onclose }: Props = $props()
  let container = $state<HTMLDivElement>()
  let opener: HTMLElement | null = null

  $effect(() => {
    if (!open || !container) return
    let focused = document.activeElement
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement
    opener = focused instanceof HTMLElement && focused !== document.body && !container.contains(focused)
      ? focused : null
  })

  function finish(undo: boolean) {
    if (!open || !container) return
    open = false
    if (container.matches(':focus-within') && opener?.isConnected) {
      opener.focus({ preventScroll: true })
    }
    container.dispatchEvent(new CustomEvent(undo ? 'pt-undo' : 'pt-close', {
      bubbles: true, composed: true,
    }))
    if (undo) onundo?.()
    else onclose?.()
  }
</script>

<div bind:this={container} class="notice" class:open>
  <p role="status" aria-live="polite" aria-atomic="true">{open ? message : ''}</p>
  {#if open}
    <div class="actions">
      <button type="button" class="undo" onclick={() => finish(true)}>{action}</button>
      <button type="button" onclick={() => finish(false)}>Dismiss</button>
    </div>
  {/if}
</div>

<style>
  :host { display: block; }
  .notice { font-family: var(--pt-font, Manrope, sans-serif); }
  .notice.open {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: .25rem .75rem;
    padding: .5rem .75rem;
    border: 1px solid var(--pt-line, #688572);
    border-inline-start: 3px solid var(--pt-accent, #7cff18);
    border-radius: .55rem;
    color: var(--pt-text, #f8fafc);
    background: var(--pt-raised, #103a29);
  }
  p {
    flex: 1 1 11rem;
    min-inline-size: 0;
    margin: 0;
    overflow-wrap: anywhere;
    font-size: .875rem;
    font-weight: 600;
    line-height: 1.45;
  }
  .actions { display: flex; flex-wrap: wrap; gap: .125rem; }
  button {
    min-block-size: 44px;
    min-inline-size: 44px;
    padding: .4rem .65rem;
    border: 0;
    border-radius: .375rem;
    background: transparent;
    color: var(--pt-muted, #aec2b5);
    font: 650 .8125rem/1.35 var(--pt-font, Manrope, sans-serif);
    cursor: pointer;
  }
  .undo { color: var(--pt-accent, #7cff18); }
  button:hover { background: var(--pt-surface, #082417); }
  button:focus-visible { outline: 2px solid var(--pt-focus, #7cff18); outline-offset: -2px; }
  @media (prefers-reduced-motion: no-preference) {
    .notice.open { animation: appear var(--pt-motion-short, 160ms) ease-out; }
    @keyframes appear { from { opacity: 0; } to { opacity: 1; } }
  }
</style>
