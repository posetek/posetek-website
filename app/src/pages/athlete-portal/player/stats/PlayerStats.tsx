import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PlayerHeader, TrainingAppLink } from '../PlayerShell';
import { PlayerResultsFeedbackLink } from '../PlayerFeedbackInvitation';
import { showResultsFeedback } from '../feedback-invitation';
import { fullName } from '../../lib/metrics';
import { activeProvisionalEstimates } from '../../../../lib/provisional-estimates';
import type { playerProfile } from '../scoring';
import type { Row } from '../execution';
import type { ReportMetric } from '../report';
import type { PlayerTabProps } from '../workspace';
import SkillBenchmarks from './SkillBenchmarks';
import StatsReport from './StatsReport';
import StationStats from './StationStats';
import type { ResultsStatus } from './ResultsOverview';
import TrainingInvitation from './TrainingInvitation';
import TestPosePlayer from './TestPosePlayer';
import ClubComparison from './ClubComparison';
import { prefetchClubComparison } from './club-comparison';
import { METRIC_TESTS } from './test-comparison';
import { reportDate } from './stats-format';
import { linkedTest } from './review-link';
import type { StatsJourneyHandle } from './use-stats-journey';
import './stats.css';

type Props = PlayerTabProps & {
  reportOnly?: boolean;
  profile: ReturnType<typeof playerProfile>; dataset: Row; timeZone?: string;
  /** "Start a workout now": the workspace opens Workouts with its workout builder up. */
  onStartWorkout?: () => void;
  onOpenFeature?: (open: () => void) => void;
  /** The Stats page journey: the next steps coming into view and a step pressed. */
  journey?: Pick<StatsJourneyHandle, 'nextRef' | 'clicked'>;
};

/**
 * The three next steps offered under the results. Each opens what the workspace already has for
 * it: the Coach tab, My workout plan (the planner when there is no plan yet), and the builder the
 * hub's Build Workout card opens.
 */
const NEXT_STEPS = [
  { key: 'coach', icon: 'forum', title: 'Ask the AI Coach', detail: 'Dive deeper on my results and get help on how to improve' },
  { key: 'plan', icon: 'calendar_month', title: 'Build my 6-week plan', detail: 'Made from your stats and schedule' },
  { key: 'workout', icon: 'directions_run', title: 'Start a workout now', detail: 'Build one and follow along' },
] as const;

type ResultsProps = Pick<Props, 'active' | 'athlete' | 'report' | 'reps' | 'preview' | 'timeZone'> & {
  ctx: Pick<Props['ctx'], 'access' | 'playerId'>;
  go?: Props['go'];
  children?: ReactNode;
  standalone?: boolean;
  onStatus?: (status: ResultsStatus) => void;
};

export function PlayerResults({ ctx, active, go, athlete, report, reps, preview, timeZone, children, standalone = false, onStatus }: ResultsProps) {
  const [picked, setPicked] = useState<{ id: string; latest: boolean }>();
  const playerId = preview || ctx.access === 'shared' || ctx.access === 'preview' ? null : ctx.playerId;
  const self = !!playerId && ctx.access === 'athlete';
  const { hash, pathname, search } = useLocation(), navigate = useNavigate();
  const testLink = playerId && hash.startsWith('#test=') ? hash : '';
  const focusTest = useRef<string | null>(null);
  const [missingTest, setMissingTest] = useState('');
  useEffect(() => {
    if (!active || !testLink || !report.report || report.loading) return;
    let current = true;
    const authorized = report.report.playerId === playerId;
    const match = authorized ? linkedTest(report.report, testLink) : Promise.resolve(undefined);
    match.catch(() => undefined).then(metric => {
      if (!current) return;
      const id = metric && Object.hasOwn(METRIC_TESTS, metric.id) ? metric.id : null;
      if (!id) { setMissingTest(testLink); return; }
      focusTest.current = id;
      setPicked({ id, latest: false });
      navigate({ pathname, search }, { replace: true });
    });
    return () => { current = false; };
  }, [active, playerId, report.report, report.loading, testLink, navigate, pathname, search]);
  useEffect(() => {
    const target = focusTest.current;
    if (!active || testLink || !target) return;
    const card = document.querySelector<HTMLButtonElement>('.stats-score-card[aria-pressed="true"][data-metric="' + target + '"]');
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'center' });
    focusTest.current = null;
  }, [active, testLink, picked]);
  // Until a card is chosen the player shows the first test that has a result.
  const metrics = report.report?.metrics.filter(metric => METRIC_TESTS[metric.id]) ?? [];
  const personal = picked?.latest && report.latest?.metrics.find(metric => metric.id === picked.id);
  const selectedReport = personal ? report.latest : report.report;
  const selected = personal || metrics.find(metric => metric.id === picked?.id) || metrics.find(metric => metric.result) || metrics[0];
  const openTest = (metric: ReportMetric) => {
    if (METRIC_TESTS[metric.id]) setPicked({ id: metric.id, latest: !!report.latest?.metrics.includes(metric) });
  };
  const tested = report.report ? [report.report.teamName, `Tested ${reportDate(report.report.testDateMillis, timeZone)}`].filter(Boolean).join(' · ') : null;
  const showReport = standalone || !playerId || !!(picked && report.report);
  // The club comparison's reads start when Stats opens, not when the report arrives (staff only).
  useEffect(() => {
    if (preview || !ctx.playerId) return;
    prefetchClubComparison({ access: ctx.access, playerId: ctx.playerId, organizationId: athlete?.organizationId || null, teamId: athlete?.teamId || null, gender: athlete?.gender });
  }, [preview, ctx.access, ctx.playerId, athlete?.organizationId, athlete?.teamId, athlete?.gender]);
  const results = showReport && <StatsReport standalone={standalone} report={report} timeZone={timeZone} onOpenTest={openTest} embedded={!go}
    selectedId={selected?.id ?? null} selectedLatest={!!personal}
    // The sample-data preview has no recordings to replay.
    detail={selected && selectedReport && !preview ? <><TestPosePlayer standalone={standalone} metric={selected} report={selectedReport} reps={reps} athlete={athlete}
      access={ctx.access} playerId={ctx.playerId} onAllAttempts={go && (() => go('workouts', { drill: METRIC_TESTS[selected.id].drill, from: standalone ? 'report' : 'stats' }))} />
      {!personal && <ClubComparison metric={selected} access={ctx.access} playerId={ctx.playerId} athlete={athlete} reps={reps} />}</> : null} />;
  if (standalone) return results;
  return <>
    <div className="stats-identity">
      <p className="stats-name">{fullName(athlete)}</p>
    </div>
    {testLink && (report.loading || (report.report && missingTest !== testLink)) ? <p role="status">Opening test…</p> :
    testLink ? <div role="status" className="stats-caption">
      {report.error || 'This test isn’t available in your current report.'}{' '}
      <button type="button" className="stats-text-button" onClick={report.reload}>Try again</button>
      <button type="button" className="stats-text-button" onClick={() => navigate({ pathname, search }, { replace: true })}>View my results</button>
    </div> :
    <StationStats key={ctx.access + ':' + ctx.playerId} active={active} timeZone={timeZone} playerId={playerId}
      report={report} selectTest={metric => { focusTest.current = metric.id; openTest(metric); }} testSelected={!!picked} showSummary={self}
      onStatus={onStatus} invitation={go && self && playerId && <TrainingInvitation playerId={playerId} />}>
      {showReport && tested && <p className="stats-caption">{tested}</p>}
      {children}
      {results}
    </StationStats>}
  </>;
}

