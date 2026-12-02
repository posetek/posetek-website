<script lang="ts">
  interface Props {
    src: string
    alt: string
    label?: string
    value?: number
  }
  let { src, alt, label = 'Color split', value = $bindable(50) }: Props = $props()
  const id = $props.id()
  const split = $derived(Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 50)
  function update(event: Event & { currentTarget: HTMLInputElement }) {
    value = event.currentTarget.valueAsNumber
    event.currentTarget.dispatchEvent(new CustomEvent('pt-change', { detail: { value }, bubbles: true, composed: true }))
  }
</script>
<figure>
  <div class="image" style:--cut={split + '%'}>
    <img {src} {alt} />
    <img class="mono" {src} alt="" aria-hidden="true" />
    <span class="divider" aria-hidden="true"></span>
    <div class="captions" aria-hidden="true"><span>Monochrome</span><span>Color</span></div>
    <input {id} type="range" min="0" max="100" step="1" value={split}
      aria-valuetext={split + '% monochrome'} oninput={update} />
  </div>
  <figcaption><label for={id}>{label}</label><span>{split}% monochrome</span></figcaption>
</figure>
<style>
  :host { display: block; }
  figure { margin: 0; color: var(--press-ink,#21204d); font: 650 .82rem/1.45 var(--pt-font,system-ui,sans-serif); }
  .image { position: relative; overflow: hidden; isolation: isolate; width: 100%; height: clamp(170px,30vw,264px); background: #21204d; }
  img { width: 100%; height: 100%; display: block; object-fit: cover; object-position: 50% 16%; }
  .mono { position: absolute; inset: 0; filter: grayscale(1) contrast(1.12); clip-path: inset(0 calc(100% - var(--cut)) 0 0); }
  .divider { position: absolute; top: 0; bottom: 0; left: clamp(0px,var(--cut),calc(100% - 2px)); width: 2px; background: #fffdf6; box-shadow: 0 0 0 1px #20204277; }
  .divider::after { content: '↔'; position: absolute; top: 50%; left: 50%; transform: translate(-50%,-50%); display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: #fffdf6; color: #21204d; font: 700 17px/1 system-ui,sans-serif; }
  .captions { position: absolute; inset: .6rem .6rem auto; display: flex; justify-content: space-between; gap: .5rem; }
  .captions span { padding: .2rem .45rem; background: #161530dc; color: white; font-size: .7rem; }
  input { position: absolute; inset: 0; appearance: none; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: ew-resize; direction: ltr; }
  input::-webkit-slider-thumb { appearance: none; width: 1px; height: 44px; }
  input::-moz-range-thumb { width: 1px; height: 44px; border: none; }
  .image:has(input:focus-visible) { outline: 3px solid var(--press-teal,#006658); outline-offset: 3px; }
  figcaption { margin-top: .55rem; display: flex; flex-wrap: wrap; justify-content: space-between; gap: .2rem .5rem; }
  figcaption span { font-variant-numeric: tabular-nums; }
</style>
