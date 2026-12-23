import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { coachWorkspacePath } from '../../../lib/coach-navigation';
import { loadCoachTraining, type Training } from './coach-training';
import { fullName } from '../lib/metrics';
import { blockDoseLine } from '../lib/training';
import { StaffTrainingPlans } from '../views/StaffTrainingView';
import type { PortalContext } from '../views/shared';
import type { Row } from './execution';
import PlayerShell from './PlayerShell';
import { useAthleteTestReport } from './report';
import { playerProfile } from './scoring';
import PlayerStats from './stats/PlayerStats';
import { playerRoute, playerSearch, type PlayerGo } from './workspace';
import { HistoryList } from './workouts/HistoryAndSaved';
import { TestAttempts } from './workouts/PlayerWorkouts';
import { usePlayerBenchmarks } from './use-player-benchmarks';
import './coach-review.css';

type ReviewTab = 'stats' | 'workouts';

export function CoachReviewShell({ name, tab, onTab, children, orgId, teamId }: {
  name: string; orgId?: string; teamId?: string; tab: ReviewTab; onTab: (next: ReviewTab) => void; children: ReactNode;
}) {
  return <div data-clarity-mask="true"><PlayerShell activeView={tab} hideDock className="coach-review">
    <header className="review-header">
      <div className="review-context">
        <a href={orgId ? coachWorkspacePath('', { view: 'profiles', orgId, teamId }) : '/insights'}><span aria-hidden="true">←</span> Back to roster</a>
        <span>Coach view · Read only</span>
      </div>
      <div className="review-identity">
        <h1>{name}</h1>
        <div role="group" aria-label="Player profile">
          <button type="button" aria-pressed={tab === 'stats'} onClick={() => onTab('stats')}>Stats</button>
          <button type="button" aria-pressed={tab === 'workouts'} onClick={() => onTab('workouts')}>Workouts</button>
        </div>
      </div>
    </header>
    {children}
  </PlayerShell></div>;
}

export function CoachTrainingSummary({ plans, logs, sessions, published }: Training) {
  return <div className="review-training">
    <section className="v4-card">
      <h2>Training plan</h2>
      {plans.length ? <StaffTrainingPlans plans={plans} logs={logs} /> : <p className="muted-copy">No training plan yet.</p>}
    </section>
    {published.length > 0 && <section className="v4-card">
      <h2>Published workouts</h2>
      {published.map(workout => <details key={workout.id}>
        <summary>{workout.title || 'Personal workout'}</summary>
        {Array.isArray(workout.blocks) && workout.blocks.map((block: Row, index: number) =>
          <p key={block.blockId || index}><strong>{block.name || 'Drill'}</strong> {blockDoseLine(block)}</p>)}
      </details>)}
    </section>}
    <section className="v4-card">
      <h2>Workout history</h2>
      {logs.length || sessions.length
        ? <HistoryList logs={logs} sessions={sessions} planId={plans.find(plan => plan.status === 'active')?.id ?? null} loading={false} error="" />
        : <p className="muted-copy">No workouts or free sessions logged yet.</p>}
    </section>
  </div>;
}

function CoachTraining({ playerId }: { playerId: string }) {
  const [data, setData] = useState<Training | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    loadCoachTraining(playerId).then(value => { if (current) setData(value); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [playerId, attempt]);
  if (failed) return <p role="alert">Couldn’t load training records.{' '}
    <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Try again</button>
  </p>;
  return data ? <CoachTrainingSummary {...data} /> : <p role="status">Loading workouts…</p>;
}

// Selected by the authorized role, never by a URL flag. Private player tabs
// and their stores stay unmounted even for a pasted personal deep link.
export default function CoachReview({ ctx, reps }: { ctx: PortalContext; reps: Record<string, Row[]> }) {
  const location = useLocation(), navigate = useNavigate();
  const route = playerRoute(location.search);
  const test = route.screen === 'test';
  const tab = route.view === 'workouts' && !test ? 'workouts' : 'stats';
  const report = useAthleteTestReport(ctx.playerId, false);
  const dataset = usePlayerBenchmarks(false);
  const go: PlayerGo = (view, to = {}) => {
    navigate({ pathname: location.pathname, search: playerSearch(location.search, view, to) }, { replace: to.replace });
    window.scrollTo({ top: 0 });
  };
  return <CoachReviewShell name={fullName(ctx.athlete)} tab={tab} onTab={go}
    orgId={ctx.athlete.organizationId} teamId={ctx.athlete.teamId}>
    {test ? <TestAttempts ctx={ctx} route={route} go={go} back={() => go('stats')} reps={reps} />
      : tab === 'workouts' ? <CoachTraining playerId={ctx.playerId!} />
      : <PlayerStats ctx={ctx} active athlete={ctx.athlete} go={go} reps={reps} report={report} preview={false}
          profile={playerProfile(ctx.allStatsReps(), ctx.athlete, dataset)} dataset={dataset} />}
  </CoachReviewShell>;
}
