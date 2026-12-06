<script lang="ts">
  interface Props {
    summary: string
    description: string
    open?: boolean
  }

  let { summary, description, open = $bindable(false) }: Props = $props()
</script>

<details bind:open>
  <summary>{summary}</summary>
  <p>{description}</p>
</details>

<style>
  details {
    border-block: 1px solid var(--pt-line, #688572);
    color: var(--pt-text, #f8fafc);
    font-family: var(--pt-font, Manrope, sans-serif);
    overflow-wrap: anywhere;
  }

  summary {
    display: flex;
    box-sizing: border-box;
    min-block-size: 48px;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.75rem 0.375rem;
    list-style: none;
    font-size: 0.9375rem;
    line-height: 1.4;
    font-weight: 650;
    cursor: pointer;
  }

  summary::-webkit-details-marker { display: none; }

  summary::after {
    content: '';
    box-sizing: border-box;
    flex: 0 0 0.5625rem;
    block-size: 0.5625rem;
    margin-inline-end: 0.1875rem;
    border-inline-end: 2px solid currentColor;
    border-block-end: 2px solid currentColor;
    color: var(--pt-accent, #7cff18);
    transform: translateY(-0.125rem) rotate(45deg);
  }

  details[open] summary::after {
    transform: translateY(0.125rem) rotate(225deg);
  }

  summary:hover { color: var(--pt-accent, #7cff18); }
  summary:focus-visible {
    outline: 2px solid var(--pt-focus, #7cff18);
    outline-offset: -2px;
    border-radius: 0.25rem;
  }

  p {
    margin: 0;
    padding: 0 1.75rem 1rem 0.375rem;
    color: var(--pt-muted, #aec2b5);
    font-size: 0.875rem;
    line-height: 1.55;
    white-space: pre-line;
  }
</style>
