import { Fragment, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCloseOnHistoryNavigation } from '../PlayerShell';
import { stationSource, type Peer, type StationSource } from './station-source';
import { techniqueSample, type TechniqueRow } from './reviewed-technique';
import { linkedReview } from './review-link';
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
  const [open, setOpen] = useState<TechniqueRow>();
  const [missing, setMissing] = useState(false);
  const { hash, pathname, search } = useLocation(), navigate = useNavigate();
  const reviewing = playerId && active && hash.startsWith('#review=');
  const clearLink = useEffectEvent(() => navigate({ pathname, search }, { replace: true }));

  useEffect(() => {
    if (!playerId || !active) return;
    let current = true, unsubscribe: (() => void) | undefined;
    const fragment = window.location.hash;
    // A second link opened in this tab may refer to a newly published or withdrawn result.
    const revisit = () => {
      if (window.location.hash.startsWith('#review=')) setRetry(n => n + 1);
    };
    window.addEventListener('hashchange', revisit);
    async function load(player: string) {
      const source = demo ? await demo() : stationSource(player);
      if (!current) return;
      unsubscribe = source.onSessionEnd?.(() => { current = false; setLoaded(undefined); });
      const rows = await source.results();
      if (!current) return;
      if (fragment.startsWith('#review=')) {
        const match = await linkedReview(rows, fragment);
        if (!current || window.location.hash !== fragment) return;
        setMissing(!match);
        if (match) {
          setPick(match.mastery ? 'mastery' : 'technique');
          if (match.mastery) setCode(match.mastery.code);
          else if (match.drill !== 'mastery') setDrill(match.drill);
          setSelection(match.id);
          setOpen(match);
        }
        clearLink();
      }
      setFailed(false);
      setLoaded({ source, rows });
    }
    load(playerId).catch(() => { if (current) { setLoaded(undefined); setFailed(true); } });
    return () => {
      current = false;
      window.removeEventListener('hashchange', revisit);
      unsubscribe?.();
      setLoaded(undefined);
      setOpen(undefined);
      setMissing(false);
    };
  }, [playerId, active, retry, demo]);

  if (pick && pick !== 'athletic' && (!active || (!failed && !loaded))) {
    return active ? <p role="status">Loading reviewed results…</p> : null;
  }
  if (reviewing && !failed) return <p role="status">Opening reviewed result…</p>;
  if (missing) return <div className="stats-caption" role="status">
    This reviewed result isn’t available for this player.{' '}
    <button type="button" className="stats-text-button" onClick={() => setMissing(false)}>View my results</button>
  </div>;

  const rows = active ? loaded?.rows ?? [] : [];
  const technique = rows.filter(item => !item.mastery);
  const mastery = rows.filter(item => item.mastery);
  const preferred = pick ?? (athleticResults ? 'athletic' : 'technique');
  const station = preferred === 'athletic' ? preferred :
    mastery.length && (preferred === 'mastery' || !technique.length) ? 'mastery' : 'technique';
  const sets = station === 'mastery' ? mastery : technique;
  const row = sets.find(item => item.id === selection) ?? sets.find(item => item.mastery ? item.mastery.code === code : item.drill === drill) ?? sets[0];
  const choices = sets.filter(item => item.drill === row.drill && item.mastery?.code === row.mastery?.code);
  // Keep the focused test and its replay mounted when the picker arrives.
  const athletic = <Fragment key="athletic">{children}</Fragment>;
  if (!rows.length || !loaded) return <>
    {failed && <div className="stats-caption" role="status">Couldn’t load reviewed results.{' '}
      <button type="button" className="stats-text-button" onClick={() => { setFailed(false); setRetry(n => n + 1); }}>Retry</button>
    </div>}
    {reviewing || (demo && !(athleticResults && (loaded || failed))) ? !failed && <p role="status">{loaded ? 'No reviewed results available.' : 'Loading reviewed results…'}</p> : athletic}
  </>;
  const graded = choices.filter(item => item.event === row.event && item.hit !== null);
  const gateCount = graded.length ? `${graded.filter(item => item.hit).length} of ${graded.length} graded` : undefined;
  const date = <span className="stats-caption">Reviewed {reportDate(row.recordedAt, timeZone)}</span>;
  const selectStation = (choice: typeof station) => { setOpen(undefined); setPick(choice); };
  const picker = choices.length > 1 && <select aria-label={'Choose a ' + attempts[row.drill]} value={row.id} onChange={event => { selectStation(station); setSelection(event.target.value); }}>
    {choices.map(item => <option key={item.id} value={item.id}>
      {attemptLabel(item)} · {new Date(item.recordedAt).toLocaleString('en-US', { timeZone, dateStyle: 'medium', timeStyle: 'short' })}
    </option>)}
  </select>;
  return <>
    <div className="station-picker" role="group" aria-label="Station">
      {technique.length > 0 && <button type="button" aria-pressed={station === 'technique'} onClick={() => selectStation('technique')}>Technique</button>}
      {mastery.length > 0 && <button type="button" aria-pressed={station === 'mastery'} onClick={() => selectStation('mastery')}>Ball Mastery</button>}
      <button type="button" aria-label="Athletic Performance" aria-pressed={station === 'athletic'} onClick={() => selectStation('athletic')}>Athletic<span> Performance</span></button>
    </div>
    {station === 'technique' && choices.length < technique.length && <div className="station-picker" role="group" aria-label="Drill">
      {drills.filter(option => technique.some(item => item.drill === option)).map(option =>
        <button type="button" key={option} aria-pressed={row.drill === option}
          onClick={() => { selectStation(station); setDrill(option); setSelection(undefined); }}>{titles[option]}</button>)}
    </div>}
    {station === 'mastery' && choices.length < mastery.length &&
      <select aria-label="Ball Mastery drill" value={row.mastery?.code} onChange={event => { selectStation(station); setCode(event.target.value); setSelection(undefined); }}>
        {Array.from(new Map(mastery.map(item => [item.mastery!.code, item.mastery!.title])), ([key, title]) =>
          <option key={key} value={key}>{title}</option>)}
      </select>}
    {station !== 'athletic' ? <section className="v4-card pass-sample reviewed-attempt" aria-label={'Reviewed ' + row.drill}>
      <div className="pass-title">
        {row.mastery ? <>
          <div><h2 className="stats-section-title">{row.mastery.title}</h2>{date}</div>
          {picker || <strong>{attemptLabel(row)}</strong>}
        </> : <>
          {picker || <h2 className="stats-section-title">{attemptLabel(row)}</h2>}
          {date}
        </>}
      </div>
      <Attempt key={[row.id, row.take, row.replay?.generation, row.video?.generation].join(':')}
        source={loaded.source} row={row} gateCount={gateCount} open={open === row} setOpen={show => { setPick(station); setOpen(show ? row : undefined); }} />
    </section> : athletic}
  </>;
}

