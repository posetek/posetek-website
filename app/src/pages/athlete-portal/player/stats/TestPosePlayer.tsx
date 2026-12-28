import { useEffect, useMemo, useState } from 'react';
import type { PoseShadow } from '../../../home/use-pose-demo';
import RepStage from './RepStage';
import { auth } from '../../../../lib/firebase';
import { drillByKey } from '../../lib/drills';
import type { Access } from '../../lib/loaders';
import { averageText, valueText } from '../report';
import type { AthleteTestReport, ReportMetric } from '../report';
import type { Row } from '../execution';
import { alignShadow, reportAverageMeters, shadowClock, teamReference } from './rep-sequence';
import type { RepReplay } from './rep-sequence';
import { METRIC_TESTS, bestRep, comparisonRows, loadTeamComparison } from './test-comparison';
import type { TeamComparison } from './test-comparison';
import { medianReplay, repReplay, teamShadow, warmStatsReplays } from './test-replay';

const STANDING_WORDS = { better: 'better than the team', worse: 'behind the team', level: 'level with the team' } as const;

type Props = {
  metric: ReportMetric;
  report: AthleteTestReport;
  /** In the standalone report the score card already shows both headline figures. */
  standalone?: boolean;
  reps: Record<string, Row[]>;
  athlete: Row;
  access: Access;
  playerId: string | null;
  /** Opens the test's full results page (every session and rep). */
  onAllAttempts?: () => void;
};

/**
 * The athlete's best rep, with an optional synchronized recording. Runs show the median
 * athlete as a shadow and jumps show a team average line when the report includes one.
 */
