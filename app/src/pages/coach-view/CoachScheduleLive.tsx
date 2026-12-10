import { useCallback, useEffect, useMemo, useState } from "react";
import { clubCall } from "../../lib/organization-data";
import { auth } from "../../lib/firebase";
import { useReadOnlyReport } from "../../lib/useReadOnlyReport";
import { CoachCalendar } from "./share/CoachSchedule";
import { useCoachPeriod } from "./share/useCoachPeriod";
import { ScheduleChangeRequest } from "./share/ScheduleChangeRequest";
import { activeProgram, calendarEvents, playerSchedule, scheduleDate, type ScheduleDoc } from "./share/scheduleModel";
import { hasUnlinkedReceipt, readRosterProfiles, readRosterWeek, teamCalendarReader, verifyScheduleGrant, type RosterWeekRead } from "./scheduleReads";

type Scope = { organizationId: string; teamId: string; uid: string };
type Profiles = Awaited<ReturnType<typeof readRosterProfiles>>;

function scheduleRow(row: RosterWeekRead, weekStart: string, now: Date) {
  const { id, name } = row;
  if (row.kind === "unavailable") {
    return { id, name, sessions: [], message: "Assigned work is unavailable to this coach account." };
  }
  const inWeek = (doc: ScheduleDoc) => (doc.data.program as { weekStart?: unknown } | undefined)?.weekStart === weekStart;
  const workouts = row.workouts.filter(inWeek);
  const logs = row.logs?.filter(inWeek) ?? null;
  const { status, sessions } = playerSchedule(row.marker, workouts, logs, weekStart, now);
  let message: string | undefined;
  if (status === "no-program") message = "No active team program.";
  else if (status === "unavailable") message = "Some assigned work could not be verified.";
  else if (logs === null) message = "Completion records are unavailable.";
  else if (hasUnlinkedReceipt(workouts, logs)) message = "A workout log has no matching assignment details.";
  return { id, name, sessions, message };
}

export function CoachScheduleLive({ organizationId, teamId, uid, onDenied }: Scope & { onDenied: () => void }) {
  const [revision, setRevision] = useState(0);
  const verify = useCallback((current: () => boolean) => verifyScheduleGrant(
    organizationId, teamId, () => current() && auth.currentUser?.uid === uid, onDenied,
  ), [organizationId, teamId, uid, onDenied]);
  const rosterRead = useCallback(async (current: () => boolean) => {
    const allowed = () => current() && auth.currentUser?.uid === uid;
    if (!await verify(allowed)) return null;
    return { players: await readRosterProfiles(organizationId, teamId, allowed), revision };
  }, [uid, organizationId, teamId, revision, verify]);
  const roster = useReadOnlyReport({ key: JSON.stringify([organizationId, teamId]), read: rosterRead, revision });
  const refresh = () => setRevision(n => n + 1);
  async function submitRequest(requestId: string, body: string) {
    if (auth.currentUser?.uid !== uid) throw new Error("Coach session changed");
    const { request } = await clubCall<{ request?: { id: string; body: string; organizationId: string; teamId: string } }>(
      "submitCoachScheduleRequest", { organizationId, teamId, requestId, body },
    );
    if (auth.currentUser?.uid !== uid || !request?.id ||
      request.body !== body || request.teamId !== teamId || request.organizationId !== organizationId) {
      throw new Error("Schedule request not confirmed");
    }
  }
  if (!roster.data) return <div className="cr-schedule"><p role="status">
    {roster.kind === "loading" ? "Loading the team roster…" : "The schedule roster is unavailable to this account."}
  </p>{roster.kind === "error" && <button type="button" className="cr-schedule-refresh" onClick={refresh}>Retry schedule</button>}</div>;
  return <><LoadedSchedule teamId={teamId} uid={uid} organizationId={organizationId} players={roster.data.players}
    revision={roster.data.revision} verify={verify} refresh={refresh}/>
    <ScheduleChangeRequest key={JSON.stringify([uid, organizationId, teamId])} submit={submitRequest}/>
    {roster.stale && <p role="status">Showing the last roster available for this team.</p>}</>;
}

function LoadedSchedule({ organizationId, teamId, uid, players, revision, refresh, verify }:
  Scope & { players: Profiles; revision: number; refresh: () => void; verify: (current: () => boolean) => Promise<true | null> }) {
  const anchor = players.find(player => player.kind === "ready")?.id;
  const calendar = useMemo(() => teamCalendarReader(teamId, anchor), [teamId, anchor]);
  const [calendarZone, setCalendarZone] = useState("");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const timezone = useMemo(() => {
    if (calendarZone) return calendarZone;
    for (const player of players) {
      if (player.kind !== "ready") continue;
      const marker = activeProgram(player.marker, now);
      if (marker.status === "active") return marker.timezone;
    }
    return "";
  }, [calendarZone, players, now]);
  // Fall back to UTC only until the calendar or active program supplies its zone.
  const today = scheduleDate(now, timezone || "UTC");
  const period = useCoachPeriod(today);
  const { weeks } = period;
  const scope = JSON.stringify([uid, organizationId, teamId, weeks, today, revision]);
  const grant = useReadOnlyReport({ key: scope, read: verify });
  const verified = grant.data === true;
  // Both readers wait for this team's grant. The player filter never triggers a network read.
  const calendarRead = useCallback(async (current: () => boolean) => {
    if (!verified || auth.currentUser?.uid !== uid) return null;
    // The team reader shares each buffered four-week answer, including in-flight reads.
    const rows = await Promise.all(weeks.map(start => calendar(start, revision)));
    if (!current() || auth.currentUser?.uid !== uid) return null;
    const zone = rows.find(row => row.timezone && scheduleDate(new Date(), row.timezone))?.timezone;
    if (zone) setCalendarZone(zone);
    return rows;
  }, [verified, uid, calendar, weeks, revision]);
  const events = useReadOnlyReport({ key: JSON.stringify([scope, verified, anchor]), read: calendarRead });
  const rosterRead = useCallback(async (current: () => boolean) => {
    const allowed = () => verified && current() && auth.currentUser?.uid === uid;
    if (!allowed()) return null;
    return readRosterWeek(players, weeks, new Date(), allowed);
  }, [verified, uid, weeks, players]);
  const work = useReadOnlyReport({
    key: JSON.stringify([scope, verified, players.map(p => p.id)]), read: rosterRead,
  });
  const data = useMemo(() => weeks.map((weekStart, i) => ({
    weekStart, events: calendarEvents(events.data?.[i].events, weekStart),
    players: (work.data ?? []).map(row => scheduleRow(row, weekStart, now)),
  })), [weeks, work.data, events.data, now]);
  if (grant.kind === "error") return <p role="status">Team access could not be verified. <button type="button" onClick={refresh}>Retry schedule</button></p>;
  const loading = !verified || events.kind === "loading" || work.kind === "loading";
  const calendarMessage = !anchor ? "No verified roster player is available to look up team events." :
    events.kind === "error" ? "Team events are unavailable for these dates." : undefined;
  const teamMessage = work.kind === "error" ? "The team’s assigned work is unavailable." : undefined;
  return <>
    <CoachCalendar key={revision} period={period} players={players} today={today} timezone={timezone} weeks={loading ? [] : data}
      loading={loading} calendarMessage={calendarMessage} teamMessage={teamMessage}/>
    {(events.stale || work.stale) && <p role="status">Showing the last schedule available for this view.</p>}
    <button type="button" className="cr-schedule-refresh" onClick={refresh}>Refresh schedule</button>
  </>;
}