function attemptLabel(row: TechniqueRow) {
  if (row.mastery) return 'Set ' + row.number;
  if (import.meta.env.DEV && row.drill === 'dribbling' && row.player === 'demo-player' && row.take === 'demo-run-11') return 'Run 11';
  if (import.meta.env.DEV && row.drill === 'shooting' && row.player === 'demo-player' && row.take === 'demo-shot-14') return 'Shot 14';
  return (row.drill === 'shooting' ? 'Shot ' : row.drill === 'dribbling' ? 'Run ' : 'Pass ') + row.number;
}

function ReplayDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useCloseOnHistoryNavigation(onClose);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="reviewed-replay" aria-label={title}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    {children}
  </dialog>;
}

function Attempt({ source, row, gateCount, open, setOpen }: {
  source: StationSource; row: TechniqueRow; gateCount?: string; open: boolean; setOpen: (show: boolean) => void;
}) {
  const [retry, setRetry] = useState(0);
  const ghostState = useState(true);
  const [profile, setProfile] = useState<{ row: TechniqueRow; peers: Peer[] }>();
  const peers = profile?.row === row ? profile.peers : [];
  useEffect(() => {
    if (!row.profile || !source.peers) return;
    let current = true;
    source.peers(row).then(peers => { if (current) setProfile({ row, peers }); }).catch(() => { /* The summary and replay work without a profile. */ });
    return () => { current = false; };
  }, [source, row]);
  const [rep, setRep] = useState<PassSampleData | null>();
  useEffect(() => {
    if (!row.replay) return;
    let current = true;
    source.replay(row).then(text => techniqueSample(row, text, source.reviews?.[row.drill]))
      .catch(() => null).then(sample => { if (current) setRep(sample); });
    return () => { current = false; };
  }, [source, row, retry]);
  const track = rep?.track;
  const loading = row.replay && rep === undefined;
  const cameraOnly = !!row.video && !track && !loading;
  const [movie, setMovie] = useState<string | null>();
  const [cameraRequest, setCameraRequest] = useState(0);
  // Camera-only links need the clip immediately. With a track, wait for Camera.
  const loadCamera = cameraRequest > 0 || (open && cameraOnly);
  useEffect(() => {
    if (!loadCamera) return;
    let current = true, url: string | undefined;
    source.camera(row).then(clip => {
      if (!current) return;
      url = URL.createObjectURL(clip);
      setMovie(url);
    }).catch(() => { if (current) setMovie(null); });
    return () => { current = false; if (url) URL.revokeObjectURL(url); };
  }, [source, row, cameraRequest, loadCamera]);
  const requestCamera = () => {
    if (cameraRequest && movie !== null) return;
    setMovie(undefined);
    setCameraRequest(n => n + 1);
  };
  const cameraFailed = () => setMovie(null);

  const run = row.drill === 'dribbling';
  const kind = attempts[row.drill];
  const Details = row.drill === 'shooting' ? ShotDetails : run ? RunDetails : PassDetails;
  const title = (row.mastery?.title ?? titles[row.drill]) + ' · ' + attemptLabel(row);
  const close = () => setOpen(false);
  const header = (view?: ReactNode) => <header>
    <button type="button" onClick={close}>Done</button>
    <strong>{title}<small>Reviewed {kind}</small></strong>
    {view}
  </header>;
  const reference = ghostState[0] ? rep?.reference : undefined;
  const metrics = (d1: PassSampleData['reference'], gap?: number | null, filter?: ReactNode) => <>
    <div className="pass-metrics">
      <details>
        <summary>{kind[0].toUpperCase() + kind.slice(1)} details</summary>
        <div className="attempt-breakdown">
          <Details row={row} rep={rep} d1={d1} gap={gap} gateCount={gateCount} />
          {rep?.movement && <MovementDetails movement={rep.movement} reference={d1?.movement} />}
        </div>
      </details>
    </div>
    {filter}
  </>;
  return <>
    <div className="pass-overview">
      {row.mastery ? <MasteryReadings set={row.mastery} /> : <Comparison row={row} rep={rep} d1={reference} showFocus />}
      <div>
        {loading && <p className="stats-caption" role="status">Loading replay…</p>}
        {(track || cameraOnly) && <button type="button" className="primary-cta" aria-haspopup="dialog"
          onClick={event => { event.currentTarget.focus(); if (cameraOnly) requestCamera(); setOpen(true); }}>
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="10" fill="currentColor" /><path d="M8 5.5v9l7-4.5z" fill="var(--v4-accent)" />
          </svg>
          {reference ? 'Compare with D1' : track ? 'Solo replay' : movie === null ? 'Retry recording' : 'Watch recording'}
        </button>}
        {rep === null &&
          <button type="button" className="stats-text-button" onClick={() => { setRep(undefined); setRetry(n => n + 1); }}>Some media is unavailable · Retry</button>}
        {!row.mastery && !row.replay && !row.video && <p className="stats-caption">No recording available for this {kind}.</p>}
      </div>
      {!row.mastery && metrics(reference)}
    </div>
    {open && (track || cameraOnly) && <ReplayDialog title={title} onClose={close}>
      {rep && track ? <PassReplay rep={rep} track={track} movie={movie} header={header} ghostState={ghostState}
        requestCamera={row.video ? requestCamera : undefined} cameraFailed={cameraFailed}
        summary={d1 => <Comparison row={row} rep={rep} d1={d1} />} metrics={metrics}
        progress={run ? (time, d1, jump) => <>
          <div className="pass-readings reviewed-readings" aria-label="Live dribbling">
            {column('Speed now', value(liveSpeed(track, time), 'm/s'), d1 && value(liveSpeed(d1.track, time), 'm/s'))}
            {column('Touches · est.', liveCount(track, time), d1 && liveCount(d1.track, time))}
          </div>
          {rep.lap && <RunSplits lap={rep.lap} time={time} jump={jump} />}
        </> : undefined} /> :
        <>{header()}{movie ? <video aria-label={kind[0].toUpperCase() + kind.slice(1) + ' recording'} controls playsInline src={movie} onError={cameraFailed} />
          : movie === null ? <button type="button" className="stats-text-button" onClick={requestCamera}>Recording unavailable · Retry</button>
          : <p role="status">Loading recording…</p>}</>}
    </ReplayDialog>}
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
  row: TechniqueRow; rep?: PassSampleData | null; d1?: PassSampleData['reference']; gap?: number | null;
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
    row.accuracy == null && row.hit != null
      ? ['Gate', row.hit ? 'Hit' : 'Miss', d1 && '—']
      : ['Accuracy', score(row.accuracy), d1 && score(d1.metrics.accuracy)],
  ];
}

