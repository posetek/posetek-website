import type { D1PlayerInfo } from '../lib/d1Referrals';

export default function D1PlayerContext({ info }: { info?: D1PlayerInfo | null }) {
  const team = info?.teamName || 'Not recorded', organization = info?.organizationName || 'Not recorded';
  const age = info?.age == null ? 'Not recorded' : `${info.age} years`;
  return <dl className="d1-player-context" aria-label="Player information">
    <div><dt>Team</dt><dd>{team}</dd></div>
    <div><dt>Age</dt><dd>{age}</dd></div>
    <div><dt>Organization</dt><dd>{organization}</dd></div>
  </dl>;
}
