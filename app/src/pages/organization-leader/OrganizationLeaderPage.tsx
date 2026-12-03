import { useCallback, useEffect, useRef, useState } from "react";
import AccountRecoveryWorkspace from "../../components/AccountRecoveryWorkspace";
import { auth } from "../../lib/firebase";
import { adminDirectoryPath } from "../admin/lib/adminNavigation";
import Icon from "../admin/views/AdminWorkspaceIcon";
import { dateInZone } from "../insights/lib/expandedQuery";
import LeaderCharts, { type ChartView } from "./LeaderCharts";
import { CoachActivity, CoachRanking, HeadlineMetrics, TeamActivity } from "./LeaderActivity";
import { formatDay, getLeaderReport, getRecoveryPlayers, LEADER_TIMEZONE, reportDates, validReportDates } from "./leaderReport";
import type { Dates, LeaderReport, Team } from "./leaderReport";
import "../../styles/track-notes.css";
import "../../../fieldkit/assets/track-notes-fonts.css";
import useLeaderMetricOpening from "./useLeaderMetricOpening";
import "./organization-leader.scss";

type LeaderProps = { uid: string; organizationId: string; organizationName: string; adminPreview?: boolean };
const sections = [
  { id: "overview", label: "Overview", icon: "space_dashboard" },
  { id: "teams", label: "Teams and workouts", icon: "fitness_center" },
  { id: "coaches", label: "Coach activity", icon: "chat_bubble_outline" },
  { id: "recovery", label: "Player sign-in help", icon: "key" }
] as const;
type Section = typeof sections[number]["id"];
const periods = [{ days: 7, label: "Last 7 days" }, { days: 30, label: "Last 30 days" }, { days: 90, label: "Last 90 days" }, { days: 365, label: "Last year" }];

function ReportFilters({ teams, teamId, onTeam, dates, onDates, today, refresh, loading }: {
  teams: Team[]; teamId: string | null; onTeam(value: string | null): void;
  dates: Dates; onDates(value: Dates): void; today: string; refresh(): void; loading: boolean;
}) {
  const preset = periods.find(item => dates.endDate === today && reportDates(item.days, today).startDate === dates.startDate);
  const [custom, setCustom] = useState(!preset);
  const [draft, setDraft] = useState(dates);
  const [error, setError] = useState("");
  function selectPeriod(value: string) {
    setError("");
    if (value === "custom") { setDraft(dates); setCustom(true); return; }
    const period = periods.find(item => item.days === Number(value));
    if (period) { setCustom(false); onDates(reportDates(period.days, today)); }
  }
  return <section className="leader-filters" aria-label="Report scope">
    <label>Team<select aria-label="Team" value={teamId ?? ""} onChange={event => onTeam(event.target.value || null)}>
      <option value="">All teams</option>{teams.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}
    </select></label>
    <label>Period<select aria-label="Period" value={custom ? "custom" : (preset?.days ?? "custom")} onChange={event => selectPeriod(event.target.value)}>
      {periods.map(item => <option value={item.days} key={item.days}>{item.label}</option>)}<option value="custom">Custom dates</option>
    </select></label>
    {custom && <form onSubmit={event => {
      event.preventDefault();
      if (!validReportDates(draft, today)) { setError("Choose dates within the past year, starting on or before the end date."); return; }
      setError(""); onDates(draft);
    }}>
      <label>From<input type="date" required value={draft.startDate} min={reportDates(365, today).startDate} max={today}
        onChange={event => setDraft({ ...draft, startDate: event.target.value })}/></label>
      <label>Through<input type="date" required value={draft.endDate} min={reportDates(365, today).startDate} max={today}
        onChange={event => setDraft({ ...draft, endDate: event.target.value })}/></label>
      <button type="submit" className="leader-button">Apply dates</button>
    </form>}
    <p className="leader-dates">{formatDay(dates.startDate)} – {formatDay(dates.endDate)} · Pacific time</p>
    <button type="button" className="leader-button leader-refresh" disabled={loading} onClick={refresh}>Refresh report</button>
    {error && <p role="alert">{error}</p>}
  </section>;
}

type ReadState<T> = { key: string; data?: T; error?: string };
// The key also guards the first render after changing scope, before effect cleanup.
function useLeaderRead<T>(uid: string, key: string, load: () => Promise<T>, onResult?: (data: T | null) => void) {
  const [result, setResult] = useState<ReadState<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const currentKey = JSON.stringify([uid, key, attempt]);
  useEffect(() => {
    let active = true;
    function current() { return active && auth.currentUser?.uid === uid; }
    if (current()) void load().then(data => {
      if (current()) { setResult({ key: currentKey, data }); onResult?.(data); }
    }).catch((error: unknown) => {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const denied = /permission-denied|unauthenticated/.test(code);
      const message = denied ? "Access to this organization is unavailable."
        : "The requested information is unavailable. Try again.";
      if (current()) { setResult({ key: currentKey, error: message }); if (denied) onResult?.(null); }
    });
    return () => { active = false; };
  }, [uid, currentKey, load, onResult]);
  const current = result?.key === currentKey && auth.currentUser?.uid === uid ? result : null;
  return { data: current?.data, error: current?.error, retry: () => setAttempt(value => value + 1) };
}

