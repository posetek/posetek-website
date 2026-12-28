import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ReplayControls } from './ReplayControls';
import { elapsedSeconds, lastFrameIndex, phaseChipText, phaseForFrame, timerText } from '../../../home/pose-demo';
import type { PoseDemoData, PoseReference } from '../../../home/pose-demo';
import { createPoseDemoController } from '../../../home/use-pose-demo';
import type { PoseDemoController, PoseShadow } from '../../../home/use-pose-demo';
import { PEAK_HOLD_MS, stageAspect } from './rep-sequence';
import type { RepReplay } from './rep-sequence';

type StageProps = { replay: RepReplay; shadow?: PoseShadow | null; reference?: PoseReference | null; label: string; pausedAtPeak?: boolean };

function jumpTrace(jump: RepReplay['sequence']['verticalJump']) {
  if (!jump) return null;
  const heights = jump.com.flatMap(point => point ? [point[1]] : []);
  if (!heights.length) return null;
  const min = Math.min(jump.baselineY, ...heights), max = Math.max(jump.baselineY, ...heights);
  const y = (value: number) => max === min ? 31 : 6 + 50 * (value - min) / (max - min);
  const points = jump.com.map((point, index) => point && [6 + 168 * index / Math.max(1, jump.com.length - 1), y(point[1])]);
  const path = points.map((point, index) => point ? (points[index - 1] ? 'L' : 'M') + point.map(n => n.toFixed(2)).join(' ') : '').join('');
  return { points, path, baseline: y(jump.baselineY) };
}

