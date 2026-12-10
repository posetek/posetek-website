import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CompactFollowUp, type FollowUpSelection } from "./CompactFollowUp";
import type { SharedAthlete, SharedTeam } from "./reportData";
import { contactRow, demoThread, recipientStatus, rosterDigest, staffSendReady, type StaffBridge, type StaffState, type ThreadEntry } from "./staffBridge";
import "./message-threads.css";

const staffReportLauncher = "Open%20staff%20report.html";
const delivery = {
  ready: "Ready to send", sending: "Sending", accepted: "Accepted by Telnyx", sent: "Sent to carrier",
  delivered: "Delivered", failed: "Delivery failed", unknown: "Delivery unconfirmed",
};
const rehearsal = {
  ready: "Ready to simulate", sending: "Simulating", accepted: "Simulation recorded", sent: "Simulation recorded",
  delivered: "Simulation recorded", failed: "Simulation failed", unknown: "Simulation unconfirmed",
};

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
function MessageTime({ at, source }: { at?: number; source?: ThreadEntry["source"] }) {
  return at === undefined ? null : <time dateTime={new Date(at).toISOString()}>{source === "forwarded" && "Received "}{dateFormat.format(at)}</time>;
}

function ThreadHistory({ entries, empty = "No messages yet" }: { entries: ThreadEntry[]; empty?: string }) {
  if (!entries.length) return <p className="cr-thread-empty">{empty}</p>;
  return <ol className="cr-transcript" aria-label="Conversation history">{entries.map(entry =>
    <li key={entry.key} className={"cr-transcript-" + entry.source}>
      <div className="cr-entry-meta"><strong>{entry.label}</strong><MessageTime at={entry.at} source={entry.source}/></div>
      <p>{entry.body}</p>
    </li>,
  )}</ol>;
}

export function ReportConversation() {
  return <p className="cr-thread-empty">Individual contact details and conversation history are unavailable in this report.</p>;
}

function liveStatus(state: StaffState) {
  if (state.mode === "live" && state.deliveryStatus !== "ready") return delivery[state.deliveryStatus];
  if (state.mode === "live" && state.stopped) return "Live reminders stopped for this handset.";
  if (staffSendReady(state, "live")) return "Ready for your first staff text.";
  const gates = state.liveReadiness;
  if (!gates) return "Live sending is unavailable in this session.";
  const missing = [
    gates.staffConsent !== true && "staff consent",
    gates.senderApproved !== true && "sender approval",
    gates.credentialConfigured !== true && "the sending credential",
  ].filter((entry): entry is string => typeof entry === "string");
  if (missing.length) return "Waiting for " + new Intl.ListFormat("en", { type: "conjunction" }).format(missing) + ".";
  return state.mode === "rehearsal" || !gates.liveEnabled ? "Waiting for the live staff session." : "Live sending is unavailable.";
}

export function StaffTextPanel({ state, blocked, onSend }: {
  state: StaffState; blocked: boolean; onSend: (mode: StaffState["mode"]) => void;
}) {
  const isLive = state.mode === "live";
  const hasLiveReceipt = isLive && state.deliveryStatus !== "ready";
  return <>
    <section className="cr-live-text" aria-label="Live staff text">
      <h4>Live staff text</h4>
      <p>To staff handset ending in <strong>{state.last4}</strong></p>
      {isLive && <p>From PoseTek · {state.companyNumber}</p>}
      {!hasLiveReceipt && <blockquote>{state.reminder}</blockquote>}
      <p className="cr-send-status" role="status">{liveStatus(state)}</p>
      {!hasLiveReceipt && <button className="cr-reminder-send" type="button"
        disabled={blocked || !staffSendReady(state, "live")} onClick={() => onSend("live")}>Send staff text</button>}
      {hasLiveReceipt && state.stopped && <p>Live reminders stopped for this handset.</p>}
      {hasLiveReceipt && <ThreadHistory entries={demoThread(state)}/>}
    </section>
    {!isLive && <section className="cr-rehearsal" aria-label="Staff rehearsal">
      <h4>Rehearsal · No SMS delivery</h4>
      <p className="cr-send-status">{state.stopped ? "Rehearsal stopped" : rehearsal[state.deliveryStatus]}</p>
      <ThreadHistory entries={demoThread(state)} empty="No rehearsal messages yet"/>
      {state.deliveryStatus === "ready" && <button className="cr-refresh-message" type="button"
        disabled={blocked || !staffSendReady(state, "rehearsal")} onClick={() => onSend("rehearsal")}>Simulate reminder</button>}
    </section>}
  </>;
}

