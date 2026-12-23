import type { Lap, PassSampleData } from './pass-scene';
import type { TechniqueRow } from './reviewed-technique';

type Focus = { column: number; title: string };

// Compare at the same precision as the displayed readings.
const hundredths = (value: number) => Math.round(Number(value.toFixed(2)) * 100);

function sections({ start, middle, outer, finish }: Lap) {
  return [middle - start, outer - middle, finish - outer].map(hundredths);
}

export function practiceFocus(row: TechniqueRow, rep?: PassSampleData, d1?: PassSampleData['reference']): Focus | undefined {
  if (!d1 || row.drill === 'mastery') return;
  if (row.drill === 'dribbling') {
    if (!rep?.lap || !d1.lap) return;
    const other = sections(d1.lap);
    const gaps = sections(rep.lap).map((time, i) => time - other[i]);
    const gap = Math.max(...gaps);
    if (gap <= 0) return;
    const section = ['to the middle gate', 'between gates', 'on the return'][gaps.indexOf(gap)];
    return { column: 0, title: `D1 was about ${(gap / 100).toFixed(2)} s faster ${section}` };
  }

  const shot = row.drill === 'shooting';
  const { speed, accuracy } = d1.metrics;
  if (shot && row.isGoal === false && d1.shot?.isGoal) {
    return { column: 1, title: 'Get the shot on target' };
  }
  // A reviewed D1 pass can only have an accuracy score for a confirmed hit.
  if (!shot && row.hit === false && accuracy != null) {
    return { column: 2, title: 'Aim for the center of the gate' };
  }
  if (row.accuracy != null && accuracy != null) {
    const gap = Math.round(accuracy) - Math.round(row.accuracy);
    if (gap > 0) {
      const metric = shot ? 'Shot placement' : 'Pass accuracy';
      return { column: 2, title: `${metric} · ${gap} point${gap === 1 ? '' : 's'} below D1` };
    }
  }
  if (row.speed == null || speed == null || (shot ? row.isGoal === false : row.hit === false)) return;
  const gap = hundredths(speed) - hundredths(row.speed);
  if (gap <= 0) return;
  const kind = shot ? 'shot' : 'pass';
  return { column: shot ? 0 : 1, title: `Add ${(gap / 100).toFixed(2)} m/s to match D1’s ${kind}` };
}