export default function TestPosePlayer({ reps, ...props }: Props) {
  const { metric, report, playerId, access } = props;
  const rep = useMemo(() => bestRep(metric, reps, report.testDateMillis), [metric, reps, report.testDateMillis]);
  // Only warm other tests while the athlete is actually looking at the athletic report.
  const repCount = Object.values(reps).reduce((sum, list) => sum + (list?.length ?? 0), 0);
  useEffect(() => {
    if (playerId) void warmStatsReplays(report, reps, access, playerId);
    // Reps is replaced on every refresh. The replay cache reuses existing results.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.playerId, report.testDateMillis, repCount, playerId, access]);
  if (report.playerId !== playerId) return null;
  return <RepDetail key={JSON.stringify([playerId, access, props.athlete?.organizationId, props.athlete?.teamId, report.kind, report.testDateMillis,
    metric.id, metric.status, metric.recordedAtMillis, metric.result, metric.count, metric.average, rep?.id, rep?.resultStatus?.revisionId])}
    {...props} rep={rep} />;
}

function RepDetail({ metric, report, rep, athlete, access, playerId, onAllAttempts, standalone }: Omit<Props, 'reps'> & { rep: Row | null }) {
  const test = METRIC_TESTS[metric.id], drill = drillByKey(test?.drill);
  // undefined while loading; null when the rep has nothing to replay.
  const [own, setOwn] = useState<RepReplay | null | undefined>(undefined), [error, setError] = useState(false);
  const [team, setTeam] = useState<TeamComparison | null>(null);
  const repId = rep ? String(rep.id) : null, event = report.kind === 'event', shadowed = teamShadow(drill.key);
  useEffect(() => {
    if (!rep || !playerId) return;
    let alive = true;
    const viewer = auth.currentUser?.uid;
    const unsubscribe = auth.onAuthStateChanged(user => {
      if (viewer !== user?.uid) { alive = false; setOwn(null); }
    });
    repReplay(drill, rep, access, playerId).then(replay => { if (alive) setOwn(replay); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; unsubscribe(); };
    // One load per rep: the rep object is replaced on every results refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repId, drill.key, access, playerId]);
  useEffect(() => {
    // Vertical jump uses only the reported headline average, already on its card.
    if (!event || !playerId || drill.key === 'jump' || access === 'shared' || access === 'preview') return;
    let alive = true;
    void loadTeamComparison(metric, report, athlete, playerId).then(comparison => {
      if (alive) setTeam(comparison);
    }).catch(() => { /* The scorecard comparison is available independently. */ });
    return () => { alive = false; };
    // Report/athlete records can refresh without changing this detail's scope or chosen result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId, access, event, drill.key, metric.id, metric.status, metric.recordedAtMillis, metric.result, metric.average,
    metric.count, report.testDateMillis, athlete?.organizationId, athlete?.teamId]);
  const shadow = useMemo(() => own ? medianReplay(drill, team?.median ?? null) : null, [drill, own, team]);
  const ghost = useMemo<PoseShadow | null>(() => shadowed && own && shadow ? { sequence: alignShadow(own, shadow), frameFor: shadowClock(own, shadow) } : null, [shadowed, own, shadow]);
  const headlineAverage = event && (metric.count ?? 0) >= 5 ? averageText(metric) : null;
  // The jump reference line uses the average already printed on the score card.
  const reference = useMemo(() => own && event && headlineAverage ? teamReference(own, reportAverageMeters(metric), standalone ? 'Team avg' : `Team avg ${headlineAverage}`) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [own, event, headlineAverage, metric.average, metric.count, standalone]);
  const cardValue = valueText(metric);
  const comparison = comparisonRows(metric, rep, own?.metadata ?? {}, team, headlineAverage);
  // Each drill starts with its headline measurement, followed by any recorded splits.
  const headline = standalone ? comparison[0] : null;
  const rows = standalone ? comparison.slice(1) : comparison;
  const compared = rows.some(row => row.average);
  return <section className="stats-pose" aria-label={`${metric.label} replay`} data-metric={metric.id}>
    <div className="stats-pose-head">
      <h3>{metric.label}</h3>
      {ghost && <span className="stats-pose-key"><i className="you" />You<i className="median" />{team?.median?.status === 'estimate' ? 'Team median (estimate)' : 'Team median'}</span>}
    </div>
    {headline?.difference && <p className="stats-caption stats-pose-difference" data-standing={headline.standing}>
      <strong>{headline.difference}</strong> vs team average
    </p>}
    {!rep ? <p className="stats-subheadline">{cardValue ? 'Replay unavailable for this result.' : 'No recorded attempt for this test yet.'}</p>
      : error ? <p className="stats-subheadline">This attempt could not be opened.</p>
        : own === undefined ? <p className="stats-loading" role="status"><span className="stats-spinner" aria-hidden="true" />Loading the replay</p>
          : own === null ? <p className="stats-subheadline">This attempt has no replay yet.</p>
            : <RepStage key={`${metric.id}:${repId}`} replay={own} shadow={ghost} reference={reference} label={metric.label} />}
    {rows.length > 0 && (metric.id !== 'jump' || own?.resultMeters == null || compared) && <div className={`stats-splits${compared ? ' compared' : ''}`} role="table" aria-label={`${metric.label} numbers`}>
      <div role="row" className="stats-splits-head">
        <span role="columnheader"><span className="stats-sr-only">Measure</span></span><span role="columnheader">You</span>
        {compared && <><span role="columnheader">Team avg</span><span role="columnheader">Diff</span></>}
      </div>
      {rows.map(row => <div role="row" key={row.label} data-standing={row.standing ?? undefined}>
        <span role="rowheader">{row.label}</span>
        <strong role="cell">{row.mine ?? '—'}</strong>
        {compared && <>
          <span role="cell" className="stats-split-team">{row.average ?? '—'}</span>
          <span role="cell">{row.difference && <span className="stats-split-diff">{row.difference}<span className="stats-sr-only">, {STANDING_WORDS[row.standing!]}</span></span>}</span>
        </>}
      </div>)}
    </div>}
    {rep && onAllAttempts && <button type="button" className="stats-text-button stats-pose-all" data-player-journey="results" onClick={onAllAttempts}>All attempts<span className="material-symbols-outlined" aria-hidden="true">chevron_right</span></button>}
  </section>;
}
