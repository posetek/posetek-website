<script lang="ts">
  interface Props {
    label: string
    duration: number
    value?: number
    onchange?: (value: number) => void
  }

  let { label, duration, value = $bindable(0), onchange }: Props = $props()
  const id = $props.id()
  const known = $derived(Number.isFinite(duration) && duration >= 0)
  const limit = $derived(known ? duration : 0)
  const position = $derived(Number.isFinite(value) ? Math.max(0, Math.min(limit, value)) : 0)

  function time(seconds: number, spoken = false) {
    const hundredths = Math.round(seconds * 100)
    const minutes = Math.floor(hundredths / 6000)
    const remainder = (hundredths % 6000) / 100
    if (spoken) {
      const prefix = minutes ? `${minutes} minute${minutes === 1 ? '' : 's'}, ` : ''
      return `${prefix}${remainder} second${remainder === 1 ? '' : 's'}`
    }
    return `${minutes}:${remainder.toFixed(2).padStart(5, '0')}`
  }

  function seek(input: HTMLInputElement, requested: number) {
    if (!limit || !Number.isFinite(requested)) return
    const next = Math.max(0, Math.min(limit, requested))
    if (next === position) return
    value = next
    input.dispatchEvent(new CustomEvent('pt-change', {
      detail: { value: next }, bubbles: true, composed: true,
    }))
    onchange?.(next)
  }

  function navigate(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    // step="any" keeps the exact endpoint reachable for fractional media lengths.
    // Key increments remain consistent on short clips and long recordings.
    const increments: Record<string, number> = {
      ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1,
      PageUp: 1, PageDown: -1,
    }
    let next: number
    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = limit
    else if (event.key in increments) next = Math.round((position + increments[event.key]) * 100) / 100
    else return
    event.preventDefault()
    seek(event.currentTarget, next)
  }
</script>

<div class="scrubber">
  <div class="caption">
    <label for={id}>{label}</label>
    <span class="time" aria-hidden={known}>
      {#if known}{time(position)} / {time(limit)}{:else}Duration unavailable{/if}
    </span>
  </div>
  <input
    {id}
    type="range"
    min="0"
    max={limit || 1}
    step="any"
    value={position}
    disabled={!limit}
    aria-valuetext={known ? `${time(position, true)} of ${time(limit, true)}` : 'Duration unavailable'}
    style:--filled={`${limit ? position / limit * 100 : 0}%`}
    oninput={(event) => seek(event.currentTarget, event.currentTarget.valueAsNumber)}
    onkeydown={navigate}
  />
</div>

<style>
  :host { display: block; }
  .scrubber {
    min-inline-size: 0;
    color: var(--pt-text, #f8fafc);
    font-family: var(--pt-font, Manrope, sans-serif);
  }
  .caption {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    flex-wrap: wrap;
    gap: .2rem .75rem;
    font-size: .875rem;
    line-height: 1.4;
  }
  label { font-weight: 700; }
  .time { color: var(--pt-muted, #aec2b5); font-variant-numeric: tabular-nums; }
  input {
    --rail: linear-gradient(to right, var(--pt-measure, #20c8dc) var(--filled), var(--pt-line, #688572) var(--filled));
    display: block;
    appearance: none;
    box-sizing: border-box;
    inline-size: 100%;
    min-height: var(--pt-control-height, 44px);
    margin: 0;
    border-radius: var(--pt-control-radius, .55rem);
    background: transparent;
    cursor: pointer;
    direction: ltr;
  }
  input:focus-visible { outline: 2px solid var(--pt-focus, #7cff18); outline-offset: 1px; }
  input:disabled { cursor: default; opacity: .65; }
  input::-webkit-slider-runnable-track { height: 5px; border-radius: 4px; background: var(--rail); }
  input::-moz-range-track { height: 5px; border-radius: 4px; background: var(--rail); }
  input::-webkit-slider-thumb {
    appearance: none;
    width: 17px;
    height: 17px;
    margin-top: -6px;
    border: 2px solid var(--pt-ink, #041610);
    border-radius: 50%;
    background: var(--pt-measure, #20c8dc);
  }
  input::-moz-range-thumb {
    box-sizing: border-box;
    width: 17px;
    height: 17px;
    border: 2px solid var(--pt-ink, #041610);
    border-radius: 50%;
    background: var(--pt-measure, #20c8dc);
  }
  @media (prefers-reduced-motion: no-preference) {
    input::-webkit-slider-thumb { transition: box-shadow var(--pt-motion-short, 120ms) ease-out; }
    input::-moz-range-thumb { transition: box-shadow var(--pt-motion-short, 120ms) ease-out; }
  }
  input:active:enabled::-webkit-slider-thumb { box-shadow: 0 0 0 3px var(--pt-measure, #20c8dc); }
  input:active:enabled::-moz-range-thumb { box-shadow: 0 0 0 3px var(--pt-measure, #20c8dc); }
  @media (forced-colors: active) {
    input { appearance: auto; }
    input:focus-visible { outline-color: Highlight; }
    input::-webkit-slider-thumb { appearance: auto; }
  }
</style>
