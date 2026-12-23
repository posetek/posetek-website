import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { frameDelta } from '../../../home/pose-demo';
import { ReplayControls } from './ReplayControls';
import { drawPass, follow, splits, hipGap, passFrame, type PassSampleData, type PassTrack, type Lap, value } from './pass-scene';
import './pass-sample.css';

type Reference = PassSampleData['reference'];
type Props = {
  rep: PassSampleData;
  track: PassTrack;
  summary?: (reference: Reference) => ReactNode;
  metrics: (reference: Reference, gap?: number | null) => ReactNode;
  progress?: (time: number, reference: Reference, jump: (mark: number) => void) => ReactNode;
  movie?: string;
  reviewed?: boolean;
};

export default function PassReplay({ rep, track, summary, metrics, progress, movie, reviewed }: Props) {
  const drill = track.shooting ? 'shooting' : rep.lap || track.run ? 'dribbling' : 'passing';
  const goalFrame = rep.shot ? track.times.indexOf(rep.shot.line) : -1;
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false), [watching, setWatching] = useState(!rep.reference);
  const cameraOn = watching && ready && !!movie;
  const [showGhost, setShowGhost] = useState(true);
  const d1 = showGhost && !cameraOn ? rep.reference : undefined;
  const [observedOnly, setObservedOnly] = useState(false);
  const canFilter = reviewed && !cameraOn && !track.run &&
    (track.ball.some(p => p.observed === false) || d1?.track.ball.some(p => p.observed === false));
  const filter = !!canFilter && observedOnly;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(track.audit), [playing, setPlaying] = useState(false);
  const [restart, setRestart] = useState(0);
  const [size, setSize] = useState<DOMRectReadOnly>();
  const [rate, setRate] = useState(0.5), [camera, setCamera] = useState(follow);
  const last = track.times.length - 1, duration = track.times[last] - track.times[0];
  const time = track.times[frame];
  function jump(index: number) { setPlaying(false); setFrame(index); }
  useLayoutEffect(() => {
    if (cameraOn && video.current) video.current.currentTime = time;
  }, [cameraOn, time]);
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now(), clock = time, request: number;
    let current = frame;
    function tick(now: number) {
      clock += frameDelta(now, previous) * rate / 1000;
      previous = now;
      while (current < last && track.times[current + 1] <= clock) current++;
      setFrame(current);
      if (current === last) { setPlaying(false); return; }
      request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pause);
    return () => { cancelAnimationFrame(request); document.removeEventListener('visibilitychange', pause); };
    // The animation advances its own frame until a scrub, pause or rate change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, rate, last, track, restart]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    drawPass(canvas.current!, track, frame, camera, d1?.track, rep.lap, filter);
  }, [track, frame, camera, size, d1, rep.lap, filter]);

  function orbit(dx: number, dy: number) {
    setCamera(c => ({ ...c, yaw: c.yaw - dx/150,
      pitch: c.free ? Math.max(.06, Math.min(Math.PI/2, c.pitch + dy/150)) : follow.pitch }));
  }
  const player = passFrame(track, frame, filter);
  const ghost = d1 && passFrame(d1.track, frame, filter);
  let ballNote = player.position ? null : 'Ball tracking unavailable';
  if (canFilter && (player.estimated || ghost?.estimated && player.position)) {
    const subject = player.estimated && ghost?.estimated ? 'Both balls' : player.estimated ? 'Ball' : 'D1 ball';
    ballNote = subject + (filter ? ' hidden' : ' estimated');
  }
  const toggle = rep.reference && !cameraOn && <label className="pass-toggle">
    <span>Show D1 ghost<small>{track.shooting
      ? rep.reference.mirrored ? 'Mirrored · Estimated impact' : 'Estimated impact'
      : rep.reference.mirrored ? 'Mirrored to match this gate' : 'Aligned at box entry'}</small></span>
    <input type="checkbox" checked={showGhost} onChange={e => setShowGhost(e.target.checked)} />
  </label>;
  return <div className="pass-detail">
    {summary && <div className="pass-summary-board">{toggle}{summary(d1)}</div>}
    <div className="pass-replay">
      <div className="stats-stage">
        {movie && <video ref={video} hidden={!cameraOn} src={movie} muted playsInline preload="metadata" aria-label={track.shooting ? 'Shot recording' : drill === 'dribbling' ? 'Run recording' : 'Pass recording'}
          onLoadedMetadata={({ currentTarget: clip }) => setReady(clip.videoWidth > 0 && Number.isFinite(clip.duration)
            && clip.duration + 1/60 >= track.times[last])} onError={() => setReady(false)} />}
        <canvas aria-hidden={cameraOn} style={cameraOn ? { visibility: 'hidden' } : undefined} ref={canvas} tabIndex={0} role="img" aria-label={`3D ${drill} replay. Drag or use arrow keys to rotate.`}
          onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) orbit(e.movementX, e.movementY); }}
          onKeyDown={e => {
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            orbit(e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0,
              e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0);
          }} />
        {(reviewed || rep.lap) && !cameraOn && ballNote && <span className="run-gap">{ballNote}</span>}
        <div className="pass-options">
          {ready && movie && <button type="button" onClick={() => { setPlaying(false); setWatching(!watching); }}>
            {cameraOn ? '3D replay' : 'Camera'}</button>}
          {!cameraOn && <button type="button" onClick={() => setCamera({ ...follow, free: !camera.free })}>{camera.free ? 'Follow' : 'Free view'}</button>}
          <select aria-label="Playback speed" value={rate} onChange={e => setRate(Number(e.target.value))}>
            <option value={0.25}>¼×</option><option value={0.5}>½×</option><option value={1}>1×</option>
          </select>
          {canFilter && <button type="button" className="original-only" aria-pressed={filter}
            onClick={() => setObservedOnly(!observedOnly)}>Observed only</button>}
        </div>
      </div>
      <ReplayControls frame={frame} last={last} playing={playing}
        time={(track.times[frame] - track.times[0]).toFixed(2) + ' / ' + duration.toFixed(2) + ' s'}
        onToggle={() => { if (frame === last) setFrame(0); setPlaying(!playing); }}
        onScrub={value => jump(Number(value))} />
      {reviewed && <div className="pass-steps">
        <button type="button" aria-label="Previous frame" disabled={frame === 0} onClick={() => jump(frame - 1)}>‹</button>
        <span>Frame {frame + 1}</span>
        <button type="button" aria-label="Next frame" disabled={frame === last} onClick={() => jump(frame + 1)}>›</button>
      </div>}
      {rep.strike && <div className="run-splits shot-controls" role="group" aria-label="Shot playback">
        <button type="button" onClick={() => { setFrame(0); setPlaying(true); setRestart(n => n + 1); }}>Replay approach</button>
        <button type="button" aria-current={frame === track.audit} onClick={() => jump(track.audit)}>Impact</button>
        {goalFrame >= 0 && <button type="button" aria-current={frame === goalFrame} onClick={() => jump(goalFrame)}>Goal line</button>}
      </div>}
      {progress?.(time, d1, mark => {
        const index = track.times.indexOf(mark);
        if (index >= 0) jump(index);
      })}
    </div>
    <div className="pass-breakdown">
      {!summary && toggle}
      {metrics(d1, ghost && hipGap(player.joints, ghost.joints))}
    </div>
  </div>;
}

export function RunSplits({ lap, time, jump }: { lap: Lap; time: number; jump: (mark: number) => void }) {
  return <div className="run-splits" role="group" aria-label="Jump to a split">
    {splits.map(([key, label]) => <button type="button" key={key} data-reached={time >= lap[key]} onClick={() => jump(lap[key])}>
      <small>{label}</small>≈ {value(lap[key] - lap.start, 's')}
    </button>)}
  </div>;
}
