import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { getBlob, getMetadata, getStorage, ref } from 'firebase/storage';
import { phaseForFrame, type PoseSequence } from '../../../home/pose-demo';
import type { StationRep } from './station-results';

type Metadata = {
  fullPath: string; generation: string; size: number; contentType?: string;
  customMetadata?: Record<string, string | undefined>;
};

export function matchesRecording(item: StationRep, meta: Metadata) {
  const video = item.video;
  return !!video && meta.fullPath === video.path && meta.generation === video.generation
    && meta.contentType === video.mime && Number.isSafeInteger(meta.size) && meta.size > 0 && meta.size <= 512 * 1024 * 1024
    && meta.customMetadata?.sourceTakeId === item.sourceTakeId && meta.customMetadata?.posetekLocalProcessed === 'true';
}

// Validate before and after the read so an object replaced mid-flight cannot
// be shown with a stale summary. No public or tokenized URL is requested.
export async function readRecording(item: StationRep, current: () => boolean) {
  if (!item.video) return null;
  const object = ref(getStorage(), item.video.path);
  const before = await getMetadata(object);
  if (!current() || !matchesRecording(item, before)) return null;
  const blob = await getBlob(object, before.size);
  if (!current() || blob.size !== before.size || (blob.type && blob.type !== item.video.mime)) return null;
  const after = await getMetadata(object);
  if (!current() || !matchesRecording(item, after) || after.size !== before.size) return null;
  return blob;
}

type Props = { item: StationRep; motion?: PoseSequence; start?: number; clock: RefObject<number | null>; onFailure: () => void };

export default function StationCamera({ item, motion, start = 0, clock, onFailure }: Props) {
  const [time, setTime] = useState(0);
  const [url, setUrl] = useState<string>();
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let active = true, local: string | undefined;
    const element = video.current;
    readRecording(item, () => active).then(blob => {
      if (!active) return;
      if (!blob) { onFailure(); return; }
      local = URL.createObjectURL(blob);
      setUrl(local);
    }).catch(() => { if (active) onFailure(); });
    return () => {
      active = false;
      if (element && element.readyState > 0) clock.current = element.currentTime;
      element?.pause();
      if (local) URL.revokeObjectURL(local);
    };
  }, [item, clock, onFailure]);
  const frame = Math.round((time - start) * (motion?.fps ?? 60));
  return <div className="station-camera">
    {motion?.key === 'receiveTurn' && frame >= 0 && frame < motion.frames.length &&
      <span className="stats-stage-phase">{phaseForFrame(motion, frame).title}</span>}
    {!url && <span className="stats-caption" role="status">Loading recording…</span>}
    <video controls playsInline preload="metadata" ref={video} src={url} aria-label={item.drillTitle + ' camera recording'}
      onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
      onError={() => { if (url) onFailure(); }} onLoadedMetadata={event => {
        const element = event.currentTarget;
        if (clock.current !== null) element.currentTime = Math.min(clock.current, element.duration);
      }} />
  </div>;
}
