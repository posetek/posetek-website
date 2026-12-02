import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { VIDEO_PREFIX } from './team-plan-pages.mjs';

const source = name => readFileSync(new URL(`../app/team-plans/${name}`, import.meta.url), 'utf8');
// plan.js is a classic browser script; load it the way a page does, with only module.exports visible.
const sandbox = { module: { exports: {} } };
runInNewContext(source('plan.js'), sandbox, { filename: 'plan.js' });
const app = sandbox.module.exports;

class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.listeners = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { this.children.push(c); return c; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  set textContent(v) { this.children = [{ text: String(v) }]; }
  get textContent() { return this.children.map(c => (c instanceof Node ? c.textContent : c.text)).join(''); }
  get cls() { return (this.attrs.class || '').split(/\s+/).filter(Boolean); }
}
app._setDocument({ createElement: t => new Node(t), createTextNode: s => ({ text: String(s) }) });
const all = (root, pred, out = []) => {
  for (const n of Array.isArray(root) ? root : [root]) {
    if (!(n instanceof Node)) continue;
    if (pred(n)) out.push(n);
    all(n.children, pred, out);
  }
  return out;
};
const byClass = (root, c) => all(root, n => n.cls.includes(c));
const byTag = (root, t) => all(root, n => n.tag === t);

const clip = id => `${VIDEO_PREFIX}3.4%2F${id}%2Fteaching_detail.mov?alt=media&token=11111111-2222-3333-4444-555555555555`;
const plan = {
  schema: 'posetek-team-plan/1', team: 'Varsity', month: '2026-12',
  calendar: [
    { date: '2026-12-01', kind: 'train', label: 'Training 2:30-6:30', posetek: ['bm'] },
    { date: '2026-12-02', kind: 'game', label: '@ Riverside 6:30' },
    { date: '2026-12-03', kind: 'train', label: 'Training', posetek: ['recovery', 'bm'], soft: true },
    { date: '2026-12-05', kind: 'off', posetek: ['strength'] },
  ],
  players: [{
    id: 'pabcdefghij', name: 'Avery Q.', pos: 'CM/DM', role: 'Practice player', coach: ['Light ball mastery', 'CM · alternate DM'], focus: ['Passing'],
    sessions: [
      { date: '2026-12-03', type: 'bm', title: 'Ball mastery', minutes: 30, equipment: 'Ball · cones', blocks: [
        { name: 'Juggling', items: [{ drillId: 'BMA-504', name: 'Juggling', dose: '2 min' }] },
        { name: 'Ball mastery', items: [
          { drillId: 'BM-001', name: 'Toe Taps', dose: '2 × 45 s', note: 'no bouncing' },
          { drillId: 'BM-009', name: 'Inside Cut', dose: '1 × 6 each foot' },
          { drillId: 'BM-002', name: 'Draft Drill', dose: '1 × 5', draft: true },
        ] },
      ] },
      { date: '2026-12-01', type: 'bm', title: 'Ball mastery', minutes: 30, context: 'Before @ Riverside 6:30', blocks: [] },
      { date: '2026-12-03', type: 'recovery', title: 'Recovery · hips', minutes: 15, blocks: [] },
    ],
  }],
  videos: { 'BM-001': { url: clip('BM-001'), type: 'video/quicktime' }, 'BM-002': { url: clip('BM-002'), type: 'video/mp4' } },
};

test('dates and the December 2026 grid', () => {
  assert.deepEqual({ ...app.parseMonth('2026-12') }, { y: 2026, m: 12 });
  assert.equal(app.parseMonth('2026-13'), null);
  assert.equal(app.parseDate('2026-02-29'), null);
  const grid = app.monthGrid(2026, 12);
  assert.equal(grid.length, 31);
  assert.deepEqual({ ...grid[0] }, { date: '2026-12-01', day: 1, col: 2, row: 0 });
  assert.equal(app.monthTitle(2026, 12), 'December 2026');
  assert.equal(app.shortDate('2026-12-01'), 'Tue Dec 1');
  assert.equal(app.longDate('2026-12-25'), 'Friday, December 25');
  assert.deepEqual({ ...app.resolveMonth({ calendar: [{ date: '2027-01-04' }] }) }, { y: 2027, m: 1 });
});

