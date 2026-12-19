import { useCallback } from 'react';
import type { PlayerRow } from '../lib/accounts';
import { hasCampIds, loadMgaCampBaseline } from '../lib/mgaCampBaseline';
import { useAccountLoad } from '../lib/useAccountLoad';
import './mga-camp-baseline.scss';

type Props = { player: Pick<PlayerRow, 'id' | 'organizationId' | 'teamId' | 'name'>; planner?: boolean };

export default function MgaCampBaseline({ player, planner }: Props) {
  if (!hasCampIds(player)) return null;
  return <CampReadout key={player.id} player={player} planner={planner} />;
}

function CampReadout({ player, planner }: Props) {
  const { id, organizationId, teamId } = player;
  const load = useCallback(() => loadMgaCampBaseline({ id, organizationId, teamId }), [id, organizationId, teamId]);
  const { state, refresh } = useAccountLoad(load);
  if (state.kind === 'error') return <p role="status" className="admin-note">
    Camp results are unavailable. <button type="button" className="quiet-button" onClick={refresh}>Try again</button>
  </p>;
  if (state.kind !== 'ready' || !state.data || state.data.playerId !== id
      || state.data.organizationId !== organizationId || state.data.teamId !== teamId) return null;
  const { source, testDate, sprint30YdSeconds, bestVerticalJumpInches } = state.data;
  return <section className="mga-camp-baseline ph-no-capture" data-clarity-mask="true" aria-label="MGA Camp baseline">
    <div className="mga-camp-caption">
      <strong>MGA Camp baseline{planner && ` · ${player.name}`}</strong>
      <span>{source} · <time dateTime={testDate}>Dec 13, 2026</time></span>
    </div>
    <dl>
      <div><dt>30-yard sprint</dt><dd>{sprint30YdSeconds} s</dd></div>
      <div><dt>Best vertical jump</dt><dd>{bestVerticalJumpInches === null ? 'No result' : bestVerticalJumpInches + ' in'}</dd></div>
    </dl>
    <small>For coaching reference only. These results do not change automated plan priorities.</small>
  </section>;
}
