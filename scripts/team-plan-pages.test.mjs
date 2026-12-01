import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, writeFile, mkdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SCHEMA, PUBLIC_ID, shortNames, opaqueId, coachPosition, videoUrlOk, exportPlans,
  validatePublicPlan, assertPublicSafe, initConfig, readConfig, buildPages, fold,
} from './team-plan-pages.mjs';

// Synthetic players only: this repository is public.
import { KEY, ASK, url, catalog, local } from './fixtures/team-plans.mjs';

const exported = (options = {}) => exportPlans(local(), catalog(), { idKey: KEY, ...options });

test('the export keeps only published fields and passes its own fail-closed checks', () => {
  const { plans } = exported(), source = local();
  for (const team of ['varsity', 'jv']) {
    assert.equal(validatePublicPlan(plans[team]), true);
    assert.equal(assertPublicSafe(plans[team], source[team], catalog()), true);
    assert.equal(plans[team].schema, SCHEMA);
    assert.deepEqual(Object.keys(plans[team]), ['schema', 'team', 'month', 'calendar', 'players', 'videos']);
    const text = JSON.stringify(plans[team]);
    for (const forbidden of ['"grade"', '"inputs"', '"Player"', 'serverMinutes', 'trimmed', 'intent', '"part"', 'hasVideo', 'otherClips', 'ask', 'weeks', 'altPosition']) {
      assert.ok(!text.includes(forbidden), `${team}: ${forbidden} survived`);
    }
  }
});

test('names are first name and last initial, growing only where two would read the same', () => {
  assert.deepEqual(shortNames(['Avery Quinlan', 'Avery Quarry', 'Céline Ramírez', 'Dev Van Der Berg', "Max O'Neil", 'Prince']),
    ['Avery Qui.', 'Avery Qua.', 'Céline R.', 'Dev V.', 'Max O.', 'Prince']);
  assert.deepEqual(shortNames(['Remy Halvard', 'Remy Okafor', 'Tavi Da Cunha']), ['Remy H.', 'Remy O.', 'Tavi D.']);
  assert.deepEqual(shortNames(['Sam Lane', 'Sam Lowe']), ['Sam La.', 'Sam Lo.']);
  // Never the whole last name, never more than three letters, never a guess.
  assert.throws(() => shortNames(['Sam Lee', 'Sam Lea']), /cannot be told apart/);
  assert.throws(() => shortNames(['Ana Torres', 'Ana Torres']), /cannot be told apart/);
  assert.throws(() => shortNames(['Ana Tortuga', 'Ana Tortilla']), /cannot be told apart/);
  const { plans } = exported();
  assert.deepEqual(plans.varsity.players.map(p => p.name), ['Avery Qui.', 'Avery Qua.', 'Céline R.', 'Dev V.', 'Max O.']);
  assert.deepEqual(plans.jv.players.map(p => p.name), ['Jo T.', 'Kai O.', 'Lee M.']);
});

test('local ids become stable opaque ids keyed by the private config', () => {
  const a = exported().plans, b = exported().plans, other = exportPlans(local(), catalog(), { idKey: 'b'.repeat(64) }).plans;
  for (const team of ['varsity', 'jv']) {
    const ids = a[team].players.map(p => p.id);
    assert.ok(ids.every(id => PUBLIC_ID.test(id)));
    assert.equal(new Set(ids).size, ids.length);
    assert.deepEqual(ids, b[team].players.map(p => p.id), 'stable across exports');
    assert.ok(ids.every((id, i) => id !== other[team].players[i].id), 'a different key gives different ids');
    for (const p of local()[team].players) assert.ok(!JSON.stringify(a[team]).includes(p.id), `${p.id} survived`);
  }
  assert.notEqual(opaqueId(KEY, 'varsity', 'x'), opaqueId(KEY, 'jv', 'x'));
  assert.throws(() => opaqueId('short', 'varsity', 'x'), /64 hex/);
});

