import { useEffect, useRef, useState } from "react";
import type { SharedAthlete } from "./reportData";
import { recipientStatus, rosterDigest, type StaffBridge, type StaffState } from "./staffBridge";

const staffReportLauncher = "Open%20staff%20report.html";

const delivery = {
  ready: "Ready to send", sending: "Sending", accepted: "Accepted by Telnyx", sent: "Sent to carrier",
  delivered: "Delivered", failed: "Delivery failed", unknown: "Delivery unconfirmed",
};
const rehearsal = {
  ready: "Ready to simulate", sending: "Simulating", accepted: "Simulation recorded", sent: "Simulation recorded",
  delivered: "Simulation recorded", failed: "Simulation failed", unknown: "Simulation unconfirmed",
};

export function StaffMessages({ athletes, player, onSelect, bridge }: {
  athletes: SharedAthlete[]; player: number | null; onSelect: (index: number | null) => void; bridge?: StaffBridge;
}) {
  const [state, setState] = useState<StaffState | null>(null);
  const [digest, setDigest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  useEffect(() => {
    let active = true;
    rosterDigest(athletes).then(value => { if (active) setDigest(value); }).catch(() => {});
    return () => { active = false; };
  }, [athletes]);
  useEffect(() => {
    let active = true;
    bridge?.state().then(value => { if (active) setState(value); }).catch(() => {
      if (active) setError("Couldn’t load the staff session. Refresh to check its status.");
    });
    return () => { active = false; };
  }, [bridge]);

  async function update(send: boolean) {
    if (!bridge || pending.current || (send && (player !== null || !state?.canSend || state.stopped || error))) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      setState(await (send ? bridge.send() : bridge.state()));
    } catch {
      setError(send ? "The send outcome is unconfirmed. Refresh status before trying again." : "Couldn’t load the staff session. Refresh to check its status.");
    } finally { pending.current = false; setBusy(false); }
  }
  const connected = Boolean(bridge);
  const demo = player === null;
  const sender = state?.mode === "live" ? state.companyNumber : null;
  const contact = player === null ? undefined : recipientStatus(state, digest, player);
  const checkedAt = state?.contacts?.rosterDigest === digest ? state?.contacts?.checkedAt : undefined;
  const checkedDate = checkedAt && Number.isFinite(Date.parse(checkedAt)) ? new Date(checkedAt) : undefined;
  return <div className="cr-staff-compose" aria-label="Staff test messaging">
    <label>Recipient
      <select id="cr-message-recipient" value={demo ? "demo" : String(player)} disabled={busy}
        onChange={event => onSelect(event.target.value === "demo" ? null : Number(event.target.value))}>
        <option value="demo">Demo Player · Staff test</option>
        {athletes.map((athlete, i) => <option key={i} value={i}>{athlete.name}</option>)}
      </select>
    </label>
    {demo ? <div className="cr-recipient-detail">
      <h3>Demo Player</h3>
      {state && <><p>Staff handset ending in <strong>{state.last4}</strong></p>
        <p>{state.mode === "rehearsal" ? "Rehearsal · No SMS delivery" : "From PoseTek · " + sender}</p>
        <blockquote>{state.reminder}</blockquote>
        <p className="cr-send-status" role="status">{state.stopped ? "Reminders stopped" : (state.mode === "rehearsal" ? rehearsal : delivery)[state.deliveryStatus]}</p>
      </>}
      {connected && !state && !error && <p role="status">Opening staff session…</p>}
      {state && connected && <button className="cr-reminder-send" type="button"
        disabled={busy || state.canSend !== true || state.stopped || Boolean(error)} onClick={() => update(true)}>
        {state.mode === "live" ? "Send reminder" : "Simulate reminder"}
      </button>}
    </div> : <div className="cr-recipient-detail">
      <h3>{athletes[player]?.name}</h3>
      <dl className="cr-contact-facts">
        <div><dt>Player phone</dt><dd>{contact?.player}</dd></div>
        <div><dt>Guardian contact</dt><dd>{contact?.guardian}</dd></div>
      </dl>
      {checkedDate && <p>Contacts checked <time dateTime={checkedDate.toISOString()}>{checkedDate.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Los_Angeles" })}</time></p>}
      <p>Family messaging is held during the staff test.</p>
    </div>}
    {error && <p role="alert">{error}</p>}
    {connected && <button className="cr-refresh-message" type="button" disabled={busy || (!state && !error)} onClick={() => update(false)}>Refresh status</button>}
    {!connected && <a className="cr-staff-shortcut" href={staffReportLauncher}>Open staff messaging</a>}
    {connected && demo && Boolean(state?.replies.length) && <section className="cr-forwarded-replies"><h3>Forwarded replies</h3>
      {state?.replies.map(reply => <p key={reply.id}>{reply.body}</p>)}</section>}
  </div>;
}
