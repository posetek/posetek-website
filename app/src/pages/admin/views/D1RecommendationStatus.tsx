import type { D1Referral } from '../lib/d1Referrals';

export default function D1RecommendationStatus({ record }: { record: Pick<D1Referral, 'approval' | 'rejection'> & { current: Pick<D1Referral['current'], 'status'> } }) {
  const tone = record.approval ? 'green' : record.rejection ? 'red' : 'yellow';
  const label = record.approval ? 'Approved' : record.rejection ? 'Rejected' : record.current.status === 'qualifying' ? 'Awaiting review' : 'Not ready for approval';
  return <span className={`d1-decision-status d1-decision-status-${tone}`}>{label}</span>;
}
