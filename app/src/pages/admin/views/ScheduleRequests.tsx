import { useCallback, useState } from "react";
import { listScheduleRequests, markScheduleRequestHandled } from "../lib/scheduleRequests";
import type { ScheduleRequest } from "../lib/scheduleRequests";
import { useAccountLoad } from "../lib/useAccountLoad";
import "./schedule-requests.css";

const dates = new Intl.DateTimeFormat(undefined, {
  year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

function RequestTime({ value }: { value: number }) {
  return <time dateTime={new Date(value).toISOString()}>{dates.format(value)}</time>;
}

function RequestRow({ request, onHandled }: { request: ScheduleRequest; onHandled: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function handle() {
    setSaving(true);
    setError("");
    try {
      await markScheduleRequestHandled(request.id);
      onHandled();
    } catch {
      setError("Could not confirm this request was handled. Refresh to check its status or try again.");
      setSaving(false);
    }
  }
  return <li className="admin-card schedule-request">
    <header><div><p>{request.organizationName}</p><h2>{request.teamName}</h2></div>
      <strong className="schedule-request-status">{request.status === "handled" ? "Handled" : "Pending"}</strong></header>
    <p className="schedule-request-body">{request.body}</p>
    <p className="schedule-request-meta">{request.coachName} · <RequestTime value={request.createdAt} /></p>
    {request.handledAt !== null ? <p className="schedule-request-meta">Handled <RequestTime value={request.handledAt} /></p>
      : <button type="button" className="quiet-button" onClick={handle} disabled={saving}>{saving ? "Saving…" : "Mark handled"}</button>}
    {error && <p role="alert">{error}</p>}
  </li>;
}

function Queue() {
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const cursor = cursors[cursors.length - 1];
  const [notice, setNotice] = useState("");
  const load = useCallback(() => listScheduleRequests(cursor), [cursor]);
  const { state, refresh } = useAccountLoad(load);
  function move(next: (string | null)[]) {
    setNotice("");
    setCursors(next);
  }
  return <>
    <button type="button" className="quiet-button" disabled={state.kind === "loading"} onClick={() => { setNotice(""); refresh(); }}>Refresh requests</button>
    <p role="status">{notice || (state.kind === "loading" ? "Loading requests…" : "")}</p>
    {state.kind === "error" && <p role="alert">Schedule requests could not be loaded. Refresh to try again.</p>}
    {state.kind === "ready" && (state.data.requests.length ? <ul className="schedule-request-list" data-clarity-mask="true">
      {state.data.requests.map(request => <RequestRow key={request.id} request={request} onHandled={() => {
        setNotice("Request marked handled.");
        refresh();
      }} />)}
    </ul> : <p>No schedule requests yet.</p>)}
    {(cursors.length > 1 || (state.kind === "ready" && state.data.nextCursor)) && <nav aria-label="Schedule request pages">
      <button type="button" className="quiet-button" disabled={cursors.length === 1 || state.kind === "loading"} onClick={() => move(cursors.slice(0, -1))}>Newer requests</button>
      <button type="button" className="quiet-button" disabled={state.kind !== "ready" || !state.data.nextCursor} onClick={() => {
        if (state.kind === "ready" && state.data.nextCursor) move([...cursors, state.data.nextCursor]);
      }}>Older requests</button>
    </nav>}
  </>;
}

export default function ScheduleRequests({ preview = false }: { preview?: boolean }) {
  return <section className="schedule-request-page">
    <header className="admin-heading"><div><h1>Schedule requests</h1><p>Review each coach’s request, update the team schedule manually, then mark the request handled.</p></div></header>
    {preview ? <p>Staff sign-in is required to review requests.</p> : <Queue />}
  </section>;
}
