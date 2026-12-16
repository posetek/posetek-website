import { useCallback, useRef, useState } from "react";
import { auth, cloud } from "../../lib/firebase";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { GuardianWorkoutShell } from "./GuardianWorkoutShell";
import { GuardianWorkoutChoice } from "./GuardianWorkoutChoice";
import { reminderChange } from "./workoutSms";
import type { LinkedChild, ReminderAction, ReminderPermission } from "./workoutSms";

type Props = {
  uid: string;
  roster: LinkedChild[];
  onSignOut: () => void;
  signingOut: boolean;
  signOutError: string;
};

const resultStatus = { request: "pending", withdraw: "revoked", skip: "skipped" } as const;

export default function GuardianWorkoutPage({ uid, roster, onSignOut, signingOut, signOutError }: Props) {
  const [selected, setSelected] = useState(roster.length === 1 ? roster[0].playerId : "");
  const [saving, setSaving] = useState(false);
  const child = roster.find(row => row.playerId === selected);
  return <GuardianWorkoutShell onSignOut={onSignOut} busy={saving || signingOut}>
    {roster.length > 1 && <label>Choose a player
      <select value={selected} onChange={e => setSelected(e.target.value)} disabled={saving || signingOut}>
        <option value="">Select your child</option>
        {roster.map(row => <option key={row.playerId} value={row.playerId}>{row.firstName} · {row.teamName}</option>)}
      </select>
    </label>}
    {child && <GuardianPreference key={child.playerId} uid={uid} child={child}
      busy={saving || signingOut} onBusy={setSaving} />}
    {signOutError && <p role="alert">{signOutError}</p>}
  </GuardianWorkoutShell>;
}

function GuardianPreference({ uid, child, busy, onBusy }: {
  uid: string;
  child: LinkedChild;
  busy: boolean;
  onBusy: (saving: boolean) => void;
}) {
  const { playerId } = child;
  const load = useCallback(async () => {
    if (auth.currentUser?.uid !== uid) throw new Error();
    const { data } = await cloud.httpsCallable("getGuardianWorkoutSms")({ playerId });
    if (!data?.status) throw new Error();
    return data as ReminderPermission;
  }, [uid, playerId]);
  const { state, refresh } = useAccountLoad(load);
  const [updated, setUpdated] = useState<ReminderPermission | "withdrawn">();
  const [error, setError] = useState("");
  const writing = useRef(false);

  if (state.kind === "loading") return <p role="status">Checking your reminder settings…</p>;
  if (state.kind === "error") return <p role="alert">Couldn’t load reminder settings. <button type="button" onClick={refresh}>Try again</button></p>;
  function reload() { setError(""); setUpdated(undefined); refresh(); }
  // A withdrawal receipt does not mean a carrier STOP or a contact hold has lifted.
  if (updated === "withdrawn") return <section>
    <h2>{child.firstName} · {child.teamName}</h2>
    <p role="status">Your permission has been withdrawn.</p>
    <button type="button" onClick={reload}>Check reminder settings</button>
  </section>;
  const view = updated || state.data;
  async function change(action: ReminderAction, form?: FormData) {
    if (busy || writing.current || auth.currentUser?.uid !== uid) return;
    const payload = reminderChange(playerId, view, action, form);
    if (!payload) { setError("Check your name, mobile number and choices."); return; }
    setError("");
    writing.current = true;
    onBusy(true);
    try {
      const { data } = await cloud.httpsCallable("setGuardianWorkoutSms")(payload);
      if (data?.status !== resultStatus[action] || !data.scopeToken) throw new Error();
      if (auth.currentUser?.uid === uid) setUpdated(action === "withdraw" ? "withdrawn" : data);
    } catch (cause) {
      if (auth.currentUser?.uid !== uid) return;
      setError(cause && typeof cause === "object" && "code" in cause && cause.code === "functions/invalid-argument"
        ? "Check your name and mobile number against the parent contact on file."
        : "We couldn’t confirm the change. Reload to check your current settings.");
    } finally {
      writing.current = false;
      onBusy(false);
    }
  }
  return <>
    <GuardianWorkoutChoice key={view.scopeToken || view.status} child={child} view={view} busy={busy} onChange={change} />
    {busy && <p role="status">Please wait…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={reload}>Reload</button></p>}
  </>;
}