test("a player's own lines and the focus chips that follow only from them are not published", () => {
  const { plans, reports } = exported();
  const [quinlan, quarry, ramirez] = plans.varsity.players;
  assert.deepEqual(quinlan.focus, ['Passing', 'Settling'], 'no answers: all chips are the coach listing');
  assert.deepEqual(quarry.focus, ['Passing'], '"Left foot" follows only his own answer');
  assert.deepEqual(ramirez.focus, ['Settling'], '"Calm under pressure" follows only her own answer');
  assert.deepEqual(quinlan.coach, [ASK, 'CB']);
  assert.equal(reports.varsity.playerLinesDropped, 2);
  assert.deepEqual(reports.varsity.focusDropped, ['Left foot', 'Calm under pressure']);
  assert.equal(reports.jv.playerLinesDropped, 1);
});

test('positions come from the coach line only; personal notes and contexts are dropped', () => {
  const { plans, reports } = exported();
  const [quinlan, quarry, ramirez, vanDerBerg] = plans.varsity.players;
  assert.equal(quinlan.pos, 'CB');
  assert.equal(quarry.pos, 'CM/DM');
  assert.equal(ramirez.pos, undefined, 'her form-only position is not published');
  assert.equal(vanDerBerg.pos, 'AM/DM');
  assert.equal(vanDerBerg.role, 'Practice player');
  assert.equal(plans.jv.players[1].pos, 'CF', 'the alternate from his form is not published');
  assert.equal(ramirez.sessions[0].context, undefined, '"Listed out" is personal');
  assert.equal(quinlan.sessions[0].context, 'Before @ Riverside 6:30');
  assert.equal(quinlan.sessions[1].context, 'Game Monday');
  assert.equal(quinlan.sessions[0].blocks[0].items[0].note, 'no bouncing', 'a team cue stays');
  assert.equal(quarry.sessions[0].blocks[0].items[1].note, undefined, 'a one-player note is personal');
  assert.deepEqual(reports.varsity.notesDropped, { 'left foot first · +1 set left foot': 1 });
  assert.deepEqual(reports.varsity.contextsDropped, { 'Listed out · no goal needed': 1 });
  assert.deepEqual(coachPosition('No position listed'), { pos: '', role: null });
  assert.deepEqual(coachPosition('CM · alternate RWB · Practice player'), { pos: 'CM/RWB', role: 'Practice player' });
});

test('videos: only the catalog clip behind a tokened link, never for drafts; the rest are listed', () => {
  const { plans, reports } = exported();
  assert.deepEqual(plans.varsity.videos, { 'BM-001': { url: url('BM-001'), type: 'video/quicktime' } });
  assert.deepEqual(reports.varsity.videoless, { 'BM-009': 'Inside Cut' });
  const row = plans.varsity.players[0].sessions[0].blocks[0].items;
  assert.deepEqual(row[3], { drillId: 'BM-002', name: 'Draft Drill', dose: '1 × 5', draft: true });
  assert.ok(videoUrlOk(url('BM-001')));
  for (const bad of [null, 'http://firebasestorage.googleapis.com/x', url('BM-001').replace('alt=media', 'alt=json'),
    url('BM-001') + '&x=1', url('BM-001') + '#t=1', url('BM-001').replace('token=1111', 'token=zzzz'),
    'https://evil.example/v0/b/kickai-69dd0.firebasestorage.app/o/drillCatalogMedia%2Fx?alt=media&token=11111111-2222-3333-4444-555555555555']) {
    assert.equal(videoUrlOk(bad), false, String(bad));
  }
});

test('calendar days keep date, kind, label, session kinds and the soft flag only', () => {
  const { plans } = exported();
  assert.deepEqual(plans.varsity.calendar, [
    { date: '2026-12-01', kind: 'train', label: 'Training 2:30-6:30', posetek: ['bm'] },
    { date: '2026-12-02', kind: 'game', label: '@ Riverside 6:30' },
    { date: '2026-12-03', kind: 'train', label: 'Training', posetek: ['recovery', 'bm'], soft: true },
    { date: '2026-12-05', kind: 'off', posetek: ['strength'], soft: true },
  ]);
});