test('the team comes from the unlisted path, with or without the trailing slash or index.html', () => {
  assert.equal(app.teamFromPath('/plans/Ab12Cd34Ef56Gh78/jv/'), 'jv');
  assert.equal(app.teamFromPath('/plans/Ab12Cd34Ef56Gh78/jv'), 'jv');
  assert.equal(app.teamFromPath('/plans/Ab12Cd34Ef56Gh78/JV/index.html'), 'jv');
  assert.equal(app.teamFromPath('/plans/Ab12Cd34Ef56Gh78/varsity/'), 'varsity');
  assert.equal(app.teamFromPath('/'), 'varsity');
});

test('the address hash reads and writes open, video, date and type', () => {
  assert.deepEqual({ ...app.hashParams('#open=pabcdefghij&video=BM-001&date=2026-12-10&type=bm&x=1') },
    { open: 'pabcdefghij', video: 'BM-001', date: '2026-12-10', type: 'bm' });
  assert.deepEqual({ ...app.hashParams('#open=%E0%A4%A&video=') }, {});
  assert.equal(app.buildHash({ open: 'pabcdefghij', date: '2026-12-10', type: 'bm' }), '#open=pabcdefghij&date=2026-12-10&type=bm');
  assert.equal(app.buildHash({ type: 'bm' }), '', 'a type travels only with a date');
  const round = { open: 'pabcdefghij', video: 'BM-001', date: '2026-12-17', type: 'recovery' };
  assert.deepEqual({ ...app.hashParams(app.buildHash(round)) }, round);
});

test('a drill plays only its own Firebase clip, never a draft or a foreign link', () => {
  assert.deepEqual({ ...app.videoFor(plan.videos, { drillId: 'BM-001' }) }, { url: clip('BM-001'), type: 'video/quicktime' });
  assert.equal(app.videoFor(plan.videos, { drillId: 'BM-002', draft: true }), null);
  assert.equal(app.videoFor(plan.videos, { drillId: 'BM-009' }), null);
  assert.equal(app.videoFor({ 'BM-001': { url: 'https://evil.example/x.mov' } }, { drillId: 'BM-001' }), null);
  assert.equal(app.videoFor({ 'BM-001': { url: 'javascript:alert(1)' } }, { drillId: 'BM-001' }), null);
  assert.equal(app.videoFor(plan.videos, { drillId: '../x' }), null);
  assert.equal(app.videoFor({}, { drillId: 'constructor' }), null, 'never an inherited property');
});

test('calendar: one 7-column button per day, dots in data order, game and soft days, legend for present kinds', () => {
  const out = app.renderCalendar(plan, { y: 2026, m: 12 }).filter(Boolean);
  const cells = byTag(out, 'li'), days = byClass(out, 'day');
  assert.equal(cells.length, 31);
  assert.equal(days.length, 31);
  assert.ok(cells[0].cls.includes('start-3'), 'Dec 1 sits in the Tuesday column');
  assert.ok(days.every(d => d.tag === 'button' && d.getAttribute('aria-pressed') === 'false' && d.listeners.click.length === 1));
  assert.deepEqual(days[0].cls, ['day', 'k-train']);
  assert.deepEqual(days[1].cls, ['day', 'k-game']);
  assert.deepEqual(days[2].cls, ['day', 'k-train', 'soft']);
  assert.deepEqual(days[9].cls, ['day', 'k-none']);
  assert.deepEqual(byClass(days[2], 'mk').map(m => m.cls[1]), ['mk-recovery', 'mk-bm']);
  assert.equal(byClass(days[1], 'ev')[0].textContent, '@ Riverside 6:30');
  assert.equal(days[2].getAttribute('aria-label'), 'Thursday, December 3. Training. Recovery, Ball mastery');
  assert.equal(byClass(out, 'legend')[0].textContent, 'Ball masteryStrengthRecovery');
  const empty = app.renderCalendar({ calendar: [] }, { y: 2026, m: 12 }).filter(Boolean);
  assert.equal(byClass(empty, 'legend').length, 0);
});

