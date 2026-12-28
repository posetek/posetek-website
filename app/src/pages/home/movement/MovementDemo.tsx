import { useEffect, useRef } from "react";
import { PoseDemo, createMovementController, type MovementController } from "./RecoveredMovement.js";
import { PlaybackControls } from "./PlaybackControls";
import { createStationRenderer } from "./station";
import recordings from "./recorded-movement.json";
import "./movement.css";
import "./station.css";

export interface MovementDemoProps {
  onDrillChange?: (key: string) => void;
  onAdvance?: () => void;
  hideChoices?: boolean;
  requestedDrill?: { key: string } | null;
  active?: boolean;
}

function AthleticReplay({ requestedDrill, active = true, onDrillChange, onAdvance }: MovementDemoProps) {
  const sequence = recordings.sequences.find(item => item.key === requestedDrill?.key) ?? recordings.sequences[0];
  const canvas = useRef<HTMLCanvasElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const playIcon = useRef<HTMLSpanElement>(null);
  const timer = useRef<HTMLSpanElement>(null);
  const scrubber = useRef<HTMLInputElement>(null);
  const controller = useRef<MovementController | null>(null);
  const advance = useRef(onAdvance);
  useEffect(() => { advance.current = onAdvance; }, [onAdvance]);

  useEffect(() => {
    if (!canvas.current || !playButton.current || !playIcon.current || !timer.current || !scrubber.current) return;
    // Keep the current frame and pause state when the parent changes callbacks.
    const playback = createMovementController({ ...recordings, autoAdvance: false, sequences: [sequence] }, {
      canvas: canvas.current,
      playButton: playButton.current,
      playIcon: playIcon.current,
      timer: timer.current,
      scrubber: scrubber.current,
      get onAdvance() { return advance.current; },
      drawStation: createStationRenderer(sequence, sequence.sourceAspectRatio ?? recordings.sourceAspectRatio),
    }, () => {}, false);
    controller.current = playback;
    return () => {
      playback?.destroy();
      controller.current = null;
    };
  }, [sequence]);
  useEffect(() => { controller.current?.setActive(active); }, [active, sequence]);
  useEffect(() => { onDrillChange?.(sequence.key); }, [sequence, onDrillChange]);

  return <div className="athletic-replay" role="group" aria-labelledby="poseDrillTitle">
    <span className="athletic-replay-title" id="poseDrillTitle">{sequence.title}</span>
    <div className="athletic-replay-canvas">
      <canvas ref={canvas} id="landingPoseCanvas" role="img"
        aria-label={`${sequence.title} replay with tracked movement, ground line and course guides`} />
    </div>
    <PlaybackControls label="pose" playing={false} frame={0} maxFrame={sequence.frames.length - 1}
      fps={sequence.fps ?? recordings.fps} poseNodes={{ playButton, playIcon, timer, scrubber }}
      onToggle={() => controller.current?.togglePlay()} onScrub={frame => controller.current?.scrub(frame)} />
  </div>;
}

export function MovementDemo(props: MovementDemoProps) {
  return props.hideChoices ? <AthleticReplay {...props} /> : <PoseDemo {...props} />;
}
