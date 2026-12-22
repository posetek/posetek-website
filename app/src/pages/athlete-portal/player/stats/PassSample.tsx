import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { advanceFrame, frameDelta } from '../../../home/pose-demo';
import { ReplayControls } from './TestPosePlayer';
import { drawPass, follow, hipGap, liveTouches, parseSolo, parseTrial, passFrame, timeComparison, value, type Lap, type PassSampleData, type PassTrack } from './pass-scene';
import './pass-sample.css';

// Local preview only. Copy these files from mobile tools/stats-handoff/{samples,ghost/samples}
// into app with a .local suffix. Keep the list explicit so other recordings stay private.
const files = import.meta.glob<string>([
  '/pair-02.json.local', '/rep-02.json.local', '/rep-03.json.local',
  '/standing-lap.json.local', '/rep-10.json.local', '/rep-11.json.local',
], { query: '?raw', import: 'default', eager: true });
const dribbles = [
  parseTrial(files['/rep-11.json.local'] ?? '', files['/rep-10.json.local'] ?? '', 'Dribble'),
  parseSolo(files['/standing-lap.json.local'] ?? '', 'Dribble'),
].filter(rep => rep !== null);
const passes = [
  parseTrial(files['/rep-03.json.local'] ?? '', files['/rep-02.json.local'] ?? ''),
  parseSolo(files['/pair-02.json.local'] ?? ''),
].filter(rep => rep !== null);

const splits = [['middle', 'Middle gate'], ['outer', 'Outer gate'], ['finish', 'Back to center']] as const;

function subtitle(rep: PassSampleData) {
  if (rep.lap) return (rep.side === 'Standing start' ? rep.side : rep.side + ' return') + ' · Estimated';
  return rep.side + (rep.manual ? ' gate · Estimated' : ' · Athlete only');
}

export default function PassSample() {
  const [open, setOpen] = useState<PassSampleData | null>(null);
  function group(samples: PassSampleData[], label: string, result: string) {
    if (!samples.length) return null;
    return <section className="stats-pose pass-sample" aria-label={label}>
      <div className="pass-title"><strong>Technique Lab · {label}</strong><span>{result}</span></div>
      {samples.map(rep => <button type="button" key={rep.title} className="pass-summary"
        aria-expanded={open === rep} onClick={() => setOpen(open === rep ? null : rep)}>
        <span><strong>{rep.title}</strong><small>{subtitle(rep)}</small></span>
        <strong>{rep.time}</strong>
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="15" fill="currentColor" />
          <path d={open === rep ? 'M9 18l7-7 7 7-2 2-5-5-5 5z' : 'M12 9v14l11-7z'} fill="#0e2a1d" />
        </svg>
      </button>)}
      {open && samples.includes(open) && (open.track ? <ReplayPlayer key={open.title} rep={open} track={open.track} /> :
        <><p className="stats-subheadline">Replay unavailable for this result.</p><Metrics rep={open} /></>)}
    </section>;
  }
  return <>{group(dribbles, 'Dribbling samples', 'Full lap')}{group(passes, 'Passing samples', 'Box to gate')}</>;
}

