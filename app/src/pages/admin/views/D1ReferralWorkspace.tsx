import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useParams } from 'react-router-dom';
import { D1_LABELS, downloadD1Recommendation, downloadAllD1Recommendations, recoverD1Referral, unapproveD1Referral, loadD1DecisionWorkspace, hasActiveD1Decision } from '../lib/d1Referrals';
import type { D1DecisionRecord, D1Workspace } from '../lib/d1Referrals';
import { useAccountLoad } from '../lib/useAccountLoad';
import { setD1TabMotion } from '../lib/d1TabMotion';
import { useD1ReferralSession } from './D1ReferralSession';
import AcademyReferrals, { D1ReferralQueue } from './AcademyReferrals';
import Icon from './AdminWorkspaceIcon';
import D1RecommendationStatus from './D1RecommendationStatus';
import D1DecisionReceipt from './D1DecisionReceipt';
import { DecisionHistoryTable } from './D1DecisionHistory';
import D1ReferralCard from './D1ReferralCard';
import { auth } from '../../../lib/firebase';
import './d1-demo.scss';

function DecidedPlayers({ records: allRecords, onArchive }: { records: D1DecisionRecord[]; onArchive: (players: D1DecisionRecord[]) => Promise<void> }) {
  const records = allRecords.filter(hasActiveD1Decision);
  const [message, setMessage] = useState(''), [busyPlayerId, setBusyPlayerId] = useState('');
  const approved = records.filter(record => record.approval);
  async function recover(record: D1DecisionRecord) {
    if (busyPlayerId) return;
    setBusyPlayerId(record.playerId); setMessage('');
    try { await recoverD1Referral(record); setMessage(`${record.playerName} returned to candidates. The rejection remains in history.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Recovery failed. Please try again.'); }
    finally { setBusyPlayerId(''); }
  }
  async function archive(players: D1DecisionRecord[]) {
    if (busyPlayerId || !players.length) return;
    setBusyPlayerId('archive'); setMessage('');
    try { await onArchive(players); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Archive failed. Refresh and try again.'); }
    finally { setBusyPlayerId(''); }
  }
  async function unapprove(record: D1DecisionRecord) {
    if (busyPlayerId) return;
    setBusyPlayerId(record.playerId); setMessage('');
    try { await unapproveD1Referral(record); setMessage(`${record.playerName}'s approval removed. The player is back in Candidates.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Approval could not be removed.'); }
    finally { setBusyPlayerId(''); }
  }
  async function downloadAll() {
    if (busyPlayerId) return;
    setBusyPlayerId('download'); setMessage('');
    try { await downloadAllD1Recommendations(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Download failed.'); }
    finally { setBusyPlayerId(''); }
  }
  return <section className="d1-referrals-page">
    <div className="d1-referral-results">
      <div className="d1-referral-results-heading demo-decision-toolbar"><span>{records.length} {records.length === 1 ? 'athlete' : 'athletes'}</span><div className="demo-bulk-actions"><button className="quiet-button" disabled={!records.length || !!busyPlayerId} onClick={() => archive(records)}>Archive all</button><button className="primary-cta" title="Download all approved recommendations" disabled={!approved.length || !!busyPlayerId} onClick={() => void downloadAll()}>Download all</button></div></div>
      {records.length ? <div className="d1-referral-candidates demo-approved-table" role="region" aria-label="Player decisions" tabIndex={0}>
        <table><thead><tr><th scope="col">Athlete</th><th scope="col">Current standing</th><th scope="col">Decision</th><th scope="col" className="d1-action-cell">Actions</th></tr></thead>
          <tbody>{records.map(record => <tr key={record.playerId}>
            <th scope="row"><Link to={`/admin/academy-referrals/player/${encodeURIComponent(record.playerId)}`}>{record.approval?.playerName || record.playerName}</Link></th>
            <td>{D1_LABELS[record.current.status]}<small>{record.current.qualifyingCount} of 5 meet D1</small></td>
            <td><D1RecommendationStatus record={record} /><D1DecisionReceipt byName={record.approval?.approvedByName ?? record.rejection?.rejectedByName} byUid={record.approval?.approvedByUid ?? record.rejection?.rejectedByUid} atMillis={record.approval?.approvedAtMillis ?? record.rejection!.rejectedAtMillis} />{record.rejection && <small className="demo-decision-reason">{record.rejection.reason}</small>}</td>
            <td className="d1-action-cell"><div className="demo-row-actions">{record.approval && <button className="quiet-button d1-decision-icon" disabled={!!busyPlayerId} aria-label={`Download ${record.playerName}`} title={`Download ${record.playerName}`} onClick={() => void downloadD1Recommendation(record.playerId).catch(error => setMessage(error.message))}><Icon name="download" /></button>}<button className="quiet-button demo-archive-action" disabled={!!busyPlayerId} aria-label={`Archive ${record.playerName}`} onClick={() => archive([record])}>Archive</button>{record.approval ? <button className="demo-text-button" disabled={!!busyPlayerId} aria-label={`Remove approval for ${record.playerName}`} onClick={() => unapprove(record)}>Remove approval</button> : <button className="demo-text-button" disabled={!!busyPlayerId} aria-label={`Return ${record.playerName} to candidates`} onClick={() => void recover(record)}>{busyPlayerId === record.playerId ? 'Returning…' : 'Return to candidates'}</button>}</div></td>
          </tr>)}</tbody>
        </table>
      </div> : <p>No decisions awaiting archive. Review a candidate or find past decisions in History.</p>}
    </div>
    {message && <p role="status">{message}</p>}
    <p className="d1-referral-context">Attach the downloaded file to your own email. Recommendations are downloaded for manual sharing.</p>
  </section>;
}
type DecisionSelection = { view: 'decisions' | 'history'; search: string };
type DecisionSelectionProps = { selection: DecisionSelection; onSelect: (selection: DecisionSelection) => void };
function DecisionHistory({ selection, onSelect, workspace }: DecisionSelectionProps & { workspace: D1Workspace }) {
  const { search } = selection;
  const [busyPlayerId, setBusyPlayerId] = useState(''), [message, setMessage] = useState('');
  async function recover(record: D1DecisionRecord) {
    if (busyPlayerId) return;
    setBusyPlayerId(record.playerId); setMessage('');
    try { await recoverD1Referral(record); setMessage(`${record.playerName} returned to candidates. The rejection remains in history.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Recovery failed. Please try again.'); }
    finally { setBusyPlayerId(''); }
  }
  async function download(record: D1DecisionRecord) {
    if (busyPlayerId) return;
    setBusyPlayerId(record.playerId); setMessage('');
    try { await downloadD1Recommendation(record.playerId); setMessage(`${record.playerName}'s recommendation downloaded.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Download failed. Please try again.'); }
    finally { setBusyPlayerId(''); }
  }
  const query = search.trim().toLocaleLowerCase();
  const records = workspace.history.filter(entry => `${entry.playerName} ${entry.reason}`.toLocaleLowerCase().includes(query)).sort((a, b) => b.atMillis - a.atMillis || b.id.localeCompare(a.id));
  return <section className="d1-referrals-page">
    <div className="d1-referral-results"><div className="d1-referral-results-heading demo-history-toolbar"><span>{records.length} {records.length === 1 ? 'decision' : 'decisions'}</span><label className="demo-history-search"><span className="admin-sr-only">Search</span><Icon name="search" /><input type="search" value={search} onChange={event => onSelect({ ...selection, search: event.target.value })} placeholder="Search" /></label></div>{records.length ? <DecisionHistoryTable records={records} showPlayer actions={entry => {
      const record = workspace.records.find(item => item.playerId === entry.playerId);
      if (record?.approval && entry.status === 'approved' && entry.id === String(record.decisionVersion).padStart(12, '0')) return <button className="quiet-button" disabled={!!busyPlayerId} aria-label={`Download ${record.playerName}`} onClick={() => void download(record)}>{busyPlayerId === record.playerId ? 'Downloading…' : 'Download'}</button>;
      return record?.rejection && entry.id === String(record.decisionVersion).padStart(12, '0') ? <button className="quiet-button" disabled={!!busyPlayerId} aria-label={`Return ${record.playerName} to candidates`} onClick={() => void recover(record)}>{busyPlayerId === record.playerId ? 'Returning…' : 'Return to candidates'}</button> : null;
    }} /> : <p>No decisions match your search.</p>}</div>
    {message && <p role="status">{message}</p>}
  </section>;
}
function Decisions({ onArchive, selection, onSelect, workspace }: { onArchive: (players: D1DecisionRecord[]) => Promise<void>; workspace: D1Workspace } & DecisionSelectionProps) {
  const { view } = selection;
  return <section className="d1-referrals-page">
    <div className="d1-referral-filters d1-folder-tabs demo-decision-switch" role="group" aria-label="Decision views" onClickCapture={setD1TabMotion} onKeyDownCapture={setD1TabMotion}>
      <button className={`quiet-button${view === 'decisions' ? ' selected' : ''}`} type="button" aria-label="Decisions" aria-pressed={view === 'decisions'} onClick={() => onSelect({ ...selection, view: 'decisions' })}><span className="d1-folder-label"><Icon name="fact_check" /><span>Decisions</span></span></button>
      <button className={`quiet-button${view === 'history' ? ' selected' : ''}`} type="button" aria-label="History" aria-pressed={view === 'history'} onClick={() => onSelect({ ...selection, view: 'history' })}><span className="d1-folder-label"><Icon name="history" /><span>History</span></span></button>
    </div>
    {view === 'decisions' ? <DecidedPlayers records={workspace.records} onArchive={onArchive} /> : <DecisionHistory workspace={workspace} selection={selection} onSelect={onSelect} />}
  </section>;
}
function PlayerReview() {
  const { playerId = '' } = useParams();
  return <D1ReferralCard key={playerId} playerId={playerId} reviewName="Player" />;
}
export default function D1ReferralWorkspace({ preview = false }: { preview?: boolean }) {
  const session = useD1ReferralSession();
  const loader = useCallback(() => preview ? Promise.resolve({ records: [], history: [], activeCount: 0 }) : loadD1DecisionWorkspace(), [preview]);
  const { state, refresh } = useAccountLoad(loader);
  const previous = useRef<{ uid?: string; data: D1Workspace } | null>(null);
  if (state.kind === 'ready') previous.current = { uid: auth.currentUser?.uid, data: state.data };
  if (state.kind === 'error') previous.current = null;
  const data = state.kind === 'ready' ? state.data : state.kind === 'loading' && previous.current?.uid === auth.currentUser?.uid ? previous.current?.data : null;
  useEffect(() => {
    window.addEventListener('d1-referrals-changed', refresh);
    return () => window.removeEventListener('d1-referrals-changed', refresh);
  }, [refresh]);
  const [selection, setSelection] = useState<DecisionSelection>({ view: 'decisions', search: '' });
  const chosen = session?.selection ?? selection;
  const select = session?.setSelection ?? setSelection;
  return <>
    <nav className="demo-switch" aria-label="Referral workflow" onClickCapture={setD1TabMotion} onKeyDownCapture={setD1TabMotion}>
      <NavLink end to="/admin/academy-referrals"><Icon name="groups" /><span><strong>Candidates</strong><small>Review D1 readiness</small></span><span className="demo-count">{session?.counts?.candidates ?? '…'}</span></NavLink>
      <NavLink to="/admin/academy-referrals/decisions"><Icon name="fact_check" /><span><strong>Decisions</strong><small>Accepted & rejected</small></span><span className="demo-count">{state.kind === 'ready' ? state.data.activeCount : '…'}</span></NavLink>
    </nav>
    <Routes>
      <Route index element={<AcademyReferrals preview={preview} filter={session?.filter} onFilterChange={session?.setFilter} />} />
      <Route path="player/:playerId" element={<PlayerReview />} />
      <Route path="decisions" element={state.kind === 'error' ? <><p role="alert">{state.message}</p><button className="quiet-button" onClick={refresh}>Retry decisions</button></> : data ? <div aria-busy={state.kind === 'loading'} inert={state.kind === 'loading'}><Decisions workspace={data} selection={chosen} onSelect={select} onArchive={records => session ? session.archive(records) : Promise.reject(new Error('Reload the admin workspace.'))} /></div> : <D1ReferralQueue records={[]} loading showRequirements={false} loadingLabel="Loading decisions" />} />
    </Routes>
  </>;
}
