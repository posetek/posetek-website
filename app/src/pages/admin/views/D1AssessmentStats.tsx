import { format } from '../../../lib/benchmarks';
import type { D1Assessment } from '../lib/d1Referrals';

const categories = [
  ['striking', 'Striking', [['ballSpeed', 'Ball speed']]],
  ['power', 'Power', [['verticalJumpHeight', 'Vertical'], ['broadJumpDistance', 'Broad']]],
  ['speed', 'Speed', [['sprintCompletionTime', 'Time']]],
  ['ballControl', 'Ball control', [['dribbleTotalTime', 'Time']]],
  ['agility', 'Agility', [['codTotalTime', 'Time']]],
] as const;
export default function D1AssessmentStats({ assessment }: { assessment: D1Assessment }) {
  return <div className="d1-assessment-stats">
    <table><caption>Assessment stats · D1 = 100</caption>
      <thead><tr><th scope="col">Category</th><th scope="col">Best verified</th><th scope="col" className="d1-referral-score">D1 score</th></tr></thead>
      <tbody>{categories.map(([axis, category, measurements]) => <tr key={axis}>
        <th scope="row">{category}</th>
        <td>{measurements.map(([key, label]) => <span key={key}>{label}: {Number.isFinite(assessment.measurements?.[key]) ? format(key, assessment.measurements![key]) : 'Unavailable'}</span>)}</td>
        <td className="d1-referral-score">{Number.isFinite(assessment.axes[axis]) ? assessment.axes[axis].toFixed(2) : 'Unavailable'}</td>
      </tr>)}</tbody>
    </table>
    {!assessment.measurements && <p>Measurements are unavailable for this assessment.</p>}
  </div>;
}
