import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { advanceFrame, frameDelta } from '../../../home/pose-demo';
import { ReplayControls } from './TestPosePlayer';
import { drawPass, follow, hipGap, parsePass, parseTrial, passFrame, timeComparison, value, type PassSampleData, type PassTrack } from './pass-scene';
import './pass-sample.css';

// Local preview only. Copy samples/pair-02 and ghost/samples/rep-02,rep-03 from mobile into app as *.json.local.
const files = import.meta.glob<string>(['/pair-02.json.local', '/rep-02.json.local', '/rep-03.json.local'],
  { query: '?raw', import: 'default', eager: true });
const samples = [
  parseTrial(files['/rep-03.json.local'] ?? '', files['/rep-02.json.local'] ?? ''),
  parsePass(files['/pair-02.json.local'] ?? ''),
].filter((rep): rep is PassSampleData => rep !== null);

export default function PassSample() {
  const [open, setOpen] = useState<PassSampleData | null>(null);
  if (!samples.length) return null;
  return <section className="stats-pose pass-sample" aria-label="Technique Lab sample">
    <div className="pass-title"><strong>Technique Lab · Passing samples</strong><span>Box to gate</span></div>
    {samples.map(rep => <button type="button" key={rep.title} className="pass-summary"
      aria-expanded={open === rep} onClick={() => setOpen(open === rep ? null : rep)}>
      <span><strong>{rep.title}</strong><small>{rep.side}{rep.manual ? ' gate · Estimated' : ' · Athlete only'}</small></span>
      <strong>{rep.time}</strong>
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="currentColor" />
        <path d={open === rep ? 'M9 18l7-7 7 7-2 2-5-5-5 5z' : 'M12 9v14l11-7z'} fill="#0e2a1d" />
      </svg>
    </button>)}
    {open && (open.track ? <PassPlayer key={open.title} rep={open} track={open.track} /> :
      <><p className="stats-subheadline">Replay unavailable for this result.</p><Metrics rep={open} /></>)}
  </section>;
}

function Metrics({ rep, d1, gap }: { rep: PassSampleData; d1?: PassSampleData['reference']; gap?: number | null }) {
  function metric(name: string, key: keyof PassSampleData['metrics'], unit: string) {
    const a = rep.metrics[key], b = d1?.metrics[key];
    const delta = a != null && b != null && Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
    const signed = delta == null ? '—' : (Math.abs(delta) < .005 ? '' : delta < 0 ? '−' : '+') + value(Math.abs(delta), unit);
    return <tr><th scope="row">{name}</th><td>{value(a, unit)}</td>
      {d1 && <><td>{value(b, unit)}</td><td>{signed}</td></>}</tr>;
  }
  const comparison = timeComparison(rep.metrics.time, d1?.metrics.time);
  return <div className="pass-metrics">
    <div className="pass-result">
      <div><small>{rep.manual ? 'Box to gate · estimate' : 'Box to gate'}</small><strong>{rep.time}</strong></div>
      {d1 && comparison && <div><b>{comparison}</b><span>D1 time {value(d1.metrics.time, 's')}</span></div>}
    </div>
    <div className="pass-readings">
      <span><small>Ball speed</small>{value(rep.metrics.speed, 'm/s')}</span>
      <span><small>Gate clearance</small>{value(rep.metrics.clearance, 'm')}</span>
      {d1 && <span><small>Hip gap now</small>{value(gap, 'm')}</span>}
    </div>
    <details>
      <summary>Pass details</summary>
      <small><b>{!rep.manual ? 'Original pass 2 · Separate recording, athlete only.' :
        rep.reference ? 'Trial pass 3 · D1 pass 2 from the same field trial.' : 'Trial pass 3 · Reference unavailable.'}</b></small>
      <small>Time starts when the ball enters the box and stops when it passes through the gate.</small>
      <table aria-label="Passing measurements">
        <thead><tr><th>Measurement</th><th>This pass</th>
          {d1 && <><th>D1</th><th>Difference</th></>}</tr></thead>
        <tbody>
          {metric('Box to gate', 'time', 's')}
          {metric('Entry to kick', 'control', 's')}
          {metric('Kick to gate', 'flight', 's')}
          {metric('Ball speed', 'speed', 'm/s')}
          {metric('Clearance', 'clearance', 'm')}
          <tr><th scope="row">Gate cleared</th><td>{rep.side}</td>{d1 && <><td>{d1.side}</td><td>—</td></>}</tr>
          {rep.manual && <tr><th scope="row">Touch to release (s)</th><td>{rep.manual}</td>
            {d1 && <><td>{d1.manual}</td><td>—</td></>}</tr>}
        </tbody>
      </table>
      {d1 && <>
        <small>D1 is the fastest eligible pass on a separate shortlist. Both replays line up at box entry.</small>
        <small>Difference = this pass − D1. Negative times are faster.</small>
        <small>The horizontal gap between the players’ hips averaged {value(d1.mean, 'm')} in the 0.4 s before and after entry.</small>
      </>}
      <small>{rep.manual ? 'First touch to release was timed by hand. Other values are estimates.' :
        'Kick timing is estimated. First touch was not reviewed.'}</small>
    </details>
  </div>;
}

function PassPlayer({ rep, track }: { rep: PassSampleData; track: PassTrack }) {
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
    drawPass(canvas.current!, track, frame, camera, d1?.track);
  }, [track, frame, camera, size, d1]);

  function orbit(dx: number, dy: number) {
    setCamera(c => ({ ...c, yaw: c.yaw - dx/150,
      pitch: c.free ? Math.max(.06, Math.min(Math.PI/2, c.pitch + dy/150)) : follow.pitch }));
  }
  return <div className="pass-detail">
    <div className="pass-replay">
      <div className="stats-stage">
        <canvas ref={canvas} tabIndex={0} role="img" aria-label="3D passing replay. Drag or use arrow keys to rotate."
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) orbit(e.movementX, e.movementY); }}
          onKeyDown={e => {
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            orbit(e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0,
              e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0);
          }} />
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
    </div>
    <div>
      {rep.reference && <label className="pass-toggle">
        <span>Show D1 ghost<small>{rep.reference.mirrored ? 'Mirrored to match this gate' : 'Aligned at box entry'}</small></span>
        <input type="checkbox" checked={showGhost} onChange={e => setShowGhost(e.target.checked)} />
      </label>}
      <Metrics rep={rep} d1={d1} gap={d1 && hipGap(passFrame(track, frame).joints, passFrame(d1.track, frame).joints)} />
    </div>
  </div>;
}
