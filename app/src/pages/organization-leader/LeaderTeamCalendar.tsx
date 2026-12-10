import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { scheduleMonday } from "../../lib/organization-leader-dates";
import { calendarWeek, monthOfWeek, monthWeeks, shownTeam, type CalendarLayout } from "./leaderCalendarModel";
import { checkLeaderSchedule, type LeaderSchedule } from "./leaderSchedule";
import type { Team } from "./leaderReport";
import { cacheFor, readKey } from "./scheduleCache";
import { useCalendarLayout } from "./useCalendarLayout";
import { CalendarView, type WeekView } from "./CalendarView";

export { CalendarMonth, CalendarView, CalendarWeekList, SessionDetails, type CalendarState, type WeekView } from "./CalendarView";

type Loader = (weekStart: string, teamId: string | null) => Promise<LeaderSchedule>;
type CalendarProps = {
  organizationId: string;
  /** The team named in the address; the first team is shown when it is missing or not the organization's. */
  teamId: string | null;
  /** Teams already read by Overview; when empty the calendar reads the list once. */
  teams: Team[];
  /** `replace` corrects the address without adding a Back step. */
  onTeam(id: string, replace?: boolean): void;
  /** Monday of the week in the address; the month shown is the month of its Thursday. */
  weekStart: string;
  onWeekChange(week: string): void;
  today: string;
  loadWeek: Loader;
  /** Tests and previews can fix the layout; otherwise it follows the 720px breakpoint. */
  layout?: CalendarLayout;
  /** Rendered above the toolbar with the team currently shown. */
  renderHeader?: (teamId: string | null) => ReactNode;
};

/** One team's month (desktop) or week (phone), composed from the one-week schedule read. */
export default function LeaderTeamCalendar({ organizationId, teamId, teams, onTeam, weekStart, onWeekChange, today, loadWeek,
  layout: forcedLayout, renderHeader }: CalendarProps) {
  const layout = useCalendarLayout(forcedLayout);
  const cache = cacheFor<LeaderSchedule>(loadWeek);
  // Every settled read redraws every calendar on this loader, including one mounted after the read began.
  useSyncExternalStore(cache.subscribe, cache.version, cache.version);
  // A retry, or the tab coming back into view, checks every week shown again.
  const [pass, setPass] = useState(0);
  useEffect(() => {
    const visible = () => { if (document.visibilityState === "visible") setPass(value => value + 1); };
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, []);

  const currentWeek = scheduleMonday(today) ?? weekStart;
  const weeks = layout === "month" ? monthWeeks(monthOfWeek(weekStart)) : [weekStart];
  const list = teams.length ? undefined : cache.read(readKey(organizationId, null, currentWeek));
  // The organization's teams, once known.
  const known = teams.length ? teams : list?.status === "ready" ? list.data.teams.map(({ id, name }) => ({ id, name })) : null;
  const selected = shownTeam(teamId, known);
  const visible = weeks.join(",");

  // A team that is not the organization's gives way to the first team, without adding a Back step.
  useEffect(() => { if (teamId && selected && selected !== teamId) onTeam(selected, true); }, [teamId, selected, onTeam]);

  useEffect(() => {
    // Each read settles under its own key, so a late answer for another team or week is never shown here.
    const need = (week: string, team: string | null, maxAge?: number) => cache.need(readKey(organizationId, team, week),
      () => loadWeek(week, team).then(raw => checkLeaderSchedule(raw, { organizationId, weekStart: week, teamId: team })), maxAge);
    // Without Overview's team list, read it once; a team named in the address does not wait for it.
    if (!teams.length) need(currentWeek, null, Infinity);
    if (selected) for (const week of visible.split(",")) need(week, selected);
  }, [cache, loadWeek, organizationId, teams.length, currentWeek, selected, visible, pass]);

  const reads = weeks.map(week => selected ? cache.read(readKey(organizationId, selected, week)) : undefined);
  // A refused team is the organization's only once the list says so; until then it waits for the list.
  const refused = reads.some(read => read?.status === "error" && read.denied);
  const views: WeekView[] = weeks.map((week, index) => {
    const read = reads[index];
    return { status: !read || (read.status === "error" && read.denied) ? "loading" : read.status,
      week: calendarWeek(week, read?.status === "ready" ? read.data.teams.find(team => team.id === selected) : null) };
  });
  const loadedName = reads.flatMap(read => read?.status === "ready" ? read.data.teams : [])[0]?.name;
  const teamName = known?.find(team => team.id === selected)?.name ?? loadedName ?? null;
  const status = (list?.status === "error" && list.denied) || (known && refused) ? "denied"
    : known && !known.length ? "noTeams"
    : list?.status === "error" && (!selected || refused) ? "teamsFailed" : "ready";

  return <CalendarView state={{ layout, weekStart, today, teams: known ?? [], teamId: selected, teamName, weeks: views, status }}
    onTeam={onTeam} onWeekChange={onWeekChange} onRetry={() => setPass(value => value + 1)} header={renderHeader?.(selected)}/>;
}