test('the published shape check refuses any unlisted or forbidden field', () => {
  const fresh = () => exported().plans.varsity;
  const cases = [
    [p => { p.players[0].grade = 10; }, /forbidden field/],
    [p => { p.players[0].email = 'x'; }, /forbidden field/],
    [p => { p.players[0].nickname = 'x'; }, /not published/],
    [p => { p.players[0].sessions[0].intent = 'x'; }, /forbidden field/],
    [p => { p.players[0].sessions[0].blocks[0].items[0].hasVideo = true; }, /forbidden field/],
    [p => { p.calendar[0].home = true; }, /not published/],
    [p => { p.players[0].inputs = []; }, /forbidden field/],
    [p => { p.extra = 1; }, /not published/],
    [p => { p.players[1].name = 'Avery Quarry'; }, /not first name and last initial/],
    [p => { p.players[1].id = p.players[0].id; }, /repeated id/],
    [p => { p.players[1].id = 'avery-quarry'; }, /bad or repeated id/],
    [p => { p.videos['BM-777'] = { url: url('BM-777'), type: 'video/mp4' }; }, /not a drill in this plan/],
    [p => { p.videos['BM-001'].url = 'https://example.com/x.mov'; }, /bad video/],
  ];
  for (const [change, error] of cases) {
    const plan = fresh();
    change(plan);
    assert.throws(() => validatePublicPlan(plan), error);
  }
});

