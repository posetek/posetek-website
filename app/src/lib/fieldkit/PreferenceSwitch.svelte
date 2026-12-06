<script lang="ts">
  interface Props {
    label: string
    checked?: boolean
    disabled?: boolean
    onchange?: (checked: boolean) => void
  }

  let { label, checked = $bindable(false), disabled = false, onchange }: Props = $props()

  function change(event: Event & { currentTarget: HTMLInputElement }) {
    checked = event.currentTarget.checked
    event.currentTarget.dispatchEvent(new CustomEvent('pt-change', {
      detail: { checked }, bubbles: true, composed: true,
    }))
    onchange?.(checked)
  }
</script>

<label>
  <input type="checkbox" role="switch" {checked} {disabled} onchange={change} />
  <span class="track" aria-hidden="true"><span class="thumb"></span></span>
  <span class="caption">{label}</span>
  <span class="state" aria-hidden="true">{checked ? 'On' : 'Off'}</span>
</label>

<style>
  label {
    position: relative;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: .65rem;
    max-inline-size: 100%;
    min-block-size: var(--pt-control-height, 44px);
    color: var(--pt-text, #f8fafc);
    font: 650 .875rem/1.4 var(--pt-font, Manrope, sans-serif);
    cursor: pointer;
  }
  input {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
  .track {
    box-sizing: border-box;
    flex: none;
    display: grid;
    align-items: center;
    width: 44px;
    height: 26px;
    padding: 3px;
    border: 1px solid var(--pt-line, #688572);
    border-radius: 20px;
    background: var(--pt-surface, #082417);
  }
  .thumb {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--pt-muted, #aec2b5);
  }
  .caption { overflow-wrap: anywhere; }
  .state { color: var(--pt-muted, #aec2b5); font-size: .77rem; font-variant-numeric: tabular-nums; }
  input:checked + .track { background: var(--pt-accent, #7cff18); border-color: var(--pt-accent, #7cff18); }
  input:checked + .track .thumb { transform: translateX(18px); background: var(--pt-ink, #041610); }
  input:dir(rtl):checked + .track .thumb { transform: translateX(-18px); }
  input:focus-visible + .track { outline: 2px solid var(--pt-focus, #7cff18); outline-offset: 3px; }
  label:has(input:disabled) { opacity: .65; cursor: default; }
  @media (prefers-reduced-motion: no-preference) {
    .thumb { transition: transform var(--pt-motion-short, 160ms) ease-out; }
  }
  @media (forced-colors: active) {
    .track { forced-color-adjust: none; background: Canvas; border-color: ButtonText; }
    .thumb { background: ButtonText; }
    input:checked + .track { background: Highlight; border-color: Highlight; }
    input:checked + .track .thumb { background: HighlightText; }
    input:focus-visible + .track { outline-color: Highlight; }
  }
</style>