function Metrics({ rep, d1, gap }: { rep: PassSampleData; d1?: PassSampleData['reference']; gap?: number | null }) {
  const { lap, metrics } = rep;
  function metric(name: string, a: number | undefined, b: number | undefined, unit: string) {
    const delta = a != null && b != null && Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
    const format = (v?: number) => unit ? value(v, unit) : v ?? '—';
    const signed = delta == null ? '—' : (Math.abs(delta) < .005 ? '' : delta < 0 ? '−' : '+') + format(Math.abs(delta));
    return <tr key={name}><th scope="row">{name}</th><td>{format(a)}</td>
      {d1 && <><td>{format(b)}</td><td>{signed}</td></>}</tr>;
  }
  const comparison = timeComparison(metrics.time, d1?.metrics.time, !!lap);
  const solo = rep.side === 'Standing start';
  return <div className="pass-metrics">
    <div className="pass-result">
      <div><small>{lap ? 'Full lap · estimate' : rep.manual ? 'Box to gate · estimate' : 'Box to gate'}</small><strong>{rep.time}</strong></div>
      {d1 && comparison && <div><b>{comparison}</b><span>D1 time {value(d1.metrics.time, 's')}</span></div>}
    </div>
    {!solo && <div className="pass-readings">
      {!lap && <span><small>Ball speed</small>{value(metrics.speed, 'm/s')}</span>}
      <span><small>{lap ? 'Turn' : 'Gate'} clearance</small>{value(metrics.clearance, 'm')}</span>
      {d1 && <span><small>Hip gap now</small>{value(gap, 'm')}</span>}
    </div>}
    {lap && <small>Tap a split to jump there. Times are from the start of the lap.</small>}
    <details>
      <summary>{lap ? 'Run details' : 'Pass details'}</summary>
      {lap ? <>
        <small><b>{solo ? 'Standing start · Separate recording, athlete only.' :
          rep.reference ? 'Trial run 11 · D1 run 10 from the same field trial.' : 'Trial run 11 · Reference unavailable.'}</b></small>
        <small>{solo ? 'Timing starts at the first movement of the ball. Gaps in the ball track are left blank.' :
          'Timing starts when the feed enters the box. Turn clearance is the space between the ball and the nearest cone.'}</small>
        <small>Go out through the middle gate, return through an outer gate and cross the center line in the box.</small>
      </> : <>
        <small><b>{!rep.manual ? 'Original pass 2 · Separate recording, athlete only.' :
          rep.reference ? 'Trial pass 3 · D1 pass 2 from the same field trial.' : 'Trial pass 3 · Reference unavailable.'}</b></small>
        <small>Time starts when the ball enters the box and stops when it passes through the gate.</small>
      </>}
      <table aria-label={lap ? 'Dribbling measurements' : 'Passing measurements'}>
        <thead><tr><th>Measurement</th><th>{lap ? 'This run' : 'This pass'}</th>
          {d1 && <><th>D1</th><th>Difference</th></>}</tr></thead>
        <tbody className={lap ? 'run-rows' : undefined}>
          {lap ? <>
            {splits.map(([key, name]) => metric(name, lap[key] - lap.start, d1?.lap && d1.lap[key] - d1.lap.start, 's'))}
            {metric('Touches · est.', lap.touches?.length, d1?.lap?.touches?.length, '')}
            {!solo && metric('Turn clearance', metrics.clearance, d1?.metrics.clearance, 'm')}
          </> : <>
            {metric('Box to gate', metrics.time, d1?.metrics.time, 's')}
            {metric('Entry to kick', metrics.control, d1?.metrics.control, 's')}
            {metric('Kick to gate', metrics.flight, d1?.metrics.flight, 's')}
            {metric('Ball speed', metrics.speed, d1?.metrics.speed, 'm/s')}
            {metric('Clearance', metrics.clearance, d1?.metrics.clearance, 'm')}
            <tr><th scope="row">Gate cleared</th><td>{rep.side}</td>{d1 && <><td>{d1.side}</td><td>—</td></>}</tr>
            {rep.manual && <tr><th scope="row">Touch to release (s)</th><td>{rep.manual}</td>
              {d1 && <><td>{d1.manual}</td><td>—</td></>}</tr>}
          </>}
        </tbody>
      </table>
      {d1 && <>
        <small>{lap ? 'D1 is the fastest eligible shortlisted run. Both runs return on the right and line up at box entry. D1 passed close to the inner cone.' :
          'D1 is the fastest eligible pass on a separate shortlist. Both replays line up at box entry.'}</small>
        <small>Difference = this {lap ? 'run' : 'pass'} − D1. Negative times are faster.</small>
        <small>The horizontal gap between the players’ hips averaged {value(d1.mean, 'm')} in the 0.4 s before and after entry.</small>
      </>}
      <small>{lap ? 'Times and touches are replay estimates. Fewer touches don’t necessarily mean better control.' :
        rep.manual ? 'First touch to release was timed by hand. Other values are estimates.' :
        'Kick timing is estimated. First touch was not reviewed.'}</small>
    </details>
  </div>;
}