test('the safety scan fails on any surviving last name, local id, own line, forbidden term or foreign clip', () => {
  const source = local().varsity;
  const fresh = () => exported().plans.varsity;
  const cases = [
    [p => { p.players[0].coach.push('Talk to Quinlan before Friday'); }, /last name survived/],
    [p => { p.players[0].coach.push('Ask ramirez'); }, /last name survived/],
    [p => { p.players[0].coach.push('van der berg'); }, /last name survived/],
    [p => { p.players[0].coach.push('see avery-quinlan'); }, /local player id survived|last name survived/],
    [p => { p.players[0].focus.push('Plays winger, striker'); }, /own line survived/],
    [p => { p.players[0].coach.push('Weakness: left foot first touch'); }, /own line survived/],
    [p => { p.videos['BM-001'].url = url('BM-001', '99999999-2222-3333-4444-555555555555'); }, /not the catalog's clip/],
  ];
  for (const [change, error] of cases) {
    const plan = fresh();
    change(plan);
    assert.throws(() => assertPublicSafe(plan, source, catalog()), error);
  }
  const plan = fresh();
  plan.players[0].coach.push('Riverside High');
  assert.throws(() => assertPublicSafe(plan, source, catalog(), { forbiddenTerms: ['Riverside High'] }), /forbidden term/);
  assert.equal(fold('Ramírez'), 'ramirez');
});

test('full names are an explicit switch that is off by default', () => {
  assert.equal(exported().plans.varsity.players[0].name, 'Avery Qui.');
  const { plans } = exported({ fullNames: true });
  assert.equal(plans.varsity.players[0].name, 'Avery Quinlan');
  assert.throws(() => validatePublicPlan(plans.varsity), /not first name and last initial/);
  assert.equal(validatePublicPlan(plans.varsity, { fullNames: true }), true);
  assert.equal(assertPublicSafe(plans.varsity, local().varsity, catalog(), { fullNames: true }), true);
  assert.ok(!JSON.stringify(plans.varsity).includes('Weakness'), 'own lines stay out with full names too');
});

const repository = fileURLToPath(new URL('../', import.meta.url));

test('the build config is generated once, outside the repository, with a long random segment', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'team-plan-config-'));
  try {
    const path = join(dir, 'private', 'config.json');
    await initConfig(path);
    const config = await readConfig(path);
    assert.match(config.segment, /^[A-Za-z0-9]{16}$/);
    assert.match(config.idKey, /^[0-9a-f]{64}$/);
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    await assert.rejects(initConfig(path), /EEXIST/);
    await assert.rejects(initConfig(join(repository, 'team-plan-config.json')), /outside the repository/);
    await writeFile(join(dir, 'weak.json'), JSON.stringify({ version: 1, segment: 'short', idKey: KEY }));
    await assert.rejects(readConfig(join(dir, 'weak.json')), /16 or more/);
    const second = join(dir, 'second.json');
    await initConfig(second);
    assert.notEqual((await readConfig(second)).segment, config.segment);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the page build writes the six files under the unlisted path, deterministically, outside the repository', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'team-plan-build-'));
  try {
    const config = join(dir, 'config.json'), data = join(dir, 'data'), out = join(dir, 'out');
    await writeFile(config, JSON.stringify({ version: 1, segment: 'Ab12Cd34Ef56Gh78', idKey: KEY }));
    await mkdir(data);
    const source = local();
    await writeFile(join(data, 'varsity.json'), JSON.stringify(source.varsity));
    await writeFile(join(data, 'jv.json'), JSON.stringify(source.jv));
    await writeFile(join(data, 'catalog.json'), JSON.stringify(catalog()));
    const result = await buildPages({ configPath: config, localDir: data, outDir: out });
    const base = join(out, 'site', 'plans', 'Ab12Cd34Ef56Gh78');
    assert.deepEqual(result.files.map(f => f.path), ['varsity/index.html', 'jv/index.html', 'plan.css', 'plan.js', 'data/varsity.json', 'data/jv.json']);
    const html = await readFile(join(base, 'jv', 'index.html'), 'utf8');
    assert.ok(!html.includes('{{BASE}}'));
    assert.ok(html.includes('href="/plans/Ab12Cd34Ef56Gh78/plan.css"') && html.includes('src="/plans/Ab12Cd34Ef56Gh78/plan.js"'));
    assert.deepEqual(await readFile(join(base, 'plan.js')), await readFile(join(repository, 'app/team-plans/plan.js')));
    assert.deepEqual(await readFile(join(base, 'plan.css')), await readFile(join(repository, 'app/team-plans/plan.css')));
    const published = JSON.parse(await readFile(join(base, 'data', 'varsity.json'), 'utf8'));
    assert.equal(published.players[0].name, 'Avery Qui.');
    assert.equal((await readFile(join(out, 'links.txt'), 'utf8')), 'https://posetek.net/plans/Ab12Cd34Ef56Gh78/varsity/\nhttps://posetek.net/plans/Ab12Cd34Ef56Gh78/jv/\n');
    assert.equal((await stat(join(out, 'export-report.json'))).mode & 0o777, 0o600);
    const first = await readFile(join(base, 'data', 'jv.json'));
    await buildPages({ configPath: config, localDir: data, outDir: out });
    assert.deepEqual(await readFile(join(base, 'data', 'jv.json')), first, 'same inputs, same bytes');
    await assert.rejects(buildPages({ configPath: config, localDir: data, outDir: join(repository, 'team-plan-out') }), /outside the repository/);
    const foreign = join(dir, 'foreign');
    await mkdir(foreign);
    await writeFile(join(foreign, 'keep.txt'), 'x');
    await assert.rejects(buildPages({ configPath: config, localDir: data, outDir: foreign }), /not empty/);
    assert.deepEqual(await readdir(foreign), ['keep.txt']);
    // A forbidden term in the private config stops the build before anything is written.
    const strict = join(dir, 'strict.json'), blocked = join(dir, 'blocked');
    await writeFile(strict, JSON.stringify({ version: 1, segment: 'Ab12Cd34Ef56Gh78', idKey: KEY, forbiddenTerms: ['Riverside'] }));
    await assert.rejects(buildPages({ configPath: strict, localDir: data, outDir: blocked }), /forbidden term/);
    await assert.rejects(stat(blocked), /ENOENT/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
