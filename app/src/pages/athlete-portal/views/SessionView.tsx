// Port of athlete-portal.js renderSession/loadRepViewer/setupViewer. The
// imperative canvas/video sync lives in an effect whose cleanup mirrors the
// legacy destroyViewer().

/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from "react";
import { athleteFraming } from "../../../lib/pose-playback";
import PosePlayback from "../../../components/PosePlayback";
import {
  drawTrackingFrame,
  parseTracking,
  poseReplayUsable,
  selectReplaySource,
  TRACKING_ARTIFACT,
  TRACKING_DRILLS,
  trackingTimelineMeta,
  type ReplayTracking,
} from "../../../lib/replay-tracking";
import { attemptLabel, resultLabel } from "../../../lib/result-values";
import type { Drill } from "../lib/drills";
import type { Access } from "../lib/loaders";
import { authArtifacts, fetchJson, sharedArtifacts } from "../lib/loaders";
import { storage } from "../../../lib/firebase";
import {
  artifactFolder,
  frameMarkers,
  num,
  parsePose,
  repMetricSpecs,
  repNumber,
  sessionFolder,
  sessionNumber,
} from "../lib/metrics";
import type { FrameMarker, MetricTile, PosePoint } from "../lib/metrics";
import { PortalLoading } from "./shared";

interface SessionViewProps {
  drill: Drill;
  folder: string;
  selectedId: any;
  reps: any[];
  access: Access;
  playerId: string | null;
  shareToken: string | null;
  onBack: () => void;
  onSelectRep: (repId: any) => void;
}

export default function SessionView({ drill, folder, selectedId, reps, access, playerId, shareToken, onBack, onSelectRep }: SessionViewProps) {
  const [following, setFollowing] = useState(true);
  const sessionReps = reps
    .filter(rep => sessionFolder(rep) === folder)
    .sort((a, b) => repNumber(a) - repNumber(b));
  const selected = sessionReps.find(rep => String(rep.id) === String(selectedId)) || sessionReps[0];

  return (
    <section className="session-view">
      <div className="session-toolbar">
        <button className="quiet-button back-to-dashboard" type="button" id="backToDashboard" onClick={onBack}>
          <span className="material-symbols-outlined">arrow_back</span>
          <span>{drill.label}</span>
        </button>
        <strong>Session {num(folder.match(/\d+/)?.[0]) || (selected ? sessionNumber(selected) : 1)}</strong>
      </div>
      <nav className="rep-segments" aria-label="Session reps">
        {sessionReps.map(rep => (
          <button
            key={String(rep.id)}
            className={`rep-segment${rep === selected ? " active" : ""}`}
            type="button"
            data-session-rep={rep.id}
            onClick={() => onSelectRep(rep.id)}
          >
            {attemptLabel(rep, sessionReps)}
          </button>
        ))}
      </nav>
      <section id="repViewer">
        {selected ? (
          <RepViewer
            key={`${drill.key}:${String(selected.id)}`}
            drill={drill}
            rep={selected}
            following={following}
            onFollowChange={setFollowing}
            access={access}
            playerId={playerId}
            shareToken={shareToken}
          />
        ) : null}
      </section>
    </section>
  );
}

export interface ViewerData {
  mediaUrl: string | null;
  frames: PosePoint[][];
  tracking: ReplayTracking | null;
  playbackMetadata: Record<string, any>;
  metrics: MetricTile[];
  markers: FrameMarker[];
  metadata: Record<string, any>;
  mediaSource?: string;
  /** Every file the media answer listed (signed URLs), for viewers that draw more than the pose. */
  artifactUrls: Record<string, string>;
}

/**
 * Everything one rep's replay needs: its pose frames (or tracking, for a rep processed without
 * pose), the timing metadata, the frame markers and the metric tiles. Shared by the rep viewer
 * and the Stats pose player.
 */