function LapProgress({ lap, ghost, time, jump }: { lap: Lap; ghost?: Lap; time: number; jump: (mark: number) => void }) {
  return <>
    <div className="run-live">
      <span>Touches · est.</span><strong>{liveTouches(lap, time)}</strong>
      {ghost && <span className="run-reference">D1 {liveTouches(ghost, time)}</span>}
      <span>Lap {value(Math.max(0, Math.min(time, lap.finish) - lap.start), 's')}</span>
    </div>
    <div className="run-splits" role="group" aria-label="Jump to a split">
      {splits.map(([key, label]) => <button type="button" key={key} data-reached={time >= lap[key]} onClick={() => jump(lap[key])}>
        <small>{label}</small>≈ {value(lap[key] - lap.start, 's')}
      </button>)}
    </div>
  </>;
}

function ReplayPlayer({ rep, track }: { rep: PassSampleData; track: PassTrack }) {
  const [showGhost, setShowGhost] = useState(true);
  const d1 = showGhost ? rep.reference : undefined;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(track.audit), [playing, setPlaying] = useState(false);
  const [size, setSize] = useState<DOMRectReadOnly>();
  const [rate, setRate] = useState(0.5), [camera, setCamera] = useState(follow);
  const last = track.times.length - 1, duration = track.times[last] - track.times[0];
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now(), accumulator = 0, request: number;
    let current = frame;
    function tick(now: number) {
      const step = advanceFrame(current, accumulator, frameDelta(now, previous), rate * last / duration, last);
      previous = now;
      accumulator = step.accumulator;
      current = step.frame;
      if (step.advanced) setFrame(current);
      if (current === last) { setPlaying(false); return; }
      request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pause);
    return () => { cancelAnimationFrame(request); document.removeEventListener('visibilitychange', pause); };
    // The animation advances its own frame until a scrub, pause or rate change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, rate, last, duration]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    drawPass(canvas.current!, track, frame, camera, d1?.track, rep.lap);
  }, [track, frame, camera, size, d1, rep.lap]);

  function orbit(dx: number, dy: number) {
    setCamera(c => ({ ...c, yaw: c.yaw - dx/150,
      pitch: c.free ? Math.max(.06, Math.min(Math.PI/2, c.pitch + dy/150)) : follow.pitch }));
  }
  const player = passFrame(track, frame);
  return <div className="pass-detail">
    <div className="pass-replay">
      <div className="stats-stage">
        <canvas ref={canvas} tabIndex={0} role="img" aria-label={`3D ${rep.lap ? "dribbling" : "passing"} replay. Drag or use arrow keys to rotate.`}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) orbit(e.movementX, e.movementY); }}
          onKeyDown={e => {
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            orbit(e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0,
              e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0);
          }} />
        {rep.lap && !player.position && <span className="run-gap">Ball tracking unavailable</span>}
        <div className="pass-options">
          <button type="button" onClick={() => setCamera({ ...follow, free: !camera.free })}>{camera.free ? 'Follow' : 'Free view'}</button>
          <select aria-label="Playback speed" value={rate} onChange={e => setRate(Number(e.target.value))}>
            <option value={0.25}>¼×</option><option value={0.5}>½×</option><option value={1}>1×</option>
          </select>
        </div>
      </div>
      <ReplayControls frame={frame} last={last} playing={playing}
        time={(track.times[frame] - track.times[0]).toFixed(2) + ' / ' + duration.toFixed(2) + ' s'}
        onToggle={() => { if (frame === last) setFrame(0); setPlaying(!playing); }}
        onScrub={value => { setPlaying(false); setFrame(Number(value)); }} />
      {rep.lap && <LapProgress lap={rep.lap} ghost={d1?.lap} time={track.times[frame]} jump={mark => {
        const index = track.times.indexOf(mark);
        if (index >= 0) { setPlaying(false); setFrame(index); }
      }} />}
    </div>
    <div>
      {rep.reference && <label className="pass-toggle">
        <span>Show D1 ghost<small>{rep.reference.mirrored ? 'Mirrored to match this gate' : 'Aligned at box entry'}</small></span>
        <input type="checkbox" checked={showGhost} onChange={e => setShowGhost(e.target.checked)} />
      </label>}
      <Metrics rep={rep} d1={d1} gap={d1 && hipGap(player.joints, passFrame(d1.track, frame).joints)} />
    </div>
  </div>;
}
