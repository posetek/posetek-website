import type { AthleteTestReport } from '../report';
import { replayHash, type TechniqueRow } from './reviewed-technique';

// iPhone hashes newline-separated UTF-8 fields. A link only selects among results
// this player has already loaded. Nothing from the URL becomes a database key.
async function match<T>(rows: T[], hash: string, fields: (row: T) => string[]) {
  if (!/^[a-f0-9]{64}$/.test(hash)) return;
  const matches = await Promise.all(rows.map(async row => {
    const parts = fields(row);
    if (parts.some(part => !part || /[\r\n]/.test(part))) return;
    const digest = await replayHash(new TextEncoder().encode(parts.join('\n')));
    if (digest === hash) return row;
  }));
  const found = matches.filter(row => row !== undefined);
  return found.length === 1 ? found[0] : undefined;
}

export async function linkedReview(rows: TechniqueRow[], fragment: string) {
  if (!fragment.startsWith('#review=')) return;
  return match(rows, fragment.slice('#review='.length), row => [row.player, row.event, row.id, row.take]);
}

export async function linkedTest(report: AthleteTestReport, fragment: string) {
  if (!fragment.startsWith('#test=')) return;
  const measured = report.metrics.filter(metric => metric.status === 'measured' && metric.result?.trim());
  // The best attempt can change without changing the event date. Use the score before unit conversion.
  return match(measured, fragment.slice('#test='.length), metric => [
    report.playerId, String(Math.trunc(report.testDateMillis)), metric.id, metric.result!,
    metric.recordedAtMillis == null ? '-' : String(Math.trunc(metric.recordedAtMillis)),
  ]);
}
