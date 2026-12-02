(() => {
  const board = document.getElementById('motion');
  const get = (id) => document.getElementById(id);
  const speed = get('board-tempo');
  const deviceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let chosenSpeed = speed.value;

  function applySpeed() {
    const current = deviceMotion.matches ? 'off' : chosenSpeed;
    speed.value = current;
    speed.disabled = deviceMotion.matches;
    board.dataset.tempo = current;
  }
  speed.addEventListener('change', () => {
    chosenSpeed = speed.value;
    applySpeed();
  });
  deviceMotion.addEventListener('change', applySpeed);
  applySpeed();

  const metric = get('motion-metric');
  let metricReplay = 0;
  function compareMetric() {
    if (metric.value === '3.42') {
      metric.value = '3.38';
      get('metric-rep').textContent = 'Sample rep 2 · previous 3.42 s';
    } else {
      metric.replay = ++metricReplay;
    }
  }
  get('metric-effect').addEventListener('pt-change', (event) => {
    metric.effect = event.detail.value;
    compareMetric();
  });
  get('replay-metric').addEventListener('click', compareMetric);

  const chart = get('motion-chart');
  let chartReplay = 0;
  function revealChart() { chart.replay = ++chartReplay; }
  get('chart-effect').addEventListener('pt-change', (event) => {
    chart.effect = event.detail.value;
    revealChart();
  });
  get('replay-chart').addEventListener('click', revealChart);

  const scrubber = get('rep-scrubber');
  const play = get('play-clock');
  const duration = Number(scrubber.getAttribute('duration'));
  let playing = false;
  let startTime = 0;
  let frame = 0;

  function stopClock() {
    playing = false;
    cancelAnimationFrame(frame);
    const ended = Number(scrubber.value) >= duration;
    play.textContent = ended ? 'Replay sample' : 'Play sample';
    get('play-state').textContent = ended ? 'Finished' : 'Paused';
  }

  function tick(now) {
    const elapsed = Math.min((now - startTime) / 1000, duration);
    scrubber.value = Math.round(elapsed * 100) / 100;
    if (elapsed >= duration) stopClock();
    else frame = requestAnimationFrame(tick);
  }

  play.addEventListener('click', () => {
    if (playing) {
      stopClock();
      return;
    }
    const position = Number(scrubber.value) || 0;
    const offset = position >= duration ? 0 : position;
    startTime = performance.now() - offset * 1000;
    playing = true;
    play.textContent = 'Pause sample';
    get('play-state').textContent = 'Playing';
    frame = requestAnimationFrame(tick);
  });
  scrubber.addEventListener('pt-change', stopClock);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) stopClock();
  });
  window.addEventListener('pagehide', stopClock);

  const track = board.querySelector('.track-scale');
  get('marker-switch').addEventListener('pt-change', (event) => {
    const visible = event.detail.checked;
    track.classList.toggle('hide-intermediate', !visible);
    track.setAttribute('aria-label', visible
      ? '20 metre track with intermediate markers at 5, 10, and 15 metres'
      : '20 metre track showing the start and finish');
  });

  const notice = get('rep-undo');
  const inclusion = get('rep-inclusion');
  const exclude = get('change-inclusion');
  let included = true;
  function setIncluded(next) {
    included = next;
    inclusion.label = next ? 'Included' : 'Excluded';
    inclusion.tone = next ? 'success' : 'neutral';
    exclude.textContent = next ? 'Exclude rep' : 'Include rep';
    notice.open = !next;
  }
  exclude.addEventListener('click', () => setIncluded(!included));
  notice.addEventListener('pt-undo', () => setIncluded(true));
})();
