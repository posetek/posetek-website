import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { DEMO_REPORT, parseReportResponse } from '../report';
import StatsReport from './StatsReport';
import { publishedSummary } from './coach-summary';
import { techniqueRow, type TechniqueRow } from './reviewed-technique';
import { loadTrialComparisons, type TrialComparison } from './trial-comparison';
import type { StationSource } from './station-source';
import { latestSessions, openingAttempt, sessionFor, sessionScores } from './session-results';
import ResultsOverview, { SessionReadings } from './ResultsOverview';

vi.mock('../../../../lib/firebase', () => ({ auth: {}, cloud: {} }));

const when = Date.UTC(2026, 11, 19);
const raw = {
  stationSchemaVersion: 1, stationId: 'technique', stationType: 'technique', algorithmVersion: 'technique-v1',
  sourceTakeId: 'take1', testingEventId: 'new', playerDocId: 'player', sessionId: 'testing_new_technique_receivePass',
  drillType: 'receivePass', repNumber: 1, recordedAt: { toMillis: () => when }, resultsValid: true,
  reviewStatus: 'reviewed', processingStatus: 'completed', passSpeedMps: 10,
};
const base = techniqueRow('player', 'one', raw)!;
const passes = [72, 94, 80].map((accuracy, i) => ({
  ...base, id: 'pass' + (i + 1), number: i + 1, accuracy, speed: 10 + i, interval: i ? .8 : null,
}));
const shot: TechniqueRow = { ...base, id: 'shot', drill: 'shooting', event: 'prior', recordedAt: Date.UTC(2026, 10, 4), isGoal: true };
const set: TechniqueRow = { ...base, id: 'set', drill: 'mastery',
  mastery: { code: 'BM-001', title: 'Toe Taps', count: 64, seconds: 30, rate: 64 / 30, unit: 'touches' } };

it('chooses the newest session independently per drill, with separate mastery exercises', () => {
  const older = { ...base, event: 'prior', recordedAt: when - 1, number: 10 };
  const other = { ...set, id: 'two', mastery: { ...set.mastery!, code: 'BM-002', title: 'Foundations' } };
  const rows = [shot, older, ...passes, set, other, { ...set, event: 'prior', recordedAt: when - 1 }];
  expect(latestSessions(rows).map(s => [s.row.id, s.session.length]))
    .toEqual([['shot', 1], ['pass3', 3], ['set', 1], ['two', 1]]);
  expect(sessionFor([...rows, { ...passes[0], player: 'd1' }], base)).toEqual(passes);
});

it('prefers the latest wireframe, then a recording, within the displayed session', () => {
  const video = { path: 'video.mp4', generation: '1', mime: 'video/mp4' };
  const filmed = { ...passes[1], video };
  const earlier = { ...passes[0], video };
  const other = { ...passes[2], event: 'prior', recordedAt: when - 1, video };
  const rows = [earlier, other, filmed, passes[2]];
  const [{ row, session }] = latestSessions(rows);
  expect(openingAttempt(session, row)).toBe(filmed);
  expect(openingAttempt(sessionFor([other, row, { ...shot, video }], row), row)).toBe(row);
  expect(openingAttempt([{ ...set, video }, set], set)).toBe(set);
  const overview = renderToStaticMarkup(<ResultsOverview rows={[...rows, shot, set]} onAttempt={vi.fn()} onTest={vi.fn()} />);
  const replay = { path: 'replay.v1.json', generation: '1', sha256: 'a'.repeat(64) };
  const tracked = { ...passes[0], replay };
  const newer = { ...passes[1], replay };
  expect(openingAttempt([tracked, filmed, row], row)).toBe(tracked);
  expect(openingAttempt([tracked, row, newer], row)).toBe(newer);
  expect(openingAttempt([newer, { ...row, replay }], { ...row, replay }).id).toBe(row.id);
  expect(overview).not.toContain('video.mp4');
});

it('rounds after averaging each measurement and counts zeroes without imputing missing scores', () => {
  expect(sessionScores(passes)).toMatchObject([
    { label: 'Touch to pass', number: '0.80', count: 2 },
    { label: 'Ball speed', number: '11.00', count: 3 },
    { label: 'Accuracy', number: '82', count: 3 },
  ]);
  const partial = [passes[0], passes[1], { ...passes[2], accuracy: null }];
  expect(sessionScores(partial).slice(1)).toMatchObject([{ number: '11.00', count: 3 }, { number: '83', count: 2 }]);
  expect(renderToStaticMarkup(<SessionReadings session={partial} />)).toContain('From 2 of 3');
  expect(sessionScores([{ ...passes[0], accuracy: 0 }, passes[1]]).at(-1)).toMatchObject({ number: '47', count: 2 });
  expect(passes.map(p => p.accuracy)).toEqual([72, 94, 80]);
});