test('the day strip: long date, the game or training time, one 44 pt button per session kind', () => {
  const strip = app.renderDay('2026-12-03', plan.calendar[2], 'bm').filter(Boolean);
  assert.equal(byTag(strip, 'time')[0].textContent, 'Thursday, December 3');
  assert.equal(byClass(strip, 'dl')[0].textContent, 'Training');
  const kinds = byClass(strip, 'kind');
  assert.deepEqual(kinds.map(k => k.getAttribute('data-type')), ['recovery', 'bm']);
  assert.deepEqual(kinds.map(k => k.getAttribute('aria-pressed')), ['false', 'true']);
  assert.deepEqual(byClass(app.renderDay('2026-12-02', plan.calendar[1], null), 'dd')[0].cls, ['dd', 'game']);
  assert.deepEqual(byClass(strip, 'dd')[0].cls, ['dd'], 'never a calendar day class in the strip');
  assert.equal(byClass(app.renderDay('2026-12-09', null, null).filter(Boolean), 'kind').length, 0);
});

test('player row and plan: coach lines, focus, sessions in date order, playable rows only with a clip', () => {
  const p = plan.players[0];
  const row = app.renderPlayerRow(p, 0), btn = byTag(row, 'button')[0];
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(btn.getAttribute('data-id'), 'pabcdefghij');
  assert.equal(byClass(btn, 'nm')[0].textContent, 'Avery Q.');
  assert.equal(byClass(btn, 'pos')[0].textContent, 'CM/DM');
  assert.equal(byClass(btn, 'tag')[0].textContent, 'Practice player');
  const parts = app.renderPlan(p, plan.videos).filter(Boolean);
  assert.deepEqual(byClass(parts, 'from').map(n => n.textContent), ['Coach', 'Coach']);
  assert.deepEqual(byTag(byClass(parts, 'focus'), 'li').map(n => n.textContent), ['Passing']);
  const sessions = byClass(parts, 'session');
  assert.deepEqual(sessions.map(s => s.getAttribute('data-date') + '/' + s.getAttribute('data-type')),
    ['2026-12-01/bm', '2026-12-03/bm', '2026-12-03/recovery']);
  assert.equal(byClass(sessions[0], 'ctx')[0].textContent, 'Before @ Riverside 6:30');
  assert.equal(byClass(sessions[1], 'eq')[0].textContent, 'Ball · cones');
  assert.equal(byClass(sessions[1], 'min')[0].textContent, '30 min');
  const rows = byClass(sessions[1], 'row');
  assert.deepEqual(rows.map(r => r.tag), ['div', 'button', 'div', 'div']);
  assert.equal(rows[1].getAttribute('data-src'), clip('BM-001'));
  assert.equal(rows[1].getAttribute('aria-expanded'), 'false');
  assert.equal(byClass(rows[1], 'note')[0].textContent, 'no bouncing');
  assert.equal(byClass(rows[3], 'draft').length, 1);
  assert.equal(byClass(sessions[1], 'bn').map(n => n.textContent).join('|'), 'Ball mastery', 'a block named like its only drill has no heading');
  const bare = app.renderPlan({ name: 'X', sessions: [{ date: '2026-12-03', type: 'bm', blocks: [] }] }, {}).filter(Boolean);
  assert.equal(byClass(bare, 'coach').length + byClass(bare, 'focus').length + byClass(bare, 'min').length, 0);
});

test('the page makes no outside request but the drill clips, and is noindex, phone-ready and dark', () => {
  const html = source('index.html'), js = source('plan.js'), css = source('plan.css');
  for (const tag of ['name="robots" content="noindex, nofollow, noarchive, nosnippet"', 'name="referrer" content="no-referrer"',
    'viewport-fit=cover', 'name="theme-color" content="#081816"', 'name="color-scheme" content="dark"', "media-src https://firebasestorage.googleapis.com"]) {
    assert.ok(html.includes(tag), tag);
  }
  assert.equal(html.split('{{BASE}}').length - 1, 4, 'stylesheet, script and both team links take the base');
  const origins = [...`${html}${js}${css}`.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}/gi)].map(m => m[0].toLowerCase());
  assert.ok(origins.length > 0);
  assert.deepEqual([...new Set(origins)], ['https://firebasestorage.googleapis.com'], 'the only outside origin is the clip host');
  for (const banned of ['innerHTML', 'localStorage', 'sessionStorage', 'document.cookie', 'autoplay', '.play(', 'gtag', 'posthog', 'analytics', '@import', 'fonts.googleapis']) {
    assert.ok(!`${html}${js}${css}`.includes(banned), banned);
  }
  assert.ok(js.includes("playsinline: true") && js.includes("preload: 'metadata'"));
  assert.ok(css.includes('env(safe-area-inset-top') && css.includes('min-height: 44px'));
});
