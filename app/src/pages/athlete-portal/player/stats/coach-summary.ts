import type { TechniqueRow } from './reviewed-technique';
import { latestSessions } from './session-results';

const measurements = ['firstTouchToPassS', 'passSpeedMps', 'passAccuracyPct', 'gateHit', 'gateOffsetM',
  'gateCrossingXM', 'dribbleSpeedMps', 'touchCount', 'courseTimeS', 'pathEfficiencyPct', 'dribbleStart',
  'shotSpeedMps', 'isGoal', 'shotAccuracyPct', 'shotScorePct', 'masteryCount', 'masteryDurationS',
  'masteryUnit', 'masteryRatePerS', 'medianTouchDistanceCm', 'medianComHeightCm', 'ballCoveragePct',
  'bodyCoveragePct', 'longestBallGapS', 'touchHipDeg', 'touchKneeDeg', 'touchAnkleDeg', 'plantHipDeg',
  'plantKneeDeg', 'plantAnkleDeg'];

type Fields = Record<string, unknown>;
const record = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);

// Match the operator's publication against the same unrounded results used for the overview.
// A newer session, changed score, or withdrawn attempt invalidates only summaries that cite it.
export function publishedSummary(data: unknown, player: string, rows: TechniqueRow[], records: Map<string, Fields>): string | null {
  if (!record(data) || data.schemaVersion !== 1 || data.targetType !== 'stationSummary' || data.playerId !== player ||
      typeof data.summary !== 'string' || !data.summary.trim() || data.summary.length > 1000 || /[\p{Cc}\uFFFD]/u.test(data.summary) ||
      !Array.isArray(data.sessions) || data.sessions.length === 0) return null;
  const latest = latestSessions(rows);
  const matched = new Set<string>();
  for (const item of data.sessions) {
    if (!record(item) || typeof item.sessionId !== 'string' || matched.has(item.sessionId)) return null;
    const session = latest.find(({ row }) => records.get(row.id)?.sessionId === item.sessionId)?.session;
    const { repIds, results } = item;
    if (!session || !Array.isArray(repIds) || !Array.isArray(results) || repIds.length !== session.length ||
        results.length !== session.length || new Set(repIds).size !== session.length) return null;
    for (const row of session) {
      const saved = results[repIds.indexOf(row.id)], current = records.get(row.id);
      if (!current || !record(saved) || row.player !== player || current.drillType !== item.drillType ||
          current.sessionId !== item.sessionId || saved.sourceTakeId !== row.take || saved.recordedAtMs !== row.recordedAt ||
          saved.repNumber !== row.number || measurements.some(k => saved[k] !== current[k])) return null;
    }
    matched.add(item.sessionId);
  }
  return data.summary.trim();
}
