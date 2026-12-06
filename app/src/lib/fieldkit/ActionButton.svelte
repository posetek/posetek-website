<script lang="ts">
  interface Props {
    label: string
    variant?: 'primary' | 'secondary'
    disabled?: boolean
    busy?: boolean
    onclick?: (event: MouseEvent) => void
  }

  let { label, variant = 'primary', disabled = false, busy = false, onclick }: Props = $props()
</script>

<button type="button" class:secondary={variant === 'secondary'} disabled={disabled || busy}
  aria-busy={busy || undefined} {onclick}>
  {#if busy}<span class="spinner" aria-hidden="true"></span>{/if}
  {label}
</button>

<style>
  button {
    box-sizing: border-box;
    min-block-size: var(--pt-control-height, 44px);
    min-inline-size: var(--pt-control-height, 44px);
    max-inline-size: 100%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: .55rem;
    padding: .65rem 1.15rem;
    border: 1px solid transparent;
    border-radius: var(--pt-control-radius, .55rem);
    background: var(--pt-accent, #7cff18);
    color: var(--pt-ink, #041610);
    font: 700 .9rem/1.3 var(--pt-font, Manrope, sans-serif);
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  button.secondary {
    border-color: var(--pt-line, #688572);
    background: var(--pt-raised, #103a29);
    color: var(--pt-text, #f8fafc);
  }

  @media (hover: hover) {
    button:enabled:hover { filter: brightness(1.12); }
  }

  button:enabled:active { filter: brightness(.87); }
  button:focus-visible { outline: 3px solid var(--pt-focus, #7cff18); outline-offset: 3px; }
  button:disabled {
    background: var(--pt-surface, #082417);
    color: var(--pt-muted, #aec2b5);
    border-color: var(--pt-line, #688572);
    cursor: default;
  }
  button[aria-busy="true"] { cursor: progress; }

  .spinner {
    flex: none;
    pointer-events: none;
    inline-size: .8em;
    block-size: .8em;
    border: 2px solid currentColor;
    border-inline-end-color: transparent;
    border-radius: 50%;
  }

  @media (prefers-reduced-motion: no-preference) {
    .spinner { animation: spin 800ms linear infinite; }
    @keyframes spin { to { transform: rotate(1turn); } }
  }
</style>
