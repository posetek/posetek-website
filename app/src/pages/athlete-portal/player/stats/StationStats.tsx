import { useEffect, useState, type ReactNode } from 'react';
import { stationSource, type StationSource } from './station-source';
import { passSample, type PassRow } from './reviewed-pass';
import { value, type PassSampleData } from './pass-scene';
import { reportDate } from './stats-format';
import PassReplay from './PassReplay';

type Props = {
  playerId: string | null;
  active: boolean;
  athleticResults?: boolean;
  timeZone?: string;
  children: ReactNode;
  demo?: () => Promise<StationSource>;
};

export default function StationStats({ playerId, children, active, athleticResults, timeZone, demo }: Props) {
  const [loaded, setLoaded] = useState<{ source: StationSource; rows: PassRow[] }>();
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  const [technique, setTechnique] = useState<boolean>();
  const [selection, setSelection] = useState<string>();
  useEffect(() => {
    if (!playerId || !active) return;
    let current = true, unsubscribe: (() => void) | undefined;
    async function load(player: string) {
      const source = demo ? await demo() : stationSource(player);
      if (!current) return;
      unsubscribe = source.onSessionEnd?.(() => { current = false; setLoaded(undefined); });
      const rows = await source.passes();
      if (current) { setFailed(false); setLoaded({ source, rows }); }
    }
    load(playerId).catch(() => { if (current) { setLoaded(undefined); setFailed(true); } });
    return () => { current = false; unsubscribe?.(); setLoaded(undefined); };
  }, [playerId, active, retry, demo]);

  const rows = active ? loaded?.rows ?? [] : [];
  const row = rows.find(item => item.id === selection) ?? rows[0];
  if (!row || !loaded) return <>
    {failed && <div className="stats-caption" role="status">Couldn’t load passing results.{' '}
      <button type="button" className="stats-text-button" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Retry</button>
    </div>}
    {demo ? !failed && <p role="status">{loaded ? 'No reviewed passes available.' : 'Loading reviewed pass…'}</p> : children}
  </>;
  const passing = technique ?? !athleticResults;
  const graded = rows.filter(item => item.event === row.event && item.hit !== null);
  return <>
    <div className="station-picker" role="group" aria-label="Station">
      <button type="button" aria-pressed={passing} onClick={() => setTechnique(true)}>Technique</button>
      <button type="button" aria-pressed={!passing} onClick={() => setTechnique(false)}>Athletic Performance</button>
    </div>
    {passing ? <section className="stats-pose pass-sample" aria-label="Reviewed passing">
      <div className="pass-title">
        <div><h2 className="stats-section-title">Passing</h2><span>Reviewed · {reportDate(row.recordedAt, timeZone)}</span></div>
        {rows.length > 1 ? <select aria-label="Choose a pass" value={row.id} onChange={event => setSelection(event.target.value)}>
          {rows.map(item => <option key={item.id} value={item.id}>
            Rep {item.number} · {new Date(item.recordedAt).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' })}
          </option>)}
        </select> : <strong>Rep {row.number}</strong>}
      </div>
      <Attempt key={[row.id, row.take, row.replay?.generation, row.video?.generation].join(':')} source={loaded.source} row={row} />
      {graded.length > 0 && <p className="stats-caption">Gates hit this session · {graded.filter(item => item.hit).length} of {graded.length} graded</p>}
    </section> : children}
  </>;
}

function Attempt({ source, row }: { source: StationSource; row: PassRow }) {
  const [retry, setRetry] = useState(0);
  const [media, setMedia] = useState<{ rep: PassSampleData | null; movie?: string }>();
  useEffect(() => {
    let current = true, url: string | undefined;
    const replay = row.replay ? source.replay(row).then(text => passSample(row, text, source.review)).catch(() => null) : null;
    const camera = row.video ? source.camera(row).catch(() => null) : null;
    Promise.all([replay, camera]).then(([rep, clip]) => {
      if (!current) return;
      if (clip) url = URL.createObjectURL(clip);
      setMedia({ rep, movie: url });
    });
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  }, [source, row, retry]);

  const { rep, movie } = media ?? {};
  return <>
    {!media && <p className="stats-caption" role="status">Loading replay…</p>}
    {media && ((row.replay && !rep?.track) || (row.video && !movie)) &&
      <button type="button" className="stats-text-button" onClick={() => { setMedia(undefined); setRetry(n => n + 1); }}>Some media is unavailable · Retry</button>}
    {rep?.track ? <PassReplay rep={rep} track={rep.track} movie={movie} reviewed
      metrics={(d1, gap) => <PassReadings row={row} rep={rep} d1={d1} gap={gap} />} /> : <>
      {movie ? <video aria-label="Pass recording" controls playsInline src={movie} /> :
        !row.replay && !row.video && <p className="stats-caption">No recording available for this pass.</p>}
      <PassReadings row={row} />
    </>}
  </>;
}

function score(n?: number | null) { return n == null ? 'Ungraded' : Math.round(n) + ' / 100'; }

export function PassReadings({ row, rep, d1, gap }: {
  row: PassRow; rep?: PassSampleData; d1?: PassSampleData['reference']; gap?: number | null;
}) {
  const x = row.crossingX;
  const offset = x == null ? null : Math.abs(Math.abs(x) - 1.25);
  const manual = row.interval == null && rep?.manual;
  function column(label: string, reading: string, other: string) {
    return <span><small>{label}</small><strong>{reading}</strong>{d1 && <small>D1 {other}</small>}</span>;
  }
  function split(label: string, key: 'time' | 'control' | 'flight') {
    return <tr><th scope="row">{label}</th><td>{value(rep?.metrics[key], 's')}</td>
      {d1 && <td>{value(d1.metrics[key], 's')}</td>}</tr>;
  }
  return <div className="pass-metrics">
    <div className="pass-readings reviewed-readings">
      {column('Touch to pass', manual ? manual + ' s' : value(row.interval, 's'), d1?.manual ? d1.manual + ' s' : '—')}
      {column('Ball speed', value(row.speed, 'm/s'), value(d1?.metrics.speed, 'm/s'))}
      {column('Accuracy', score(row.accuracy), score(d1?.metrics.accuracy))}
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
