import { useEffect, useState, type ReactNode } from 'react';
import { stationSource, type StationSource } from './station-source';
import { techniqueSample, type TechniqueRow } from './reviewed-technique';
import { liveCount, liveSpeed, value, splits, type PassSampleData } from './pass-scene';
import { reportDate } from './stats-format';
import PassReplay, { RunSplits } from './PassReplay';

type Props = {
  playerId: string | null;
  active: boolean;
  athleticResults?: boolean;
  timeZone?: string;
  children: ReactNode;
  demo?: () => Promise<StationSource>;
  initialDrill?: TechniqueRow['drill'];
};

export default function StationStats({ playerId, children, active, athleticResults, timeZone, demo, initialDrill }: Props) {
  const [loaded, setLoaded] = useState<{ source: StationSource; rows: TechniqueRow[] }>();
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  const [technique, setTechnique] = useState<boolean>();
  const [drill, setDrill] = useState(initialDrill);
  const [selection, setSelection] = useState<string>();
  useEffect(() => {
    if (!playerId || !active) return;
    let current = true, unsubscribe: (() => void) | undefined;
    async function load(player: string) {
      const source = demo ? await demo() : stationSource(player);
      if (!current) return;
      unsubscribe = source.onSessionEnd?.(() => { current = false; setLoaded(undefined); });
      const rows = await source.results();
      if (current) { setFailed(false); setLoaded({ source, rows }); }
    }
    load(playerId).catch(() => { if (current) { setLoaded(undefined); setFailed(true); } });
    return () => { current = false; unsubscribe?.(); setLoaded(undefined); };
  }, [playerId, active, retry, demo]);

  const rows = active ? loaded?.rows ?? [] : [];
  const selected = rows.find(item => item.drill === drill) ?? rows[0];
  const choices = rows.filter(item => item.drill === selected?.drill);
  const row = choices.find(item => item.id === selection) ?? selected;
  if (!row || !loaded) return <>
    {failed && <div className="stats-caption" role="status">Couldn’t load technique results.{' '}
      <button type="button" className="stats-text-button" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Retry</button>
    </div>}
    {demo ? !failed && <p role="status">{loaded ? 'No reviewed results available.' : 'Loading reviewed results…'}</p> : children}
  </>;
  const showTechnique = technique ?? !athleticResults;
  const run = row.drill === 'dribbling';
  const graded = choices.filter(item => item.event === row.event && item.hit !== null);
  return <>
    <div className="station-picker" role="group" aria-label="Station">
      <button type="button" aria-pressed={showTechnique} onClick={() => setTechnique(true)}>Technique</button>
      <button type="button" aria-pressed={!showTechnique} onClick={() => setTechnique(false)}>Athletic Performance</button>
    </div>
    {showTechnique && choices.length < rows.length && <div className="station-picker" role="group" aria-label="Drill">
      <button type="button" aria-pressed={!run} onClick={() => { setDrill('passing'); setSelection(undefined); }}>Passing</button>
      <button type="button" aria-pressed={run} onClick={() => { setDrill('dribbling'); setSelection(undefined); }}>Dribbling</button>
    </div>}
    {showTechnique ? <section className="stats-pose pass-sample" aria-label={run ? 'Reviewed dribbling' : 'Reviewed passing'}>
      <div className="pass-title">
        <div><h2 className="stats-section-title">{run ? 'Dribbling' : 'Passing'}</h2><span>Reviewed · {reportDate(row.recordedAt, timeZone)}</span></div>
        {choices.length > 1 ? <select aria-label={run ? 'Choose a run' : 'Choose a pass'} value={row.id} onChange={event => setSelection(event.target.value)}>
          {choices.map(item => <option key={item.id} value={item.id}>
            {attemptLabel(item)} · {new Date(item.recordedAt).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' })}
          </option>)}
        </select> : <strong>{attemptLabel(row)}</strong>}
      </div>
      <Attempt key={[row.id, row.take, row.replay?.generation, row.video?.generation].join(':')} source={loaded.source} row={row} />
      {graded.length > 0 && <p className="stats-caption">Gates hit this session · {graded.filter(item => item.hit).length} of {graded.length} graded</p>}
    </section> : children}
  </>;
}

function attemptLabel(row: TechniqueRow) {
  if (import.meta.env.DEV && row.drill === 'dribbling' && row.player === 'demo-player' && row.take === 'demo-run-11') return 'Run 11';
  return (row.drill === 'dribbling' ? 'Run ' : 'Rep ') + row.number;
}

function Attempt({ source, row }: { source: StationSource; row: TechniqueRow }) {
  const [retry, setRetry] = useState(0);
  const [media, setMedia] = useState<{ rep: PassSampleData | null; movie?: string }>();
  useEffect(() => {
    let current = true, url: string | undefined;
    const replay = row.replay ? source.replay(row).then(text => techniqueSample(row, text, source.reviews?.[row.drill])).catch(() => null) : null;
    const camera = row.video ? source.camera(row).catch(() => null) : null;
    Promise.all([replay, camera]).then(([rep, clip]) => {
      if (!current) return;
      if (clip) url = URL.createObjectURL(clip);
      setMedia({ rep, movie: url });
    });
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  }, [source, row, retry]);

  const { rep, movie } = media ?? {};
  const run = row.drill === 'dribbling';
  const Readings = run ? RunReadings : PassReadings;
  const track = rep?.track;
  return <>
    {!media && <p className="stats-caption" role="status">Loading replay…</p>}
    {media && ((row.replay && !rep?.track) || (row.video && !movie)) &&
      <button type="button" className="stats-text-button" onClick={() => { setMedia(undefined); setRetry(n => n + 1); }}>Some media is unavailable · Retry</button>}
    {rep && track ? <PassReplay rep={rep} track={track} movie={movie} reviewed
      progress={run ? (time, d1, jump) => <>
        <div className="pass-readings reviewed-readings" aria-label="Live dribbling">
          {column('Speed now', value(liveSpeed(track, time), 'm/s'), d1 && value(liveSpeed(d1.track, time), 'm/s'))}
          {column('Touches · est.', liveCount(track, time), d1 && liveCount(d1.track, time))}
        </div>
        {rep.lap && <RunSplits lap={rep.lap} time={time} jump={jump} />}
      </> : undefined}
      metrics={(d1, gap) => <Readings row={row} rep={rep} d1={d1} gap={gap} />} /> : <>
      {movie ? <video aria-label={run ? 'Run recording' : 'Pass recording'} controls playsInline src={movie} /> :
        !row.replay && !row.video && <p className="stats-caption">No recording available for this {run ? 'run' : 'pass'}.</p>}
      <Readings row={row} />
    </>}
  </>;
}

function score(n?: number | null) { return n == null ? 'Ungraded' : Math.round(n) + ' / 100'; }

function column(label: string, reading: string, other?: string) {
  return <span><small>{label}</small><strong>{reading}</strong>{other && <small>D1 {other}</small>}</span>;
}

type ReadingsProps = {
  row: TechniqueRow; rep?: PassSampleData; d1?: PassSampleData['reference']; gap?: number | null;
};

function RunReadings({ row, rep, d1 }: ReadingsProps) {
  const lap = rep?.lap;
  const estimated = row.courseTime == null && !!lap;
  return <div className="pass-metrics">
    <div className="pass-readings reviewed-readings">
      {column(estimated ? 'Lap · est.' : 'Course time', value(row.courseTime ?? rep?.metrics.time, 's'), d1 && value(d1.metrics.time, 's'))}
      {column('Median speed', value(row.speed, 'm/s'), d1 && value(d1.metrics.speed, 'm/s'))}
      {column('Touches · est.', String(row.touchCount ?? '—'), d1 && String(d1.lap?.touches?.length ?? '—'))}
    </div>
    {row.efficiency != null && <strong>Path efficiency · {row.efficiency.toFixed(1)}%</strong>}
    <details>
      <summary>Run details</summary>
      {import.meta.env.DEV && d1 && <small>Run 11 and D1 run 10 start together at box entry. D1 turns close to the inner cone.</small>}
      {lap && <>
        <small>Tap a split to jump there. Each time is measured from box entry.</small>
        <table aria-label="Estimated dribbling splits">
          <thead><tr><th>Split</th><th>This run</th>{d1 && <th>D1</th>}</tr></thead>
          <tbody className="run-rows">{splits.map(([key, label]) => <tr key={key}>
            <th scope="row">{label}</th><td>{value(lap[key] - lap.start, 's')}</td>
            {d1?.lap && <td>{value(d1.lap[key] - d1.lap.start, 's')}</td>}
          </tr>)}</tbody>
        </table>
        {rep.metrics.clearance != null && <small>{rep.side} turn · {value(rep.metrics.clearance, 'm')} clearance</small>}
      </>}
      <small>Live speed tracks horizontal body movement. Median speed summarizes the run. Gaps hide the ball or speed until tracking resumes.</small>
      {row.efficiency == null && <small>{estimated ? 'The checkpoints are estimates, so path efficiency is ungraded.'
        : 'Path efficiency requires a confirmed course and reliable body tracking.'}</small>}
    </details>
  </div>;
}

export function PassReadings({ row, rep, d1, gap }: ReadingsProps) {
  const x = row.crossingX;
  const offset = x == null ? null : Math.abs(Math.abs(x) - 1.25);
  const manual = row.interval == null && rep?.manual;
  function split(label: string, key: 'time' | 'control' | 'flight') {
    return <tr><th scope="row">{label}</th><td>{value(rep?.metrics[key], 's')}</td>
      {d1 && <td>{value(d1.metrics[key], 's')}</td>}</tr>;
  }
  return <div className="pass-metrics">
    <div className="pass-readings reviewed-readings">
      {column('Touch to pass', manual ? manual + ' s' : value(row.interval, 's'), d1 && (d1.manual ? d1.manual + ' s' : '—'))}
      {column('Ball speed', value(row.speed, 'm/s'), d1 && value(d1.metrics.speed, 'm/s'))}
      {column('Accuracy', score(row.accuracy), d1 && score(d1.metrics.accuracy))}
    </div>
    {manual && <small>Touch to pass is a hand-timed range.</small>}
    <details>
      <summary>Pass details</summary>
      <small><b>{row.hit == null ? 'Gate ungraded' : row.hit ? 'Gate hit' : 'Gate missed'}</b></small>
      {x != null && offset != null && <small>{x < 0 ? 'Left' : 'Right'} gate · {value(offset, 'm')} from center
        {' · '}{value(Math.abs(.39 - offset), 'm')} {offset < .39 ? 'inside' : 'outside'} the gate</small>}
      {rep?.metrics.time != null && <table aria-label="Passing measurements">
        <thead><tr><th>Timing</th><th>This pass</th>{d1 && <th>D1</th>}</tr></thead>
        <tbody>{split('Box to gate', 'time')}{split('Entry to kick', 'control')}{split('Kick to gate', 'flight')}</tbody>
      </table>}
      {d1 && <small>{import.meta.env.DEV && 'Trial pass 3 · D1 pass 2 · '}Aligned at box entry</small>}
      {gap != null && <small>Hip gap now · {value(gap, 'm')}</small>}
      <small>Accuracy starts at 100. Each meter from the nearer gate center costs 80 points. A confirmed miss costs 50 more.</small>
      <small>An unclear crossing stays ungraded and is excluded from the hit rate.</small>
    </details>
  </div>;
}