export default function PlayerStats({ ctx, active, go, profile, athlete, report, reps, preview, timeZone, reportOnly = false, onStartWorkout, onOpenFeature = open => open(), journey }: Props) {
  const self = !preview && !!ctx.playerId && ctx.access === 'athlete';
  const estimates = activeProvisionalEstimates(ctx.provisionalEstimates, ctx.allResultReps?.() || ctx.allStatsReps());
  const showBenchmarks = !self || profile.axes.some(axis => axis.score !== null) || estimates.length > 0;
  const open = { coach: () => go('coach'), plan: () => go('stats', { screen: 'plan' }), workout: onStartWorkout ?? (() => go('workouts')) };
  const steps = <div className="stats-next-grid" ref={journey?.nextRef}>
    {NEXT_STEPS.map(step => <button key={step.key} type="button" className="stats-next-card" data-next={step.key} data-player-journey={step.key === 'workout' ? 'start_workout' : step.key} onClick={() => onOpenFeature(() => { journey?.clicked(step.key); open[step.key](); })}>
      <span className="material-symbols-outlined" aria-hidden="true">{step.icon}</span>
      <strong>{step.title}</strong><small>{step.detail}</small>
      <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span>
    </button>)}
  </div>;
  if (reportOnly) return <div className="stats-page">
    <PlayerHeader title="Drill report" />
    <PlayerResults standalone ctx={ctx} active={active} go={go} athlete={athlete} report={report} reps={reps} preview={preview} timeZone={timeZone} />
  </div>;
  return <div className="stats-page">
    <PlayerHeader title="Stats">{self && <TrainingAppLink />}</PlayerHeader>
    <PlayerResults ctx={ctx} active={active} go={go} athlete={athlete} report={report} reps={reps} preview={preview} timeZone={timeZone}>
      {showBenchmarks && <SkillBenchmarks profile={profile} estimates={estimates} title={self && !report.report ? 'Athletic Performance' : undefined} />}
    </PlayerResults>
    {self ? <details className="stats-web-options">
      <summary>More on the web</summary>
      {steps}
    </details> : <section className="stats-next" aria-labelledby="stats-next-title">
      <h2 id="stats-next-title" className="stats-section-title">So what do I do with these results?</h2>
      {steps}
    </section>}
    {!self && <section className="v4-card stats-how" aria-labelledby="stats-how-title">
      <h2 id="stats-how-title" className="stats-section-title">How to use PoseTek?</h2>
      <p>PoseTek is your personal assistant for your sport. We use your test results, your position, your coach’s feedback and more to build workouts and plans made for you, ready to follow in the app.</p>
      <p>Each time you retest, PoseTek learns more about what you need and what you’re aiming for, so your training grows with you.</p>
    </section>}
    {showResultsFeedback(ctx.access, profile.totalReps) && <PlayerResultsFeedbackLink />}
  </div>;
}
