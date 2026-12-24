import { useEffect, type ReactNode } from 'react';
import { resultText, valueText, type ReportMetric, type ReportState } from '../report';
import type { TechniqueRow } from './reviewed-technique';
import { drills, latestSessions, openingAttempt, sessionScores, titles } from './session-results';
import { reportDate } from './stats-format';
import './results-overview.css';

export type ResultsStatus = 'ready' | 'partial' | 'empty' | 'failed';

type Props = {
  rows: TechniqueRow[];
  report?: ReportState;
  timeZone?: string;
  onAttempt: (row: TechniqueRow) => void;
  onTest: (metric: ReportMetric) => void;
  onBenchmarks?: () => void;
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
  video?: boolean;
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
        {row.video && <svg role="img" aria-label="Video available" width="15" height="15" viewBox="0 0 16 16" fill="currentColor">
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6.5 4.8v6.4l5-3.2z" />
        </svg>}
        {(!date || row.note) && <small>{[row.note, !date && row.date].filter(Boolean).join(' · ')}</small>}
      </span>
      <span className="result-number">{row.value}</span>
    </button>)}
  </section>;
}

function Score({ number, unit }: { number: string; unit: string }) {
  return <strong>{number}<span>{unit.startsWith('/') || unit === '%' ? '' : ' '}{unit}</span></strong>;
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
    </div>)}</div> : <p className="stats-caption">These attempts don’t have comparable measurements. View them individually below.</p>}
  </section>;
}

export default function ResultsOverview({ rows, report, timeZone, onAttempt, onTest, onBenchmarks, summary, stationsReady, stationsFailed, onStatus }: Props) {
  const sessions = latestSessions(rows);
  const technique = drills.flatMap(drill => sessions.filter(s => s.row.drill === drill));
  const mastery = sessions.filter(s => s.row.mastery);
  const athletic = report?.report;
  const tests = athletic?.metrics.map(m => report?.latest?.metrics.find(personal => personal.id === m.id) ?? m)
    .filter(m => valueText(m) || m.status === 'retest') ?? [];
  const hasResults = sessions.length > 0 || tests.length > 0;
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
      video: !set && !!attempt.video,
      open: () => onAttempt(attempt),
    };
  }
  return <>
    {summary && <CoachSummary text={summary} />}
    <div className="results-overview">
      <Group title="Technique Lab" readings={technique.map(drillRow)} />
      <Group title="Ball Mastery" readings={mastery.map(drillRow)} />
      {athletic && <Group title="Athletic Performance" readings={tests.map(metric => {
        const value = valueText(metric);
        const [number, ...unit] = value?.split(' ') ?? [];
        return {
          id: metric.id, label: metric.label, date: reportDate(metric.recordedAtMillis ?? athletic.testDateMillis, timeZone),
          note: metric.status === 'estimate' ? 'Estimate' : undefined,
          value: value ? <Score number={number} unit={unit.join(' ')} /> : resultText(metric),
          open: () => onTest(metric),
        };
      })} />}
    </div>
    {onBenchmarks && !tests.length && !report?.loading &&
      <button type="button" className="stats-text-button" onClick={onBenchmarks}>Skill benchmarks</button>}
    {stationsReady && !hasResults && !report?.loading && !report?.error &&
      <p role="status" className="stats-secondary">No results available yet.</p>}
    {report?.loading && <p className="stats-loading" role="status">Loading performance tests…</p>}
    {report?.error && <p className="stats-caption" role="status">Couldn’t load performance tests. <button className="stats-text-button" type="button" onClick={report.reload}>Try again</button></p>}
  </>;
}