export async function loadRepReplay(drill: Drill, rep: any, access: Access, playerId: string | null, shareToken: string | null): Promise<ViewerData> {
  const payload = access === "shared"
    ? await sharedArtifacts(drill, rep, shareToken)
    : await authArtifacts(drill, rep, playerId!);
  const urls: Record<string, string> = { ...(payload.artifactUrls || {}) };
  // The live media endpoint returns no tracking.json although the file is stored (its deployed
  // version predates tracking replays; backend main returns it). Staff may read the rep's folder
  // themselves, so they get the box replay meanwhile. A player gets it once the endpoint is redeployed.
  if (TRACKING_DRILLS.has(drill.key) && !urls[TRACKING_ARTIFACT] && !urls["pose.json"] && playerId && ["admin", "manager", "coach"].includes(access)) {
    try { urls[TRACKING_ARTIFACT] = await storage.ref(artifactFolder(rep, drill, playerId)).child(TRACKING_ARTIFACT).getDownloadURL(); }
    catch { /* Not stored, or this viewer may not read the folder. */ }
  }
  const [pose, metadata] = await Promise.all([
    fetchJson(urls["pose.json"]).catch(() => null),
    fetchJson(urls["metadata.json"]).catch(() => null),
  ]);
  const meta = { ...(metadata || {}) };
  const frames = parsePose(pose, meta);
  // Reps processed without pose carry tracking.json (person box + COM per frame).
  const trackingRaw = TRACKING_DRILLS.has(drill.key) && !poseReplayUsable(frames.length, meta)
    ? await fetchJson(urls[TRACKING_ARTIFACT]).catch(() => null)
    : null;
  const replay = selectReplaySource(frames.length, meta, parseTracking(trackingRaw, meta));
  const tracking = replay.kind === "tracking" ? replay.tracking : null;
  return {
    mediaUrl: payload.mediaUrl || null,
    frames: tracking ? [] : frames,
    tracking,
    playbackMetadata: tracking ? trackingTimelineMeta(meta, tracking) : meta,
    metadata: meta,
    mediaSource: payload.source,
    artifactUrls: urls,
    metrics: repMetricSpecs(drill, rep, meta),
    markers: frameMarkers(drill, rep, rep.resultStatus ? { ...meta, ...rep } : meta),
  };
}

interface RepViewerProps {
  following: boolean;
  onFollowChange: (following: boolean) => void;
  drill: Drill;
  rep: any;
  access: Access;
  playerId: string | null;
  shareToken: string | null;
}

function RepViewer({ drill, rep, access, playerId, shareToken, following, onFollowChange }: RepViewerProps) {
  const [data, setData] = useState<ViewerData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadRepReplay(drill, rep, access, playerId, shareToken).then(result => { if (!cancelled) setData(result); }).catch(err => {
      console.error("[rep viewer]", err);
      if (!cancelled) setError(err?.message || "The rep files could not be opened.");
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const framing = useMemo(() => data && athleteFraming(data.frames, data.tracking), [data]);

  if (error !== null) {
    return (
      <div className="error-card">
        <span className="material-symbols-outlined">error</span>
        <h3>Analysis unavailable</h3>
        <p>{error}</p>
      </div>
    );
  }
  if (!data) return <PortalLoading message="Loading rep analysis…" />;

  return (
    <>
      {resultLabel(rep) ? <p role="status">{resultLabel(rep)}</p> : null}
      <PosePlayback focus={framing && { framing, following, onChange: onFollowChange }}
        frames={data.frames} metadata={data.playbackMetadata} mediaUrl={data.mediaUrl} mediaSource={data.mediaSource} markers={data.markers} title={drill.label}
        frameCount={data.tracking?.frames.length}
        overlay={data.tracking ? (context, width, height, frame) => drawTrackingFrame(context, data.tracking!, frame, width, height) : undefined} />
      <div className="rep-metrics">
        {data.metrics.map(item => (
          <article key={item.label} className="rep-metric">
            <small>{item.label}</small>
            <strong>{item.value}</strong>
          </article>
        ))}
      </div>
    </>
  );
}
