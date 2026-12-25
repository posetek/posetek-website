import { useEffect, useMemo, useRef, useState } from "react";
import { PlaybackControls } from "../movement/PlaybackControls";
import { drawReplay, fps, initialView, loadReplay, replayCamera, views, type Orbit, type TechniqueTest } from "./station-replay";
import "./station-technique.css";

type Props = { test: TechniqueTest; active?: boolean };

export default function StationTechnique(props: Props) {
  return <TechniqueReplay key={props.test} {...props} />;
}

const motionQuery = "(prefers-reduced-motion: reduce)";

function TechniqueReplay({ test, active = true }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; orbit: Orbit } | null>(null);
  const replay = useMemo(() => loadReplay(test), [test]);
  const [rotation, setRotation] = useState<Orbit | null>(null);
  const [compare, setCompare] = useState(false);
  const [slow, setSlow] = useState(test !== "dribbling");
  const [playing, setPlaying] = useState(() => typeof window !== "undefined" && !window.matchMedia(motionQuery).matches);
  const [frame, setFrame] = useState(playing ? 0 : views[test].preview);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const position = useRef(frame);
  const orbit = rotation ?? initialView(test, size.width, size.height);
  const project = useMemo(() => replayCamera(test, replay, orbit, size.width, size.height), [test, replay, orbit, size]);
  const last = replay.length - 1;
  const running = active && playing;

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const resize = new ResizeObserver(() => setSize({ width: node.clientWidth, height: node.clientHeight }));
    resize.observe(node);
    const motion = window.matchMedia(motionQuery);
    const respectMotion = () => { if (motion.matches) setPlaying(false); };
    motion.addEventListener("change", respectMotion);
    return () => {
      resize.disconnect();
      motion.removeEventListener("change", respectMotion);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    let request: number;
    let previous = performance.now();
    const tick = (now: number) => {
      // Hold the result briefly at the end of each pass without changing
      // the displayed clock or allowing a background tab to skip the replay.
      position.current += Math.min(100, Math.max(0, now - previous)) * fps / (slow ? 2000 : 1000);
      previous = now;
      if (position.current > last + (slow ? 15 : 30)) position.current = 0;
      setFrame(Math.min(last, Math.floor(position.current)));
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [running, last, slow]);

  useEffect(() => {
    if (canvas.current && size.width > 24 && size.height > 18) {
      drawReplay(canvas.current, project, test, replay, frame, compare);
    }
  }, [project, test, replay, frame, compare, size]);

  const rotate = (degrees: number) => setRotation({ ...orbit, yaw: orbit.yaw + degrees });

  return <div className="station-technique">
    <div className="technique-view">
      <div className="technique-tools">
        <button type="button" aria-label="Compare with pro" aria-pressed={compare}
          onClick={() => setCompare(!compare)}><i aria-hidden="true" />Pro</button>
        <button type="button" aria-label="Half-speed playback" aria-pressed={slow}
          onClick={() => setSlow(!slow)}>{slow ? "0.5×" : "1×"}</button>
        <div role="group" aria-label="Rotate view">
          <button type="button" aria-label="Rotate view left" onClick={() => rotate(-30)}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="m13 4-6 6 6 6" /></svg>
          </button>
          <button type="button" aria-label="Reset view" title="Reset view" onClick={() => setRotation(null)}>
            <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 16c-2.1-1-3-2.4-3-4 0-3 4.5-5.5 10-5.5S22 9 22 12s-4.5 5.5-10 5.5H9m3-3-3 3 3 3" />
              <path d="M12 3v9" strokeDasharray="2.5 2.5" />
            </svg>
          </button>
          <button type="button" aria-label="Rotate view right" onClick={() => rotate(30)}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 4 6 6-6 6" /></svg>
          </button>
        </div>
      </div>
      <canvas ref={canvas} role="img" aria-label={`3D ${test} replay. Drag to rotate or use the view controls.`}
        data-test={test} data-yaw={orbit.yaw} data-frame={frame}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, orbit };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const start = drag.current;
          if (start?.id !== event.pointerId) return;
          setRotation({
            yaw: start.orbit.yaw + (event.clientX - start.x) * 300 / size.width,
            tilt: Math.max(6, Math.min(79, start.orbit.tilt + (event.clientY - start.y) * .3)),
          });
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      />
      {test === "dribbling" && <span className="technique-estimate">Estimated path</span>}
    </div>
    <PlaybackControls label="technique" playing={running} frame={frame} fps={fps} maxFrame={last}
      onToggle={() => {
        if (!playing && frame === last) position.current = 0;
        setPlaying(!playing);
      }}
      onScrub={value => { setPlaying(false); position.current = value; setFrame(value); }} />
  </div>;
}
