import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SharedAthlete } from "./reportData";
import { contactRow, demoThread, recipientStatus, rosterDigest, type StaffBridge, type StaffState, type ThreadEntry } from "./staffBridge";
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

export function StaffMessages({ athletes, player, onSelect, bridge }: MessageProps & { bridge?: StaffBridge }) {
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
      return <>
        <p className="cr-recipient-role">Recipient · Staff handset{state && <> ending in <strong>{state.last4}</strong></>}</p>
        <ThreadHistory entries={entries} empty={empty}/>
        {state && <div className="cr-recipient-detail">
          <p>{state.mode === "rehearsal" ? "Rehearsal · No SMS delivery" : "From PoseTek · " + state.companyNumber}</p>
          {state.deliveryStatus === "ready" && <><h4>Reminder draft</h4><blockquote>{state.reminder}</blockquote></>}
          <p className="cr-send-status" role="status">{state.stopped ? "Reminders stopped" : (state.mode === "rehearsal" ? rehearsal : delivery)[state.deliveryStatus]}</p>
          {bridge && <button className="cr-reminder-send" type="button" disabled={busy || state.canSend !== true || state.stopped || Boolean(error)}
            onClick={() => update(true)}>{state.mode === "live" ? "Send reminder" : "Simulate reminder"}</button>}
        </div>}
      </>;
    }}/>
    {error && <p role="alert">{error}</p>}
    {bridge ? <button className="cr-refresh-message" type="button" disabled={busy || (!state && !error)} onClick={() => update(false)}>Refresh status</button>
      : <a className="cr-staff-shortcut" href={staffReportLauncher}>Open staff messaging</a>}
  </div>;
}
