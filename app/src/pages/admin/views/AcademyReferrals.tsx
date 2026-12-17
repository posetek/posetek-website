import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { approveD1Referral, D1_LABELS, loadD1Referral, loadD1Referrals, rejectD1Referral } from '../lib/d1Referrals';
import type { D1Referral, D1Filter } from '../lib/d1Referrals';
import { useAccountLoad } from '../lib/useAccountLoad';
import { setD1TabMotion } from '../lib/d1TabMotion';
import D1RejectionForm from './D1RejectionForm';
import Icon from './AdminWorkspaceIcon';
import './d1-referrals.scss';

export function D1ReferralQueue({ records, loading = false, loadingLabel = 'Loading candidates', filtered = false, showRequirements = true, onApprove, onReject, busyPlayerId = '' }: { records: D1Referral[]; loading?: boolean; loadingLabel?: string; filtered?: boolean; showRequirements?: boolean; onApprove?: (record: D1Referral) => void; onReject?: (record: D1Referral) => void; busyPlayerId?: string }) {
  const navigate = useNavigate();
  if (!loading && !records.length) return <p>{filtered ? 'No athletes match this filter on this page. Check the next page if available.' : 'No candidates are available yet. Complete formal assessments are checked automatically.'}</p>;
  return <div className="d1-referral-candidates" role="region" aria-label="Referral candidates" tabIndex={0}>
    {loading && <span className="admin-sr-only" role="status">Loading players…</span>}
    <table aria-busy={loading} aria-label={loading ? loadingLabel : `Candidates on this page · ${records.length}`}>
      <thead><tr><th scope="col">Athlete</th><th scope="col">Current standing</th>{showRequirements && <th scope="col">Still needed to qualify</th>}<th scope="col">Latest assessment</th><th scope="col" className="d1-action-cell"><span className="d1-referral-context">Action</span></th></tr></thead>
      <tbody>{loading ? Array.from({ length: 6 }, (_, row) => <tr key={row} className="d1-skeleton-row" aria-hidden="true">
        {Array.from({ length: showRequirements ? 5 : 4 }, (_, column) => <td key={column}><span className="d1-skeleton-line" /><span className="d1-skeleton-line d1-skeleton-line-short" /></td>)}
      </tr>) : records.map(record => {
        const latest = record.current.assessments[0];
        const path = `/admin/academy-referrals/player/${encodeURIComponent(record.playerId)}`;
        return <tr key={record.playerId} className="d1-candidate-row" onClick={event => { if (event.target instanceof Element && !event.target.closest('a, button')) navigate(path); }}>
          <th scope="row"><Link to={path} aria-label={`Review ${record.playerName || 'player'}`}>{record.playerName || 'Player record'}</Link></th>
          <td><span>{D1_LABELS[record.current.status]}</span><small>{record.current.qualifyingCount} of {record.current.assessments.length} meet D1</small></td>
          {showRequirements && <td className="d1-referral-needs">{record.current.status === 'qualifying' ? 'All requirements met' : <ul>{(record.current.remainingRequirements?.length ? record.current.remainingRequirements : [record.current.reason]).map(requirement => <li key={requirement}>{requirement}</li>)}</ul>}</td>}
          <td>{latest ? <><span>{latest.overall.toFixed(2)}</span><small>{new Date(latest.atMillis).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} · UTC</small></> : 'No complete assessments'}</td>
          <td className="d1-action-cell"><div className="d1-candidate-actions">{onApprove && !record.approval && record.current.status === 'qualifying' && <button className="primary-cta d1-decision-icon" title="Approve recommendation" type="button" aria-busy={busyPlayerId === record.playerId} disabled={!!busyPlayerId} aria-label={`Approve ${record.playerName || 'player'}`} onClick={() => onApprove(record)}><Icon name="check" /></button>}{onReject && !record.rejection && <button className="quiet-button d1-reject-button d1-decision-icon" title="Reject recommendation" type="button" disabled={!!busyPlayerId} aria-label={`Reject ${record.playerName || 'player'}`} onClick={() => onReject(record)}><Icon name="close" /></button>}</div></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
type CandidateFilterProps = { filter?: D1Filter; onFilterChange?: (filter: D1Filter) => void };
function LiveQueue({ filter: selectedFilter, onFilterChange }: CandidateFilterProps) {
  const [localFilter, setLocalFilter] = useState<D1Filter>('qualifying');
  const filter = selectedFilter ?? localFilter;
  const setFilter = onFilterChange ?? setLocalFilter;
  const [refreshTooltip, setRefreshTooltip] = useState(false);
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const after = cursors.at(-1) ?? null;
  const loader = useCallback(() => loadD1Referrals(after, filter), [after, filter]);
  const { state, refresh } = useAccountLoad(loader);
  const [busyPlayerId, setBusyPlayerId] = useState(''), [message, setMessage] = useState('');
  const [rejecting, setRejecting] = useState<D1Referral | null>(null), [reason, setReason] = useState('');
  async function reject() {
    if (!rejecting || busyPlayerId || !reason.trim()) return;
    setBusyPlayerId(rejecting.playerId); setMessage('');
    try { await rejectD1Referral(rejecting, reason); setMessage(`${rejecting.playerName} moved to Decisions. They can be returned to candidates from there.`); setRejecting(null); setReason(''); }
    catch (error) {
      setMessage(error instanceof Error ? error.message : 'Rejection failed. Please try again.');
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code).split('/').pop() : '';
      if (code === 'aborted' || code === 'failed-precondition') {
        try { setRejecting(await loadD1Referral(rejecting.playerId)); }
        catch { setRejecting(null); setMessage('The updated results could not be loaded. Open the player review before trying again.'); }
      }
    }
    finally { setBusyPlayerId(''); refresh(); }
  }
  async function approve(record: D1Referral) {
    if (busyPlayerId) return;
    setBusyPlayerId(record.playerId); setMessage('');
    try { await approveD1Referral(record); setMessage(`${record.playerName} approved.`); }
    catch (error) {
      setMessage(error instanceof Error ? error.message : 'Approval failed. Please try again.');
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code).split('/').pop() : '';
      if (code === 'aborted' || code === 'failed-precondition') {
        try { await loadD1Referral(record.playerId); }
        catch { setMessage('Approval failed and the updated results could not be loaded. Open the player review to refresh before trying again.'); }
      }
    }
    finally { setBusyPlayerId(''); refresh(); }
  }
  return <>
    <div className="d1-referral-filters d1-folder-tabs" role="group" aria-label="Filter athletes" onClickCapture={setD1TabMotion} onKeyDownCapture={setD1TabMotion}>
      {([['all', 'All candidates'], ['qualifying', 'Qualifying'], ['close', 'Close to qualifying']] as const).map(([value, label]) =>
        <button key={value} className={`quiet-button${filter === value ? ' selected' : ''}`} type="button" aria-pressed={filter === value} title={value === 'close' ? 'Five complete assessments within 90 days, with at least three scoring 100 or above. Includes athletes needing a retest or the 28-day span. Fewest remaining requirements first.' : undefined} onClick={() => { setFilter(value); setCursors([null]); }}><span className="d1-folder-label">{label}</span></button>)}
    </div>
    {rejecting && <D1RejectionForm error={message} playerName={rejecting.playerName} approved={!!rejecting.approval} reason={reason} busy={!!busyPlayerId} onChange={setReason} onCancel={() => { setRejecting(null); setReason(''); }} onSubmit={() => void reject()} />}
    <div className="d1-referral-results">
      <div className="d1-referral-results-heading">
        <span>{state.kind === 'ready' ? `Candidates on this page · ${state.data.records.length}` : 'Candidates'}</span>
        <button className="quiet-button d1-referral-refresh" type="button" aria-label="Refresh candidates" title={refreshTooltip ? 'Refresh candidates' : undefined} onMouseEnter={() => setRefreshTooltip(true)} onMouseLeave={() => setRefreshTooltip(false)} aria-busy={state.kind === 'loading'} disabled={state.kind === 'loading'} onClick={() => { setRefreshTooltip(false); setCursors([null]); refresh(); }}><span aria-hidden="true">↻</span></button>
      </div>
      {state.kind === 'loading' && <D1ReferralQueue records={[]} loading showRequirements={filter !== 'qualifying'} />}
      {state.kind === 'error' && <p role="alert">{state.message}</p>}
      {state.kind === 'ready' && <D1ReferralQueue records={state.data.records} filtered showRequirements={filter !== 'qualifying'} onApprove={record => void approve(record)} onReject={record => { setRejecting(record); setReason(''); setMessage(''); }} busyPlayerId={busyPlayerId} />}
    </div>
    {message && <p role="status">{message}</p>}
    <nav className="d1-referral-pagination" aria-label="Candidate pages">
      <button className="quiet-button" type="button" disabled={state.kind === 'loading' || cursors.length === 1} onClick={() => setCursors(value => value.slice(0, -1))}>Previous</button>
      <button className="quiet-button" type="button" disabled={state.kind !== 'ready' || !state.data.nextCursor} onClick={() => { if (state.kind === 'ready' && state.data.nextCursor) setCursors(value => [...value, state.data.nextCursor]); }}>Next</button>
    </nav>
  </>;
}
export default function AcademyReferrals({ preview = false, ...filterProps }: { preview?: boolean } & CandidateFilterProps) {
  return <section className="d1-referrals-page">
    <header className="admin-heading"><div><p className="d1-referral-label">Review tools</p><h1>Academy referrals</h1>
      <p>Athletes qualify when at least four of their latest five complete formal assessments score 100 or above (D1), including the latest. All five must be within the past 90 days and span at least 28 days, with the latest completed within 14 days. Review qualifying athletes and approve recommendations for manual sharing.</p></div></header>
    <p className="d1-referral-context">Current standing and saved approvals are shown separately. Only PoseTek admins can access this workspace.</p>
    {preview ? <D1ReferralQueue records={[]} /> : <LiveQueue {...filterProps} />}
  </section>;
}
