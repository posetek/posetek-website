import { useCallback, useMemo, useState } from "react";
import { auth } from "../../lib/firebase";
import { dateInZone, shiftDate } from "../insights/lib/expandedQuery";
import { CoachActivity } from "./LeaderActivity";
import { formatDay, LEADER_TIMEZONE, reportWeek } from "./leaderReport";
import { useLeaderRead } from "./useLeaderRead";
import { getReminderHistory, getWeeklyReminders } from "./weeklyReminderReport";
import type { HistoryScope, ReminderMessage, ReminderScope, StaffTest } from "./weeklyReminderReport";
import "./weekly-reminders.scss";

const timestamp = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: LEADER_TIMEZONE,
});

function Message({ item }: { item: ReminderMessage | StaffTest }) {
  const date = new Date(item.atMs);
  return <li>
    <div>{"teamName" in item && <strong>{item.coachName} · {item.teamName}</strong>}
      <time dateTime={date.toISOString()}>{timestamp.format(date)} PT</time>
      <span className="reminder-outcome">{item.status}</span>
      {"textsSent" in item && <span>{item.textsSent} {item.textsSent === 1 ? "text" : "texts"} sent · {item.textsDelivered} delivered</span>}
    </div>
    <p>{item.body || "Message text unavailable"}</p>
  </li>;
}

export function StaffTests({ tests }: { tests: StaffTest[] }) {
  if (!tests.length) return null;
  return <section className="reminder-tests" aria-label="Staff test">
    <h3>Staff test</h3>
    <p>Demo Player messages don’t count toward family outreach or the last send time.</p>
    <ul className="reminder-messages">{tests.map(test => <Message key={test.id} item={test}/>)}</ul>
  </section>;
}

function ReadStatus({ error, retry }: { error?: string; retry(): void }) {
  return error ? <div role="alert">{error} <button type="button" onClick={retry}>Try again</button></div>
    : <p role="status">Loading reminders…</p>;
}

function MessageHistory({ uid, scope }: { uid: string; scope: HistoryScope }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const key = JSON.stringify([scope, cursor]);
  const { historyCoachUid, teamId, organizationId, adminPreview, weekStart } = scope;
  const load = useCallback(() => getReminderHistory({ historyCoachUid, teamId, organizationId, adminPreview, weekStart }, cursor),
    [historyCoachUid, teamId, organizationId, adminPreview, weekStart, cursor]);
  const { data, error, retry } = useLeaderRead(uid, key, load);
  if (!data) return <ReadStatus error={error} retry={retry}/>;
  const { messages, nextCursor } = data;
  return <>
    {messages.length ? <ul className="reminder-messages">{messages.map(message => <Message key={message.id} item={message}/>)}</ul>
      : <p>No messages available for this week. Message history covers the past 90 days.</p>}
    {(cursor || nextCursor) && <div className="reminder-controls">
      <button type="button" disabled={!cursor} onClick={() => setCursors(cursors.slice(0, -1))}>Newer messages</button>
      <button type="button" disabled={!nextCursor} onClick={() => nextCursor && setCursors([...cursors, nextCursor])}>Older messages</button>
    </div>}
  </>;
}

type Props = Omit<ReminderScope, "weekStart"> & { uid?: string; weekStart?: string; refreshKey?: number };

export default function WeeklyReminders({ uid = auth.currentUser?.uid ?? "", organizationId, teamId, adminPreview = false, weekStart, refreshKey }: Props) {
  const today = dateInZone(new Date(), LEADER_TIMEZONE);
  const current = reportWeek(today, today).startDate;
  const [selected, setSelected] = useState<string | null>(null);
  const monday = weekStart ?? selected ?? current;
  const scope = useMemo(() => ({ organizationId, teamId, adminPreview, weekStart: monday }), [organizationId, teamId, adminPreview, monday]);
  const key = JSON.stringify([scope, refreshKey]);
  const load = useCallback(() => getWeeklyReminders(scope), [scope]);
  const { data, error, retry } = useLeaderRead(uid, key, load);
  return <section className="weekly-reminders track-notes" aria-labelledby="leader-outreach-heading">
    <div className="reminder-header">
      <div>
        <h2 id="leader-outreach-heading">Coach outreach</h2>
        <p aria-live="polite">{formatDay(monday)} – {formatDay(shiftDate(monday, 6))} · Pacific time</p>
      </div>
      {!weekStart && <div className="reminder-controls" role="group" aria-label="Reminder week">
        <button type="button" onClick={() => setSelected(shiftDate(monday, -7))}>Previous week</button>
        <button type="button" disabled={monday >= current} onClick={() => setSelected(shiftDate(monday, 7))}>Next week</button>
        <button type="button" disabled={monday === current} onClick={() => setSelected(null)}>This week</button>
        <button type="button" disabled={!data && !error} onClick={retry}>Refresh</button>
      </div>}
    </div>
    {!uid ? <p role="alert">Sign in to view reminders.</p> : !data ? <ReadStatus error={error} retry={retry}/> : <>
      <p>Updated {timestamp.format(data.asOfMillis)} PT</p>
      <StaffTests tests={data.staffTests}/>
      <CoachActivity key={key} rows={data.coachActivity.outreach} unavailable={data.coachActivity.unavailable}
        dates={{ startDate: data.weekStart, endDate: data.weekEnd }}
        history={row => <MessageHistory uid={uid} scope={{ ...scope, teamId: row.teamId, historyCoachUid: row.coachUid }}/>}/>
    </>}
  </section>;
}