it('counts only graded shots and keeps placement separate from combined scores', () => {
  const shots = [shot, { ...shot, isGoal: false, accuracy: 80 }, { ...shot, isGoal: null, shotScore: 92 }];
  expect(sessionScores(shots)).toMatchObject([
    { label: 'Shot speed', count: 3 }, { label: 'Goals', number: '1', unit: 'of 2' }, { label: 'Accuracy', number: '80', count: 1 },
  ]);
});

it('keeps estimated touches and incompatible starts out of run averages', () => {
  const run: TechniqueRow = { ...base, drill: 'dribbling', courseTime: 6, touchCount: 11, dribbleStart: 'fed' };
  expect(sessionScores([run, { ...run, courseTime: 8 }])).toMatchObject([{ label: 'Course time', number: '7.00' }, { label: 'Speed' }]);
  expect(sessionScores([run, { ...run, dribbleStart: 'standing' }])).toEqual([]);
  expect(sessionScores([{ ...run, dribbleStart: undefined }])).toMatchObject([{ label: 'Speed' }]);
});

it('leads with the approved coach wording before dated scores', () => {
  const rendered = renderToStaticMarkup(<ResultsOverview rows={[...passes, shot, set]} onAttempt={vi.fn()} onTest={vi.fn()}
    timeZone="UTC" summary="Aim & follow through." />).replace(/<[^>]+>/g, '');
  expect(rendered).toContain('PassingAvg. accuracy · 3 attempts · Dec 19, 202682/100');
  expect(rendered).toContain('ShootingShot speed · Nov 4, 2026');
  expect(rendered).toContain('Ball MasteryDec 19, 2026Toe Taps30 s set64 touches');
  expect(rendered).toMatch(/^From your coachAim &amp; follow through\.Technique Lab/);
  expect(rendered).not.toContain('D1');
});

it('preserves each coach bullet in order and leaves ordinary prose intact', () => {
  const render = (summary: string) => renderToStaticMarkup(
    <ResultsOverview rows={passes} onAttempt={vi.fn()} onTest={vi.fn()} summary={summary} />);
  const bullets = render('• Scan & turn • Try both feet!');
  expect(bullets).toMatch(/^<section class="v4-card coach-summary"/);
  expect(bullets).toContain('<ul><li>Scan &amp; turn</li><li>Try both feet!</li></ul>');
  expect(render('• One touch')).toContain('<ul><li>One touch</li></ul>');
  expect(render('One • two')).toContain('<p>One • two</p>');
  expect(render('')).toMatch(/^<div class="results-overview">/);
  expect(render('')).not.toContain('From your coach');
});

it('shows a shared date once and distinguishes partial averages from counted goals', () => {
  const rendered = renderToStaticMarkup(<ResultsOverview
    rows={[...passes.slice(0, 2), { ...passes[2], accuracy: null },
      { ...shot, recordedAt: when, speed: null }, { ...shot, id: 'miss', recordedAt: when, speed: null, isGoal: false }]}
    timeZone="UTC" onAttempt={vi.fn()} onTest={vi.fn()} />).replace(/<[^>]+>/g, '');
  expect(rendered.match(/Dec 19, 2026/g)).toHaveLength(1);
  expect(rendered).toContain('PassingAvg. accuracy · 2 of 3 graded83/100');
  expect(rendered).toContain('ShootingGoals · 2 attempts1 of 2');
});

const saved = { recordedAtMs: when, sourceTakeId: base.take, repNumber: 1, passSpeedMps: 10 };
const citation = { drillType: raw.drillType, sessionId: raw.sessionId, repIds: [base.id], results: [saved] };
const feedback = { schemaVersion: 1, targetType: 'stationSummary', playerId: base.player, summary: 'Try a quicker release.', sessions: [citation] };
const records = new Map([[base.id, raw]]);