function Comparison({ row, rep, d1, showFocus }: ReadingsProps & { showFocus?: boolean }) {
  const readings = summaryRows({ row, rep, d1 });
  if (!d1) return <div className="pass-readings reviewed-readings">
    {readings.map(([label, you]) => column(label, you))}
  </div>;
  const focus = showFocus ? practiceFocus(row, rep ?? undefined, d1) : undefined;
  return <div className="rep-comparison">
    <table aria-label={titles[row.drill] + ' compared with D1'}>
      <thead><tr><td />{readings.map(([label], i) =>
        <th key={label} scope="col" data-focus={focus?.column === i}>{label}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">You</th>
          {readings.map(([label, you]) => <td key={label}>{readingValue(you)}</td>)}</tr>
        <tr><th scope="row">D1</th>
          {readings.map(([label, , other]) => <td key={label}>
            {readingValue(other ?? '—')}
          </td>)}</tr>
      </tbody>
    </table>
    {focus && <p className="practice-focus">
      <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8.5" /><circle cx="10" cy="10" r="5" />
        <circle cx="10" cy="10" r="1.7" fill="currentColor" stroke="none" />
      </svg>
      {focus.title}
    </p>}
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

function MeasurementNotes({ children }: { children: ReactNode }) {
  return <details>
    <summary>How it’s measured</summary>
    {children}
  </details>;
}

function ShotDetails({ row, rep, d1 }: ReadingsProps) {
  const foot = (side?: string) => side === 'right' ? 'Right' : side === 'left' ? 'Left' : '—';
  const hasScore = row.shotScore != null || d1?.shot?.shotScorePct != null;
  return <>
    <div>
      {hasScore || rep?.strike ? <table aria-label="Shooting measurements">
        <thead><tr><td /><th>You</th>{d1 && <th>D1</th>}</tr></thead>
        <tbody>
          {hasScore && <tr><th scope="row">Combined score</th><td>{score(row.shotScore)}</td>
            {d1 && <td>{score(d1.shot?.shotScorePct)}</td>}</tr>}
          {rep?.strike && <tr><th scope="row">Kicking foot</th><td>{foot(rep.strike.side)}</td>
            {d1 && <td>{foot(d1.strike?.side)}</td>}</tr>}
        </tbody>
      </table> : <small>Impact comparison needs a single supported strike and a known kicking foot for each shot.</small>}
    </div>
    {(hasScore || rep?.strike) && <MeasurementNotes>
      {hasScore && <small>Accuracy measures placement. The combined score also includes speed.</small>}
      {rep?.strike && <small>{foot(rep.strike.side)} foot · {rep.shot ? 'Estimated impact' : 'Impact'}</small>}
      {d1?.strike && <>
        <small className="d1-reading">{import.meta.env.DEV && d1.shot?.sourceTakeId === 'demo-shot-18' ? 'D1 shot 18' : 'D1'} · {foot(d1.strike.side)} foot{d1.mirrored && ' · Mirrored'}</small>
        <small>The balls line up at estimated impact. The goal stays fixed. Scores use the original shots.</small>
      </>}
    </MeasurementNotes>}
  </>;
}

function RunDetails({ row, rep, d1 }: ReadingsProps) {
  const lap = rep?.lap;
  const estimated = row.courseTime == null && !!lap;
  return <>
    <div>
      {lap && <>
        <small>Estimated time from box entry.</small>
        <table aria-label="Estimated dribbling splits">
          <thead><tr><th>Split</th><th>You</th>{d1?.lap && <th>D1</th>}</tr></thead>
          <tbody>{splits.map(([key, label]) => <tr key={key}>
            <th scope="row">{label}</th><td>{value(lap[key] - lap.start, 's')}</td>
            {d1?.lap && <td>{value(d1.lap[key] - d1.lap.start, 's')}</td>}
          </tr>)}</tbody>
        </table>
      </>}
      {row.efficiency != null && <strong>Path efficiency · {row.efficiency.toFixed(1)}%</strong>}
    </div>
    <MeasurementNotes>
      {import.meta.env.DEV && d1 && <small>Run 11 and D1 run 10 start together at box entry. D1 turns close to the inner cone.</small>}
      {lap && rep.metrics.clearance != null && <small>{rep.side} turn · {value(rep.metrics.clearance, 'm')} clearance</small>}
      <small>Live speed tracks horizontal movement. Median speed summarizes the run. Gaps hide the ball or speed until tracking resumes.</small>
      {row.efficiency == null && <small>{estimated ? 'The checkpoints are estimates, so path efficiency is ungraded.'
        : 'Path efficiency requires a confirmed course and reliable body tracking.'}</small>}
    </MeasurementNotes>
  </>;
}

function PassDetails({ row, rep, d1, gap, gateCount }: ReadingsProps & { gateCount?: string }) {
  const x = row.crossingX;
  const gate = x == null ? 'Gate' : x < 0 ? 'Left gate' : 'Right gate';
  const offset = x == null ? null : Math.abs(Math.abs(x) - 1.25);
  function split(label: string, key: 'time' | 'control' | 'flight') {
    return <tr><th scope="row">{label}</th><td>{value(rep?.metrics[key], 's')}</td>
      {d1 && <td>{value(d1.metrics[key], 's')}</td>}</tr>;
  }
  return <>
    <div>
      <small>{gate} {row.hit == null ? 'ungraded' : row.hit ? 'hit' : 'missed'}{offset != null && ' · ' + value(offset, 'm') + ' from center'}</small>
      {rep?.metrics.time != null && <table aria-label="Passing measurements">
        <thead><tr><th>Timing</th><th>You</th>{d1 && <th>D1</th>}</tr></thead>
        <tbody>{split('Box to gate', 'time')}{split('Entry to kick', 'control')}{split('Kick to gate', 'flight')}</tbody>
      </table>}
      {gap != null && <small>Hip gap now · {value(gap, 'm')}</small>}
    </div>
    <MeasurementNotes>
      {row.interval == null && rep?.manual && <small>Touch to pass is a hand-timed range.</small>}
      {d1 && <small>{import.meta.env.DEV && 'Trial pass 3 · D1 pass 2 · '}Aligned at box entry</small>}
      {offset != null && <small>{value(Math.abs(.39 - offset), 'm')} {offset < .39 ? 'inside' : 'outside'} the gate</small>}
      {gateCount && <small>Gates hit this session · {gateCount}</small>}
      <small>Accuracy starts at 100. Each meter from the nearer gate center costs 80 points. A confirmed miss costs 50 more.</small>
      <small>An unclear crossing stays ungraded and is excluded from the hit rate.</small>
    </MeasurementNotes>
  </>;
}
