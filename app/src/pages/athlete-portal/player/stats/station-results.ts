// Station recordings are descriptive results. Keep them out of the benchmark,
// report, planning and leaderboard inputs even when a drill name is familiar.
import { failedAttempt } from '../../../../lib/result-values';

export const stationTitles = {
  technique: 'Technique',
  ballMastery: 'Ball Mastery',
  athleticPerformance: 'Athletic Performance',
};
export type Station = keyof typeof stationTitles;
type ExtraStation = Exclude<Station, 'athleticPerformance'>;
type Raw = Record<string, unknown>;
type Metric = { label: string; value: string };

export type ProfilePointer = {
  player: string; event: string; path: string; generation: string; sha256: string; slot: string; number: number;
};

export interface StationRep {
  profile: ProfilePointer | null;
  id: string;
  station: ExtraStation;
  event: string;
  drill: string;
  drillTitle: string;
  repNumber: number;
  recordedAt: number;
  sourceTakeId: string;
  video: { path: string; generation: string; mime: string } | null;
  replay: { path: string; sha256: string } | null;
  main: Metric[];
  details: Metric[];
}

const technique = new Map([
  ['receivePass', 'Passing'], ['receiveTurn', 'Dribbling'], ['finishPass', 'Shooting'],
]);
export const isSegment = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

function timestamp(value: unknown): number | null {
  if (!value || typeof value !== 'object' || !('seconds' in value)) return null;
  const { seconds } = value;
  return typeof seconds === 'number' && seconds > 0 && seconds < 253402300800 ? seconds * 1000 : null;
}

function metrics(data: Raw) {
  const main: Metric[] = [], details: Metric[] = [];
  function add(target: Metric[], label: string, key: string, unit = '', digits = 1,
    min = 0, max = unit === '%' ? 100 : Infinity, optional = target === details) {
    const value = data[key];
    const valid = typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
      && (key !== 'touchCount' || Number.isSafeInteger(value));
    if (valid) target.push({ label, value: value.toFixed(digits) + unit });
    else if (!optional) target.push({ label, value: '—' });
  }
  const offset = typeof data.gateCrossingXM === 'number' ? Math.abs(Math.abs(data.gateCrossingXM) - 1.25) : NaN;
  const gateKnown = Number.isFinite(offset) && Math.abs(offset - .39) > 1e-9 && data.gateHit === (offset < .39);
  const expected = Math.max(0, 100 * (1 - offset / 1.25) - (data.gateHit ? 0 : 50));
  switch (data.drillType) {
    case 'receivePass':
      add(main, 'Touch to pass', 'firstTouchToPassS', ' s', 2);
      add(main, 'Pass speed', 'passSpeedMps', ' m/s');
      // The reviewed score already includes the offset from the nearer gate and miss step.
      if (gateKnown && typeof data.passAccuracyPct === 'number' && Math.abs(data.passAccuracyPct - expected) < .0001) {
        add(main, 'Pass accuracy', 'passAccuracyPct', '%', 0);
      } else main.push({ label: 'Pass accuracy', value: 'Ungraded' });
      if (gateKnown) details.push({ label: 'Gate', value: data.gateHit ? 'Hit' : 'Miss' });
      add(details, 'Distance from gate center', 'gateOffsetM', ' m', 2);
      add(details, 'Gate crossing X', 'gateCrossingXM', ' m', 2, -Infinity);
      break;
    case 'receiveTurn':
      add(main, 'Dribbling speed', 'dribbleSpeedMps', ' m/s');
      add(main, 'Touches', 'touchCount', '', 0);
      if (typeof data.courseTimeS === 'number' && Number.isFinite(data.courseTimeS) && data.courseTimeS > 0) {
        add(main, 'Path efficiency', 'pathEfficiencyPct', '%', 0, Number.MIN_VALUE, 100, true);
      }
      add(main, 'Course time', 'courseTimeS', ' s', 2);
      break;
    case 'finishPass':
      add(main, 'Shot speed', 'shotSpeedMps', ' m/s');
      main.push({ label: 'Result', value: typeof data.isGoal !== 'boolean' ? 'Ungraded' : data.isGoal ? 'Goal' : 'Miss' });
      add(main, 'Shot accuracy', 'shotAccuracyPct', '%', 0, 0, 100, true);
      add(details, 'Shot score', 'shotScorePct', '%', 0);
      break;
    default: {
      const unit = typeof data.masteryUnit === 'string' && /^[a-z ]{1,20}$/i.test(data.masteryUnit) ? data.masteryUnit : 'Count';
      add(main, unit, 'masteryCount', '', 0);
      add(main, 'Duration', 'masteryDurationS', ' s', 2);
      add(main, 'Rate', 'masteryRatePerS', '/s', 2);
      break;
    }
  }
  if (data.drillType !== 'receiveTurn') add(details, 'Touches', 'touchCount', '', 0);
  add(details, 'Median touch distance', 'medianTouchDistanceCm', ' cm');
  add(details, 'Median center of mass height', 'medianComHeightCm', ' cm');
  for (const phase of ['touch', 'plant']) {
    for (const joint of ['Hip', 'Knee', 'Ankle']) {
      const ankle = joint === 'Ankle';
      add(details, joint + ' at ' + phase, phase + joint + 'Deg', '°', 1, ankle ? -90 : 0, ankle ? 90 : 180);
    }
  }
  add(details, 'Ball tracking', 'ballCoveragePct', '%');
  add(details, 'Body tracking', 'bodyCoveragePct', '%');
  add(details, 'Longest ball gap', 'longestBallGapS', ' s', 2);
  return { main, details };
}

