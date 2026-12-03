<script lang="ts">
  interface Option {
    value: string
    label: string
    disabled?: boolean
  }

  interface Props {
    label: string
    options: Option[]
    value?: string
    onchange?: (value: string) => void
  }

  let { label, options = [], value = $bindable(''), onchange }: Props = $props()
  const groupName = $props.id()

  function select(event: Event & { currentTarget: HTMLInputElement }) {
    const next = event.currentTarget.value
    value = next
    event.currentTarget.dispatchEvent(new CustomEvent('pt-change', {
      detail: { value: next }, bubbles: true, composed: true
    }))
    onchange?.(next)
  }
</script>

<fieldset>
  <legend>{label}</legend>
  <div class="options">
    {#each options as option (option.value)}
      <label>
        <input
          type="radio"
          name={groupName}
          value={option.value}
          checked={value === option.value}
          disabled={option.disabled}
          onchange={select}
        />
        <span>{option.label}</span>
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset {
    min-inline-size: 0;
    margin: 0;
    border: 0;
    padding: 0;
    color: var(--pt-text, #f8fafc);
    font-family: var(--pt-font, Manrope, sans-serif);
  }

  legend, input {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    margin: -1px;
    overflow: hidden;
    padding: 0;
    border: 0;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .options {
    display: inline-flex;
    flex-wrap: wrap;
    box-sizing: border-box;
    max-inline-size: 100%;
    gap: 0.125rem;
    padding: 0.1875rem;
    border: 1px solid var(--pt-line, #688572);
    border-radius: 0.75rem;
    background: var(--pt-surface, #082417);
  }

  label {
    position: relative;
    display: flex;
    flex: 1 1 auto;
    min-inline-size: 0;
  }

  span {
    display: grid;
    flex: 1;
    place-items: center;
    box-sizing: border-box;
    min-block-size: var(--pt-control-height, 44px);
    padding: 0.375rem 0.875rem;
    border-radius: var(--pt-control-radius, .55rem);
    color: var(--pt-muted, #aec2b5);
    font-size: 0.8125rem;
    font-weight: 650;
    line-height: 1.3;
    overflow-wrap: anywhere;
    text-align: center;
    cursor: pointer;
  }

  label:hover input:enabled + span {
    background: var(--pt-raised, #103a29);
    color: var(--pt-text, #f8fafc);
  }

  input:checked + span, label:hover input:checked:enabled + span {
    background: var(--pt-accent, #7cff18);
    color: var(--pt-ink, #041610);
    font-weight: 750;
  }

  input:focus-visible + span {
    outline: 2px solid var(--pt-focus, #7cff18);
    outline-offset: -4px;
  }

  input:checked:focus-visible + span {
    outline-color: var(--pt-ink, #041610);
  }

  input:disabled + span {
    opacity: 0.55;
    cursor: default;
  }

  @media (forced-colors: active) {
    input:checked + span {
      box-shadow: inset 0 0 0 2px CanvasText;
      text-decoration: underline;
    }
    input:focus-visible + span {
      outline: 2px dashed Highlight;
    }
  }
</style>
