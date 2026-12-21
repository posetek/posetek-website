import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { advanceFrame, frameDelta } from '../../../home/pose-demo';
import { ReplayControls } from './TestPosePlayer';
import { drawPass, follow, parsePass, type PassTrack } from './pass-scene';
import './pass-sample.css';

// Local preview only. Copy tools/stats-handoff/samples/pair-02.json from mobile to app/pair-02.json.local.
const files = import.meta.glob<string>('/pair-02.json.local', { query: '?raw', import: 'default', eager: true });
const sample = parsePass(files['/pair-02.json.local'] ?? '');

export default function PassSample() {
  const [open, setOpen] = useState(false);
  if (!sample) return null;
  const { time, speed, side, clearance, track } = sample;
  return <section className="stats-pose pass-sample" aria-label="Technique Lab sample">
    <button type="button" className="pass-summary" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span><small>Technique Lab · Sample</small><strong>Passing · Rep 2</strong></span>
      <span><small>Box to gate</small><strong>{time}</strong></span>
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="currentColor" />
        <path d={open ? 'M9 18l7-7 7 7-2 2-5-5-5 5z' : 'M12 9v14l11-7z'} fill="#0e2a1d" />
      </svg>
    </button>
    {open && <>
      {track ? <PassPlayer track={track} /> : <p className="stats-subheadline">Replay unavailable for this result.</p>}
      <div className="pass-metrics">
        <span>Ball speed <strong>{speed}</strong></span>
        <span>{side} clearance <strong>{clearance}</strong></span>
      </div>
    </>}
  </section>;
}

function PassPlayer({ track }: { track: PassTrack }) {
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
    drawPass(canvas.current!, track, frame, camera);
  }, [track, frame, camera, size]);

  function orbit(dx: number, dy: number) {
    setCamera(c => ({ ...c, yaw: c.yaw - dx/150,
      pitch: c.free ? Math.max(.06, Math.min(Math.PI/2, c.pitch + dy/150)) : follow.pitch }));
  }
  return <>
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
  </>;
}