it('hides changed or withdrawn coaching sources while retaining unrelated results', () => {
  expect(publishedSummary(feedback, base.player, [base, shot], records)).toBe(feedback.summary);
  for (const change of [{ playerId: 'other' }, { targetType: 'draft' }, { summary: ' ' }, { summary: 'a'.repeat(1001) },
    { sessions: [] }, { sessions: [citation, citation] }, { sessions: [{ ...citation, repIds: ['other'] }] },
    { sessions: [{ ...citation, results: [{ ...saved, passSpeedMps: 10.0001 }] }] }]) {
    expect(publishedSummary({ ...feedback, ...change }, base.player, [base], records)).toBeNull();
  }
  for (const rows of [[], [shot], [...passes, base], [base, { ...base, id: 'two', event: 'later', recordedAt: when + 1 }]]) {
    expect(publishedSummary(feedback, base.player, rows, records)).toBeNull();
  }
  for (const change of [{ gateHit: false }, { plantHipDeg: 95 }]) {
    expect(publishedSummary(feedback, base.player, [base], new Map([[base.id, { ...raw, ...change }]]))).toBeNull();
  }
});

it('shows a missed test on its own date and never attaches event rankings to a personal result', () => {
  const athlete = DEMO_REPORT.playerId;
  const jump = { ...DEMO_REPORT.metrics[3], status: 'unavailable', result: null };
  const report = { ...DEMO_REPORT, metrics: [jump, DEMO_REPORT.metrics[2]] };
  const prior = { ...jump, status: 'estimate', result: '26.2 cm', recordedAtMillis: Date.UTC(2026, 9, 15),
    percentile: null, count: null, band: null, average: null, estimatedCount: null };
  const latest = { ...report, kind: 'individual', teamName: null, metrics: [prior], testDateMillis: prior.recordedAtMillis };
  const state = { ...parseReportResponse({ version: 1, report, latest }, athlete), loading: false, reload: vi.fn() };
  const overview = renderToStaticMarkup(<ResultsOverview rows={[]} onAttempt={vi.fn()} onTest={vi.fn()}
    timeZone="UTC" report={state} />).replace(/<[^>]+>/g, '');
  expect(overview).toContain('Vertical jumpEstimate · Oct 15, 202610.3 in');
  expect(overview).toContain('Sprint');
  const details = renderToStaticMarkup(<StatsReport report={state} timeZone="UTC" selectedLatest selectedId="jump" />);
  const personal = details.split('Other test dates')[1];
  expect(personal).toContain('Oct 15, 2026');
  expect(personal).toContain('aria-pressed="true"');
  expect(personal).not.toContain('Team avg');
  expect(details.match(/data-metric="jump"/g)).toHaveLength(1);
  for (const changes of [{ playerId: 'other' }, { kind: 'event' }, { metrics: [{ ...prior, percentile: 90 }] }, { metrics: [prior, prior] }]) {
    expect(parseReportResponse({ version: 1, report, latest: { ...latest, ...changes } }, athlete).latest).toBeUndefined();
  }
  const retest = { ...report, metrics: [{ ...jump, status: 'retest' }] };
  expect(parseReportResponse({ version: 1, report: retest, latest }, athlete).latest).toBeUndefined();
});

it('shows an empty state only after both sources finish when every test is unavailable', () => {
  const unavailable = { ...DEMO_REPORT, metrics: DEMO_REPORT.metrics.map(m => ({ ...m, status: 'unavailable' as const, result: null })) };
  const view = (stationsReady: boolean, loading: boolean) => renderToStaticMarkup(<ResultsOverview rows={[]} stationsReady={stationsReady}
    onTest={vi.fn()} onAttempt={vi.fn()} report={{ report: unavailable, limitedComparison: false, loading, error: null, reload: vi.fn() }} />);
  expect(view(true, true)).not.toContain('No results available yet');
  expect(view(false, false)).not.toContain('No results available yet');
  expect(view(true, false)).toContain('No results available yet');
  expect(view(true, false)).not.toContain('Athletic Performance');
});

it('counts a visible benchmark as a result without counting empty report slots', () => {
  const view = (scored: boolean) => renderToStaticMarkup(<ResultsOverview rows={[]} stationsReady onAttempt={vi.fn()}>
    {false}
    {scored && <section>Striking 89</section>}
    {null}
  </ResultsOverview>);
  expect(view(false)).toContain('No results available yet');
  expect(view(true)).not.toContain('No results available yet');
});

