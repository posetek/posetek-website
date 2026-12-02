import D1PlayerContext from './D1PlayerContext';
import { Fragment, useCallback, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { approveD1Referral, D1_LABELS, downloadD1Recommendation, loadD1Referral, recoverD1Referral, rejectD1Referral, saveD1ReferralNotes } from '../lib/d1Referrals';
import type { D1Referral, D1Assessment } from '../lib/d1Referrals';
import D1AssessmentStats from './D1AssessmentStats';
import D1RecommendationStatus from './D1RecommendationStatus';
import D1DecisionHistory from './D1DecisionHistory';
import D1RejectionForm from './D1RejectionForm';
import Icon from './AdminWorkspaceIcon';
import { useAccountLoad } from '../lib/useAccountLoad';
import './d1-referrals.scss';

const date = (millis: number) => new Date(millis).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
function AssessmentRow({ assessment }: { assessment: D1Assessment }) {
  const [expanded, setExpanded] = useState(false), detailsId = useId();
  return <Fragment>
    <tr><th scope="row"><button className="d1-assessment-date" type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded(value => !value)}><Icon name="expand_more" />{date(assessment.atMillis)}</button></th><td className="d1-referral-score">{assessment.overall.toFixed(2)}</td><td className={assessment.overall >= 100 ? 'd1-referral-met' : 'd1-referral-context'}>{assessment.overall >= 100 ? 'Meets D1' : 'Below D1'}</td></tr>
    <tr id={detailsId} hidden={!expanded}><td colSpan={3}><D1AssessmentStats assessment={assessment} /></td></tr>
  </Fragment>;
}
export function D1ReferralDetails({ record, busy = false, onApprove, onDownload, showDownload = true, notes, onNotesChange, onSaveNotes, rejectionReason = '', rejectionError, onRejectionReasonChange, onReject, onRecover }: {
  record: D1Referral; busy?: boolean; onApprove: (overrideReason?: string) => void; onDownload: () => void; showDownload?: boolean;
  notes?: string; onNotesChange?: (value: string) => void; onSaveNotes?: () => void;
  rejectionReason?: string; rejectionError?: string; onRejectionReasonChange?: (value: string) => void; onReject?: () => void; onRecover?: () => void;
}) {
  const { current, approval } = record;
  const [rejecting, setRejecting] = useState(false);
  const [override, setOverride] = useState(false), [overrideReason, setOverrideReason] = useState('');
  const overrideId = useId();
  return <div className="d1-referral-details">
    <D1PlayerContext info={record.playerInfo} />
    <p className="d1-referral-label">Current standing</p>
    <h3>{D1_LABELS[current.status]}</h3>
    <p>{current.reason}</p>
    <details className="d1-referral-context"><summary>Qualification rule</summary>
      <p>Four of the latest five complete formal assessments must score at least 100, including the latest. They must span at least 28 days within the past 90 days, with a retest after 14 days.</p>
    </details>
    {current.assessments.length > 0 && <div className="d1-referral-table" tabIndex={0} role="region" aria-label="Assessment history">
      <table><caption>Most recent complete assessments · dates in UTC</caption>
        <thead><tr><th scope="col">Assessment</th><th scope="col" className="d1-referral-score">Score · D1 = 100</th><th scope="col">Result</th></tr></thead>
        <tbody>{current.assessments.map(row => <AssessmentRow key={row.eventId} assessment={row} />)}</tbody>
      </table>
    </div>}
    <p className="d1-referral-context">Qualification uses unrounded scores. Reference: {current.cell.replace('|', ' · ')} · generation {current.generation}. D1 references remain provisional.</p>
    {current.excluded.length > 0 && <details><summary>Assessments that do not count ({current.excluded.length})</summary>
      <ul>{current.excluded.map(row => <li key={row.eventId}>{date(row.atMillis)}: {row.reason}</li>)}</ul>
    </details>}
    {onNotesChange && <section className="d1-referral-notes">
      <label htmlFor="d1-academy-notes">Notes for the academy</label>
      <p className="d1-referral-context" id="d1-notes-help">Included in recommendation downloads. Add strengths, development priorities, or context for the academy.</p>
      <textarea id="d1-academy-notes" aria-describedby="d1-notes-help" rows={5} maxLength={5000} value={notes ?? record.notes ?? ''} disabled={busy} onChange={event => onNotesChange(event.target.value)} />
      <div><span className="d1-referral-context">{(notes ?? record.notes ?? '').length.toLocaleString()} / 5,000</span><button className="quiet-button" type="button" disabled={busy || notes === undefined || notes === (record.notes || '')} onClick={onSaveNotes}>Save notes</button></div>
    </section>}
    <div className="d1-referral-approval">
      <p className="d1-referral-label">Academy recommendation</p>
      <D1RecommendationStatus record={record} />
      {record.rejection && <div className="d1-rejection-context"><p><strong>Reason for rejection</strong></p><p>{record.rejection.reason}</p><p className="d1-referral-context">Rejected {date(record.rejection.rejectedAtMillis)}. Return this player to candidates for another review. The rejection stays in history.</p>{onRecover && <button className="quiet-button" disabled={busy} onClick={onRecover}>Return to candidates</button>}</div>}
      {approval ? <>
        <h3>Approved {date(approval.approvedAtMillis)}</h3>
        {approval.overrideReason && <p className="d1-override-context"><strong>Manual override</strong> · {approval.overrideReason}</p>}
        <blockquote>{approval.endorsement}</blockquote>
        <p className="d1-referral-context">This saved recommendation remains available if current standing changes. Download it to share manually with the academy.</p>
        {showDownload && <button className="primary-cta small" type="button" disabled={busy} onClick={onDownload}>Download recommendation</button>}
      </> : !record.rejection && <>
        <p className="d1-referral-context">Approve the name and endorsement below for manual sharing. Testing evidence stays inside PoseTek.</p>
        <blockquote>PoseTek recommends {record.playerName || 'this player'} for academy consideration and investment in their development.</blockquote>
      </>}
      {!approval && !record.rejection && current.status !== 'qualifying' && <section className="d1-manual-override">
        <label className="d1-override-toggle"><input type="checkbox" checked={override} disabled={busy} onChange={event => setOverride(event.target.checked)} />Manual override</label>
        <p className="d1-referral-context">Accept despite the current qualification status. The reason is recorded internally; testing scores and academy downloads stay unchanged.</p>
        {override && <><label htmlFor={overrideId}>Override reason (required)</label><textarea id={overrideId} rows={3} maxLength={2000} required disabled={busy} value={overrideReason} onChange={event => setOverrideReason(event.target.value)} /></>}
      </section>}
      {!record.rejection && <div className="d1-candidate-actions d1-review-actions">
        {!approval && <button className="primary-cta" aria-label="Accept recommendation" type="button" disabled={busy || (current.status !== 'qualifying' && (!override || !overrideReason.trim()))} onClick={() => onApprove(current.status !== 'qualifying' && override ? overrideReason.trim() : undefined)}>Accept</button>}
        {onReject && <button className="quiet-button d1-reject-button" aria-label="Reject recommendation" type="button" disabled={busy} onClick={() => setRejecting(true)}>Reject</button>}{onReject && rejecting && <D1RejectionForm error={rejectionError} playerName={record.playerName} approved={!!approval} reason={rejectionReason} busy={busy} onChange={value => onRejectionReasonChange?.(value)} onCancel={() => setRejecting(false)} onSubmit={onReject} />}
      </div>}
    </div>
  </div>;
}
function LiveD1ReferralCard({ playerId, reviewName }: { playerId: string; reviewName?: string }) {
  const loader = useCallback(() => loadD1Referral(playerId), [playerId]);
  const { state, refresh } = useAccountLoad(loader);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionError, setRejectionError] = useState('');
  async function action(kind: 'approve' | 'reject' | 'recover' | 'download' | 'saveNotes', overrideReason?: string) {
    if (state.kind !== 'ready' || busy) return;
    setBusy(true); setMessage(''); setRejectionError('');
    let notesSaved = false;
    try {
      if (notesDraft !== null && notesDraft !== (state.data.notes || '')) {
        await saveD1ReferralNotes(playerId, notesDraft, state.data.notes || '');
        notesSaved = true;
        setNotesDraft(null);
      }
      if (kind === 'approve') { await approveD1Referral(state.data, overrideReason); refresh(); setMessage('Recommendation approved.'); }
      else if (kind === 'recover') { await recoverD1Referral(state.data); refresh(); setMessage('Player returned to candidates. Previous decisions remain in history.'); }
      else if (kind === 'reject') { await rejectD1Referral(state.data, rejectionReason); setRejectionReason(''); refresh(); setMessage('Recommendation rejected. Reason saved in history.'); }
      else if (kind === 'download') { await downloadD1Recommendation(playerId); setMessage('Recommendation downloaded with saved notes.'); }
      else setMessage('Notes saved. They will be included in recommendation downloads.');
      if (kind === 'download' || kind === 'saveNotes') refresh();
    } catch (error) {
      const rejectionConflict = kind === 'reject' && ['functions/aborted', 'functions/failed-precondition'].includes((error as { code?: string })?.code || '');
      setMessage(error instanceof Error ? error.message : 'The request failed. Please try again.');
      if (kind === 'reject') setRejectionError(rejectionConflict ? '' : error instanceof Error ? error.message : 'Rejection failed. Please try again.');
      if (notesSaved || kind === 'approve' || kind === 'recover' || rejectionConflict) refresh();
    } finally { setBusy(false); }
  }
  return <>
    {reviewName && <header className="admin-heading d1-player-heading"><div className="d1-player-title"><h1>{state.kind === 'ready' ? state.data.playerName : reviewName}</h1>{state.kind === 'ready' && state.data.approval && <button className="primary-cta" type="button" aria-label="Download recommendation" disabled={busy} onClick={() => void action('download')}>Download</button>}</div></header>}
    <section className="d1-referral-card" aria-label="D1 consistency and academy recommendation">
    <div className="d1-referral-heading"><h2>D1 consistency</h2><Link to="/admin/academy-referrals">Academy referrals</Link>
      <button className="quiet-button" type="button" onClick={refresh} disabled={busy || state.kind === 'loading'}>Refresh status</button></div>
    {state.kind === 'loading' && <p role="status">Checking formal assessments…</p>}
    {state.kind === 'error' && <p role="alert">{state.message}</p>}
    {state.kind === 'ready' && <><D1ReferralDetails record={state.data} busy={busy} showDownload={!reviewName} notes={notesDraft ?? state.data.notes ?? ''} onNotesChange={setNotesDraft} onSaveNotes={() => void action('saveNotes')} onApprove={reason => void action('approve', reason)} onDownload={() => void action('download')} rejectionReason={rejectionReason} rejectionError={rejectionError} onRejectionReasonChange={setRejectionReason} onReject={() => void action('reject')} onRecover={() => void action('recover')} /><D1DecisionHistory key={`${playerId}:${state.data.decisionVersion ?? 0}`} playerId={playerId} /></>}
    {message && <p role="status">{message}</p>}
  </section></>;
}
export default function D1ReferralCard({ playerId, reviewName }: { playerId: string; reviewName?: string }) {
  return <LiveD1ReferralCard key={playerId} playerId={playerId} reviewName={reviewName} />;
}
