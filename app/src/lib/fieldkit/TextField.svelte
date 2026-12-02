<script lang="ts">
  interface Props {
    label: string
    hint?: string
    error?: string
    value?: string
    placeholder?: string
    onvaluechange?: (value: string) => void
  }

  let { label, hint, error, value = $bindable(''), placeholder, onvaluechange }: Props = $props()
  const id = $props.id()
  let input = $state<HTMLInputElement>()
  const description = $derived(
    [hint && id + '-hint', error && id + '-error'].filter(Boolean).join(' ') || undefined,
  )

  export function focus(options?: FocusOptions) {
    input?.focus(options)
  }

  function updateValue(event: Event & { currentTarget: HTMLInputElement }) {
    const nextValue = event.currentTarget.value
    value = nextValue
    onvaluechange?.(nextValue)
    event.currentTarget.dispatchEvent(new CustomEvent('pt-change', {
      detail: { value: nextValue }, bubbles: true, composed: true,
    }))
  }
</script>

<div class="field">
  <label for={id}>{label}</label>
  {#if hint}<p id={id + '-hint'}>{hint}</p>{/if}
  <input
    bind:this={input}
    {id}
    type="text"
    {value}
    {placeholder}
    aria-invalid={error ? 'true' : undefined}
    aria-describedby={description}
    oninput={updateValue}
  />
  {#if error}<p class="error" id={id + '-error'}>{error}</p>{/if}
</div>

<style>
  :host { display: block; }
  .field {
    display: grid;
    gap: .4rem;
    min-inline-size: 0;
    color: var(--pt-text, #f8fafc);
    font-family: var(--pt-font, Manrope, sans-serif);
  }
  label { font-size: .9375rem; line-height: 1.4; font-weight: 700; }
  p { margin: 0; color: var(--pt-muted, #aec2b5); font-size: .8125rem; line-height: 1.5; }
  input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    min-height: var(--pt-control-height, 44px);
    padding: .65rem .85rem;
    border: 1px solid color-mix(in srgb, var(--pt-line, #688572) 65%, var(--pt-muted, #aec2b5));
    border-radius: var(--pt-control-radius, .55rem);
    background: var(--pt-surface, #082417);
    color: var(--pt-text, #f8fafc);
    font: inherit;
    font-size: 1rem;
    line-height: 1.4;
  }
  input::placeholder { color: var(--pt-muted, #aec2b5); opacity: 1; }
  input[aria-invalid="true"] { border-color: var(--pt-danger, #ffac9f); }
  input:focus-visible { outline: 2px solid var(--pt-focus, #7cff18); outline-offset: 2px; }
  .error { color: var(--pt-danger, #ffac9f); font-weight: 600; }
</style>
