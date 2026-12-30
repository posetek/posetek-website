import type { AttemptProfile } from './peer-medians';
import type { TechniqueRow } from './reviewed-technique';
import { latestSessions } from './session-results';
import type { StationSource } from './station-source';

export type TrialComparison = {
  row: TechniqueRow;
  label: string;
  unit: 'm/s' | 's';
  player: number;
  trial: number;
};

const measured = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

// The profile reader already bound this exact take and the trial for its drill.
// A measured ball speed doesn't require a frame-accurate entry or strike.
function comparison(row: TechniqueRow, { attempt, trial }: AttemptProfile): TrialComparison | undefined {
  if (row.drill === 'passing' || row.drill === 'shooting') {
    if (!measured(row.speed) || !measured(trial.speed)) return;
    return { row, label: row.drill === 'passing' ? 'Pass speed' : 'Shot speed',
      unit: 'm/s', player: row.speed, trial: trial.speed };
  }
  // Only compare completed courses timed from box entry, never a partial track or estimated lap.
  if (row.drill === 'dribbling' && row.dribbleStart === 'fed' && measured(row.courseTime) &&
      [attempt, trial].every(run => run.courseOK === true && !run.standing && run.mark === 'Entry') &&
      measured(attempt.lap) && Math.abs(attempt.lap - row.courseTime) <= .001 && measured(trial.lap)) {
    return { row, label: 'Dribble time', unit: 's', player: row.courseTime, trial: trial.lap };
  }
}

// Use one measured attempt per drill from the same latest sessions shown in Overview.
// Resolve independently so a missing or slow event can't hide another drill.
export async function loadTrialComparisons(source: StationSource, rows: TechniqueRow[], show: (result: TrialComparison) => void) {
  if (!source.profile) return;
  await Promise.all(latestSessions(rows).map(async ({ row, session }) => {
    if (row.drill === 'mastery') return;
    const latest = session.filter(r => r.profile && (r.drill === 'dribbling'
      ? r.dribbleStart === 'fed' && measured(r.courseTime) : measured(r.speed)))
      .sort((a, b) => b.recordedAt - a.recordedAt || b.number - a.number)[0];
    if (!latest) return;
    const profile = await source.profile?.(latest).catch(() => undefined);
    const result = profile && comparison(latest, profile);
    if (result) show(result);
  }));
}