export function stationRep(playerId: string, id: string, data: Raw): StationRep | null {
  const { stationType, drillType, sourceTakeId, sessionId, repNumber, testingEventId, replaySha256 } = data;
  const recordedAt = timestamp(data.recordedAt);
  if (!isSegment(playerId) || !isSegment(id) || playerId !== data.playerDocId || data.stationSchemaVersion !== 1
    || !isSegment(testingEventId) || data.stationId !== stationType
    || !isSegment(sourceTakeId) || !recordedAt || typeof drillType !== 'string'
    || typeof repNumber !== 'number' || !Number.isSafeInteger(repNumber) || repNumber < 1
    || data.resultsValid !== true || data.processingStatus !== 'completed' || data.reviewStatus !== 'reviewed'
    || failedAttempt(data) || (data.resultStatus as Raw | undefined)?.duplicate) return null;
  if (stationType !== 'technique' && stationType !== 'ballMastery') return null;
  if (data.algorithmVersion !== (stationType === 'technique' ? 'technique-v1' : 'mastery-v1')
    || sessionId !== ['testing', testingEventId, stationType, drillType].join('_')) return null;
  const drillTitle = stationType === 'technique' ? technique.get(drillType)
    : /^BM-[0-9]{3}$/.test(drillType) ? drillType : null;
  if (!drillTitle) return null;
  const folder = playerId + '/station-results/' + sessionId + '/' + id + '/';
  const path = folder + 'replay.v1.json';
  const { videoStoragePath, videoGeneration } = data;
  const { profileStoragePath, profileGeneration, profileSlot, profileRepNumber, profileSha256 } = data;
  const profilePath = playerId + '/station-results/' + testingEventId + '/profile.v1.json';
  const profile = stationType === 'technique' && profileStoragePath === profilePath
    && typeof profileGeneration === 'string' && /^[1-9][0-9]*$/.test(profileGeneration)
    && typeof profileSha256 === 'string' && /^[a-f0-9]{64}$/.test(profileSha256)
    && typeof profileSlot === 'string' && /^P[0-9]{1,4}$/.test(profileSlot)
    && typeof profileRepNumber === 'number' && Number.isSafeInteger(profileRepNumber) && profileRepNumber > 0
    ? { player: playerId, event: testingEventId, path: profilePath, generation: profileGeneration,
      sha256: profileSha256, slot: profileSlot, number: profileRepNumber } : null;
  const mime = videoStoragePath === folder + 'video.mov' ? 'video/quicktime'
    : videoStoragePath === folder + 'video.mp4' ? 'video/mp4' : null;
  return {
    id, profile, station: stationType, drill: drillType, drillTitle, event: testingEventId, repNumber, recordedAt, sourceTakeId,
    video: mime && typeof videoStoragePath === 'string' && typeof videoGeneration === 'string' && /^[1-9][0-9]*$/.test(videoGeneration)
      ? { path: videoStoragePath, generation: videoGeneration, mime } : null,
    replay: stationType === 'technique' && data.replayStoragePath === path
      && typeof replaySha256 === 'string' && /^[a-f0-9]{64}$/.test(replaySha256) ? { path, sha256: replaySha256 } : null,
    ...metrics(data),
  };
}
