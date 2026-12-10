import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type firebase from "firebase/compat/app";
import { auth } from "../../lib/firebase";
import { captureLeaderInvitation, forgetLeaderInvitation, initialLeaderInvitation } from "../../lib/leader-invitation-link";
import { acceptLeaderInvitation, inspectLeaderInvitation, leaderInvitationReason, verifiedLeaderSignIn, type LeaderInvitation } from "../../lib/organization-leader-invitations";
import { ORGANIZATION_LEADER_PATH } from "../../lib/organization-leader-path";
import { accountError, authErrorCode } from "../landing/account-entry";
import LeaderOpeningRule from "../organization-leader/LeaderOpeningRule";
import "./organization-leader-entry.scss";

const unavailable = "This invitation is no longer available. Open your latest private invitation link or ask your PoseTek administrator for a new link.";

function unavailableInvite(cause: unknown) {
  return ["not-found", "failed-precondition", "permission-denied", "invalid-argument", "already-exists"].includes(authErrorCode(cause));
}

export function LeaderPasswordForm({ invitation, email, onEmailChange, create, busy, error, switchAccount, onSubmit }: {
  email: string; onEmailChange(email: string): void; create: boolean;
  invitation: LeaderInvitation; busy: boolean; error: string; switchAccount: boolean;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
}) {
  const editable = invitation.allowEmailChoice === true;
  return <>
    <h1>{create ? "Set your password" : "Sign in to your dashboard"}</h1>
    <p>{create ? "Choose a password for your leader account at " : "Enter your PoseTek password to open the leader dashboard for "}<strong>{invitation.organizationName}</strong>.</p>
    {switchAccount && <p>Continuing will switch this browser to the invited account.</p>}
    <form method="post" aria-label="Accept leader invitation" aria-busy={busy} onSubmit={onSubmit}>
      <label htmlFor="invited-leader-email">Email</label>
      <input id="invited-leader-email" name="email" type="email" value={editable ? email : invitation.email}
        onChange={event => onEmailChange(event.target.value)} readOnly={!editable} disabled={editable && busy}
        required maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false}
        aria-describedby={editable ? "leader-email-hint" : undefined} />
      {editable && <small id="leader-email-hint">Keep this email or enter another one you’ll use to sign in.</small>}
      <label htmlFor="invited-leader-password">{create ? "New password" : "Password"}</label>
      <input key={create ? "new" : "existing"} id="invited-leader-password" name="password" type="password" required
        autoComplete={create ? "new-password" : "current-password"} minLength={create ? 6 : undefined} disabled={busy} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Opening dashboard…" : create ? "Set password and sign in" : "Sign in and open dashboard"}</button>
    </form>
  </>;
}

// Check a proposed address for existing invitations before creating its password account.
export async function authenticateLeaderSignup(token: string, invitation: LeaderInvitation,
  signup: { email: string; password: string; create: boolean }, review?: (fresh: LeaderInvitation) => boolean) {
  if (review) {
    const checkAlternate = invitation.allowEmailChoice && signup.create && signup.email !== invitation.email.toLowerCase();
    const fresh = await inspectLeaderInvitation(token, checkAlternate ? signup.email : undefined);
    if (!review(fresh)) return null;
  }
  return signup.create
    ? auth.createUserWithEmailAndPassword(signup.email, signup.password)
    : auth.signInWithEmailAndPassword(signup.email, signup.password);
}

