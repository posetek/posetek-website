<script lang="ts">
  import { onMount, untrack } from 'svelte'

  interface Props {
    label: string
    value: string
    unit?: string
    effect?: 'roll' | 'fade'
    replay?: number
  }

  interface Change {
    from: string
    roll: boolean
    decreasing: boolean
  }

  let { label, value, unit, effect: animationMode = 'roll', replay = 0 }: Props = $props()
  const reading = $derived(String(value ?? '').trim())
  const transitionKey = $derived({ value: reading, replay })
  let last: string | undefined
  let previous: string | undefined
  let change = $state<Change | null>(null)

  onMount(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const settle = () => { change = null }
    preference.addEventListener('change', settle)
    return () => preference.removeEventListener('change', settle)
  })

  $effect.pre(() => {
    const next = reading
    // A replay uses the same two readings so callers can compare treatments.
    const pair = transitionKey
    if (pair.value !== last) {
      previous = last
      last = pair.value
    }
    const from = previous
    if (!from || !next || from === next || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      change = null
      return
    }
    // Keep punctuation and unchanged places stationary. A new format gets a crossfade.
    const matchingPlaces = /^-?\d+(\.\d+)?$/.test(next)
      && from.replace(/\d/g, '#') === next.replace(/\d/g, '#')
    change = {
      from,
      roll: untrack(() => animationMode) === 'roll' && matchingPlaces,
      decreasing: Number(next) < Number(from),
    }
  })
</script>

<dl class="metric">
  <dt>{label}</dt>
  <dd>
    <span class="spoken">{reading || 'No measurement'}{reading && unit ? ' ' + unit : ''}</span>
    <span class="visual" aria-hidden="true">
      {#key transitionKey}
        <span class="figure" class:missing={!reading} class:decreasing={change?.decreasing}
          onanimationend={() => { change = null }}>
          {#if change?.roll}
            {#each [...reading] as glyph, index (index)}
              <span class="place">
                {#if change.from[index] !== glyph}
                  <span class="outgoing roll-out">{change.from[index]}</span><span class="roll-in">{glyph}</span>
                {:else}{glyph}{/if}
              </span>
            {/each}
          {:else if change}
            <span class="outgoing fade-out">{change.from}</span><span class="fade-in">{reading}</span>
          {:else}
            {reading || 'No measurement'}
          {/if}
        </span>
      {/key}
      {#if reading && unit}<span class="unit">{unit}</span>{/if}
    </span>
  </dd>
</dl>

<style>
  :host { display: block; }
  .metric {
    margin: 0;
    min-inline-size: 0;
    font-family: var(--pt-font, Manrope, sans-serif);
    color: var(--pt-text, #f8fafc);
  }
  dt { color: var(--pt-muted, #aec2b5); font-size: .875rem; font-weight: 600; line-height: 1.45; }
  dd { margin: .35rem 0 0; }
  .spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .visual { display: inline-flex; max-inline-size: 100%; flex-wrap: wrap; align-items: baseline; gap: .12em .4em; }
  .figure {
    --enter: 74%;
    --leave: -74%;
    position: relative;
    display: inline-flex;
    overflow: hidden;
    font-size: var(--pt-metric-size, clamp(2.125rem, 6vw, 3.4rem));
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    line-height: 1.12;
    letter-spacing: -.025em;
  }
  .decreasing { --enter: -74%; --leave: 74%; }
  .place { position: relative; display: inline-flex; overflow: hidden; }
  .unit { color: var(--pt-measure, #20c8dc); font-size: .9375rem; font-weight: 700; }
  .missing { color: var(--pt-muted, #aec2b5); font-size: 1.125rem; font-weight: 600; }
  .outgoing { display: none; position: absolute; inset-inline-end: 0; inset-block-start: 0; }

  @media (prefers-reduced-motion: no-preference) {
    .outgoing { display: block; }
    .fade-in, .fade-out, .roll-in, .roll-out {
      animation-duration: var(--pt-motion-short, 160ms);
      animation-fill-mode: both;
      animation-timing-function: cubic-bezier(.22, .7, .22, 1);
    }
    .fade-in { animation-name: appear; }
    .fade-out { animation-name: disappear; }
    .roll-in { animation-name: enter-place; }
    .roll-out { animation-name: leave-place; }
  }
  @keyframes appear { from { opacity: 0; } to { opacity: 1; } }
  @keyframes disappear { from { opacity: 1; } to { opacity: 0; } }
  @keyframes enter-place { from { opacity: 0; transform: translateY(var(--enter)); } to { opacity: 1; transform: translateY(0); } }
  @keyframes leave-place { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(var(--leave)); } }
</style>
