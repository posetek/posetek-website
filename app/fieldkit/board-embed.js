(() => {
  if (new URLSearchParams(location.search).get('embed') !== '1') return

  const cards = Array.from(document.querySelectorAll('article[data-compare-study]'))
  const studies = new Map(cards.map(card => [card.dataset.compareStudy, card]))
  if (!studies.has('metric')) return

  let current
  let lastHeight = 0
  const parentOrigin = location.protocol === 'file:' ? '*' : location.origin
  const observer = window.parent !== window && 'ResizeObserver' in window
    ? new ResizeObserver(reportSize) : null
  const speed = document.querySelector('#board-tempo, #studio-tempo')
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  let requestedTempo

  function applyTempo() {
    if (!requestedTempo || !speed) return
    const effective = preference.matches ? 'off' : requestedTempo
    if (speed.value === effective && speed.disabled === preference.matches) return
    // Offscreen frames may defer media-query change events. The board's own
    // change handler reads the current preference and updates its disabled state.
    speed.value = requestedTempo
    speed.dispatchEvent(new Event('change', { bubbles: true }))
  }
  preference.addEventListener('change', applyTempo)

  function reportSize() {
    const card = studies.get(current)
    if (!card || !observer) return
    // The document element can be as tall as the iframe even after a section
    // closes. Measure the content's bottom edge so the frame can also shrink.
    const bottom = Math.max(card.getBoundingClientRect().bottom, document.body.getBoundingClientRect().bottom)
    const height = Math.min(8192, Math.ceil(bottom + window.scrollY))
    if (height === lastHeight || height <= 0) return
    lastHeight = height
    window.parent.postMessage({ type: 'pt-compare-height', study: current, height }, parentOrigin)
  }

  function show(study) {
    if (study === current) return
    observer?.disconnect()
    current = study
    lastHeight = 0
    const full = study === 'all'
    document.documentElement.classList.toggle('board-embed', !full)
    document.documentElement.classList.toggle('board-full', full)
    for (const card of cards) card.hidden = !full && card !== studies.get(study)
    const section = document.querySelector('#motion, #studies')
    const top = full && section ? section.getBoundingClientRect().top + window.scrollY : 0
    window.scrollTo(0, top)
    if (!full) observer?.observe(studies.get(study), { box: 'border-box' })
  }
  show('metric')
  // Links to another local page open that page independently of the live comparison.
  for (const link of document.querySelectorAll('a[href]')) {
    const destination = new URL(link.href)
    if (destination.origin === location.origin &&
        (destination.pathname !== location.pathname || destination.search !== location.search)) {
      link.target = '_blank'
      link.rel = 'noopener'
    }
  }
  window.addEventListener('resize', reportSize)
  document.addEventListener('toggle', reportSize, true)
  document.fonts?.addEventListener('loadingdone', reportSize)

  window.addEventListener('message', event => {
    if (window.parent === window || event.source !== window.parent) return
    const localFile = location.protocol === 'file:' && event.origin === 'null'
    if (!localFile && event.origin !== location.origin) return

    const message = event.data
    if (message?.type !== 'pt-compare' || !(message.study === 'all' || studies.has(message.study))) return
    if (!['show', 'play', 'tempo'].includes(message.action)) return
    if (['standard', 'slow', 'off'].includes(message.tempo)) {
      requestedTempo = message.tempo
      applyTempo()
    }
    if (message.action === 'tempo') return
    show(message.study)
    if (message.study === 'all') return
    const card = studies.get(message.study)

    if (message.study === 'coverage') {
      const details = card.querySelector('[data-compare-disclosure]')?.shadowRoot?.querySelector('details')
      if (details && typeof message.expanded === 'boolean') details.open = message.expanded
    } else if (message.action === 'play') {
      card.querySelector('[data-compare-play]')?.click()
    }
    reportSize()
  })
})()