function LoadStatus({ error, retry, loading }: { error?: string; retry(): void; loading: string }) {
  return error
    ? <div className="leader-panel leader-status" role="alert"><p>{error}</p><button type="button" className="leader-button" onClick={retry}>Try again</button></div>
    : <p className="leader-panel" role="status">{loading}</p>;
}

function LeaderRecovery({ uid, organizationId, organizationName }: LeaderProps) {
  const load = useCallback(() => getRecoveryPlayers(organizationId), [organizationId]);
  const result = useLeaderRead(uid, organizationId, load);
  return result.data
    ? <AccountRecoveryWorkspace role="leader" organizationId={organizationId} organizationName={organizationName} players={result.data} />
    : <LoadStatus error={result.error} retry={result.retry} loading="Loading players in your organization…" />;
}

function LeaderWorkspace(props: LeaderProps) {
  const { uid, organizationId, organizationName, adminPreview = false } = props;
  const [view, setView] = useState<Section>("overview");
  const [chartView, setChartView] = useState<ChartView>("players");
  const [teamId, setTeamId] = useState<string | null>(null);
  const [dates, setDates] = useState(() => reportDates(7));
  const [knownTeams, setKnownTeams] = useState<Team[]>([]);
  const [signOutError, setSignOutError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const metricSheet = useLeaderMetricOpening();
  const { startDate, endDate } = dates;
  const load = useCallback(() => getLeaderReport({ organizationId, teamId, startDate, endDate }, adminPreview), [organizationId, teamId, startDate, endDate, adminPreview]);
  const keepTeamOptions = useCallback((data: LeaderReport | null) => setKnownTeams(data?.teams ?? []), []);
  const report = useLeaderRead(uid, JSON.stringify([organizationId, teamId, startDate, endDate]), load, keepTeamOptions);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [view]);
  const title = view === "overview" ? "Organization overview" : sections.find(item => item.id === view)!.label;
  function selectTeam(value: string | null) {
    setTeamId(value);
    setView("overview");
  }
  return <div className="pt-organization-leader track-notes" data-clarity-mask="true">
    <a className="leader-skip" href="#leader-main">Skip to dashboard</a>
    <aside className="leader-rail">
      <div className="leader-brand"><img src="/brand/posetek-p.svg" alt="" width="36" height="36"/><div><strong>PoseTek</strong><small>{adminPreview ? "Admin preview · Read only" : "Organization leader"}</small></div></div>
      <nav aria-label="Organization leader navigation">{sections.filter(section => !adminPreview || section.id !== "recovery").map(section => <button type="button" key={section.id}
        aria-current={view === section.id ? "page" : undefined} onClick={() => {
          if (section.id !== view && (section.id === "teams" || section.id === "overview")) setChartView(section.id === "teams" ? "workouts" : "players");
          setView(section.id);
        }}><Icon name={section.icon}/>{section.label}</button>)}</nav>
    </aside>
    <div className="leader-body">
      <header className="leader-toolbar"><span><Icon name="domain"/><strong>{organizationName}</strong><Icon name="chevron_right"/>{sections.find(item => item.id === view)!.label}</span>
        {adminPreview ? <a className="leader-signout" href={adminDirectoryPath({ orgId: organizationId })}>Back to Admin</a>
          : <button className="leader-signout" type="button" onClick={() => { setSignOutError(false); void auth.signOut().catch(() => setSignOutError(true)); }}><Icon name="logout"/>Sign out</button>}</header>
      <main id="leader-main" tabIndex={-1}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {signOutError && <p role="alert">Sign-out could not be completed. Please try again.</p>}
        {view === "recovery" && !adminPreview ? <LeaderRecovery {...props}/> : <>
          <ReportFilters refresh={report.retry} loading={!report.data && !report.error} teams={report.data?.teams ?? knownTeams} teamId={teamId} onTeam={setTeamId} dates={dates} onDates={setDates} today={dateInZone(new Date(), LEADER_TIMEZONE)}/>
          {!report.data ? <LoadStatus error={report.error} retry={report.retry} loading="Loading organization report…"/> : <>
            {view !== "coaches" && <><HeadlineMetrics totals={report.data.totals} sheetRef={metricSheet}/>
              <LeaderCharts report={report.data} view={chartView} onView={setChartView}/></>}
            {view !== "teams" && <CoachActivity unavailable={report.data.coachActivity.unavailable} rows={report.data.coachActivity.outreach} dates={dates}/>}
            {view !== "coaches" && <TeamActivity rows={report.data.teamRows} clubTotals={teamId ? undefined : report.data.totals} onTeam={selectTeam}/>}
            {view !== "teams" && <CoachRanking unavailable={report.data.coachActivity.unavailable} rows={report.data.coachActivity.ranking}/>}
          </>}
        </>}
      </main>
    </div>
  </div>;
}

export default function OrganizationLeaderPage(props: LeaderProps) {
  return <LeaderWorkspace key={JSON.stringify([props.uid, props.organizationId, !!props.adminPreview])} {...props}/>;
}
