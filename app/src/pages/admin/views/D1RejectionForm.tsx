import { useId } from 'react';
import AdminModal from './AdminModal';

export default function D1RejectionForm({ playerName, approved, reason, busy, error, onChange, onCancel, onSubmit }: {
  playerName: string; approved: boolean; reason: string; busy: boolean;
  error?: string;
  onChange: (value: string) => void; onCancel: () => void; onSubmit: () => void;
}) {
  const id = useId();
  return <AdminModal label={`Reject ${playerName}`} onClose={onCancel} dismissDisabled={busy}><form className="d1-rejection-form" onSubmit={event => { event.preventDefault(); if (reason.trim() && !busy) onSubmit(); }}>
    <h3>Reject {playerName}</h3>
    <label htmlFor={id}>Reason for rejection <span className="d1-referral-context">(required)</span></label>
    <p id={`${id}-help`} className="d1-referral-context">This removes the player from Candidates. They can be returned for another review. The reason stays internal and is excluded from academy downloads.{approved ? ' The current approval will be removed.' : ''}</p>
    <textarea id={id} aria-describedby={`${id}-help`} required maxLength={2000} rows={3} value={reason} disabled={busy} onChange={event => onChange(event.target.value)} autoFocus />
    {error && <p role="alert">{error}</p>}
    <div className="d1-candidate-actions"><button className="quiet-button" type="button" disabled={busy} onClick={onCancel}>Cancel</button><button className="quiet-button d1-reject-button" type="submit" disabled={busy || !reason.trim()}>{busy ? 'Rejecting…' : 'Confirm rejection'}</button></div>
  </form></AdminModal>;
}
