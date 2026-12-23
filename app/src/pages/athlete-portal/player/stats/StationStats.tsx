import { useEffect, useState, type ReactNode } from 'react';
import { stationSource, type Peer, type StationSource } from './station-source';
import { techniqueSample, type TechniqueRow } from './reviewed-technique';
import { liveCount, liveSpeed, value, splits, type PassSampleData } from './pass-scene';
import { practiceFocus } from './practice-focus';
import { reportDate } from './stats-format';
import MovementDetails from './MovementDetails';
import PassReplay, { RunSplits } from './PassReplay';

const drills = ['passing', 'dribbling', 'shooting'] as const;
const titles = { passing: 'Passing', dribbling: 'Dribbling', shooting: 'Shooting', mastery: 'Ball Mastery' };
const attempts = { passing: 'pass', dribbling: 'run', shooting: 'shot', mastery: 'set' };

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
  const [pick, setPick] = useState<'technique' | 'mastery' | 'athletic' | undefined>(initialDrill === 'mastery' ? 'mastery' : undefined);
  const [drill, setDrill] = useState(initialDrill === 'mastery' ? 'passing' : initialDrill);
  const [code, setCode] = useState<string>();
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
  const technique = rows.filter(item => !item.mastery);
  const mastery = rows.filter(item => item.mastery);
  const preferred = pick ?? (athleticResults ? 'athletic' : 'technique');
  const station = preferred === 'athletic' ? preferred :
    mastery.length && (preferred === 'mastery' || !technique.length) ? 'mastery' : 'technique';
  const sets = station === 'mastery' ? mastery : technique;
  const selected = sets.find(item => item.mastery ? item.mastery.code === code : item.drill === drill) ?? sets[0];
  const choices = sets.filter(item => item.drill === selected.drill && item.mastery?.code === selected.mastery?.code);
  const row = choices.find(item => item.id === selection) ?? selected;
  if (!rows.length || !loaded) return <>
    {failed && <div className="stats-caption" role="status">Couldn’t load reviewed results.{' '}
      <button type="button" className="stats-text-button" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Retry</button>
    </div>}
    {demo && !(athleticResults && (loaded || failed)) ? !failed && <p role="status">{loaded ? 'No reviewed results available.' : 'Loading reviewed results…'}</p> : children}
  </>;
  const graded = choices.filter(item => item.event === row.event && item.hit !== null);
  return <>
    <div className="station-picker" role="group" aria-label="Station">
      {technique.length > 0 && <button type="button" aria-pressed={station === 'technique'} onClick={() => setPick('technique')}>Technique</button>}
      {mastery.length > 0 && <button type="button" aria-pressed={station === 'mastery'} onClick={() => setPick('mastery')}>Ball Mastery</button>}
      <button type="button" aria-label="Athletic Performance" aria-pressed={station === 'athletic'} onClick={() => setPick('athletic')}>Athletic<span> Performance</span></button>
    </div>
    {station === 'technique' && choices.length < technique.length && <div className="station-picker" role="group" aria-label="Drill">
      {drills.filter(option => technique.some(item => item.drill === option)).map(option =>
        <button type="button" key={option} aria-pressed={row.drill === option}
          onClick={() => { setDrill(option); setSelection(undefined); }}>{titles[option]}</button>)}
    </div>}
    {station === 'mastery' && choices.length < mastery.length &&
      <select aria-label="Ball Mastery drill" value={row.mastery?.code} onChange={event => { setCode(event.target.value); setSelection(undefined); }}>
        {Array.from(new Map(mastery.map(item => [item.mastery!.code, item.mastery!.title])), ([key, title]) =>
          <option key={key} value={key}>{title}</option>)}
      </select>}
    {station !== 'athletic' ? <section className="stats-pose pass-sample" aria-label={'Reviewed ' + row.drill}>
      <div className="pass-title">
        <div><h2 className="stats-section-title">{row.mastery?.title ?? titles[row.drill]}</h2><span>Reviewed {reportDate(row.recordedAt, timeZone)}</span></div>
        {choices.length > 1 ? <select aria-label={'Choose a ' + attempts[row.drill]} value={row.id} onChange={event => setSelection(event.target.value)}>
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
  if (row.mastery) return 'Set ' + row.number;
  if (import.meta.env.DEV && row.drill === 'dribbling' && row.player === 'demo-player' && row.take === 'demo-run-11') return 'Run 11';
  if (import.meta.env.DEV && row.drill === 'shooting' && row.player === 'demo-player' && row.take === 'demo-shot-14') return 'Shot 14';
  return (row.drill === 'shooting' ? 'Shot ' : row.drill === 'dribbling' ? 'Run ' : 'Rep ') + row.number;
}

function Attempt({ source, row }: { source: StationSource; row: TechniqueRow }) {
  const [retry, setRetry] = useState(0);
  const [profile, setProfile] = useState<{ row: TechniqueRow; peers: Peer[] }>();
  const peers = profile?.row === row ? profile.peers : [];
  useEffect(() => {
    if (!row.profile || !source.peers) return;
    let current = true;
    source.peers(row).then(peers => { if (current) setProfile({ row, peers }); }).catch(() => { /* The summary and replay work without a profile. */ });
    return () => { current = false; };
  }, [source, row]);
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
  const kind = attempts[row.drill];
  const Details = row.drill === 'shooting' ? ShotDetails : run ? RunDetails : PassDetails;
  const track = rep?.track;
  return <>
    {!media && (row.replay || row.video) && <p className="stats-caption" role="status">Loading replay…</p>}
    {media && ((row.replay && !rep?.track) || (row.video && !movie)) &&
      <button type="button" className="stats-text-button" onClick={() => { setMedia(undefined); setRetry(n => n + 1); }}>Some media is unavailable · Retry</button>}
    {rep && track ? <PassReplay rep={rep} track={track} movie={movie} reviewed
      summary={d1 => <Comparison row={row} rep={rep} d1={d1} />}
      progress={run ? (time, d1, jump) => <>
        <div className="pass-readings reviewed-readings" aria-label="Live dribbling">
          {column('Speed now', value(liveSpeed(track, time), 'm/s'), d1 && value(liveSpeed(d1.track, time), 'm/s'))}
          {column('Touches · est.', liveCount(track, time), d1 && liveCount(d1.track, time))}
        </div>
        {rep.lap && <RunSplits lap={rep.lap} time={time} jump={jump} />}
      </> : undefined}
      metrics={(d1, gap) => <>
        <Details row={row} rep={rep} d1={d1} gap={gap} />
        {rep.movement && <MovementDetails movement={rep.movement} reference={d1?.movement} />}
      </>} /> : <>
      {movie ? <video aria-label={kind[0].toUpperCase() + kind.slice(1) + ' recording'} controls playsInline src={movie} /> :
        !row.mastery && !row.replay && !row.video && <p className="stats-caption">No recording available for this {kind}.</p>}
      {row.mastery ? <MasteryReadings set={row.mastery} /> : <><Comparison row={row} /><Details row={row} /></>}
    </>}
    {peers.length > 0 && <details className="pass-metrics">
      <summary>Peer medians</summary>
      {peers.map(p => <div key={p.label}>
        <strong>{p.label}</strong>
        {p.team != null && <small>Team · {Number(p.team.toFixed(2))} {p.unit} · {p.teamCount} players</small>}
        {p.band != null && <small>{p.group} · {Number(p.band.toFixed(2))} {p.unit} · {p.bandCount} players</small>}
      </div>)}
    </details>}
  </>;
}

function score(n?: number | null) { return n == null ? 'Ungraded' : Math.round(n) + ' / 100'; }

function readingValue(reading: string) {
  const [main, ...unit] = reading.split(' ');
  return <strong className={main.length > 6 ? 'long-reading' : undefined}>{main}{unit.length > 0 && <em> {unit.join(' ')}</em>}</strong>;
}

function column(label: string, reading: string, other?: string) {
  return <span key={label}><small>{label}</small>{readingValue(reading)}
    {other && <small>D1 {other}</small>}</span>;
}

type ReadingsProps = {
  row: TechniqueRow; rep?: PassSampleData; d1?: PassSampleData['reference']; gap?: number | null;
};

type Reading = [label: string, you: string, reference?: string];

function summaryRows({ row, rep, d1 }: ReadingsProps): Reading[] {
  if (row.drill === 'shooting') {
    const result = (goal?: boolean | null) => goal == null ? 'Ungraded' : goal ? 'Goal' : 'Miss';
    return [
      ['Shot speed', value(row.speed, 'm/s'), d1 && value(d1.metrics.speed, 'm/s')],
      ['Result', result(row.isGoal), d1 && result(d1.shot?.isGoal)],
      ['Accuracy', score(row.accuracy), d1 && score(d1.metrics.accuracy)],
    ];
  }
  if (row.drill === 'dribbling') {
    const estimated = row.courseTime == null && !!rep?.lap;
    return [
      [estimated ? 'Lap (est.)' : 'Course time', value(row.courseTime ?? rep?.metrics.time, 's'), d1 && value(d1.metrics.time, 's')],
      ['Median speed', value(row.speed, 'm/s'), d1 && value(d1.metrics.speed, 'm/s')],
      ['Touches (est.)', String(row.touchCount ?? '—'), d1 && String(d1.lap?.touches?.length ?? '—')],
    ];
  }
  const manual = row.interval == null && rep?.manual;
  return [
    ['Touch to pass', manual ? manual + ' s' : value(row.interval, 's'), d1 && (d1.manual ? d1.manual + ' s' : '—')],
    ['Ball speed', value(row.speed, 'm/s'), d1 && value(d1.metrics.speed, 'm/s')],
    ['Accuracy', score(row.accuracy), d1 && score(d1.metrics.accuracy)],
  ];
}

function Comparison({ row, rep, d1 }: ReadingsProps) {
  const readings = summaryRows({ row, rep, d1 });
  if (!d1) return <div className="pass-readings reviewed-readings">
    {readings.map(([label, you]) => column(label, you))}
  </div>;
  const focus = practiceFocus(row, rep, d1);
  return <div className="rep-comparison">
    <table aria-label={titles[row.drill] + ' compared with D1'}>
      <thead><tr><td />{readings.map(([label], i) =>
        <th key={label} scope="col" data-focus={focus?.column === i}>{label}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">You</th>
          {readings.map(([label, you]) => <td key={label}>{readingValue(you)}</td>)}</tr>
        <tr><th scope="row">D1</th>
          {readings.map(([label, , other], i) => <td key={label} data-focus={focus?.column === i}>
            {readingValue(other ?? '—')}
          </td>)}</tr>
      </tbody>
    </table>
    {focus && <div className="practice-focus">
      <h3>{focus.title}</h3>
      <p>{focus.detail}</p>
    </div>}
  </div>;
}

function MasteryReadings({ set }: { set: NonNullable<TechniqueRow['mastery']> }) {
  const unit = set.unit[0].toUpperCase() + set.unit.slice(1);
  return <div className="pass-readings reviewed-readings">
    {column(unit, String(set.count))}
    {column('Duration', set.seconds + ' s')}
    {column(unit + '/s', set.rate.toFixed(2))}
  </div>;
}

function ShotDetails({ row, rep, d1 }: ReadingsProps) {
  const foot = (side: string) => side === 'right' ? 'Right foot' : 'Left foot';
  return <div className="pass-metrics">
    <details>
      <summary>Shot details</summary>
      {!rep?.strike && row.shotScore == null && <small>Impact comparison needs a single supported strike and a known kicking foot for each shot.</small>}
      {rep?.strike && <small>{foot(rep.strike.side)} · {rep.shot ? 'Estimated impact' : 'Impact'}</small>}
      {d1?.strike && <>
        <small>{import.meta.env.DEV && d1.shot?.sourceTakeId === 'demo-shot-18' ? 'D1 shot 18' : 'D1'} · {foot(d1.strike.side)}{d1.mirrored && ' · Mirrored'}</small>
        <small>The balls line up at estimated impact. The goal stays fixed. Scores use the original shots.</small>
      </>}
      {(row.shotScore != null || d1?.shot?.shotScorePct != null) && <>
        <small><b>Combined score · {score(row.shotScore)}</b></small>
        {d1?.shot?.shotScorePct != null && <small>D1 combined score · {score(d1.shot.shotScorePct)}</small>}
        <small>Accuracy measures placement. The combined score also includes speed.</small>
      </>}
    </details>
  </div>;
}

function RunDetails({ row, rep, d1 }: ReadingsProps) {
  const lap = rep?.lap;
  const estimated = row.courseTime == null && !!lap;
  return <div className="pass-metrics">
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

function PassDetails({ row, rep, d1, gap }: ReadingsProps) {
  const x = row.crossingX;
  const offset = x == null ? null : Math.abs(Math.abs(x) - 1.25);
  function split(label: string, key: 'time' | 'control' | 'flight') {
    return <tr><th scope="row">{label}</th><td>{value(rep?.metrics[key], 's')}</td>
      {d1 && <td>{value(d1.metrics[key], 's')}</td>}</tr>;
  }
  return <div className="pass-metrics">
    <details>
      <summary>Pass details</summary>
      {row.interval == null && rep?.manual && <small>Touch to pass is a hand-timed range.</small>}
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
