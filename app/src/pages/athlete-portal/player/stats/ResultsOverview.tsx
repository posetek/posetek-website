import { Children, useEffect, type ReactNode } from 'react';
import { resultText, valueText, type ReportMetric, type ReportState } from '../report';
import type { TrialComparison } from './trial-comparison';
import type { TechniqueRow } from './reviewed-technique';
import { drills, latestSessions, openingAttempt, sessionScores, titles } from './session-results';
import { reportDate } from './stats-format';
import './results-overview.css';

export type ResultsStatus = 'ready' | 'partial' | 'empty' | 'failed';

type Props = {
  rows: TechniqueRow[];
  trials?: TrialComparison[];
  report?: ReportState;
  timeZone?: string;
  onAttempt: (row: TechniqueRow) => void;
  onTest?: (metric: ReportMetric) => void;
  children?: ReactNode;
  summary?: string | null;
  stationsReady?: boolean;
  stationsFailed?: boolean;
  onStatus?: (status: ResultsStatus) => void;
};

type Reading = {
  id: string;
  label: string;
  date: string;
  note?: string;
  value: ReactNode;
  open: () => void;
};

function Group({ title, readings }: { title: string; readings: Reading[] }) {
  if (!readings.length) return null;
  const date = readings.every(r => r.date === readings[0].date) ? readings[0].date : null;
  return <section className="v4-card results-group" aria-label={title}>
    <header><h2>{title}</h2>{date && <small>{date}</small>}</header>
    {readings.map(row => <button type="button" key={row.id} onClick={row.open}>
      <span className="result-name">{row.label}
        {(!date || row.note) && <small>{[row.note, !date && row.date].filter(Boolean).join(' · ')}</small>}
      </span>
      <span className="result-number">{row.value}</span>
    </button>)}
  </section>;
}

function Score({ number, unit }: { number: string; unit: string }) {
  return <strong>{number}<span>{unit.startsWith('/') || unit === '%' ? '' : ' '}{unit}</span></strong>;
}

function TrialReadings({ trials, timeZone, onAttempt }: Required<Pick<Props, 'trials' | 'onAttempt'>> & Pick<Props, 'timeZone'>) {
  const ordered = drills.flatMap(drill => trials.filter(item => item.row.drill === drill));
  return <section className="v4-card trial-readings" aria-label="You vs. D1">
    <h2>You vs. D1</h2>
    <p>Each drill uses one recorded Division I trial.</p>
    <table aria-label="Technique comparison">
      <thead><tr><th scope="col">Measurement</th><th scope="col">You</th><th scope="col">D1 trial</th></tr></thead>
      <tbody>{ordered.map(({ row, label, unit, player, trial }) =>
        <tr key={row.id}>
          <th scope="row">
            <button type="button" onClick={() => onAttempt(row)}>
              {label}<small>Attempt {row.number} · {reportDate(row.recordedAt, timeZone)}</small>
            </button>
          </th>
          <td><Score number={player.toFixed(2)} unit={unit} /></td>
          <td><Score number={trial.toFixed(2)} unit={unit} /></td>
        </tr>)}</tbody>
    </table>
  </section>;
}

function CoachSummary({ text }: { text: string }) {
  // The coaching import stores one line. Only an explicit leading bullet marks a list.
  const notes = text.startsWith('• ') ? text.slice(2).split(' • ') : null;
  return <section className="v4-card coach-summary" aria-labelledby="coach-summary-title">
    <header><h2 id="coach-summary-title">From your coach</h2></header>
    {notes && notes.every(note => note.trim())
      ? <ul>{notes.map((note, index) => <li key={index}>{note}</li>)}</ul>
      : <p>{text}</p>}
  </section>;
}

