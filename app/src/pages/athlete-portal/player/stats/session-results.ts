import type { TechniqueRow } from './reviewed-technique';

export const drills = ['passing', 'dribbling', 'shooting'] as const;
export const titles = { passing: 'Passing', dribbling: 'Dribbling', shooting: 'Shooting', mastery: 'Ball Mastery' };
export const drillCode = (r: TechniqueRow) => r.mastery?.code ?? r.drill;

// A reviewed session covers one player's drill at one event, even when two events share a date.
export function sessionFor(rows: TechniqueRow[], selected: TechniqueRow) {
  return rows.filter(r => r.player === selected.player && r.event === selected.event && drillCode(r) === drillCode(selected));
}

// Overview represents a session. Prefer its latest recorded attempt, keeping
// the selector and individual scores on that same attempt.
export function openingAttempt(session: TechniqueRow[], latest: TechniqueRow) {
  if (latest.mastery || latest.video) return latest;
  return session.filter(r => r.video).sort((a, b) => b.recordedAt - a.recordedAt || b.number - a.number)[0] ?? latest;
}

export function latestSessions(rows: TechniqueRow[]) {
  const newest = new Map<string, TechniqueRow>();
  for (const row of rows) {
    const code = drillCode(row), prior = newest.get(code);
    if (!prior || row.recordedAt > prior.recordedAt ||
      (row.recordedAt === prior.recordedAt && row.number > prior.number)) newest.set(code, row);
  }
  return Array.from(newest.values(), r => ({ row: r, session: sessionFor(rows, r) }));
}

type Score = { label: string; number: string; unit: string; count: number; average: boolean };

export function sessionScores(session: TechniqueRow[]): Score[] {
  const scores: Score[] = [];
  if (!session.length) return scores;
  const first = session[0];
  const average = (label: string, key: 'accuracy' | 'speed' | 'interval' | 'courseTime' | 'efficiency', unit: string, places = 2) => {
    const values = session.map(r => r[key]).filter((v): v is number => v != null && Number.isFinite(v));
    if (!values.length) return;
    const mean = values.reduce((a, v) => a + v, 0) / values.length;
    scores.push({ label, number: mean.toFixed(places), unit, count: values.length, average: true });
  };
  const tally = (label: string, key: 'isGoal' | 'hit') => {
    const graded = session.filter(r => r[key] != null);
    if (graded.length) scores.push({ label, number: String(graded.filter(r => r[key]).length), unit: 'of ' + graded.length, count: graded.length, average: false });
  };
  if (first.drill === 'passing') {
    average('Touch to pass', 'interval', 's');
    average('Ball speed', 'speed', 'm/s');
    average('Accuracy', 'accuracy', '/100', 0);
    if (!scores.some(s => s.label === 'Accuracy')) tally('Gate hits', 'hit');
  } else if (first.drill === 'shooting') {
    average('Shot speed', 'speed', 'm/s');
    tally('Goals', 'isGoal');
    average('Accuracy', 'accuracy', '/100', 0);
  } else if (first.drill === 'dribbling') {
    // Only combine runs the reviewer confirmed used the same start. Estimated touches stay in the replay.
    const comparable = first.dribbleStart && session.every(r => r.dribbleStart === first.dribbleStart);
    if (comparable) average('Course time', 'courseTime', 's');
    if (comparable || session.length === 1) {
      average('Speed', 'speed', 'm/s');
      average('Path efficiency', 'efficiency', '%', 0);
    }
  }
  return scores;
}
