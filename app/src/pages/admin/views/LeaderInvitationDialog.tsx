import { useRef, useState, type FormEvent } from "react";
import { sendLeaderInvitation } from "../../../lib/organization-leader-invitations";
import { authErrorCode } from "../../landing/account-entry";
import AdminModal from "./AdminModal";

function invitationError(cause: unknown) {
  const details = typeof cause === "object" && cause && "details" in cause ? cause.details : null;
  if (typeof details === "object" && details && "reason" in details && details.reason === "invitation-email-rejected") {
    return "The email service could not send this invitation. Check the address and PoseTek’s sender settings.";
  }
  switch (authErrorCode(cause)) {
    case "invalid-argument": return "Enter the leader’s dedicated email address outside the posetek.net domain.";
    case "permission-denied": case "unauthenticated": return "Sign in to PoseTek Admin again to send this invitation.";
    case "already-exists": case "failed-precondition": return "This invitation could not be sent. Check that this email is eligible for a dedicated leader account.";
    case "resource-exhausted": return "Too many invitation requests. Wait before trying again.";
    default: return "PoseTek could not confirm that the email was sent. Try again.";
  }
}

export default function LeaderInvitationDialog({ organization, onClose }: {
  organization: { id: string; name: string }; onClose(): void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  const request = useRef<{ email: string; id: string } | null>(null);
  const inFlight = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const address = email.trim().toLowerCase();
    setBusy(true); setError("");
    try {
      if (request.current?.email !== address) request.current = { email: address, id: crypto.randomUUID() };
      await sendLeaderInvitation(organization.id, address, request.current.id);
      setSentTo(address);
    } catch (cause) { setError(invitationError(cause)); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <AdminModal label="Invite organization leader" onClose={onClose} dismissDisabled={busy}>
    <div data-clarity-mask="true">
      <h2>{sentTo ? "Invitation sent" : "Invite organization leader"}</h2>
      {sentTo ? <>
        <p role="status">PoseTek sent an invitation to <strong>{sentTo}</strong> for {organization.name}.</p>
        <div className="admin-dialog-actions"><button type="button" className="primary-cta" onClick={onClose}>Done</button></div>
      </> : <form method="post" onSubmit={submit} aria-busy={busy}>
        <p>The recipient will get a private email link to open the leader dashboard for <strong>{organization.name}</strong>.</p>
        <label className="admin-field"><span>Leader email</span>
          <input type="email" name="leader-email" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={254}
            disabled={busy} value={email} onChange={event => { setEmail(event.target.value); setError(""); }} />
        </label>
        {error && <p role="alert" className="form-message">{error}</p>}
        <div className="admin-dialog-actions">
          <button type="button" className="quiet-button" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-cta" disabled={busy}>{busy ? "Sending…" : "Send invitation"}</button>
        </div>
      </form>}
    </div>
  </AdminModal>;
}