export function SessionReadings({ session }: { session: TechniqueRow[] }) {
  const scores = sessionScores(session);
  return <section className="session-readings" aria-label="Session averages">
    <h2>{titles[session[0].drill]} <span>Session average · {session.length} attempts</span></h2>
    {scores.length ? <div>{scores.map(score => <div key={score.label}>
      <small>{score.label}</small>
      <Score {...score} />
      {score.count < session.length && <small>From {score.count} of {session.length}</small>}
    </div>)}</div> : <p className="stats-caption">These attempts don’t have comparable measurements. Choose an attempt to see its results.</p>}
  </section>;
}

export default function ResultsOverview({ rows, trials, report, timeZone, onAttempt, onTest, children, summary, stationsReady, stationsFailed, onStatus }: Props) {
  const sessions = latestSessions(rows);
  const technique = drills.flatMap(drill => sessions.filter(s => s.row.drill === drill));
  const mastery = sessions.filter(s => s.row.mastery);
  const athletic = report?.report;
  const tests = athletic?.metrics.map(m => report?.latest?.metrics.find(personal => personal.id === m.id) ?? m)
    .filter(m => valueText(m)?.trim() || m.status === 'retest') ?? [];
  const hasScores = tests.some(metric => metric.status !== 'retest');
  // A scored benchmark can exist on its own. Skip the empty report slots.
  const hasResults = sessions.length > 0 || hasScores || Children.toArray(children).length > 0;
  useEffect(() => {
    if (!onStatus || report?.loading || (!stationsReady && !stationsFailed)) return;
    if (stationsFailed || report?.error) onStatus(hasResults ? 'partial' : 'failed');
    else onStatus(hasResults ? 'ready' : 'empty');
  }, [hasResults, stationsReady, stationsFailed, report?.loading, report?.error, onStatus]);
  function drillRow({ row, session }: typeof sessions[number]): Reading {
    const set = row.mastery;
    const attempt = openingAttempt(session, row);
    const scores = sessionScores(session);
    const score = set ? { number: String(set.count), unit: set.unit, label: set.seconds + ' s set', count: 1, average: false }
      : row.drill === 'passing' ? scores.find(s => s.label === 'Accuracy') ?? scores[0] : scores[0];
    const attempts = !set && session.length > 1;
    const metric = attempts && score?.average ? 'Avg. ' + score.label.toLowerCase() : score?.label;
    const count = score && score.count < session.length
      ? score.count + ' of ' + session.length + ' graded' : session.length + ' attempts';
    return {
      id: row.id, label: set?.title ?? titles[row.drill], date: reportDate(row.recordedAt, timeZone),
      note: [metric, attempts && count].filter(Boolean).join(' · '),
      value: score ? <Score {...score} /> : 'View attempts',
      open: () => onAttempt(attempt),
    };
  }
  return <>
    {!!trials?.length && <TrialReadings trials={trials} onAttempt={onAttempt} timeZone={timeZone} />}
    {summary && <CoachSummary text={summary} />}
    <div className="results-overview">
      <Group title="Technique Lab" readings={technique.map(drillRow)} />
      {athletic && hasScores && <Group title="Athletic Performance" readings={tests.map(metric => {
        const value = valueText(metric);
        const [number, ...unit] = value?.split(' ') ?? [];
        return {
          id: metric.id, label: metric.label, date: reportDate(metric.recordedAtMillis ?? athletic.testDateMillis, timeZone),
          note: metric.status === 'estimate' ? 'Estimate' : undefined,
          value: value ? <Score number={number} unit={unit.join(' ')} /> : resultText(metric),
          open: () => onTest?.(metric),
        };
      })} />}
      {children}
      <Group title="Ball Mastery" readings={mastery.map(drillRow)} />
    </div>
    {stationsReady && !hasResults && !report?.loading && !report?.error &&
      <p role="status" className="stats-secondary">No results available yet.</p>}
    {report?.loading && <p className="stats-loading" role="status">Loading performance tests…</p>}
    {report?.error && <p className="stats-caption" role="status">Couldn’t load performance tests. <button className="stats-text-button" type="button" onClick={report.reload}>Try again</button></p>}
  </>;
}