/** One playhead for the measured torso trace, pose, and optional recording. */
export default function RepStage({ replay, shadow = null, reference = null, label, pausedAtPeak = false }: StageProps) {
  const canvas = useRef<HTMLCanvasElement>(null), playButton = useRef<HTMLButtonElement>(null), playIcon = useRef<HTMLSpanElement>(null);
  const scrubber = useRef<HTMLInputElement>(null), timer = useRef<HTMLElement>(null), phaseChip = useRef<HTMLSpanElement>(null);
  const controller = useRef<PoseDemoController | null>(null), shadowRef = useRef(shadow);
  const sequence = replay.sequence;
  const data = useMemo<PoseDemoData>(() => ({ version: 1, layout: 'mediapipe33', fps: sequence.fps, sourceAspectRatio: replay.scene.aspect, sequences: [sequence], autoAdvance: false }), [sequence, replay.scene.aspect]);
  const first = pausedAtPeak ? replay.peak ?? 0 : 0;
  const last = lastFrameIndex(sequence);
  const trace = useMemo(() => jumpTrace(sequence.verticalJump), [sequence.verticalJump]);
  const dot = useRef<SVGCircleElement>(null), frameLabel = useRef<HTMLSpanElement>(null);
  const speed = useRef<HTMLSelectElement>(null), video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<'unavailable' | 'ready' | 'showing'>('unavailable');
  const showing = camera === 'showing';
  const endTime = replay.recording?.times[last];
  const centimeters = sequence.key === 'jump' && replay.resultMeters != null ? Math.round(1000 * replay.resultMeters) / 10 : null;

  function checkVideo(player: HTMLVideoElement) {
    const ranges = player.seekable;
    const start = replay.recording?.times[0];
    if (start == null || endTime == null || !player.videoWidth || !player.videoHeight ||
        !Number.isFinite(player.duration) || player.duration <= endTime) return;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= start && ranges.end(i) >= endTime) {
        setCamera(mode => mode === 'unavailable' ? 'ready' : mode);
        break;
      }
    }
  }

  // Keep the latest frame while decoding and avoid re-seeking rounded media times.
  const lastSeek = useRef<number | null>(null);
  const syncVideo = useCallback((frame: number) => {
    const player = video.current, time = replay.recording?.times[frame];
    if (!player || player.seeking || time == null || time === lastSeek.current) return;
    lastSeek.current = time;
    player.currentTime = time;
  }, [replay.recording]);

  useEffect(() => {
    const hold = replay.peak != null ? { frame: replay.peak, ms: PEAK_HOLD_MS } : null;
    const nodes = [canvas.current, playButton.current, playIcon.current, scrubber.current, timer.current, phaseChip.current];
    if (nodes.some(node => !node)) return;
    const created = createPoseDemoController(data, {
      canvas: canvas.current!, playButton: playButton.current!, playIcon: playIcon.current!, scrubber: scrubber.current!,
      timer: timer.current!, phaseChip: phaseChip.current!, telemetryPhase: null,
    }, () => {}, {
      fitRecording: true, recordedLook: true, shadow: shadowRef.current, reference, hold,
      playbackRate: () => Number(speed.current?.value ?? 1),
      onFrame(frame) {
        if (frameLabel.current) frameLabel.current.textContent = `Frame ${frame + 1}`;
        if (phaseChip.current && frame === replay.peak) phaseChip.current.textContent = 'Peak';
        if (dot.current && trace) {
          const point = trace.points[frame];
          dot.current.style.display = point ? '' : 'none';
          if (point) {
            dot.current.setAttribute('cx', String(point[0]));
            dot.current.setAttribute('cy', String(point[1]));
          }
        }
        if (video.current && !video.current.hidden) syncVideo(frame);
      },
    });
    controller.current = created;
    if (pausedAtPeak) created?.scrub(String(first));
    return () => { created?.destroy(); controller.current = null; };
  }, [data, reference, replay, trace, first, pausedAtPeak, syncVideo]);
  useEffect(() => { shadowRef.current = shadow; controller.current?.setShadow(shadow); }, [shadow]);
  const current = () => Number(scrubber.current?.value ?? first);
  const seek = (frame: number) => controller.current?.scrub(String(frame));
  const phase = phaseForFrame(sequence, first);
  const style = { '--stage-aspect': stageAspect(replay, reference).toFixed(3) } as CSSProperties;
  return <>
    {centimeters != null && <div className="jump-height">
      <div><strong>{(centimeters / 2.54).toFixed(1)} in</strong><small>{centimeters.toFixed(1)} cm</small></div>
      {trace && <svg viewBox="0 0 180 62" role="img" aria-label="Torso height during the jump">
        <path d={`M6 ${trace.baseline} H174`} stroke="white" opacity=".35" strokeDasharray="3 3" />
        <path d={trace.path} fill="none" stroke="#8cff00" strokeWidth="2" />
        <circle ref={dot} cx={trace.points[first]?.[0]} cy={trace.points[first]?.[1]} r="4.5" fill="white" />
      </svg>}
    </div>}
    <div className="stats-stage" style={style}>
      <div className="stats-stage-grid" aria-hidden="true" />
      <canvas ref={canvas} style={{ visibility: showing ? 'hidden' : undefined }} role="img" aria-label={`${label}: recorded pose${reference ? `; ${reference.label}` : ''}`} />
      {replay.recording && endTime != null && <video ref={video} src={replay.recording.url} muted playsInline preload="metadata" hidden={!showing}
        aria-label={`${label}: camera`} onError={() => setCamera('unavailable')}
        onLoadedMetadata={e => checkVideo(e.currentTarget)} onCanPlay={e => checkVideo(e.currentTarget)}
        onSeeked={({ currentTarget: player }) => { if (!player.hidden) syncVideo(current()); }} />}
      {camera !== 'unavailable' && <button type="button" className="athletic-camera" onClick={() => {
        seek(current());
        if (!showing) syncVideo(current());
        setCamera(showing ? 'ready' : 'showing');
      }}>{showing ? 'Pose' : 'Camera'}</button>}
      <span className="stats-stage-phase" ref={phaseChip}>{first === replay.peak ? 'Peak' : phaseChipText(phase, elapsedSeconds(first, sequence.fps))}</span>
    </div>
    <ReplayControls last={last} time={timerText(first, sequence, sequence.fps)} refs={{ playButton, playIcon, scrubber, timer }}
      onToggle={() => controller.current?.togglePlay()} onScrub={value => controller.current?.scrub(value)} />
    <div className="athletic-steps">
      <button type="button" aria-label="Previous frame" onClick={() => seek(current() - 1)}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M3 4h3v12H3zm14 0L7 10l10 6z" /></svg>
      </button>
      {replay.anchor != null && ['jump', 'broadJump'].includes(sequence.key) && <button type="button" onClick={() => seek(replay.anchor!)}>Takeoff</button>}
      <span ref={frameLabel}>Frame {first + 1}</span>
      {replay.peak != null && <button type="button" onClick={() => seek(replay.peak!)}>Peak</button>}
      <button type="button" aria-label="Next frame" onClick={() => seek(current() + 1)}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M14 4h3v12h-3zM3 4l10 6-10 6z" /></svg>
      </button>
      <select ref={speed} aria-label="Playback speed" defaultValue="1">
        {[.25, .5, 1].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
      </select>
    </div>
  </>;
}
