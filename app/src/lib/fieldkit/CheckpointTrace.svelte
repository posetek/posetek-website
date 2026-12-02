<script lang="ts">
  interface Props {
    label: string
    items?: { label: string; value: number }[]
    effect?: 'trace' | 'stamp'
    replay?: number
  }

  let { label, items = [], effect = 'trace', replay = 0 }: Props = $props()
  const id = $props.id()
  const seconds = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 3 })

  const stations = $derived.by(() => {
    let previous = 0
    return items.map(item => {
      const start = previous
      const valid = Number.isFinite(item.value) && item.value >= previous
      if (valid) previous = item.value
      return { label: item.label, time: valid ? item.value : null, start }
    })
  })
  const finish = $derived(stations.reduce((last, station) => station.time ?? last, 0))
</script>

<figure aria-labelledby={id}>
  <figcaption id={id}>{label}</figcaption>
  {#if stations.length}
    <div class="viewport">
      <ol style:--count={stations.length} class:trace={effect === 'trace'}
        class:stamp={effect === 'stamp'} class:playing={replay > 0 && finish > 0}>
        {#each stations as station}
          {@const arrival = station.time ?? station.start}
          <li class:missing={station.time === null}
            style:--start={finish > 0 ? station.start / finish : 0}
            style:--segment={finish > 0 ? (arrival - station.start) / finish : 0}
            style:--arrival={finish > 0 ? arrival / finish : 0}>
            <span class="station">{station.label}</span>
            <div class="lane" aria-hidden="true">
              {#key replay}
                <span class="line"></span>
                <span class="pin"></span>
              {/key}
            </div>
            {#if station.time !== null}
              <span class="time">{seconds.format(station.time)} <small>s</small></span>
            {:else}
              <span class="unavailable">No time</span>
            {/if}
          </li>
        {/each}
      </ol>
    </div>
  {:else}
    <p>No checkpoints recorded.</p>
  {/if}
</figure>

<style>
  figure {
    --paper: var(--tn-paper, #fff);
    --ink: var(--tn-ink, #103a29);
    --muted: var(--tn-muted, #476255);
    --rule: var(--tn-rule, #b8cbbf);
    --track: var(--tn-green, #14643e);
    --pin: var(--tn-forest, #082417);
    --journey: calc(var(--pt-motion-short, 160ms) * 4.5);
    box-sizing: border-box;
    min-inline-size: 0;
    margin: 0;
    padding: clamp(0.7rem, 3%, 1.2rem);
    border: 1px solid var(--rule);
    border-radius: 0.25rem;
    background: var(--paper);
    color: var(--ink);
    color-scheme: light;
    font: 500 0.875rem/1.35 var(--pt-font, var(--tn-font, Manrope, system-ui, sans-serif));
  }
  figcaption { font-weight: 750; overflow-wrap: anywhere; }
  .viewport { overflow-x: auto; }
  ol {
    display: grid;
    grid-template-columns: repeat(var(--count), minmax(2.875rem, 1fr));
    grid-template-rows: auto auto auto;
    grid-auto-flow: column;
    margin: 0;
    list-style: none;
    padding: 1.35rem 0.15rem 0.35rem;
  }
  li { display: grid; grid-row: 1 / -1; grid-template-rows: subgrid; min-width: 0; text-align: end; }
  .station { color: var(--muted); font-size: .75rem; font-weight: 650; overflow-wrap: anywhere; }
  .lane {
    position: relative;
    height: 1.4rem;
    margin-block: .2rem;
    background: repeating-linear-gradient(to right, var(--rule) 0 1px, transparent 1px 25%)
      left calc(50% + 0.13rem) / 100% 0.35rem no-repeat;
  }
  .lane::before, .line {
    position: absolute;
    inset-inline: 0;
    top: calc(50% - 1px);
    block-size: 2px;
  }
  .lane::before { content: ''; background: var(--rule); }
  .line { background: var(--track); transform-origin: left; }
  .line:dir(rtl) { transform-origin: right; }
  .pin {
    position: absolute;
    inset-inline-end: 0;
    top: calc(50% - .3125rem);
    box-sizing: border-box;
    inline-size: .625rem;
    block-size: .625rem;
    border: 2px solid var(--pin);
    border-radius: 50%;
    background: var(--paper);
  }
  li:last-child:not(.missing) .pin { background: var(--tn-lime, #7cff18); }
  .time {
    display: block;
    font-size: clamp(.8125rem, 2.6vw, 1.025rem);
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  small { color: var(--muted); font-size: .77em; font-weight: 600; }
  .unavailable, p { color: var(--muted); }
  .unavailable { font-size: .75rem; }
  p { margin: 1rem 0 .25rem; }
  .missing .line, .missing .lane::before { display: none; }
  .missing .lane { background: linear-gradient(to right, var(--rule) 50%, transparent 50%) left center / 5px 1px repeat-x; }
  .missing .pin { border-radius: 0; background: var(--paper); border: 1px dashed var(--muted); }
  @media (prefers-reduced-motion: no-preference) {
    .playing.trace li:not(.missing) .line {
      animation: advance calc(var(--journey) * var(--segment)) linear
        calc(var(--journey) * var(--start)) both;
    }
    .playing.stamp li:not(.missing) .pin {
      animation: stamp var(--pt-motion-short, 160ms) ease-out
        calc(var(--journey) * var(--arrival)) both;
    }
    @keyframes advance { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    @keyframes stamp { from { transform: scale(.55); opacity: .3; } to { transform: scale(1); opacity: 1; } }
  }
  @media (forced-colors: active) {
    .line, .lane::before { background: CanvasText; }
    .pin { forced-color-adjust: none; background: Canvas; border-color: CanvasText; }
    li:last-child:not(.missing) .pin { background: CanvasText; }
  }
</style>
