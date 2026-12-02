(() => {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  if (!preference.matches && window === window.top && new URLSearchParams(location.search).get('embed') !== '1') {
    document.documentElement.classList.add('studio-arrival');
    const endArrival = () => document.documentElement.classList.remove('studio-arrival');
    const cover = document.querySelector('.studio-intro .cover');
    cover.addEventListener('animationend', endArrival, { once: true });
    cover.addEventListener('animationcancel', endArrival, { once: true });
  }
  const byId = id => document.getElementById(id);
  const metric = byId('studio-metric');
  const chart = byId('studio-chart');
  let resultReplay = 0;
  let chartReplay = 0;

  function printResult() {
    if (metric.value === '3.42') {
      metric.value = '3.38';
      byId('print-rep').textContent = 'Rep 2 · previous 3.42 s';
    } else {
      metric.replay = ++resultReplay;
    }
  }
  function traceSplits() {
    chart.replay = ++chartReplay;
  }
  byId('print-play').addEventListener('click', printResult);
  byId('trace-play').addEventListener('click', traceSplits);
  byId('print-effect').addEventListener('change', event => {
    metric.effect = event.target.value;
    printResult();
  });
  byId('trace-effect').addEventListener('change', event => {
    chart.effect = event.target.value;
    traceSplits();
  });

  const speed = byId('studio-tempo');
  let speedChoice = speed.value;
  function applySpeed() {
    speed.value = preference.matches ? 'off' : speedChoice;
    speed.disabled = preference.matches;
    byId('studies').dataset.tempo = speed.value;
  }
  speed.addEventListener('change', () => {
    speedChoice = speed.value;
    applySpeed();
  });
  preference.addEventListener('change', applySpeed);
  applySpeed();
})();
