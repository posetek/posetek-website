import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { loadD1ReferralHistory } from '../lib/d1Referrals';
import D1DecisionReceipt from './D1DecisionReceipt';
import type { D1Decision } from '../lib/d1Referrals';
import { useAccountLoad } from '../lib/useAccountLoad';

export function DecisionHistoryTable({ records, showPlayer = false, actions }: { records: D1Decision[]; showPlayer?: boolean; actions?: (entry: D1Decision) => ReactNode }) {
  if (!records.length) return <p>No recommendation decisions yet.</p>;
  return <div className="d1-referral-candidates" role="region" aria-label="Recommendation decision history" tabIndex={0}>
    <table><thead><tr>{showPlayer && <th scope="col">Athlete</th>}<th scope="col">Decision</th><th scope="col">Date · UTC</th><th scope="col">Reason / context</th>{actions && <th scope="col" className="d1-action-cell">Action</th>}</tr></thead>
      <tbody>{records.map(entry => <tr key={`${entry.playerId}:${entry.id}`}>
        {showPlayer && <th scope="row"><Link to={`/admin/academy-referrals/player/${encodeURIComponent(entry.playerId)}`}>{entry.playerName}</Link></th>}
        <td><span className={`d1-decision-status d1-decision-status-${entry.status === 'approved' ? 'green' : entry.status === 'rejected' ? 'red' : 'yellow'}`}>{entry.status === 'approved' ? 'Approved' : entry.status === 'rejected' ? 'Rejected' : entry.status === 'recovered' ? 'Returned to candidates' : 'Approval removed'}</span></td>
        <td><D1DecisionReceipt byName={entry.byName} byUid={entry.byUid} atMillis={entry.atMillis} /></td>
        <td className="d1-decision-reason">{entry.reason || (entry.status === 'approved' ? 'Recommended for academy consideration.' : 'Returned to candidates for review.')}</td>{actions && <td className="d1-action-cell">{actions(entry)}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}
export default function D1DecisionHistory({ playerId }: { playerId: string }) {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const after = cursors.at(-1) ?? null;
  const loader = useCallback(() => loadD1ReferralHistory(playerId, after), [playerId, after]);
  const { state, refresh } = useAccountLoad(loader);
  return <section className="d1-decision-history"><h3>Recommendation history</h3><p className="d1-referral-context">Past decisions stay here when a recommendation changes. Rejection reasons are internal and excluded from academy downloads.</p>
    {state.kind === 'loading' && <p role="status">Loading decisions…</p>}
    {state.kind === 'error' && <><p role="alert">{state.message}</p><button className="quiet-button" onClick={refresh}>Retry history</button></>}
    {state.kind === 'ready' && <DecisionHistoryTable records={state.data.records} />}
    {(cursors.length > 1 || (state.kind === 'ready' && state.data.nextCursor)) && <nav className="d1-referral-pagination" aria-label="Decision history pages">
      <button className="quiet-button" disabled={state.kind === 'loading' || cursors.length === 1} onClick={() => setCursors(value => value.slice(0, -1))}>Newer decisions</button>
      <button className="quiet-button" disabled={state.kind !== 'ready' || !state.data.nextCursor} onClick={() => { if (state.kind === 'ready' && state.data.nextCursor) setCursors(value => [...value, state.data.nextCursor]); }}>Older decisions</button>
    </nav>}
  </section>;
}
