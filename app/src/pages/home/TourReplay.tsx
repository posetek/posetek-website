import { useEffect, useRef, useState } from "react";
import type { ReplayKey, createReplay } from "./app-replay-canvas";

const drillNames = { dribbling: "Dribbling", sprint: "Sprint", broadJump: "Broad jump", jump: "Vertical jump" };
const seconds = (value: number) => value.toFixed(2) + " s";
type Recording = ReturnType<typeof createReplay>;

// These are public web recordings with their own timing and measurements.
// Never put their moving figures on top of the demo player's measurements.
export function TourReplay({ drill, visible, onInteract, onOriginal, onEnlarge }: {
  drill: ReplayKey;
  visible: boolean;
  onInteract: () => void;
  onOriginal: () => void;
  onEnlarge?: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const position = useRef(0);
  const [recording, setRecording] = useState<Recording>();
  const [playing, setPlaying] = useState(true);
  const [failed, setFailed] = useState(false);
  const rate = drill === "dribbling" ? 1 : .5;

  useEffect(() => {
    let disposed = false;
    import("./app-replay-canvas").then(({ createReplay }) => {
      if (disposed || !canvas.current) return;
      const rep = createReplay(canvas.current, drill);
      rep.draw(0);
      setRecording(rep);
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; };
  }, [drill]);

  function paint(rep: Recording, index: number) {
    position.current = index;
    rep.draw(index);
    if (readout.current) readout.current.value = seconds(index / rep.fps);
    if (slider.current) {
      slider.current.value = String(index);
      slider.current.setAttribute("aria-valuetext", seconds(index / rep.fps));
      slider.current.style.setProperty("--filled", index / (rep.frameCount - 1) * 100 + "%");
    }
  }

  useEffect(() => {
    if (!recording || !playing || !visible) return;
    let request = 0;
    const start = performance.now();
    const offset = position.current;
    const loop = recording.frameCount + Math.round(recording.fps * rate * .55);
    const tick = (now: number) => {
      const frame = offset + Math.floor(Math.max(0, now - start) / 1000 * recording.fps * rate);
      const index = Math.min(recording.frameCount - 1, frame % loop);
      if (index !== position.current) paint(recording, index);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [playing, recording, visible, rate]);

  const last = (recording?.frameCount ?? 1) - 1;
  const metrics = recording?.metrics ?? [];
  return <div className="tour-rep" data-rep={drill}>
    <div className="rep-meta">Sample replay <span>{rate}×</span></div>
    <strong>{drillNames[drill]}</strong>
    <div className="rep-scene">
      <canvas ref={canvas} width="1050" height="1100" role="img" aria-label={drillNames[drill] + " recorded movement"} />
      {onEnlarge && <button type="button" aria-label="Enlarge sample replay" onClick={onEnlarge}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6"/></svg>
      </button>}
      {!recording && <span role="status">{failed ? "Replay unavailable" : "Loading replay…"}</span>}
    </div>
    <div className="rep-controls">
      <button type="button" disabled={!recording} aria-label={playing ? "Pause sample replay" : "Play sample replay"} onClick={() => {
        onInteract();
        setPlaying(current => !current);
      }}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
          <path d={playing ? "M6 4h4v16H6Zm8 0h4v16h-4Z" : "M6 3v18l15-9Z"} />
        </svg>
      </button>
      <div>
        <input type="range" aria-label="Scrub sample replay" min={0} max={last} step="1" defaultValue="0"
          disabled={!recording} onChange={event => {
            onInteract();
            setPlaying(false);
            if (recording) paint(recording, event.currentTarget.valueAsNumber);
          }}/>
        <span><output ref={readout} aria-live="off">0.00 s</output>{recording && seconds(last / recording.fps)}</span>
      </div>
    </div>
    <div className="rep-metrics">
      {metrics.slice(0, 2).map(([label, value]) =>
        <div key={label}><b>{value}</b>{label}</div>)}
    </div>
    <button type="button" className="rep-return" onClick={onOriginal}>View app screen</button>
  </div>;
}
