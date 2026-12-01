/* Team plan page: a month calendar and each player's sessions. Static and public by link only.
   One file: pure helpers (tested under node by scripts/team-plan-page.test.mjs) plus the DOM wiring.
   It makes no request except its own data file and, when a drill row is opened, that drill's video. */
'use strict';

(function () {
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var KIND_NAMES = { bm: 'Ball mastery', strength: 'Strength', recovery: 'Recovery' };
  var KIND_ORDER = ['bm', 'strength', 'recovery'];
  var TEAM_NAMES = { varsity: 'Varsity', jv: 'JV' };
  var DRILL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
  var VIDEO_PREFIX = 'https://firebasestorage.googleapis.com/';
  var HAS = Object.prototype.hasOwnProperty;

  // ---------- pure helpers ----------
  function text(v) { return v === null || v === undefined ? '' : String(v); }
  function list(v) { return Array.isArray(v) ? v : []; }
  function isObj(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function weekday(y, m, d) { return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
  function isoDate(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }

  function parseMonth(s) {
    var r = /^(\d{4})-(\d{2})$/.exec(text(s));
    if (!r) return null;
    var y = +r[1], m = +r[2];
    return m >= 1 && m <= 12 ? { y: y, m: m } : null;
  }

  function parseDate(s) {
    var r = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(s));
    if (!r) return null;
    var y = +r[1], m = +r[2], d = +r[3];
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
    return { y: y, m: m, d: d };
  }

  // Every day of the month with its Sunday-first column (0-6) and week row.
  function monthGrid(y, m) {
    var first = weekday(y, m, 1), n = daysInMonth(y, m), out = [];
    for (var d = 1; d <= n; d++) {
      out.push({ date: isoDate(y, m, d), day: d, col: (first + d - 1) % 7, row: Math.floor((first + d - 1) / 7) });
    }
    return out;
  }

  function monthTitle(y, m) { return MONTHS[m - 1] + ' ' + y; }

  function shortDate(iso) {
    var p = parseDate(iso);
    return p ? DAYS_SHORT[weekday(p.y, p.m, p.d)] + ' ' + MONTHS_SHORT[p.m - 1] + ' ' + p.d : text(iso);
  }

  function longDate(iso) {
    var p = parseDate(iso);
    return p ? DAYS[weekday(p.y, p.m, p.d)] + ', ' + MONTHS[p.m - 1] + ' ' + p.d : text(iso);
  }

  // ".../varsity/", ".../jv", ".../jv/index.html" -> the team; anything else is Varsity.
  function teamFromPath(pathname) {
    var parts = text(pathname).split('/').filter(Boolean);
    if (parts.length && /^index\.html?$/i.test(parts[parts.length - 1])) parts.pop();
    return parts.length && parts[parts.length - 1].toLowerCase() === 'jv' ? 'jv' : 'varsity';
  }

  function resolveMonth(data) {
    if (!isObj(data)) return null;
    var ym = parseMonth(data.month);
    if (ym) return ym;
    var cal = list(data.calendar);
    for (var i = 0; i < cal.length; i++) {
      var p = isObj(cal[i]) ? parseDate(cal[i].date) : null;
      if (p) return { y: p.y, m: p.m };
    }
    return null;
  }

  function calendarIndex(cal) {
    var idx = {};
    list(cal).forEach(function (e) {
      if (isObj(e) && parseDate(e.date) && !HAS.call(idx, e.date)) idx[e.date] = e;
    });
    return idx;
  }

  function markerKind(v) { return typeof v === 'string' && HAS.call(KIND_NAMES, v) ? v : null; }

  // calendar[].posetek: one value or a list. Valid kinds only, in the data's order.
  function markerKinds(v) {
    return (Array.isArray(v) ? v : [v]).map(markerKind).filter(Boolean);
  }
  function eventKind(v) { return v === 'train' || v === 'game' || v === 'off' ? v : 'none'; }
  function isSoft(entry) { return !!entry && (entry.soft === true || entry.assumed === true || entry.unknown === true); }

  function dayClasses(entry) {
    var c = ['day', 'k-' + eventKind(entry && entry.kind)];
    if (isSoft(entry)) c.push('soft');
    return c.join(' ');
  }

  // What a screen reader hears for one day: "Thursday, December 3. Training. Recovery, Ball mastery".
  function dayLabel(date, entry) {
    var parts = [longDate(date)], label = text(entry && entry.label).trim();
    if (label) parts.push(label);
    var kinds = markerKinds(entry && entry.posetek).map(function (k) { return KIND_NAMES[k]; });
    if (kinds.length) parts.push(kinds.join(', '));
    return parts.join('. ');
  }

  function sortedSessions(sessions) {
    return list(sessions)
      .map(function (s, i) { return { s: s, i: i }; })
      .filter(function (x) { return isObj(x.s); })
      .sort(function (a, b) {
        var da = text(a.s.date), db = text(b.s.date);
        return da < db ? -1 : da > db ? 1 : a.i - b.i;
      })
      .map(function (x) { return x.s; });
  }

  function minutesText(v) {
    var n = Number(v);
    return v !== null && v !== '' && v !== undefined && isFinite(n) && n > 0 ? Math.round(n) + ' min' : '';
  }

  // A block heading repeats nothing: hidden when its only drill has the same name.
  function showBlockName(block) {
    var name = text(block && block.name).trim();
    if (!name) return false;
    var items = list(block.items).filter(isObj);
    return !(items.length === 1 && text(items[0].name).trim().toLowerCase() === name.toLowerCase());
  }

  // The drill's video when the item may play one: not a draft, a plain id, and an https Firebase download URL.
  function videoFor(videos, item) {
    if (!isObj(item) || item.draft === true) return null;
    var id = text(item.drillId);
    if (!DRILL_ID.test(id) || !isObj(videos) || !HAS.call(videos, id) || !isObj(videos[id])) return null;
    var url = text(videos[id].url);
    if (url.indexOf(VIDEO_PREFIX) !== 0 || /[\s"'<>]/.test(url)) return null;
    return { url: url, type: text(videos[id].type) };
  }

  // "#open=p1&video=BM-001&date=2026-12-10&type=bm" -> {open, video, date, type}; other keys ignored.
  function hashParams(hash) {
    var out = {};
    text(hash).replace(/^#/, '').split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i < 1) return;
      var k = kv.slice(0, i), v;
      try { v = decodeURIComponent(kv.slice(i + 1)); } catch (e) { return; }
      if ((k === 'open' || k === 'video' || k === 'date' || k === 'type') && v) out[k] = v;
    });
    return out;
  }

  // The inverse, in a fixed order; type only travels with a date.
  function buildHash(q) {
    var parts = [];
    if (q.open) parts.push('open=' + encodeURIComponent(q.open));
    if (q.video) parts.push('video=' + encodeURIComponent(q.video));
    if (q.date) parts.push('date=' + encodeURIComponent(q.date));
    if (q.date && q.type) parts.push('type=' + encodeURIComponent(q.type));
    return parts.length ? '#' + parts.join('&') : '';
  }

  // ---------- rendering (createElement / setAttribute / appendChild / addEventListener only) ----------
  var doc = typeof document !== 'undefined' ? document : null;
  var handlers = { day: null, kind: null, player: null, drill: null };

  function h(tag, props) {
    var el = doc.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') el.textContent = String(v);
      else if (k.slice(0, 2) === 'on') { if (typeof v === 'function') el.addEventListener(k.slice(2), v); }
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    el.appendChild(typeof kid === 'string' ? doc.createTextNode(kid) : kid);
  }

  // Each day is one button: its number and one dot per PoseTek session kind. Wider screens also show the day's
  // training time or game. Tapping a day opens its strip under the calendar.
  function renderCalendar(data, ym) {
    var idx = calendarIndex(data && data.calendar);
    var kinds = {};
    var head = h('div', { 'class': 'cal-head', 'aria-hidden': 'true' },
      DAYS_SHORT.map(function (d) { return h('span', { text: d }); }));
    var grid = h('ol', { 'class': 'cal' }, monthGrid(ym.y, ym.m).map(function (cell) {
      var e = HAS.call(idx, cell.date) ? idx[cell.date] : null;
      var mks = markerKinds(e && e.posetek);
      var label = text(e && e.label).trim();
      mks.forEach(function (k) { kinds[k] = true; });
      return h('li', { 'class': 'cell' + (cell.day === 1 ? ' start-' + (cell.col + 1) : '') },
        h('button', {
          type: 'button', 'class': dayClasses(e), 'data-date': cell.date, 'aria-pressed': 'false',
          'aria-label': dayLabel(cell.date, e), onclick: handlers.day
        },
          h('span', { 'class': 'num', text: cell.day }),
          label ? h('span', { 'class': 'ev', text: label }) : null,
          mks.length ? h('span', { 'class': 'mks' }, mks.map(function (k) { return h('span', { 'class': 'mk mk-' + k }); })) : null));
    }));
    var legend = KIND_ORDER.filter(function (k) { return kinds[k]; });
    return [head, grid, legend.length ? h('p', { 'class': 'legend', 'aria-hidden': 'true' }, legend.map(function (k) {
      return h('span', null, h('span', { 'class': 'sw sw-' + k }), KIND_NAMES[k]);
    })) : null];
  }

  // The strip for one selected day: its date, its training time or game, and one button per session kind.
  function renderDay(date, entry, selectedType) {
    var label = text(entry && entry.label).trim(), kinds = markerKinds(entry && entry.posetek);
    return [
      h('p', { 'class': eventKind(entry && entry.kind) === 'game' ? 'dd game' : 'dd' },
        h('time', { datetime: date, text: longDate(date) }),
        label ? h('span', { 'class': 'dl', text: label }) : null),
      kinds.length ? h('div', { 'class': 'kinds' }, kinds.map(function (k) {
        return h('button', {
          type: 'button', 'class': 'kind', 'data-type': k, 'aria-pressed': String(k === selectedType), onclick: handlers.kind
        }, h('span', { 'class': 'sw sw-' + k, 'aria-hidden': 'true' }), KIND_NAMES[k]);
      })) : null
    ];
  }

  function renderPlayerRow(p, i) {
    var role = text(p.role).trim(), pos = text(p.pos).trim();
    return h('li', { 'class': 'player' },
      h('button', {
        type: 'button', 'class': 'who', 'aria-expanded': 'false', 'aria-controls': 'plan-' + i,
        'data-index': i, 'data-id': text(p.id), onclick: handlers.player
      },
        h('span', { 'class': 'nm', text: text(p.name) }),
        pos ? h('span', { 'class': 'pos', text: pos }) : null,
        role ? h('span', { 'class': 'tag', text: role }) : null,
        h('span', { 'class': 'chev', 'aria-hidden': 'true' })),
      h('div', { 'class': 'plan', id: 'plan-' + i, hidden: true }));
  }

  function renderItem(it, videos) {
    var name = text(it.name) || text(it.drillId), dose = text(it.dose).trim(), note = text(it.note).trim();
    var inner = [
      h('span', { 'class': 'dn' }, name, it.draft === true ? h('span', { 'class': 'draft', text: 'draft' }) : null),
      dose || note ? h('span', { 'class': 'dz' },
        dose ? h('span', { 'class': 'dose', text: dose }) : null,
        note ? h('span', { 'class': 'note', text: note }) : null) : null
    ];
    var video = videoFor(videos, it);
    if (video) {
      return h('li', null, h('button', {
        type: 'button', 'class': 'row play', 'aria-expanded': 'false',
        'data-drill': it.drillId, 'data-name': name, 'data-src': video.url, onclick: handlers.drill
      }, inner));
    }
    return h('li', null, h('div', { 'class': 'row' }, inner));
  }

  function renderSession(s, videos) {
    var kind = markerKind(s.type), mins = minutesText(s.minutes), ctx = text(s.context).trim();
    var gear = text(s.equipment).trim();
    return h('li', { 'class': 'session', 'data-date': text(s.date), 'data-type': kind || '', tabindex: '-1' },
      h('div', { 'class': 'sh' },
        h('span', { 'class': 'sw sw-' + (kind || 'none'), 'aria-hidden': 'true' }),
        h('time', { datetime: text(s.date), text: shortDate(s.date) }),
        h('span', { 'class': 'st', text: text(s.title) || KIND_NAMES[kind] || '' })),
      mins || gear ? h('p', { 'class': 'meta' },
        mins ? h('span', { 'class': 'min', text: mins }) : null,
        gear ? h('span', { 'class': 'eq', text: gear }) : null) : null,
      ctx ? h('p', { 'class': 'ctx', text: ctx }) : null,
      list(s.blocks).filter(isObj).map(function (b) {
        return h('div', { 'class': 'block' },
          showBlockName(b) ? h('p', { 'class': 'bn', text: text(b.name) }) : null,
          h('ul', { 'class': 'drills' }, list(b.items).filter(isObj).map(function (it) { return renderItem(it, videos); })));
      }));
  }

  function renderPlan(p, videos) {
    var coach = list(p.coach).map(text).filter(function (x) { return x.trim(); });
    var focus = list(p.focus).map(text).filter(function (f) { return f.trim(); });
    return [
      coach.length ? h('ul', { 'class': 'coach' }, coach.map(function (x) {
        return h('li', null, h('span', { 'class': 'from', text: 'Coach' }), h('span', { text: x }));
      })) : null,
      focus.length ? h('ul', { 'class': 'focus', 'aria-label': 'Focus' }, focus.map(function (f) { return h('li', { text: f }); })) : null,
      h('ol', { 'class': 'sessions' }, sortedSessions(p.sessions).map(function (s) { return renderSession(s, videos); }))
    ];
  }

  // ---------- browser wiring ----------
  var state = { data: null, players: [], videos: {}, calendar: {}, open: null, video: null, date: null, type: null };

  function $(id) { return document.getElementById(id); }
  function motion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }
  function each(selector, fn) { Array.prototype.forEach.call(document.querySelectorAll(selector), fn); }

  // First session on that date of that type; any session on the date when the type is absent or missing.
  function sessionFor(plan, date, type) {
    var all = plan.querySelectorAll('.session'), first = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].getAttribute('data-date') !== date) continue;
      if (!type || all[i].getAttribute('data-type') === type) return all[i];
      if (!first) first = all[i];
    }
    return first;
  }

  function reveal(el) {
    el.scrollIntoView({ block: 'start', behavior: motion() });
    if (el.focus) el.focus({ preventScroll: true });
  }

  function markHits() {
    each('.session', function (s) { s.classList.toggle('hit', !!state.date && s.getAttribute('data-date') === state.date); });
  }

  // The address keeps the open player, video, day and session kind, so a shared link lands on the same view.
  function syncHash() {
    var hash = buildHash({
      open: state.open && state.open.btn.getAttribute('data-id'),
      video: state.video && state.video.btn.getAttribute('data-drill'),
      date: state.date, type: state.type
    });
    try { history.replaceState(null, '', window.location.pathname + window.location.search + hash); } catch (e) { /* file:// */ }
  }

  function closeVideo() {
    var v = state.video;
    if (!v) return;
    state.video = null;
    try { v.video.pause(); v.video.removeAttribute('src'); v.video.load(); } catch (e) { /* already gone */ }
    if (v.box.parentNode) v.box.parentNode.removeChild(v.box);
    v.btn.setAttribute('aria-expanded', 'false');
  }

  // Inline and full width. The page never starts playback; the native controls do.
  function openVideo(btn) {
    var same = state.video && state.video.btn === btn;
    closeVideo();
    if (!same) {
      var msg = h('p', { 'class': 'vmsg', role: 'status', hidden: true, text: 'Video unavailable' });
      var video = h('video', {
        controls: true, playsinline: true, 'webkit-playsinline': true, preload: 'metadata',
        'aria-label': btn.getAttribute('data-name'), src: btn.getAttribute('data-src')
      });
      video.playsInline = true;
      video.addEventListener('error', function () { video.hidden = true; msg.hidden = false; });
      var box = h('div', { 'class': 'vid' }, video, msg);
      btn.parentNode.insertBefore(box, btn.nextSibling);
      btn.setAttribute('aria-expanded', 'true');
      state.video = { btn: btn, box: box, video: video };
      // When the player would run past the bottom, bring its row up under the pinned header.
      if (box.getBoundingClientRect().bottom > window.innerHeight) btn.scrollIntoView({ block: 'start', behavior: motion() });
    }
    syncHash();
  }

  function collapse(open) {
    if (state.video && open.plan.contains(state.video.btn)) closeVideo();
    open.plan.hidden = true;
    open.btn.setAttribute('aria-expanded', 'false');
    open.btn.parentNode.classList.remove('open');
    if (state.open && state.open.btn === open.btn) state.open = null;
  }

  function togglePlayer(btn) {
    var plan = $(btn.getAttribute('aria-controls'));
    var opening = btn.getAttribute('aria-expanded') !== 'true';
    if (state.open) collapse(state.open);
    if (opening) {
      if (!plan.firstChild) append(plan, renderPlan(state.players[+btn.getAttribute('data-index')], state.videos));
      plan.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      btn.parentNode.classList.add('open');
      state.open = { btn: btn, plan: plan };
      markHits();
      var target = state.date && sessionFor(plan, state.date, state.type);
      if (target) reveal(target);
      else btn.scrollIntoView({ block: 'start', behavior: motion() });
    } else if (btn.getBoundingClientRect().top < 0) {
      // Closed from its pinned row deep in the plan: land on the row, not somewhere in the next player.
      btn.scrollIntoView({ block: 'start' });
    }
    syncHash();
  }

  function renderStrip() {
    var strip = $('day');
    strip.textContent = '';
    strip.hidden = !state.date;
    if (state.date) append(strip, renderDay(state.date, HAS.call(state.calendar, state.date) ? state.calendar[state.date] : null, state.type));
  }

  // Tapping a day shows its strip; tapping it again closes it. Sessions on that day are outlined in an open plan.
  function selectDay(date) {
    var same = state.date === date;
    state.date = same ? null : date;
    state.type = null;
    each('.day', function (d) { d.setAttribute('aria-pressed', String(d.getAttribute('data-date') === state.date)); });
    renderStrip();
    markHits();
    syncHash();
  }

  // A kind in the strip jumps to that session in the open plan; the same kind again clears it.
  function selectType(type, jump) {
    type = markerKind(type);
    if (!state.date || !type) return;
    state.type = state.type === type ? null : type;
    each('.kind', function (k) { k.setAttribute('aria-pressed', String(k.getAttribute('data-type') === state.type)); });
    var target = jump && state.type && state.open && sessionFor(state.open.plan, state.date, state.type);
    if (target) reveal(target);
    syncHash();
  }

  handlers.day = function (ev) { selectDay(ev.currentTarget.getAttribute('data-date')); };
  handlers.kind = function (ev) { selectType(ev.currentTarget.getAttribute('data-type'), true); };
  handlers.player = function (ev) { togglePlayer(ev.currentTarget); };
  handlers.drill = function (ev) { openVideo(ev.currentTarget); };

  function applyHash() {
    var q = hashParams(window.location.hash), i;
    if (q.date && parseDate(q.date)) {
      selectDay(q.date);
      if (q.type) selectType(q.type, false);
    }
    var btns = document.querySelectorAll('.who');
    for (i = 0; q.open && i < btns.length; i++) {
      if (btns[i].getAttribute('data-id') === q.open) { togglePlayer(btns[i]); break; }
    }
    var rows = state.open ? state.open.plan.querySelectorAll('button.row') : [];
    for (i = 0; q.video && i < rows.length; i++) {
      if (rows[i].getAttribute('data-drill') === q.video) { openVideo(rows[i]); rows[i].scrollIntoView({ block: 'start' }); return; }
    }
    syncHash();
  }

  function setStatus(msg) {
    var el = $('status');
    el.textContent = msg;
    el.hidden = !msg;
  }

  function mount(data, team) {
    if (!isObj(data)) throw new Error('bad data');
    var ym = resolveMonth(data), teamName = text(data.team).trim() || TEAM_NAMES[team];
    var title = ym ? monthTitle(ym.y, ym.m) : '';
    var h1 = $('month');
    h1.textContent = '';
    append(h1, [h('span', { 'class': 'sr', text: teamName + (title ? ', ' : '') }), title]);
    document.title = teamName + (title ? ' · ' + title : '');
    state.data = data;
    state.calendar = calendarIndex(data.calendar);
    state.videos = isObj(data.videos) ? data.videos : {};
    var cal = $('calendar');
    cal.textContent = '';
    if (ym) append(cal, renderCalendar(data, ym));
    state.players = list(data.players).filter(isObj);
    var players = $('players');
    players.textContent = '';
    append(players, state.players.map(renderPlayerRow));
    setStatus('');
    applyHash();
  }

  // The data file sits beside this script: <base>plan.js -> <base>data/<team>.json.
  function baseUrl() {
    var s = document.currentScript || document.querySelector('script[src$="plan.js"]');
    return new URL('.', s ? s.src : window.location.href);
  }

  function start() {
    var team = teamFromPath(window.location.pathname), base = state.base;
    each('.switch a', function (a) {
      if (a.getAttribute('data-team') === team) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.video) { var b = state.video.btn; closeVideo(); syncHash(); b.focus(); }
    });
    fetch(new URL('data/' + team + '.json', base).href, {
      cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { Accept: 'application/json' }
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) { mount(data, team); })
      .catch(function () { setStatus('No plan data'); });
  }

  var api = {
    parseMonth: parseMonth, parseDate: parseDate, monthGrid: monthGrid, monthTitle: monthTitle,
    shortDate: shortDate, longDate: longDate, teamFromPath: teamFromPath, resolveMonth: resolveMonth,
    calendarIndex: calendarIndex, dayClasses: dayClasses, dayLabel: dayLabel, sortedSessions: sortedSessions,
    minutesText: minutesText, showBlockName: showBlockName, videoFor: videoFor, hashParams: hashParams,
    buildHash: buildHash, markerKinds: markerKinds,
    renderCalendar: renderCalendar, renderDay: renderDay, renderPlayerRow: renderPlayerRow, renderPlan: renderPlan,
    _setDocument: function (d) { doc = d; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById) {
    state.base = baseUrl(); // read while this script is the current one
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})();
