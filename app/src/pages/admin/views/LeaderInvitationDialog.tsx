import { useEffect, useRef, useState, type FormEvent } from "react";
import { auth } from "../../../lib/firebase";
import { createLeaderInvitationLink, leaderInvitationReason, sendLeaderInvitation, type LeaderInvitationLink } from "../../../lib/organization-leader-invitations";
import { accountError, authErrorCode } from "../../landing/account-entry";
import AdminModal from "./AdminModal";

type Delivery = "email" | "link";

function invitationError(cause: unknown, delivery: Delivery) {
  if (leaderInvitationReason(cause) === "invitation-email-rejected") {
    return "The email service could not send this invitation. Check the address or create a private link to share.";
  }
  switch (authErrorCode(cause)) {
    case "invalid-argument": return "Enter the leader’s dedicated email address outside the posetek.net domain.";
    case "permission-denied": case "unauthenticated": return "Sign in to PoseTek Admin again to invite this leader.";
    case "already-exists": case "failed-precondition": return "Check that this email is eligible for a dedicated leader account.";
    case "resource-exhausted": return "Too many invitation requests. Wait before trying again.";
    default: return accountError(cause, delivery === "email" ? "PoseTek could not confirm that the email was sent. Try again." : "The private link could not be created. Try again.");
  }
}

function PrivateLink({ link, email, club, onClose }: { link: LeaderInvitationLink; email: string; club: string; onClose(): void }) {
  const [notice, setNotice] = useState("");
  const field = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link.invitationUrl);
      setNotice("Link copied.");
    } catch {
      field.current?.focus();
      field.current?.select();
      setNotice("The link is selected. Use your device’s Copy command.");
    }
  }
  return <>
    <h2>Private invitation link</h2>
    <p>Share this link directly with <strong>{email}</strong> for {club}. It expires {new Date(link.expiresAtMillis).toLocaleDateString()}.</p>
    <label className="admin-field"><span>Leader signup link</span>
      <input ref={field} value={link.invitationUrl} readOnly autoComplete="off" spellCheck={false} onFocus={event => event.currentTarget.select()} />
    </label>
    <p role="status">{notice}</p>
    <div className="admin-dialog-actions">
      <button type="button" className="quiet-button" onClick={onClose}>Done</button>
      <button type="button" className="primary-cta" onClick={() => void copy()}>Copy link</button>
    </div>
  </>;
}

export default function LeaderInvitationDialog({ organization, onClose }: {
  organization: { id: string; name: string }; onClose(): void;
}) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [link, setLink] = useState<LeaderInvitationLink | null>(null);
  const [error, setError] = useState("");
  const request = useRef<{ email: string; delivery: Delivery; id: string } | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const [adminUid] = useState(auth.currentUser?.uid);
  useEffect(() => {
    mounted.current = true;
    const stop = auth.onAuthStateChanged(user => { if (user?.uid !== adminUid) onClose(); });
    return () => { mounted.current = false; stop(); };
  }, [adminUid, onClose]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const user = auth.currentUser;
    if (!user || user.uid !== adminUid) { onClose(); return; }
    const current = () => mounted.current && auth.currentUser?.uid === user.uid;
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const delivery: Delivery = button instanceof HTMLButtonElement && button.value === "email" ? "email" : "link";
    inFlight.current = true;
    const address = email.trim().toLowerCase();
    setBusy(true); setError("");
    try {
      if (request.current?.email !== address || request.current.delivery !== delivery) {
        request.current = { email: address, delivery, id: crypto.randomUUID() };
      }
      if (delivery === "link") {
        const issued = await createLeaderInvitationLink(organization.id, address, request.current.id);
        if (current()) setLink(issued);
      } else {
        await sendLeaderInvitation(organization.id, address, request.current.id);
        if (current()) setSentTo(address);
      }
    } catch (cause) {
      if (!current()) return;
      setError(invitationError(cause, delivery));
    } finally { inFlight.current = false; if (current()) setBusy(false); }
  }
  return <AdminModal label="Invite organization leader" onClose={onClose} dismissDisabled={busy}>
    <div data-clarity-mask="true" className="ph-no-capture">
      {link ? <PrivateLink link={link} email={email.trim().toLowerCase()} club={organization.name} onClose={onClose} /> : <>
        <h2>{sentTo ? "Invitation sent" : "Invite organization leader"}</h2>
        {sentTo ? <>
          <p role="status">PoseTek sent an invitation to <strong>{sentTo}</strong> for {organization.name}.</p>
          <div className="admin-dialog-actions"><button type="button" className="primary-cta" onClick={onClose}>Done</button></div>
        </> : <form method="post" onSubmit={submit} aria-busy={busy}>
          <p>Invite the leader of <strong>{organization.name}</strong> by email or create a private signup link to share.</p>
          <label className="admin-field"><span>Leader email</span>
            <input type="email" name="leader-email" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={254}
              disabled={busy} value={email} onChange={event => { setEmail(event.target.value); setError(""); }} />
          </label>
          {error && <p role="alert" className="form-message">{error}</p>}
          <div className="admin-dialog-actions">
            <button type="button" className="quiet-button" disabled={busy} onClick={onClose}>Cancel</button>
            <button type="submit" value="link" className="primary-cta" disabled={busy}>Create private link</button>
            <button type="submit" value="email" className="quiet-button" disabled={busy}>Send invitation</button>
          </div>
        </form>}
      </>}
    </div>
  </AdminModal>;
}
