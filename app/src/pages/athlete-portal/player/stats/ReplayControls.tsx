import type { Ref } from 'react';

export function ReplayControls({ refs, last, time, playing = false, frame, onToggle, onScrub }: {
  refs?: { playButton: Ref<HTMLButtonElement>; playIcon: Ref<HTMLSpanElement>; scrubber: Ref<HTMLInputElement>; timer: Ref<HTMLElement> };
  last: number; time: string; playing?: boolean; frame?: number; onToggle: () => void; onScrub: (value: string) => void;
}) {
  return (
    <div className="stats-stage-controls">
      <button className="stats-stage-play" ref={refs?.playButton} type="button" aria-label={playing ? "Pause pose playback" : "Play pose playback"} aria-pressed={playing} onClick={onToggle}>
        <span ref={refs?.playIcon} data-playing={playing} aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
            <path className="stats-icon-play" d="M6 3v14l11-7z" />
            <path className="stats-icon-pause" d="M5 3h4v14H5zm7 0h4v14h-4z" />
          </svg>
        </span>
      </button>
      <input className="stats-stage-scrubber" ref={refs?.scrubber} type="range" min="0" max={last} value={frame} defaultValue={frame === undefined ? 0 : undefined} step="1" aria-label="Replay position"
        onChange={event => onScrub(event.currentTarget.value)} />
      <small className="stats-stage-time" ref={refs?.timer}>{time}</small>
    </div>
  );
}
