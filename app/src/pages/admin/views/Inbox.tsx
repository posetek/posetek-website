import { useCallback, useEffect, useRef, useState } from "react";
import { auth } from "../../../lib/firebase";
import AdminTabs from "./AdminTabs";
import { INBOX_ACTIONS, INBOX_ARRIVED_EVENT, INBOX_CHANGED_EVENT, applyInboxItem, inboxSeenAt, listInbox, markInboxSeen } from "../lib/inbox";
import type { InboxAction, InboxItem, InboxList, InboxLists, InboxView } from "../lib/inbox";
import { PREVIEW_STAFF_NAME, previewAction, previewInbox } from "../lib/inboxPreview";
import "./inbox.css";

const when = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Time({ value }: { value: number }) {
  return <time dateTime={new Date(value).toISOString()}>{when.format(value)}</time>;
}

export function InboxCard({ item, me, busy, fresh = false, onAction }: {
  item: InboxItem; me: string; busy: boolean; fresh?: boolean; onAction(action: InboxAction): void;
}) {
  const mine = item.claimedBy?.uid === me;
  const button = (action: InboxAction, label: string, className: string) =>
    <button type="button" className={className} disabled={busy} onClick={() => onAction(action)}>{label}</button>;
  return <li className="inbox-item" data-state={item.state}>
    <p className="inbox-item-where">
      <span className="inbox-tag" data-source={item.source}>{item.source === "coach" ? "Coach" : "Director"}</span>
      {fresh && <span className="inbox-new">New</span>}
      <span>{item.teamName ? `${item.organizationName} · ${item.teamName}` : item.organizationName}</span>
    </p>
    <p className="inbox-item-body">{item.body}</p>
    <p className="inbox-item-meta">{item.senderName} · <Time value={item.createdAt}/></p>
    {item.state === "done"
      ? <p className="inbox-item-meta inbox-item-done">{item.completedBy ? `Completed by ${item.completedBy}` : "Completed"} · <Time value={item.completedAt ?? item.createdAt}/></p>
      : <div className="inbox-item-actions">
        {item.state === "claimed" && <span className="inbox-claim">{mine ? "Claimed by you" : `Claimed by ${item.claimedBy?.name}`}</span>}
        {item.state === "open" && button("claim", "Claim", "primary-cta")}
        {mine && button("release", "Release", "quiet-button")}
        {button("complete", "Complete", mine ? "primary-cta" : "quiet-button")}
        {item.state === "claimed" && !mine && button("release", "Release", "inbox-text-button")}
      </div>}
  </li>;
}

export function InboxPanel({ view, list, me, busy = "", seenBefore = Infinity, onAction = () => {} }: {
  view: InboxView; list?: InboxList; me: string; busy?: string; seenBefore?: number; onAction?(item: InboxItem, action: InboxAction): void;
}) {
  if (!list) return <p role="status">Loading…</p>;
  if (!list.items.length) return <p className="inbox-empty">{view === "open" ? "Nothing open." : "Nothing done yet."}</p>;
  return <>
    <ul className="inbox-list" data-clarity-mask="true">
      {list.items.map(item => <InboxCard key={item.id} item={item} me={me} busy={busy === item.id} fresh={view === "open" && item.createdAt > seenBefore} onAction={action => onAction(item, action)}/>)}
    </ul>
    {view === "open" && list.truncated && <p className="inbox-note">Showing the newest 200.</p>}
  </>;
}

export default function Inbox({ preview = false, uid = "" }: { preview?: boolean; uid?: string }) {
  const [view, setView] = useState<InboxView>("open");
  const [lists, setLists] = useState<InboxLists>(() => preview ? previewInbox(uid) : {});
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  // What this staff member had already seen when the page opened; newer requests are tagged "New".
  const [seenBefore] = useState(() => preview ? Infinity : inboxSeenAt(uid));
  const generation = useRef(0);
  const shown = useRef(view);
  useEffect(() => { shown.current = view; }, [view]);

  // Open is always read, for its count; Done only while it is shown. A newer
  // read supersedes an older one, so a late reply never undoes an action.
  const refresh = useCallback(async () => {
    if (preview) return;
    const request = ++generation.current;
    const views: InboxView[] = shown.current === "done" ? ["open", "done"] : ["open"];
    try {
      const results = await Promise.all(views.map(listInbox));
      if (request !== generation.current || auth.currentUser?.uid !== uid) return;
      setLists(current => ({ ...current, ...Object.fromEntries(views.map((name, index) => [name, results[index]])) }));
      setLoadError("");
    } catch (error) {
      if (request === generation.current) setLoadError(error instanceof Error ? error.message : "Couldn’t load the Inbox. Try again.");
    }
  }, [preview, uid]);

  useEffect(() => { void refresh(); }, [refresh, view]);
  useEffect(() => {
    if (preview) return;
    const tick = () => { if (document.visibilityState === "visible") void refresh(); };
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener(INBOX_ARRIVED_EVENT, tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener(INBOX_ARRIVED_EVENT, tick); };
  }, [preview, refresh]);

  // The open list on screen counts as seen, which clears the "new" count in the navigation and the tab title.
  const openItems = lists.open?.items;
  useEffect(() => {
    if (preview || view !== "open" || !openItems) return;
    const mark = () => { if (document.visibilityState === "visible") markInboxSeen(uid, openItems); };
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [preview, view, openItems, uid]);

  async function act(item: InboxItem, action: InboxAction) {
    if (busy) return;
    setBusy(item.id);
    setActionError("");
    try {
      const next = preview ? previewAction(item, action, { uid, name: PREVIEW_STAFF_NAME }, Date.now()) : await INBOX_ACTIONS[action](item.id);
      if (!preview && auth.currentUser?.uid !== uid) return;
      setLists(current => applyInboxItem(current, next));
      if (!preview) window.dispatchEvent(new Event(INBOX_CHANGED_EVENT));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Couldn’t update this. Try again.");
    } finally {
      setBusy("");
      void refresh();
    }
  }

  const count = lists.open?.items.length;
  const error = actionError || loadError;
  return <section className="inbox-page">
    <header className="admin-heading inbox-heading">
      <div><h1>Inbox</h1></div>
      <div className="admin-heading-actions">
        <button type="button" className="quiet-button" onClick={() => { setActionError(""); void refresh(); }}>Refresh</button>
      </div>
    </header>
    <AdminTabs className="inbox-tabs" label="Inbox" idPrefix="inbox" active={view}
      onChange={next => { setActionError(""); setView(next); }}
      tabs={[["open", <>Open{count !== undefined && <>{" "}<span className="inbox-count">{count}</span></>}</>], ["done", "Done"]]}/>
    <div role="tabpanel" id={`inbox-panel-${view}`} aria-labelledby={`inbox-tab-${view}`} className="inbox-panel">
      {error && <p role="alert" className="inbox-error">{error}</p>}
      {!(loadError && !lists[view]) && <InboxPanel view={view} list={lists[view]} me={uid} busy={busy} seenBefore={seenBefore} onAction={(item, action) => void act(item, action)}/>}
    </div>
  </section>;
}
