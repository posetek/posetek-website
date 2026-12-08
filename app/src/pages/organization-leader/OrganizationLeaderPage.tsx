import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AccountRecoveryWorkspace from "../../components/AccountRecoveryWorkspace";
import { auth } from "../../lib/firebase";
import { adminDirectoryPath } from "../admin/lib/adminNavigation";
import Icon from "../admin/views/AdminWorkspaceIcon";
import { dateInZone } from "../insights/lib/expandedQuery";
import { useLeaderNavigation } from "./useLeaderNavigation";
import LeaderTeamCalendar from "./LeaderTeamCalendar";
import LeaderChangeRequest from "./LeaderChangeRequest";
import { getLeaderSchedule } from "./leaderSchedule";
import LeaderReportFilters, { type Selection } from "./LeaderReportFilters";
import LeaderCharts, { type ChartView } from "./LeaderCharts";
import { CoachActivity, CoachRanking, HeadlineMetrics, TeamActivity, TeamPlayers } from "./LeaderActivity";
import { getLeaderReport, getRecoveryPlayers, LEADER_TIMEZONE, reportDates, reportWeek } from "./leaderReport";
import type { LeaderReport, Team } from "./leaderReport";
import "../../styles/track-notes.css";
import "../../../fieldkit/assets/track-notes-fonts.css";
import useLeaderMetricOpening from "./useLeaderMetricOpening";
import { LeaderReportSections } from "./LeaderSectionMotion";
import "./organization-leader.scss";

