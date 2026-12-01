import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SharedAthlete } from "./reportData";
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

type Selection = number | null | undefined;
type MessageProps = {
  athletes: SharedAthlete[];
  player: Selection;
  onSelect: (index: Selection) => void;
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

function Conversations({ athletes, player, onSelect, demo, renderThread, children }: MessageProps & {
  demo?: { latest?: ThreadEntry; empty: string };
  renderThread: (index: number | null) => ReactNode;
  children?: ReactNode;
}) {
  const listId = useId();
  const roster = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<Selection>(undefined);
  const scroll = useRef(0);
  const selection = player === null ? (demo ? null : undefined) : player !== undefined && athletes[player] ? player : undefined;
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = selection;
    if (selection !== undefined) {
      heading.current?.focus({ preventScroll: true });
    } else if (last !== undefined && roster.current) {
      roster.current.scrollTop = scroll.current;
      const button = roster.current.querySelector<HTMLButtonElement>('[data-recipient="' + (last ?? "demo") + '"]');
      button?.focus({ preventScroll: true });
    }
  }, [selection]);
  function contact(index: number | null, name: string, preview: string, latest?: ThreadEntry) {
    return <li key={index ?? "demo"}><button type="button" className="cr-thread-contact" data-recipient={index ?? "demo"}
      aria-label={"Open conversation with " + name} aria-describedby={listId + "-" + (index ?? "demo")} onClick={() => {
        scroll.current = roster.current?.scrollTop ?? 0;
        onSelect(index);
      }}>
      <span className="cr-contact-summary"><span className="cr-contact-heading"><strong>{name}</strong>
        {index === null && <small>Staff test</small>}</span>
        <span className="cr-contact-preview" id={listId + "-" + (index ?? "demo")}>{latest ? (latest.source === "forwarded" ? "Admin forwarded · " : latest.label + " · ") + latest.body : preview}</span>
      </span>
      <MessageTime at={latest?.at}/><span aria-hidden="true" className="cr-thread-chevron">›</span>
    </button></li>;
  }
  return <div className="cr-conversations">
    <div hidden={selection !== undefined}>
      <ul className="cr-thread-roster" aria-label="Messaging roster" ref={roster}>
        {demo && contact(null, "Demo Player", demo.empty, demo.latest)}
        {athletes.map((athlete, index) => contact(index, athlete.name, "No messages yet"))}
      </ul>
      {!athletes.length && !demo && <p className="cr-thread-empty">No players on this roster.</p>}
      {children}
    </div>
    {selection !== undefined && <section className="cr-conversation" aria-label="Selected conversation">
      <button type="button" className="cr-thread-back" onClick={() => onSelect(undefined)}><span aria-hidden="true">‹</span> Back to roster</button>
      <h3 ref={heading} tabIndex={-1}>{selection === null ? "Demo Player" : athletes[selection].name}</h3>
      {renderThread(selection)}
    </section>}
  </div>;
}

// Account reminders and shared demonstrations have team-wide records only.
// Their existing flows stay together; team messages cannot identify a particular athlete.
export function ReportMessages({ children, ...props }: MessageProps & { children?: ReactNode }) {
  return <Conversations {...props} renderThread={() => <>
    <p className="cr-recipient-role">Recipient unconfirmed</p>
    <ThreadHistory entries={[]}/>
  </>}>
    {children && <details className="cr-team-messages"><summary>Team messages</summary>{children}</details>}
  </Conversations>;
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

export function StaffMessages({ athletes, player, onSelect, bridge }: MessageProps & { bridge?: StaffBridge }) {
  const [state, setState] = useState<StaffState | null>(null);
  const [digest, setDigest] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
  useEffect(() => {
    let active = true;
    bridge?.state().then(value => { if (active) setState(value); }).catch(() => {
      if (active) setError("Couldn’t load the staff session. Refresh to check its status.");
    });
    return () => { active = false; };
  }, [bridge]);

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
  const entries = demoThread(state);
  const empty = state ? "No messages yet" : bridge && !error ? "Loading messages…" : "History unavailable";
  const checkedAt = state?.contacts?.rosterDigest === digest ? state?.contacts?.checkedAt : undefined;
  const checkedDate = checkedAt && Number.isFinite(Date.parse(checkedAt)) ? new Date(checkedAt) : undefined;
  return <div className="cr-staff-compose">
    <Conversations athletes={athletes} player={player} onSelect={onSelect} demo={{ latest: entries.at(-1), empty }} renderThread={index => {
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
    }}/>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {bridge ? <button className="cr-refresh-message" type="button" disabled={busy || (!state && !error)} onClick={() => update()}>Refresh status</button>
      : <a className="cr-staff-shortcut" href={staffReportLauncher}>Open staff messaging</a>}
  </div>;
}
