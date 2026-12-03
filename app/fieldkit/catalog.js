(() => {
  const byId = (id) => document.getElementById(id);

  const splitTimes = ['3.42', '3.38', '3.47'];
  let rep = 0;
  function stepRep(direction) {
    rep = (rep + direction + splitTimes.length) % splitTimes.length;
    const readout = byId('sprint-time');
    readout.value = splitTimes[rep];
    readout.note = 'Sample rep ' + (rep + 1) + ' of ' + splitTimes.length;
  }
  byId('prev-rep').addEventListener('click', () => stepRep(-1));
  byId('next-rep').addEventListener('click', () => stepRep(1));

  const filters = Array.from(document.querySelectorAll('[data-filter]'));
  const cards = Array.from(document.querySelectorAll('[data-category]'));
  for (const filter of filters) {
    filter.addEventListener('click', () => {
      const selection = filter.dataset.filter;
      for (const control of filters) control.setAttribute('aria-pressed', String(control === filter));
      for (const card of cards) card.hidden = selection !== 'all' && card.dataset.category !== selection;
      const count = cards.filter((card) => !card.hidden).length;
      byId('filter-state').textContent = count + (count === 1 ? ' component shown' : ' components shown');
    });
  }

  const save = byId('save-action');
  let saved = false;
  save.addEventListener('click', () => {
    if (save.busy) return;
    if (saved) {
      saved = false;
      save.label = 'Save session';
      byId('save-result').textContent = 'Ready to save';
      return;
    }
    save.busy = true;
    save.label = 'Saving…';
    byId('save-result').textContent = 'Saving sample session';
    // Model the pending state in memory so the specimen can be tried offline.
    window.setTimeout(() => {
      saved = true;
      save.busy = false;
      save.label = 'Reset example';
      byId('save-result').textContent = 'Session saved in this preview';
    }, 800);
  });

  const periods = {
    day: { minutes: '0', note: 'Today · sample data' },
    week: { minutes: '126', note: 'This week · sample data' },
    month: { minutes: '480', note: 'This month · sample data' },
  };
  byId('range').addEventListener('pt-change', (event) => {
    const period = periods[event.detail.value];
    byId('training-minutes').value = period.minutes;
    byId('training-minutes').note = period.note;
  });

  const field = byId('session-name');
  const result = byId('name-result');
  function checkName() {
    if ((field.value || '').trim().length < 3) {
      field.error = 'Enter a session name with at least 3 characters.';
      result.textContent = '';
      requestAnimationFrame(() => field.focus());
    } else {
      field.error = '';
      result.textContent = 'Session name is valid.';
    }
  }
  byId('check-name').addEventListener('click', checkName);
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') checkName();
  });
  field.addEventListener('pt-change', (event) => {
    result.textContent = '';
    if (event.detail.value.trim().length >= 3) field.error = '';
  });

  const progress = byId('progress');
  const toggleProgress = byId('toggle-progress');
  toggleProgress.addEventListener('click', () => {
    const showUnknown = progress.hasAttribute('value');
    if (showUnknown) progress.removeAttribute('value');
    else progress.setAttribute('value', '64');
    toggleProgress.textContent = showUnknown ? 'Show measured progress' : 'Show unknown duration';
  });

  const tabs = Array.from(document.querySelectorAll('[role=tab]'));
  function selectTab(active) {
    for (const tab of tabs) {
      const selected = tab === active;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      byId(tab.getAttribute('aria-controls')).hidden = !selected;
    }
    byId('copy-state').textContent = '';
    active.focus();
  }
  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      let next;
      switch (event.key) {
        case 'ArrowRight': next = (index + 1) % tabs.length; break;
        case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
        case 'Home': next = 0; break;
        case 'End': next = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      selectTab(tabs[next]);
    });
  }

  byId('copy-example').addEventListener('click', async () => {
    const code = document.querySelector('[role=tabpanel]:not([hidden]) code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      byId('copy-state').textContent = 'Example copied.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      byId('copy-state').textContent = 'Example selected. Use your browser’s Copy command.';
    }
  });
})();
