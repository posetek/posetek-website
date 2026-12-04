import { useCallback, useEffect, useMemo, useState } from "react";
import { ScheduleChangeRequest } from "./share/ScheduleChangeRequest";
import { clubCall } from "../../lib/organization-data";
import { auth } from "../../lib/firebase";
import { useReadOnlyReport } from "../../lib/useReadOnlyReport";
import { ScheduleBrowser, ScheduleTeamWeek, ScheduleWeek } from "./share/CoachSchedule";
import { activeProgram, calendarEvents, playerSchedule, scheduleDate } from "./share/scheduleModel";
import { hasUnlinkedReceipt, readRosterProfiles, readRosterWeek, teamCalendarReader, verifyScheduleGrant, type RosterWeekRead } from "./scheduleReads";

type Scope = { organizationId: string; teamId: string; uid: string };
type Profiles = Awaited<ReturnType<typeof readRosterProfiles>>;

function scheduleRow(row: RosterWeekRead, weekStart: string, now: Date) {
  const { id, name } = row;
  if (row.kind === "unavailable") {
    return { id, name, sessions: [], message: "Assigned work is unavailable to this coach account." };
  }
  const { status, sessions } = playerSchedule(row.marker, row.workouts, row.logs, weekStart, now);
  let message: string | undefined;
  if (status === "no-program") message = "No active team program.";
  else if (status === "unavailable") message = "Some assigned work could not be verified.";
  else if (row.logs === null) message = "Completion records are unavailable.";
  else if (hasUnlinkedReceipt(row.workouts, row.logs)) message = "A workout log has no matching assignment details.";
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
  const [timezone, setTimezone] = useState("");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  // UTC anchors the first read until the calendar or active program supplies its zone.
  const today = scheduleDate(now, timezone || "UTC");
  return <ScheduleBrowser players={players} today={today} timezone={timezone || undefined}>
    {({ weekStart, playerId }) => <VerifiedWeek key={JSON.stringify([weekStart, revision])} weekStart={weekStart} today={today} verify={verify} refresh={refresh}><LiveWeek organizationId={organizationId} teamId={teamId} uid={uid} players={players} revision={revision} refresh={refresh}
      weekStart={weekStart} playerId={playerId} calendarAnchor={anchor} calendar={calendar} setTimezone={setTimezone} today={today} now={now}/></VerifiedWeek>}
  </ScheduleBrowser>;
}

function VerifiedWeek({ weekStart, today, verify, refresh, children }: {
  weekStart: string; today: string; verify: (current: () => boolean) => Promise<true | null>;
  refresh: () => void; children: React.ReactNode;
}) {
  const grant = useReadOnlyReport({ key: JSON.stringify([weekStart, today]), read: verify });
  if (grant.data === true) return children;
  if (grant.kind === "error") return <p role="status">Team access could not be verified. <button type="button" onClick={refresh}>Retry schedule</button></p>;
  return <p role="status">Checking team access…</p>;
}

function LiveWeek({ organizationId, teamId, uid, players, revision, refresh, playerId, weekStart, today, now, calendarAnchor, calendar, setTimezone }:
  Scope & { players: Profiles; revision: number; refresh: () => void; playerId: string; weekStart: string; today: string; now: Date;
    calendarAnchor?: string; calendar: ReturnType<typeof teamCalendarReader>; setTimezone: (zone: string) => void }) {
  const calendarRead = useCallback(async () => auth.currentUser?.uid === uid ? calendar(weekStart, revision) : null,
    [uid, calendar, weekStart, revision]);
  const events = useReadOnlyReport({ key: JSON.stringify([organizationId, teamId, weekStart]), read: calendarRead, revision });
  const rosterRead = useCallback(async (current: () => boolean) => {
    const allowed = () => current() && auth.currentUser?.uid === uid;
    if (!allowed()) return null;
    return readRosterWeek(players, weekStart, new Date(), allowed);
  }, [uid, weekStart, players]);
  // Retain only this account, current roster and week. Changing the player filter
  // reuses its result; a different week, team, account or revoked grant clears it.
  const work = useReadOnlyReport({
    key: JSON.stringify([organizationId, teamId, players.map(p => p.id), weekStart, today]), read: rosterRead, revision,
  });
  const rows = useMemo(() => (work.data ?? []).map(row => scheduleRow(row, weekStart, now)), [work.data, weekStart, now]);
  const zone = useMemo(() => {
    if (events.data?.timezone && scheduleDate(now, events.data.timezone)) return events.data.timezone;
    for (const row of work.data ?? []) {
      if (row.kind !== "ready") continue;
      const marker = activeProgram(row.marker, now);
      if (marker.status === "active") return marker.timezone;
    }
    return "";
  }, [events.data, work.data, now]);
  useEffect(() => { if (zone) setTimezone(zone); }, [zone, setTimezone]);
  const shared = { weekStart, today, events: calendarEvents(events.data?.events, weekStart),
    calendarMessage: !calendarAnchor ? "No verified roster player is available to look up team events." :
      events.kind === "loading" ? "Loading team events…" :
      events.kind === "error" ? "Team events are unavailable for this week." : undefined };
  const teamMessage = work.kind === "loading" ? "Loading the team’s assigned work…" :
    work.kind === "error" ? "The team’s assigned work is unavailable." : undefined;
  const selected = rows.find(row => row.id === playerId);
  return <>
    {playerId ? <ScheduleWeek {...shared} sessions={selected?.sessions ?? []}
      playerMessage={teamMessage || selected?.message}/>
      : <ScheduleTeamWeek {...shared} players={rows} teamMessage={teamMessage}/>}
    {(events.stale || work.stale) && <p role="status">Showing the last schedule available for this view.</p>}
    <button type="button" className="cr-schedule-refresh" onClick={refresh}>Refresh schedule</button>
  </>;
}
