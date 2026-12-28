import type { CSSProperties, Ref } from "react";
import "./playback-controls.css";

type ControlProps = {
  playing: boolean;
  frame: number;
  maxFrame: number;
  fps: number;
  label: string;
  onToggle: () => void;
  onScrub: (frame: number) => void;
  // The recorded controller writes directly into these nodes during playback.
  poseNodes?: {
    playButton: Ref<HTMLButtonElement>;
    playIcon: Ref<HTMLSpanElement>;
    timer: Ref<HTMLSpanElement>;
    scrubber: Ref<HTMLInputElement>;
  };
};

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ":" + (seconds % 60).toFixed(2).padStart(5, "0");
}

export function PlaybackControls({ playing, frame, maxFrame, fps, label, onToggle, onScrub, poseNodes }: ControlProps) {
  return <div className="station-playback">
    <button ref={poseNodes?.playButton} id={poseNodes && "posePlayButton"} type="button"
      aria-label={`${playing ? "Pause" : "Play"} ${label} playback`} aria-pressed={playing}
      onClick={onToggle}>
      <span ref={poseNodes?.playIcon} data-playing={playing} aria-hidden="true">
        <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor">
          <path d="M5 3 17 10 5 17Z" />
          <path d="M4 3H8V17H4ZM12 3H16V17H12Z" />
        </svg>
      </span>
    </button>
    <input ref={poseNodes?.scrubber} id={poseNodes && "poseScrubber"}
      aria-label={label.charAt(0).toUpperCase() + label.slice(1) + " playback position"}
      aria-valuetext={`${(frame / fps).toFixed(2)} seconds`}
      type="range" min={0} max={maxFrame} step={1}
      {...(poseNodes ? { defaultValue: frame } : { value: frame })}
      style={{ "--pose-progress": `${frame * 100 / Math.max(1, maxFrame)}%` } as CSSProperties}
      onInput={event => onScrub(event.currentTarget.valueAsNumber)} />
    <span ref={poseNodes?.timer} id={poseNodes && "poseTimer"} className="station-clock">
      {clock(frame / fps)} / {clock(maxFrame / fps)}
    </span>
  </div>;
}