function Invitation({ token }: { token: string }) {
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [invitation, setInvitation] = useState<LeaderInvitation | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [existingEmail, setExistingEmail] = useState<string | null>(null);
  const [problem, setProblem] = useState<"unavailable" | "retry" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [currentUser, setCurrentUser] = useState(auth.currentUser);
  const [verificationUid, setVerificationUid] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const claimAttempted = useRef("");
  const email = invitation?.allowEmailChoice ? emailInput : invitation?.email ?? "";
  const signupEmail = email.trim().toLowerCase();
  const create = invitation?.mode === "create" && existingEmail !== signupEmail;
  useEffect(() => {
    mounted.current = true;
    const stop = auth.onAuthStateChanged(setCurrentUser);
    return () => { mounted.current = false; stop(); };
  }, []);
  useEffect(() => {
    let active = true;
    if (token) void inspectLeaderInvitation(token).then(info => {
      if (active) { setInvitation(info); setEmailInput(info.email); }
    }).catch(cause => {
      if (active) setProblem(unavailableInvite(cause) ? "unavailable" : "retry");
    });
    return () => { active = false; };
  }, [token, attempt]);

  function isCurrent(user: firebase.User | null, expectedEmail = invitation?.email): user is firebase.User {
    return !!user && mounted.current && auth.currentUser?.uid === user.uid
      && user.email?.toLowerCase() === expectedEmail?.toLowerCase();
  }
  function requirePassword(message: string) {
    setVerificationUid(null);
    setVerificationSent(false);
    setError(message);
  }
  async function finishClaim(user: firebase.User | null, expectedEmail: string) {
    if (!invitation || !isCurrent(user, expectedEmail)) {
      requirePassword("Your sign-in changed. Enter the invited account’s password again."); return;
    }
    if (invitation.requiresVerifiedEmail) {
      const state = await verifiedLeaderSignIn(user, invitation.email, () => isCurrent(user, expectedEmail));
      if (!mounted.current) return;
      if (state === "changed") { requirePassword("Sign in again with the invited account."); return; }
      if (state === "unverified") {
        setVerificationUid(user.uid);
        setError(verificationUid ? "Your email is still unverified. Open the verification message, then try again." : "");
        return;
      }
    }
    claimAttempted.current = expectedEmail;
    try {
      await acceptLeaderInvitation(token, invitation.organizationId, expectedEmail !== invitation.email.toLowerCase() ? expectedEmail : undefined);
    } catch (cause) {
      if (isCurrent(user, expectedEmail) && leaderInvitationReason(cause) === "leader-email-verification-required") {
        setVerificationUid(user.uid); setError("Verify your email to open the dashboard."); return;
      }
      if (authErrorCode(cause) === "unauthenticated" && mounted.current) {
        requirePassword("Enter your password again to finish opening your dashboard."); return;
      }
      throw cause;
    }
    if (!mounted.current) return;
    if (isCurrent(user, expectedEmail)) navigate(ORGANIZATION_LEADER_PATH, { replace: true });
    else requirePassword("Your sign-in changed. Sign in again to open the dashboard.");
  }
  function handleError(cause: unknown, attemptedEmail = invitation?.email) {
    if (!invitation || !mounted.current) return;
    if (authErrorCode(cause) === "email-already-in-use") {
      setExistingEmail(attemptedEmail ?? null);
      setError(invitation.allowEmailChoice && attemptedEmail !== invitation.email.toLowerCase()
        ? "If you already started signup with this invitation, enter that password to continue. Otherwise, choose an unused email."
        : "This email already has a PoseTek password. Enter it to continue.");
    } else if (leaderInvitationReason(cause) === "signup-email-unavailable") {
      setError("This email is unavailable for this invitation. Choose another email to continue.");
    } else if (unavailableInvite(cause)) setProblem("unavailable");
    else setError(accountError(cause, "PoseTek could not finish opening your dashboard. Please try again."));
  }
  async function verify(send: boolean) {
    const user = auth.currentUser;
    if (submitting.current || !isCurrent(user) || user.uid !== verificationUid) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      if (send) {
        await user.sendEmailVerification();
        if (isCurrent(user)) setVerificationSent(true);
      } else if (invitation) await finishClaim(user, invitation.email);
    } catch (cause) {
      if (send && mounted.current) setError(accountError(cause, "The verification email could not be sent. Please try again."));
      else handleError(cause);
    } finally { submitting.current = false; if (mounted.current) setBusy(false); }
  }
  function reviewInvitation(fresh: LeaderInvitation) {
    if (!mounted.current || !invitation) return false;
    if (fresh.email !== invitation.email || fresh.organizationId !== invitation.organizationId) {
      setProblem("unavailable"); return false;
    }
    if (fresh.mode !== invitation.mode || !!fresh.requiresVerifiedEmail !== !!invitation.requiresVerifiedEmail
      || !!fresh.allowEmailChoice !== !!invitation.allowEmailChoice) {
      setInvitation(fresh);
      setError("Your invitation changed. Review the sign-in email and try again.");
      return false;
    }
    return true;
  }
  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invitation || submitting.current) return;
    if (invitation.allowEmailChoice && (!/^[^@\s<>:;,\\"\p{C}]+@[^@\s<>:;,\\"\p{C}]+\.[^@\s<>:;,\\"\p{C}]+$/u.test(signupEmail)
      || signupEmail.endsWith("@posetek.net"))) {
      setError("Enter a valid sign-in email outside the posetek.net domain."); return;
    }
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    submitting.current = true;
    setBusy(true); setError("");
    try {
      // Check the invitation again before creating an account. After an ambiguous
      // claim, replay the same claim so a lost success response can be recovered.
      const review = !create && claimAttempted.current === signupEmail ? undefined : reviewInvitation;
      const credential = await authenticateLeaderSignup(token, invitation, { email: signupEmail, password, create }, review);
      if (!mounted.current || !credential) return;
      // If the claim is interrupted after creation, the existing password can
      // finish acceptance on the same UID without creating another account.
      if (create) setExistingEmail(signupEmail);
      await finishClaim(credential.user, signupEmail);
    } catch (cause) {
      handleError(cause, signupEmail);
    } finally {
      submitting.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (!token || problem) return <>
    <h1>Leader invitation</h1>
    <p role="alert">{problem === "retry" ? "Your invitation could not be checked. Check your connection and try again."
      : token ? unavailable : "Open the private invitation link from your PoseTek administrator to set up your account."}</p>
    {problem === "retry" && <button type="button" onClick={() => { setProblem(null); setAttempt(n => n + 1); }}>Try again</button>}
    <div><Link className="leader-help" to={ORGANIZATION_LEADER_PATH}>Go to leader sign-in</Link></div>
  </>;
  if (!invitation) return <><h1>Leader invitation</h1><p role="status">Checking your invitation…</p></>;
  if (verificationUid && currentUser?.uid === verificationUid) return <>
    <h1>Verify your email</h1>
    <p>To open the leader dashboard for <strong>{invitation.organizationName}</strong>, verify <strong>{invitation.email}</strong>.</p>
    <p>Open the verification email, then return to this tab. You can also reopen your original invitation link.</p>
    {verificationSent && <p role="status">A verification email was sent to {invitation.email}.</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" disabled={busy} onClick={() => void verify(true)}>{verificationSent ? "Resend verification email" : "Send verification email"}</button>
    <button type="button" disabled={busy} onClick={() => void verify(false)}>I verified my email</button>
  </>;
  return <LeaderPasswordForm invitation={invitation} email={email} onEmailChange={value => { setEmailInput(value); setError(""); }}
    create={create} busy={busy} error={error} switchAccount={!!currentUser?.email && currentUser.email.toLowerCase() !== signupEmail} onSubmit={accept} />;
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
