import type { Lap, PassSampleData } from './pass-scene';
import type { TechniqueRow } from './reviewed-technique';

type Focus = { column: number; title: string; detail: string };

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
    const index = gaps.indexOf(gap);
    const title = ['Reach the middle gate sooner', 'Reach the outer gate sooner', 'Return to center sooner'][index];
    const section = ['The first section', 'The middle section', 'The return'][index];
    return { column: 0, title, detail: `${section} took about ${(gap / 100).toFixed(2)} s longer than D1.` };
  }

  const shot = row.drill === 'shooting';
  const { speed, accuracy } = d1.metrics;
  if (shot && row.isGoal === false && d1.shot?.isGoal) {
    return { column: 1, title: 'Get the shot on target', detail: 'D1 scored. Your shot missed.' };
  }
  // A reviewed D1 pass can only have an accuracy score for a confirmed hit.
  if (!shot && row.hit === false && accuracy != null) {
    return { column: 2, title: 'Hit the gate', detail: 'D1 hit the gate. Aim for its center.' };
  }
  if (row.accuracy != null && accuracy != null) {
    const gap = Math.round(accuracy) - Math.round(row.accuracy);
    if (gap > 0) {
      const title = shot ? 'Work on shot placement' : 'Aim for the center of the gate';
      const scored = shot && row.isGoal && d1.shot?.isGoal ? 'You both scored. ' : '';
      return { column: 2, title, detail: `${scored}D1’s accuracy was ${gap} point${gap === 1 ? '' : 's'} higher.` };
    }
  }
  if (row.speed == null || speed == null || (shot ? row.isGoal === false : row.hit === false)) return;
  const gap = hundredths(speed) - hundredths(row.speed);
  if (gap <= 0) return;
  const kind = shot ? 'shot' : 'pass';
  const aim = !shot && row.hit ? ' Keep aiming for the center of the gate.' : '';
  return {
    column: shot ? 0 : 1, title: `Add pace to your ${kind}`,
    detail: `D1’s ${kind} was ${(gap / 100).toFixed(2)} m/s faster.${aim}`,
  };
}
