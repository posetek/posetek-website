<script lang="ts">
  import { onMount, untrack } from 'svelte'

  interface Props {
    label: string
    value: string
    unit?: string
    effect?: 'wipe' | 'press'
    replay?: number
  }

  let { label, value, unit, effect: treatment = 'wipe', replay = 0 }: Props = $props()
  const reading = $derived(String(value ?? '').trim())
  const revision = $derived({ reading, replay })
  let last: string | undefined
  let previous: string | undefined
  let impression = $state<{ from: string; style: 'wipe' | 'press' } | null>(null)

  onMount(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const settle = () => { impression = null }
    preference.addEventListener('change', settle)
    return () => preference.removeEventListener('change', settle)
  })

  $effect.pre(() => {
    const next = revision.reading
    if (next !== last) {
      previous = last
      last = next
    }
    impression = previous && next && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? { from: previous, style: untrack(() => treatment) }
      : null
  })
</script>

<dl class="result">
  <dt>{label}</dt>
  <dd>
    <span class="spoken">{reading || 'No measurement'}{reading && unit ? ' ' + unit : ''}</span>
    <span class="visual" aria-hidden="true">
      {#key revision}
        <span class="figure" class:missing={!reading}
          class:wipe={impression?.style === 'wipe'} class:press={impression?.style === 'press'}>
          {#if impression}<span class="prior">{impression.from}</span>{/if}
          <span class="current" onanimationend={() => { impression = null }}>
            {reading || 'No measurement'}
          </span>
        </span>
      {/key}
      {#if reading && unit}<span class="unit">{unit}</span>{/if}
    </span>
  </dd>
</dl>

<style>
  :host { display: block; }
  .result {
    min-inline-size: 0;
    margin: 0;
    color: var(--pt-print-ink, var(--tn-ink, #103a29));
    font-family: var(--pt-font, var(--tn-font, Manrope, system-ui, sans-serif));
  }
  dt {
    color: var(--pt-print-label, var(--tn-muted, #476255));
    font-size: .8rem;
    font-weight: 700;
    line-height: 1.4;
  }
  dd { margin: .32rem 0 0; }
  .spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .visual { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: .1em .5em; max-inline-size: 100%; }
  .figure {
    position: relative;
    display: inline-grid;
    max-inline-size: 100%;
    overflow: hidden;
    font: 800 var(--pt-print-size, clamp(2.75rem, 6vw, 4.75rem))/1.08 var(--pt-print-font, var(--tn-display, "Montagu Slab", Georgia, serif));
    font-variant-numeric: lining-nums tabular-nums;
    letter-spacing: -.045em;
    overflow-wrap: anywhere;
  }
  .current, .prior { grid-area: 1 / 1; }
  .prior { display: none; }
  .missing { font: 600 1rem/1.4 var(--pt-font, var(--tn-font, Manrope, system-ui, sans-serif)); letter-spacing: normal; }
  .unit { color: var(--pt-print-unit, var(--tn-green, #14643e)); font-size: .95rem; font-weight: 700; }

  @media (prefers-reduced-motion: no-preference) {
    .wipe .prior, .press .prior { display: block; }
    .wipe .current, .wipe .prior, .wipe::after, .press .current, .press .prior {
      animation-duration: var(--pt-motion-short, 160ms);
      animation-fill-mode: both;
      animation-timing-function: cubic-bezier(.25, .6, .35, 1);
    }
    .wipe .current { animation-name: uncover; }
    .wipe .prior { animation-name: cover; }
    .wipe::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(90deg, var(--pt-print-mark, var(--tn-green, #14643e)) 0 2px, transparent 2px);
      animation-name: sweep;
    }
    .press .current { transform-origin: center 72%; animation-name: stamp; }
    .press .prior { animation-name: lift; }
  }

  @keyframes uncover { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
  @keyframes cover { from { clip-path: inset(0); } to { clip-path: inset(0 0 0 100%); } }
  @keyframes sweep { from { transform: translateX(0); } to { transform: translateX(100%); } }
  @keyframes lift { from { opacity: 1; } 45%, to { opacity: 0; } }
  @keyframes stamp {
    from { opacity: 0; transform: scale(1.08); }
    48% { opacity: 1; transform: scale(.965); text-shadow: .012em .018em var(--pt-print-mark, var(--tn-green, #14643e)); }
    to { opacity: 1; transform: none; text-shadow: none; }
  }
</style>