it('keeps retest notes with scored tests and hides a scoreless athletic card', () => {
  const [first, second] = DEMO_REPORT.metrics;
  const retest = { ...first, status: 'retest' as const, result: null };
  const overview = (metrics: typeof DEMO_REPORT.metrics) => renderToStaticMarkup(
    <ResultsOverview rows={passes} onAttempt={vi.fn()} report={{
      report: { ...DEMO_REPORT, metrics }, limitedComparison: false, loading: false, error: null, reload: vi.fn(),
    }} />);
  expect(overview([retest, { ...second, result: ' ' }])).not.toContain('Athletic Performance');
  expect(overview([retest, second])).toContain('Retest needed');
});

const pointer = { path: 'profile', sha256: 'a'.repeat(64), generation: '1', slot: 'P01', number: 4 };
async function compare(rows: TechniqueRow[], profile: StationSource['profile']) {
  const trials: TrialComparison[] = [];
  const source = { watchResults: vi.fn(), profile, replay: vi.fn(), camera: vi.fn() };
  await loadTrialComparisons(source, rows, result => trials.push(result));
  expect(source.replay).not.toHaveBeenCalled();
  expect(source.camera).not.toHaveBeenCalled();
  return trials;
}

it('shows the latest measured attempts before coach notes without averaging or substituting a prior event', async () => {
  const pass = { ...passes[1], profile: pointer };
  const recent = { ...passes[2], profile: pointer, speed: null };
  const prior = { ...pass, number: 8, event: 'prior', recordedAt: when - 1, speed: 33 };
  const shotRow = { ...shot, speed: 17.25, profile: pointer };
  const rows = [shotRow, prior, pass, recent, set];
  const read = vi.fn(async (row: TechniqueRow) => ({
    attempt: { noSync: true }, trial: { speed: row === pass ? 13.21 : 22.47 }, peers: [],
  }));
  const trials = await compare(rows, read);
  expect(read.mock.calls.map(([row]) => row)).toEqual([shotRow, pass]);
  const view = (pairs: TrialComparison[]) => renderToStaticMarkup(
    <ResultsOverview rows={rows} trials={pairs} timeZone="UTC" onAttempt={vi.fn()} summary="Check your target." />
  ).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const text = view(trials);
  expect(text).toMatch(/^You vs\. D1 Each drill uses one recorded Division I trial\. Measurement You D1 trial/);
  expect(text).toContain('Pass speed Attempt 2 · Dec 19, 2026 11.00 m/s 13.21 m/s');
  expect(text).toContain('Shot speed Attempt 1 · Nov 4, 2026 17.25 m/s 22.47 m/s From your coach');
  expect(text).not.toMatch(/NCAA|D1 average|33\.00/);

  const partial = await compare(rows, async row => {
    if (row === shotRow) throw new Error('Profile unavailable');
    return read(row);
  });
  expect(view(partial)).toContain('11.00 m/s 13.21 m/s');
  expect(view(partial)).not.toContain('22.47');
  expect(view(partial)).toContain('Technique Lab');
  expect(await compare([prior, recent, set], read)).toEqual([]);
  expect(await compare(rows, undefined)).toEqual([]);
  expect(await compare(rows, async () => undefined)).toEqual([]);
  expect(view([])).not.toContain('D1');
});

it('only compares confirmed dribbling times from complete, compatible courses', async () => {
  const run: TechniqueRow = { ...base, drill: 'dribbling', profile: pointer, courseTime: 6, dribbleStart: 'fed' };
  const complete = { courseOK: true, mark: 'Entry' };
  const times = (row: TechniqueRow, attempt = {}, trial = {}) => compare([row], async () => ({
    attempt: { ...complete, lap: 6, ...attempt }, trial: { ...complete, lap: 5.25, ...trial }, peers: [],
  }));
  expect(await times(run)).toMatchObject([{ label: 'Dribble time', player: 6, trial: 5.25, unit: 's' }]);
  expect(await times({ ...run, courseTime: null })).toEqual([]);
  expect(await times({ ...run, dribbleStart: 'standing' })).toEqual([]);
  expect(await times({ ...run, dribbleStart: undefined })).toEqual([]);
  expect(await times(run, { lap: 7 })).toEqual([]);
  for (const patch of [{ courseOK: false }, { courseOK: undefined }, { mark: 'First motion' }, { standing: true },
    { lap: 0 }, { lap: NaN }, { lap: null }]) {
    expect(await times(run, patch)).toEqual([]);
    expect(await times(run, {}, patch)).toEqual([]);
  }
});
