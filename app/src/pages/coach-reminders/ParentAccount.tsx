import { useEffect, useRef, useState } from "react";
import { auth } from "../../lib/firebase";
import { parentInvitation } from "./parentInvitation";
import type { ParentCode } from "./parentInvitation";
import { usePrivateAction } from "./reminders";
import type { PermissionScope } from "./reminders";

export function ParentAccount({ scope, last4 }: { scope: PermissionScope; last4: string }) {
  const [credential, setCredential] = useState<ParentCode | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [notice, setNotice] = useState("");
  const { busy, run, error } = usePrivateAction();
  const revision = useRef({ currentAttempt: 0 });
  function clear() {
    revision.current.currentAttempt++;
    setCredential(null);
    setConfirmed(false);
    setRevoking(false);
    setNotice("");
  }
  useEffect(() => {
    const lifetime = revision.current;
    const hide = () => { if (document.hidden) clear(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", clear);
    return () => {
      lifetime.currentAttempt++;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  useEffect(() => {
    if (!credential) return;
    const timer = window.setTimeout(clear, 90_000);
    return () => window.clearTimeout(timer);
  }, [credential]);

  function act() {
    const uid = auth.currentUser?.uid;
    if (!uid || busy || (credential ? !revoking : !confirmed)) return;
    const attempt = ++revision.current.currentAttempt;
    const current = () => revision.current.currentAttempt === attempt && !document.hidden;
    const decision = credential
      ? { action: "revoke" as const, shown: credential }
      : { action: "show" as const, verified: confirmed };
    setConfirmed(false);
    setCredential(null);
    setRevoking(false);
    setNotice("");
    void run(() => parentInvitation({ uid, ...scope, last4 }, decision, current), result => {
      if (!current()) return;
      setCredential(result);
      if (!result) setNotice("Unused parent code revoked.");
    });
  }

  return <fieldset className="ph-no-capture" data-clarity-mask="true" disabled={busy}>
    <legend>Parent access for the selected player</legend>
    <p>Anyone who redeems this code gets parent access to this player’s profile, results and workouts. Only share it privately with the verified parent or legal guardian. No text is sent. SMS permission is separate.</p>
    {credential ? <>
      <label>Private parent code
        <input readOnly autoComplete="off" value={credential.code} onFocus={event => event.currentTarget.select()} />
      </label>
      <p>On iPhone, choose Parent during signup. Existing parent accounts can use Add player. Enter the code there and verify the parent email.</p>
      <button type="button" onClick={clear}>Hide code</button>
      {revoking ? <>
        <button type="button" onClick={act}>Confirm revocation</button>
        <button type="button" onClick={() => setRevoking(false)}>Cancel</button>
      </> : <button type="button" onClick={() => setRevoking(true)}>Revoke unused code</button>}
    </> : <>
      <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
        I verified this adult’s identity, relationship to this player and parent number ending in {last4}. I checked all identity, contact and outreach holds and confirmed none apply.
      </label>
      <button type="button" disabled={busy || !confirmed} onClick={act}>Get parent code</button>
      <small>This shows the existing code or creates one if needed. The code hides after 90 seconds.</small>
    </>}
    {busy && <p role="status">Checking parent access…</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
