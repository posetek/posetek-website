(() => {
  const boards = 'iframe[data-board]'
  const loaded = new Set()
  const targetOrigin = location.protocol === 'file:' ? '*' : location.origin
  let study = 'metric'
  let replayRequested = false
  let coverageExpanded = false
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  let preferredTempo = 'standard'

  window.addEventListener('message', event => {
    const expectedOrigin = location.protocol === 'file:' ? 'null' : location.origin
    if (event.origin !== expectedOrigin) return
    const message = event.data
    if (message?.type !== 'pt-compare-height' || message.study !== study) return
    if (!Number.isSafeInteger(message.height) || message.height < 1 || message.height > 8192) return
    const frame = [...document.querySelectorAll(boards)].find(frame => frame.contentWindow === event.source)
    frame?.style.setProperty('--study-height', message.height + 'px')
  })

  function send(frame, action) {
    const message = { type: 'pt-compare', study, action, tempo: motionPreference.matches ? 'off' : preferredTempo }
    if (study === 'coverage') message.expanded = coverageExpanded
    frame.contentWindow?.postMessage(message, targetOrigin)
  }

  function replayWhenReady() {
    const frames = [...document.querySelectorAll(boards)]
    if (!replayRequested || frames.length !== 2 || !frames.every(frame => loaded.has(frame))) return
    replayRequested = false
    if (study === 'coverage') coverageExpanded = !coverageExpanded
    for (const frame of frames) send(frame, 'play')
    const choice = document.querySelector('input[name="study"]:checked + span')
    document.getElementById('compare-status').textContent = `Replaying ${choice.textContent} on both boards.`
  }

  // Install before the two frames are parsed. A cached file can finish loading
  // while the other board is still loading its fonts or JavaScript.
  document.addEventListener('load', event => {
    const frame = event.target
    if (!(frame instanceof HTMLIFrameElement) || !frame.matches(boards)) return
    loaded.add(frame)
    send(frame, 'show')
    replayWhenReady()
  }, true)

  document.addEventListener('DOMContentLoaded', () => {
    const controls = document.getElementById('controls')
    const selected = controls.querySelector('input[name="study"]:checked')
    const tempo = document.getElementById('compare-tempo')
    const replay = document.getElementById('replay')
    const region = document.querySelector('.boards')

    function setStudy(next) {
      study = next
      region.dataset.view = study
      replay.hidden = study === 'all'
      replayRequested = false
      coverageExpanded = false
      for (const frame of loaded) send(frame, 'show')
      document.getElementById('compare-status').textContent = ''
    }
    function syncTempo() {
      tempo.value = motionPreference.matches ? 'off' : preferredTempo
      tempo.disabled = motionPreference.matches
      for (const frame of loaded) send(frame, 'tempo')
    }
    // Browsers can restore form choices before DOMContentLoaded.
    preferredTempo = tempo.value
    setStudy(selected.value)
    syncTempo()
    motionPreference.addEventListener('change', syncTempo)
    tempo.addEventListener('change', () => {
      preferredTempo = tempo.value
      syncTempo()
    })
    controls.addEventListener('change', event => {
      if (!event.target.matches('input[name="study"]')) return
      setStudy(event.target.value)
    })
    replay.addEventListener('click', () => {
      if (study === 'all') return
      replayRequested = true
      replayWhenReady()
    })
  })
})()
