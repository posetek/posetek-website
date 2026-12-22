import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { previewData } from '../../lib/preview';
import { allStatsReps } from '../../lib/metrics';
import { DEMO_REPORT } from '../report';
import type { ReportState } from '../report';
import { playerProfile, defaultDataset } from '../scoring';
import type { PlayerTabProps } from '../workspace';
import PlayerStats from './PlayerStats';
import SkillBenchmarks, { defaultRadarAxis, radarAxes } from './SkillBenchmarks';

const data = previewData();
const ctx = { ...data, notify: () => {}, allStatsReps: () => allStatsReps(data.reps) };
const profile = playerProfile(allStatsReps(data.reps), data.athlete, defaultDataset);
const report = (patch: Partial<ReportState> = {}): ReportState => ({ report: { ...DEMO_REPORT, playerId: data.playerId }, limitedComparison: false, error: null, loading: false, reload: () => {}, ...patch });
const render = (state: ReportState, reportOnly = false) => {
  const reps = reportOnly ? { ...data.reps, dribbling: [{ id: 'left', createdAtMillis: DEMO_REPORT.testDateMillis,
    protocolSide: 'left', totalTime: 7.62, phase1Time: 3.18 }] } : data.reps;
  const props: PlayerTabProps = {
    ctx: reportOnly ? { ...ctx, access: 'athlete' } : ctx,
    route: { view: 'stats', screen: reportOnly ? 'report' : null, drill: 'shooting', session: null, rep: null },
    go: () => {}, back: () => {}, active: true, preview: !reportOnly,
    athlete: { ...data.athlete, position: 'ST' }, reps, personal: {} as PlayerTabProps['personal'], report: state,
  };
  return renderToStaticMarkup(<MemoryRouter><PlayerStats {...props} profile={profile} dataset={defaultDataset} reportOnly={reportOnly} /></MemoryRouter>);
};
const visible = (html: string) => html.replace(/<section class="mobile-page body-profile-page">[\s\S]*?<\/section><\/section>/, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');

describe('Stats tab (V4 StatsView)', () => {
  it('shows the sections in the app order and nothing from the old profile screen', () => {
    const html = render(report()), text = visible(html);
    // Nolan's order (2026-11-11): the skill radar first, the one-pager's report beneath, then the next steps.
    const order = ['Stats', 'Jordan Rivera', 'Skill benchmarks', 'SKILL MAP', '5/5 recorded',
      'Click on each drill to see more', 'Team avg 7.20 s · 8 results', 'Strong today',
      'So what do I do with these results?', 'Ask the AI Coach', 'Dive deeper on my results and get help on how to improve', 'Build my 6-week plan', 'Start a workout now', 'How to use PoseTek?', 'PoseTek is your personal assistant for your sport.'];
    let at = -1;
    for (const item of order) { const next = text.indexOf(item, at + 1); expect(next, item).toBeGreaterThan(at); at = next; }
    for (const removed of ['Leaderboards', 'Your skill map', 'How the skill map is scored', 'Profile details', 'Technique analysis', 'Review AI sharing', 'Day streak',
      'Body scan', 'Total Sessions', 'Favorite Drill', 'Standing', 'What you’re doing well']) expect(html).not.toContain(removed);
    expect(html.match(/class="stats-next-card"/g)).toHaveLength(3);
  });
  it('opens on the drill cards with the selected replay and comparison, without the app summary', () => {
    const html = render(report(), true);
    expect(html).toContain('<h1>Drill report</h1>');
    expect(html.match(/class="stats-score-card"/g)).toHaveLength(4);
    expect(html).toContain('aria-label="Left-course dribble replay"');
    expect(html).toContain('aria-label="Left-course dribble numbers"');
    expect(html).toContain('Strong today');
    const text = visible(html);
    expect(text.match(/7\.62 s/g)).toHaveLength(1);
    expect(text.match(/7\.20 s/g)).toHaveLength(1);
    expect(text).toContain('+0.42 s vs team average');
    expect(text).toContain('Out 3.18 s');
    expect(text).toContain('All attempts');
    for (const omitted of ['Jordan Rivera', 'stats-radar', 'Skill benchmarks', 'D1', 'stats-next', 'stats-how', 'player-feedback-results']) {
      expect(html).not.toContain(omitted);
    }
    expect(visible(render(report({ report: null, error: 'Report unavailable' }), true))).toContain('Try again');
    expect(visible(render(report({ report: null }), true))).toContain('after your first assessment');
  });
  it('keeps the report states inside the same page', () => {
    expect(visible(render(report({ report: null, loading: true })))).toContain('Loading your results');
    expect(visible(render(report({ report: null })))).toContain('Your results will appear after your first assessment.');
  });
  it('labels each radar axis with its score against D1 and opens on the weakest', () => {
    const axes = radarAxes(profile);
    expect(axes.map(axis => axis.label)).toEqual(['Power', 'Speed', 'Agility', 'Ball Control', 'Striking']);
    const html = renderToStaticMarkup(<SkillBenchmarks profile={profile} />);
    const weakest = defaultRadarAxis(axes), label = axes.find(axis => axis.key === weakest)!.label;
    expect(html).toMatch(new RegExp(`aria-pressed="true" aria-label="${label}, \\d+ versus D1"`));
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    const empty = renderToStaticMarkup(<SkillBenchmarks profile={playerProfile([])} />);
    expect(empty).toContain('0/5 recorded'); expect(empty).toContain('aria-label="Speed, no data"');
    expect(empty).not.toContain('stats-radar-athlete');
  });
});
