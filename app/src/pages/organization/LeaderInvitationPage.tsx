import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { auth } from "../../lib/firebase";
import { captureLeaderInvitation, forgetLeaderInvitation, initialLeaderInvitation } from "../../lib/leader-invitation-link";
import { acceptLeaderInvitation, inspectLeaderInvitation, type LeaderInvitation } from "../../lib/organization-leader-invitations";
import { ORGANIZATION_LEADER_PATH } from "../../lib/organization-leader-path";
import { accountError, authErrorCode } from "../landing/account-entry";
import LeaderOpeningRule from "../organization-leader/LeaderOpeningRule";
import "./organization-leader-entry.scss";

const unavailable = "This invitation is no longer available. Open the latest invitation email or ask your PoseTek administrator for a new link.";

function unavailableInvite(cause: unknown) {
  return ["not-found", "failed-precondition", "permission-denied", "invalid-argument", "already-exists"].includes(authErrorCode(cause));
}

export function LeaderPasswordForm({ invitation, busy, error, switchAccount, onSubmit }: {
  invitation: LeaderInvitation; busy: boolean; error: string; switchAccount: boolean;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
}) {
  const create = invitation.mode === "create";
  return <>
    <h1>{create ? "Set your password" : "Sign in to your dashboard"}</h1>
    <p>{create ? "Choose a password for your leader account at " : "Enter your PoseTek password to open the leader dashboard for "}<strong>{invitation.organizationName}</strong>.</p>
    {switchAccount && <p>Continuing will switch this browser to the invited account.</p>}
    <form method="post" aria-label="Accept leader invitation" aria-busy={busy} onSubmit={onSubmit}>
      <label htmlFor="invited-leader-email">Email</label>
      <input id="invited-leader-email" name="email" type="email" value={invitation.email} readOnly autoComplete="username" spellCheck={false} />
      <label htmlFor="invited-leader-password">{create ? "New password" : "Password"}</label>
      <input key={invitation.mode} id="invited-leader-password" name="password" type="password" required
        autoComplete={create ? "new-password" : "current-password"} minLength={create ? 6 : undefined} disabled={busy} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Opening dashboard…" : create ? "Set password and sign in" : "Sign in and open dashboard"}</button>
    </form>
  </>;
}

function Invitation({ token }: { token: string }) {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [invitation, setInvitation] = useState<LeaderInvitation | null>(null);
  const [problem, setProblem] = useState<"unavailable" | "retry" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [currentEmail, setCurrentEmail] = useState(auth.currentUser?.email);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const claimAttempted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const stop = auth.onAuthStateChanged(user => setCurrentEmail(user?.email));
    return () => { mounted.current = false; stop(); };
  }, []);
  useEffect(() => {
    let active = true;
    if (token) void inspectLeaderInvitation(token).then(info => {
      if (active) setInvitation(info);
    }).catch(cause => {
      if (active) setProblem(unavailableInvite(cause) ? "unavailable" : "retry");
    });
    return () => { active = false; };
  }, [token, attempt]);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invitation || submitting.current) return;
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    submitting.current = true;
    setBusy(true); setError("");
    try {
      // Check the invitation again before creating an account. After an ambiguous
      // claim, replay the same claim so a lost success response can be recovered.
      if (!claimAttempted.current) {
        const fresh = await inspectLeaderInvitation(token);
        if (!mounted.current) return;
        if (fresh.email !== invitation.email || fresh.organizationId !== invitation.organizationId) { setProblem("unavailable"); return; }
        if (fresh.mode !== invitation.mode) { setInvitation(fresh); return; }
      }
      const credential = invitation.mode === "create"
        ? await auth.createUserWithEmailAndPassword(invitation.email, password)
        : await auth.signInWithEmailAndPassword(invitation.email, password);
      if (!mounted.current) return;
      // If the claim is interrupted after creation, the existing password can
      // finish acceptance on the same UID without creating another account.
      if (invitation.mode === "create") setInvitation({ ...invitation, mode: "existing" });
      const user = credential.user;
      const current = () => user && auth.currentUser?.uid === user.uid
        && user.email?.toLowerCase() === invitation.email.toLowerCase();
      if (!current()) { setError("Your sign-in changed. Enter the invited account’s password again."); return; }
      claimAttempted.current = true;
      await acceptLeaderInvitation(token, invitation.organizationId);
      if (!mounted.current) return;
      if (current()) navigate(ORGANIZATION_LEADER_PATH, { replace: true });
      else setError("Your sign-in changed. Sign in again to open the dashboard.");
    } catch (cause) {
      if (!mounted.current) return;
      if (authErrorCode(cause) === "email-already-in-use") {
        setInvitation({ ...invitation, mode: "existing" });
        setError("This email already has a PoseTek password. Enter it to continue.");
      } else if (unavailableInvite(cause)) setProblem("unavailable");
      else setError(accountError(cause, "PoseTek could not finish opening your dashboard. Please try again."));
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (!token || problem) return <>
    <h1>Leader invitation</h1>
    <p role="alert">{problem === "retry" ? "Your invitation could not be checked. Check your connection and try again."
      : token ? unavailable : "Open the private link in your invitation email to set up your account."}</p>
    {problem === "retry" && <button type="button" onClick={() => { setProblem(null); setAttempt(n => n + 1); }}>Try again</button>}
    <div><Link className="leader-help" to={ORGANIZATION_LEADER_PATH}>Go to leader sign-in</Link></div>
  </>;
  if (!invitation) return <><h1>Leader invitation</h1><p role="status">Checking your invitation…</p></>;
  return <LeaderPasswordForm invitation={invitation} busy={busy} error={error}
    switchAccount={!!currentEmail && currentEmail.toLowerCase() !== invitation.email.toLowerCase()} onSubmit={accept} />;
}

export default function LeaderInvitationPage() {
  const [token, setToken] = useState(initialLeaderInvitation);
  useEffect(() => {
    document.title = "Leader invitation | PoseTek";
    function readLink() {
      const next = captureLeaderInvitation(window);
      if (next !== null) setToken(next);
      forgetLeaderInvitation();
    }
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => { window.removeEventListener("hashchange", readLink); };
  }, []);
  return <div className="leader-entry track-notes" data-clarity-mask="true"><main>
    <div className="leader-entry-brand"><img src="/brand/posetek-p.svg" width="32" height="32" alt="" /><strong>PoseTek</strong></div>
    <LeaderOpeningRule />
    <Invitation key={token} token={token} />
  </main></div>;
}