type LeaderProps = { uid: string; organizationId: string; organizationName: string; adminPreview?: boolean };
const sections = [
  { id: "overview", label: "Overview", icon: "space_dashboard" },
  { id: "schedule", label: "Schedule", icon: "calendar_month" },
  { id: "coaches", label: "Coach activity", icon: "chat_bubble_outline" },
  { id: "recovery", label: "Player sign-in help", icon: "key" }
] as const;
type ReadState<T> = { key: string; data?: T; error?: string };
// The key also guards the first render after changing scope, before effect cleanup.
function useLeaderRead<T>(uid: string, key: string, load: () => Promise<T>, onResult?: (data: T | null) => void, enabled = true) {
  const [result, setResult] = useState<ReadState<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const currentKey = JSON.stringify([uid, key, attempt]);
  useEffect(() => {
    let active = true;
    function current() { return active && auth.currentUser?.uid === uid; }
    if (enabled && current()) void load().then(data => {
      if (current()) { setResult({ key: currentKey, data }); onResult?.(data); }
    }).catch((error: unknown) => {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const denied = /permission-denied|unauthenticated/.test(code);
      const message = denied ? "Access to this organization is unavailable."
        : "The requested information is unavailable. Try again.";
      if (current()) { setResult({ key: currentKey, error: message }); if (denied) onResult?.(null); }
    });
    return () => { active = false; };
  }, [uid, currentKey, load, onResult, enabled]);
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
  const [chartView, setChartView] = useState<ChartView>("players");
  const today = dateInZone(new Date(), LEADER_TIMEZONE);
  const { navigation, updateNavigation, reportPreset, updateReportPreset } = useLeaderNavigation(today, adminPreview);
  const { view, teamId, weekStart } = navigation;
  const [customSelection, setCustomSelection] = useState<Selection | null>(null);
  const selection = useMemo<Selection>(() => {
    if (reportPreset === "all") return { kind: "allTime" };
    if (!reportPreset && customSelection) return customSelection;
    return { kind: "range", ...reportDates(7, today) };
  }, [reportPreset, customSelection, today]);

  function setSelection(next: Selection) {
    const lastSeven = next.kind === "range" && next.endDate === today && next.startDate === reportDates(7, today).startDate;
    if (next.kind === "allTime") updateReportPreset("all");
    else if (lastSeven) updateReportPreset("last7");
    else {
      setCustomSelection(next);
      updateReportPreset(null);
    }
  }
  const [knownTeams, setKnownTeams] = useState<Team[]>([]);
  const [signOutError, setSignOutError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const playersHeading = useRef<HTMLHeadingElement>(null);
  const teamOpenedFromList = useRef<{ teamId: string; from: Element | null } | null>(null);
  const metricSheet = useLeaderMetricOpening();
  const includeActivePlayers = view === "overview";
  const load = useCallback(() => {
    const period = selection.kind === "allTime" ? { period: "allTime" as const } : { startDate: selection.startDate, endDate: selection.endDate };
    return getLeaderReport({ organizationId, teamId, ...period, ...(includeActivePlayers && { includeActivePlayers: true }) }, adminPreview);
  }, [organizationId, teamId, selection, adminPreview, includeActivePlayers]);
  const keepTeamOptions = useCallback((data: LeaderReport | null) => setKnownTeams(data?.teams ?? []), []);
  const report = useLeaderRead(uid, JSON.stringify([organizationId, teamId, selection, includeActivePlayers]), load, keepTeamOptions, view === "overview" || view === "coaches");
  const loadWeek = useCallback(async (weekStart: string, selectedTeam: string | null) => {
    if (auth.currentUser?.uid !== uid) throw new Error("Schedule access expired");
    const data = await getLeaderSchedule({ organizationId, teamId: selectedTeam, weekStart }, adminPreview);
    if (auth.currentUser?.uid !== uid) throw new Error("Schedule access expired");
    return data;
  }, [uid, organizationId, adminPreview]);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [view]);
  useEffect(() => {
    const opened = teamOpenedFromList.current;
    if (!report.data || !opened || view !== "overview" || opened.teamId !== teamId) return;
    teamOpenedFromList.current = null;
    if (document.activeElement === document.body || document.activeElement === opened.from) playersHeading.current?.focus();
  }, [report.data, teamId, view]);
  const title = view === "overview" ? "Organization overview" : sections.find(item => item.id === view)!.label;
  function selectTeam(value: string) {
    teamOpenedFromList.current = { teamId: value, from: document.activeElement };
    updateNavigation({ teamId: value, view: "overview" });
  }
  return <div className="pt-organization-leader track-notes" data-clarity-mask="true">
    <a className="leader-skip" href="#leader-main">Skip to dashboard</a>
    <aside className="leader-rail">
      <div className="leader-brand"><img src="/brand/posetek-p.svg" alt="" width="36" height="36"/><div><strong>PoseTek</strong><small>{adminPreview ? "Admin preview · Read only" : "Organization leader"}</small></div></div>
      <nav aria-label="Organization leader navigation">{sections.filter(section => !adminPreview || section.id !== "recovery").map(section => <button type="button" key={section.id}
        aria-current={view === section.id ? "page" : undefined} onClick={() => {
          if (section.id === "overview" && view !== "overview") setChartView("players");
          updateNavigation({ view: section.id });
        }}><Icon name={section.icon}/>{section.label}</button>)}</nav>
    </aside>
    <div className="leader-body">
      <header className="leader-toolbar"><span><Icon name="domain"/><strong>{organizationName}</strong><Icon name="chevron_right"/>{sections.find(item => item.id === view)!.label}</span>
        {adminPreview ? <a className="leader-signout" href={adminDirectoryPath({ orgId: organizationId })}>Back to Admin</a>
          : <button className="leader-signout" type="button" onClick={() => { setSignOutError(false); void auth.signOut().catch(() => setSignOutError(true)); }}><Icon name="logout"/>Sign out</button>}</header>
      <main id="leader-main" tabIndex={-1}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {signOutError && <p role="alert">Sign-out could not be completed. Please try again.</p>}
        {view === "schedule" ? <LeaderTeamCalendar organizationId={organizationId} teamId={teamId}
          onTeam={(id, replace) => updateNavigation({ teamId: id }, { replace })}
          weekStart={weekStart} onWeekChange={week => updateNavigation({ weekStart: week })} teams={knownTeams} today={today} loadWeek={loadWeek}
          renderHeader={shown => <LeaderChangeRequest uid={uid} organizationId={organizationId} teamId={shown} adminPreview={adminPreview}/>}/>
          : view === "recovery" && !adminPreview ? <LeaderRecovery {...props}/> : <>
          <LeaderReportFilters refresh={report.retry} loading={!report.data && !report.error} teams={report.data?.teams ?? knownTeams} teamId={teamId} onTeam={value => { teamOpenedFromList.current = null; updateNavigation({ teamId: value }); }} selection={selection} onSelect={setSelection} report={report.data} today={today}/>
          {!report.data ? <LoadStatus error={report.error} retry={report.retry} loading="Loading organization report…"/> : <LeaderReportSections key={view}>
            {view === "overview" && <><HeadlineMetrics totals={report.data.totals} sheetRef={metricSheet}/>
              <LeaderCharts report={report.data} view={chartView} onView={setChartView} onOpenWeek={() => setSelection({kind: "week", ...reportWeek(today, today)})}/></>}
            <CoachActivity unavailable={report.data.coachActivity.unavailable} rows={report.data.coachActivity.outreach} dates={report.data}/>
            {view === "overview" && (teamId
              ? <TeamPlayers report={report.data} headingRef={playersHeading}/>
              : <TeamActivity rows={report.data.teamRows} clubTotals={report.data.totals} onTeam={selectTeam}/>)}
            <CoachRanking unavailable={report.data.coachActivity.unavailable} rows={report.data.coachActivity.ranking}/>
          </LeaderReportSections>}
        </>}
      </main>
    </div>
  </div>;
}

export default function OrganizationLeaderPage(props: LeaderProps) {
  return <LeaderWorkspace key={JSON.stringify([props.uid, props.organizationId, !!props.adminPreview])} {...props}/>;
}
