import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { frameDelta } from '../../../home/pose-demo';
import { ReplayControls } from './ReplayControls';
import { drawPass, follow, splits, hipGap, passFrame, type PassSampleData, type PassTrack, type Lap, value } from './pass-scene';
import './pass-sample.css';

type Reference = PassSampleData['reference'];
type Props = {
  rep: PassSampleData;
  track: PassTrack;
  summary?: (reference: Reference) => ReactNode;
  metrics: (reference: Reference, gap?: number | null, filter?: ReactNode) => ReactNode;
  progress?: (time: number, reference: Reference, jump: (mark: number) => void) => ReactNode;
  movie?: string | null;
  requestCamera?: () => void;
  cameraFailed?: () => void;
  active?: boolean;
  onAdvance?: () => void;
  endHoldSeconds?: (duration: number, rate: number) => number;
};

export default function PassReplay({ rep, track, summary, metrics, progress, movie, requestCamera, cameraFailed, active = true, onAdvance, endHoldSeconds }: Props) {
  const drill = track.shooting ? 'shooting' : rep.lap || track.run ? 'dribbling' : 'passing';
  const goalFrame = rep.shot ? track.times.indexOf(rep.shot.line) : -1;
  const video = useRef<HTMLVideoElement>(null);
  const [unsynced, setUnsynced] = useState(false);
  const [ready, setReady] = useState<string>(), [watching, setWatching] = useState(false);
  const cameraOn = watching && !!movie && ready === movie;
  const loadingCamera = watching && movie !== null && !cameraOn;
  const [showGhost, setShowGhost] = useState(true);
  const d1 = showGhost && !cameraOn ? rep.reference : undefined;
  const [observedOnly, setObservedOnly] = useState(false);
  const canFilter = !cameraOn && !track.run &&
    (track.ball.some(p => p.observed === false) || d1?.track.ball.some(p => p.observed === false));
  const filter = !!canFilter && observedOnly;
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [playing, setPlaying] = useState(() => !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [frame, setFrame] = useState(playing ? 0 : track.audit);
  const ended = useRef(false);
  const [restart, setRestart] = useState(0);
  const [size, setSize] = useState<DOMRectReadOnly>();
  const [rate, setRate] = useState(0.5), [camera, setCamera] = useState(follow);
  const last = track.times.length - 1, duration = track.times[last] - track.times[0];
  const time = track.times[frame];
  const advancing = !!onAdvance;
  const advance = useEffectEvent(() => {
    if (active && playing && !document.hidden) onAdvance?.();
  });
  function jump(index: number) { ended.current = false; setPlaying(false); setFrame(index); }
  useLayoutEffect(() => {
    if (cameraOn && video.current) video.current.currentTime = time;
  }, [cameraOn, time]);
  useEffect(() => {
    if (!playing || !active) return;
    const motion = advancing ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const hold = (endHoldSeconds?.(duration, rate) ?? 0) * rate;
    ended.current = false;
    let previous = performance.now(), clock = time, request: number;
    let current = frame;
    function tick(now: number) {
      clock += frameDelta(now, previous) * rate / 1000;
      previous = now;
      while (current < last && track.times[current + 1] <= clock) current++;
      // Leave the last tracked frame on the same playback clock during the
      // optional end hold. Portal replays stop immediately as before.
      if (current === last && (!motion || motion.matches || clock >= track.times[last] + hold)) {
        // The D1 comparison can outlast the player's pose. Rest on a tracked frame.
        ended.current = true;
        const tracked = passFrame(track, last).joints ? last : track.times.findLastIndex(t => t <= track.pose.at(-1)!.t);
        setFrame(tracked < 0 ? track.audit : tracked);
        setPlaying(false);
        if (motion && !motion.matches) advance();
        return;
      }
      setFrame(current);
      request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    const pause = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pause);
    return () => { cancelAnimationFrame(request); document.removeEventListener('visibilitychange', pause); };
    // The animation advances its own frame until a scrub, pause or rate change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, rate, last, track, restart, active, advancing, duration, endHoldSeconds]);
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
  const view = <div className="pass-options">
    {requestCamera ? <select aria-label="Replay view" value={watching ? 'camera' : 'wireframe'}
      onChange={event => {
        setPlaying(false);
        setReady(undefined);
        const next = event.target.value === 'camera';
        if (next && !movie) requestCamera();
        setWatching(next);
      }}>
      <option value="wireframe">Wireframe</option>
      <option value="camera">Camera</option>
    </select> : <span>Wireframe</span>}
    {!cameraOn && <button type="button" onClick={() => setCamera({ ...follow, free: !camera.free })}>
      {camera.free ? 'Follow' : 'Free view'}
    </button>}
  </div>;
  const speed = <select aria-label="Playback speed" value={rate} onChange={e => setRate(Number(e.target.value))}>
    <option value={0.25}>¼×</option><option value={0.5}>½×</option><option value={1}>1×</option>
  </select>;
  const observed = canFilter && <label className="pass-toggle original-only">
    <span>Observed only<small>Hide estimated ball positions. Scores stay the same.</small></span>
    <input type="checkbox" role="switch" checked={filter} onChange={e => setObservedOnly(e.target.checked)} />
  </label>;
  const controls = <ReplayControls frame={frame} last={last} playing={playing}
    time={(track.times[frame] - track.times[0]).toFixed(2) + ' / ' + duration.toFixed(2) + ' s'}
    onToggle={() => { if ((ended.current || frame === last) && !(advancing && playing)) setFrame(0); setPlaying(!playing); }}
    onScrub={value => jump(Number(value))} />;
  return <div className="pass-detail">
    <div className="pass-replay">
      <div className="stats-stage">
        {watching && movie && !unsynced && <video ref={video} hidden={!cameraOn} src={movie} muted playsInline preload="metadata" aria-label={track.shooting ? 'Shot recording' : drill === 'dribbling' ? 'Run recording' : 'Pass recording'}
          onLoadedMetadata={({ currentTarget: clip }) => {
            if (clip.videoWidth > 0 && Number.isFinite(clip.duration) && clip.duration + 1/60 >= track.times[last]) setReady(movie);
            // Only synchronize clips that cover the entire tracked interval.
            else setUnsynced(true);
          }} onError={cameraFailed} />}
        <canvas aria-hidden={cameraOn} style={cameraOn ? { visibility: 'hidden' } : undefined} ref={canvas} tabIndex={0} role="img" aria-label={`3D ${drill} replay. Drag or use arrow keys to rotate.`}
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={e => {
            const previous = drag.current;
            if (!previous || e.pointerId !== previous.id || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            // WebKit can report zero movementX/Y throughout a captured drag.
            orbit(e.clientX - previous.x, e.clientY - previous.y);
            previous.x = e.clientX;
            previous.y = e.clientY;
          }}
          onLostPointerCapture={e => {
            if (e.pointerId === drag.current?.id) drag.current = null;
          }}
          onKeyDown={e => {
            if (!e.key.startsWith('Arrow')) return;
            e.preventDefault();
            orbit(e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0,
              e.key === 'ArrowUp' ? -20 : e.key === 'ArrowDown' ? 20 : 0);
          }} />
        {view}
        {watching && movie === null ? <button type="button" className="run-gap" onClick={requestCamera}>Camera unavailable · Retry</button>
          : watching && unsynced ? <span className="run-gap" role="status">Camera sync unavailable</span>
          : loadingCamera ? <span className="run-gap" role="status">Loading camera…</span>
          : !cameraOn && ballNote && <span className="run-gap">{ballNote}</span>}
      </div>
      <div className="pass-transport">
        <button type="button" aria-label="Previous frame" disabled={frame === 0} onClick={() => jump(frame - 1)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><path d="M2 2h3v14H2zM16 2v14L5 9z" /></svg>
        </button>
        {controls}
        <button type="button" aria-label="Next frame" disabled={frame === last} onClick={() => jump(frame + 1)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor"><path d="M13 2h3v14h-3zM2 2v14l11-7z" /></svg>
        </button>
        {speed}
      </div>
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
      {toggle}
      {summary?.(d1)}
      {metrics(d1, ghost && hipGap(player.joints, ghost.joints), observed)}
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