function useStaffSession(bridge?: StaffBridge) {
  const [state, setState] = useState<StaffState | null>(null);
  const [error, setError] = useState("");
  const version = useRef(0);
  const accept = useCallback((next: StaffState) => {
    version.current++;
    setState(next);
    setError("");
  }, []);
  useEffect(() => {
    function refresh() {
      if (!bridge || document.visibilityState === "hidden") return;
      const request = ++version.current;
      bridge.state().then(fresh => {
        if (request === version.current) accept(fresh);
      }).catch(() => {
        if (request === version.current) setError("Couldn’t load the staff session. Refresh to check its status.");
      });
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      version.current++;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [bridge, accept]);
  return { state, setState: accept, error, setError, bridge };
}

export function latestStaffPreview(state: StaffState | null) {
  const entry = demoThread(state).at(-1);
  if (!entry || !state) return undefined;
  const source = entry.source === "forwarded" ? "Admin forwarded" : entry.label;
  return (state.mode === "rehearsal" ? "Rehearsal" : "Live staff text") + " · " + source + " · " + entry.body;
}

export function StaffFollowUp({ team, bridge, ...props }: {
  team: SharedTeam; bridge?: StaffBridge; initialSelection?: FollowUpSelection;
  playerIds?: readonly string[]; onMessageOpen: () => void;
}) {
  const session = useStaffSession(bridge);
  return <CompactFollowUp {...props} team={team} showCompletions staffPilot coachFirstName={session.state?.coachFirstName}
    demoPreview={session.error ? undefined : latestStaffPreview(session.state)} renderConversation={player =>
      <StaffConversation athletes={team.athletes} player={player} session={session}/>}/>;
}

function StaffConversation({ athletes, player, session }: {
  athletes: SharedAthlete[]; player: number | null; session: ReturnType<typeof useStaffSession>;
}) {
  const { state, setState, error, setError, bridge } = session;
  const [digest, setDigest] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const view = useRef({ active: false });
  const [notice, setNotice] = useState("");
  useLayoutEffect(() => {
    const current = { active: true };
    view.current = current;
    return () => { current.active = false; };
  }, [player, bridge]);
  useEffect(() => {
    let active = true;
    rosterDigest(athletes).then(value => { if (active) setDigest(value); }).catch(() => {});
    return () => { active = false; };
  }, [athletes]);
  async function update(mode?: StaffState["mode"]) {
    if (!bridge || pending.current || (mode && (player !== null || !state || !staffSendReady(state, mode) || error))) return;
    const currentView = view.current;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let sendStarted = false;
    try {
      const fresh = await bridge.state();
      if (!currentView.active) return;
      if (!mode) { setState(fresh); return; }
      if (!state || !staffSendReady(fresh, mode) || fresh.last4 !== state.last4 ||
          fresh.companyNumber !== state.companyNumber || fresh.reminder !== state.reminder) {
        setState(fresh);
        setNotice("The staff session changed. Review the current text and status.");
        return;
      }
      sendStarted = true;
      setState(await bridge.send());
    } catch {
      setError(sendStarted ? "The send outcome is unconfirmed. Refresh status before trying again." : "Couldn’t load the staff session. Refresh to check its status.");
    } finally { pending.current = false; setBusy(false); }
  }
  const checkedAt = state?.contacts?.rosterDigest === digest ? state?.contacts?.checkedAt : undefined;
  const checkedDate = checkedAt && Number.isFinite(Date.parse(checkedAt)) ? new Date(checkedAt) : undefined;
  function conversation(index: number | null) {
    if (index !== null) {
      const contact = recipientStatus(state, digest, index);
      const row = contactRow(state, digest, index);
      const role = row?.guardianContactStatus === "verified" ? "Linked guardian" : row?.playerContactStatus === "recorded" ? "Player" : "Unconfirmed";
      return <>
        <p className="cr-recipient-role">Recipient · {role}</p>
        <dl className="cr-contact-facts">
          <div><dt>Player phone</dt><dd>{contact.player}</dd></div>
          <div><dt>Guardian contact</dt><dd>{contact.guardian}</dd></div>
        </dl>
        {checkedDate && <p className="cr-contact-checked">Contacts checked <time dateTime={checkedDate.toISOString()}>{checkedDate.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "America/Los_Angeles" })}</time></p>}
        <ThreadHistory entries={[]}/>
        <p className="cr-contact-checked">Family messaging is held during the staff test.</p>
      </>;
    }
    return state
      ? <StaffTextPanel state={state} blocked={!bridge || busy || Boolean(error)} onSend={mode => { void update(mode); }}/>
      : <p className="cr-thread-empty" role="status">{bridge && !error ? "Checking staff text status…" : "Open the connected staff report to check the live text."}</p>;
  }
  return <div className="cr-staff-compose">
    {conversation(player)}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {bridge ? <button className="cr-refresh-message" type="button" disabled={busy || (!state && !error)} onClick={() => update()}>Refresh status</button>
      : <a className="cr-staff-shortcut" href={staffReportLauncher}>Open staff messaging</a>}
  </div>;
}
