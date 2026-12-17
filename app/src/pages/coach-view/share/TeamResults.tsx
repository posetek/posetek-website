import { ReportChevron } from "./ReportChevron";
import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CoachStandings, ordinal, testName, type Metric } from "../CoachStandings";
import { type createUsage, usageEnabled } from "./usage";
import { TeamAnalysis, type TeamAnalysisMode } from "./TeamAnalysis";
import type { FollowUpAudience } from "./FollowUpComposer";
import { allowsMessage, type MessageRestriction } from "../reminderChecks";
import { CompactFollowUp, followUpSelection, Milestone, type FollowUpSelection } from "./CompactFollowUp";
import { CoachRoster } from "../CoachRoster";
import { assessmentTeam, hasScore, rosterName, type SharedAthlete, type SharedTeam } from "./reportData";
import { ReportConversation, StaffFollowUp } from "./StaffMessages";
import type { StaffBridge } from "./staffBridge";
import { TeamTabs, type TeamChoices } from "./TeamTabs";
import { SnapshotSchedule } from "./CoachSchedule";
import { ReportDialog, SectionCards, type ReportNavigation } from "./ReportNavigation";
import "./team-results.css";
import "./report-home.css";
import "./report-controls.css";


type RecordAction = Awaited<ReturnType<typeof createUsage>>;

const shortDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function RosterCount({ count }: { count: number }) {
  const last = useRef(count);
  const priorInk = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = count;
    const ink = priorInk.current;
    if (previous === count || !ink || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ink.dataset.previous = String(previous);
    const settle = () => { delete ink.dataset.previous; };
    ink.addEventListener("animationend", settle);
    ink.addEventListener("animationcancel", settle);
    return () => {
      settle();
      ink.removeEventListener("animationend", settle);
      ink.removeEventListener("animationcancel", settle);
    };
  }, [count]);
  return <dl className="cr-count"><dt>Players</dt><dd>
    <span className="tn-count-print" key={count}>
      <span aria-hidden="true" ref={priorInk} className="tn-count-prior" />
      <span>{count}</span>
    </span>
  </dd></dl>;
}

function TestDate({ date, full = false }: { date: string; full?: boolean }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return <>{date}</>;
  const parsed = new Date(date + "T12:00:00Z");
  if (!Number.isFinite(parsed.getTime())) return <>{date}</>;
  return <time dateTime={date} title={date}>{(full ? fullDateFormat : shortDateFormat).format(parsed)}</time>;
}

function ScoreCell({ metric, fallbackDate }: { metric?: Metric; fallbackDate?: string }) {
  if (!hasScore(metric)) return <span className="cr-empty-score" aria-label="Unavailable">—</span>;
  const date = metric.date || fallbackDate;
  return <><b>{metric.result}</b>{date && <small><TestDate date={date}/></small>}</>;
}

function AthleteProfile({ athlete, tests, team }: { athlete: SharedAthlete; tests: string[]; team: SharedTeam }) {
  const report = athlete.report;
  return <div className="cr-profile">
    <h4>{athlete.name}</h4>
    {report && report.metrics.some(hasScore) ? <ul className="cr-profile-grid">
      {tests.map(test => {
        const metric = report.metrics.find(m => testName(m.label) === test);
        const reviewed = hasScore(metric);
        const date = metric?.date || report.date;
        return <li className="cr-profile-metric" key={test}>
          <span>{test}</span>
          <div className="cr-profile-score">{reviewed ? <strong data-printed-score="">{metric.result}</strong> : <span className="cr-empty-score">Unavailable</span>}</div>
          {!reviewed && team.assessments?.length ? <small>No validated score for this selection.</small> : null}
          {reviewed && <>
            {date && <small><TestDate date={date} full/></small>}
            {metric.source && <small>{metric.source}</small>}
            {metric.estimated && metric.source && <small>Estimated scale</small>}
            {metric.percentile != null && <div className="cr-percentile"><i aria-hidden="true" style={{ width: `${Math.min(100, Math.max(0, metric.percentile))}%` }}/><span>{ordinal(metric.percentile)} percentile</span></div>}
            {metric.average && <small>{report.comparisonLabel || "Team average"} {metric.average}{metric.count != null && ` · ${metric.count} players`}</small>}
          </>}
        </li>;
      })}
    </ul> : <p className="cr-no-results">No reviewed results available.</p>}
    {report && report.notes.length > 0 && <details className="cr-measurement-notes"><summary>Measurement notes</summary>
      <ul>{report.notes.map((note, i) => <li key={i}>{note}</li>)}</ul></details>}
    <dl className="cr-profile-activity">
      <div><dt>Signed in</dt><dd><Milestone value={athlete.activity?.signedIn}/></dd></div>
      <div><dt>First workout completed</dt><dd><Milestone value={athlete.activity?.firstWorkoutCompleted}/></dd></div>
    </dl>
    <small className="cr-asof">{team.asOf ? `Activity as of ${team.asOf}` : "Activity history unavailable"}</small>
  </div>;
}

function countTestedPlayers(team: SharedTeam) {
  return team.athletes.filter(athlete => athlete.report?.metrics.some(hasScore)).length;
}

function RosterResults({ team, index, children, onOpen, onMessage, canMessage, staffHandsetRoster, expanded, onExpand }: {
  team: SharedTeam; index: number; children: ReactNode; onOpen: () => void; onMessage?: (player: number | null) => void; staffHandsetRoster: boolean;
  expanded: boolean; onExpand: () => void; canMessage: (player: number) => boolean;
}) {
  const tests = [...new Set(team.athletes.flatMap(athlete => athlete.report?.metrics.map(metric => testName(metric.label)) ?? []))];
  const playersWithResults = countTestedPlayers(team);
  const [rosterOpenedHere, setRosterOpenedHere] = useState(false);
  return <section className="cr-roster" id="cr-team-results" data-results-team={index} aria-label={`${rosterName(team)} results`}>
    {children}
    <button type="button" className="cr-roster-toggle" aria-expanded={expanded} aria-controls={`cr-players-${index}`}
      data-sheet-activated={rosterOpenedHere || undefined} onClick={() => {
        setRosterOpenedHere(true);
        onExpand();
      }}>
      <span>Team roster</span>
      <small><b>{team.athletes.length}</b> {team.athletes.length === 1 ? "player" : "players"} · <b>{playersWithResults}</b> with results</small>
      <span className="tn-sheet-mark" aria-hidden="true"/>
    </button>
    <div id={`cr-players-${index}`} hidden={!expanded}>
      {staffHandsetRoster && onMessage && <button type="button" className="cr-staff-player" aria-label="Send text to Demo Player" onClick={() => onMessage(null)}>
        <span className="cr-name"><strong>Demo Player</strong><small>Staff test</small></span>
        <span>Send text</span><ReportChevron/>
      </button>}
      <div className="cr-score-list" style={{ "--cr-count": Math.max(1, tests.length) } as CSSProperties}>
        <div className="cr-grid cr-labels" aria-hidden="true"><span>Player</span>
          {tests.map(test => <span key={test}>{test}</span>)}<span/></div>
        {team.athletes.map((athlete, player) => {
          const metrics = athlete.report?.metrics ?? [];
          const scores = metrics.filter(hasScore);
          const highlight = scores.find(metric => testName(metric.label) === "Sprint") ?? scores[0];
          return <details key={player} className="cr-player" name="team-result-profiles">
            <summary className="cr-grid" aria-label={`Open ${athlete.name} profile`}
              onClick={event => { if (!event.currentTarget.parentElement?.hasAttribute("open")) onOpen(); }}>
              <span className="cr-name"><strong>{athlete.name}</strong>
                <small>{scores.length === 0 ? "No reviewed results" : `${scores.length} of ${tests.length} tests`}</small>
              </span>
              {tests.map(test => {
                const metric = metrics.find(item => testName(item.label) === test);
                return <span className="cr-score-cell" key={test}><ScoreCell metric={metric} fallbackDate={athlete.report?.date}/></span>;
              })}
              <span className="cr-mobile-score">{highlight && <><span>{testName(highlight.label)}</span><ScoreCell metric={highlight} fallbackDate={athlete.report?.date}/></>}</span>
              <span className="tn-sheet-mark" aria-hidden="true"/>
            </summary>
            <AthleteProfile athlete={athlete} team={team} tests={tests}/>
            {onMessage && canMessage(player) && <button type="button" className="cr-profile-contact" onClick={() => onMessage(player)}>View messaging contact</button>}
          </details>;
        })}
        {team.athletes.length === 0 && <p className="cr-no-results">No players on this roster.</p>}
      </div>
    </div>
  </section>;
}

export function TeamResults({ teams, active, onSelectTeam, teamChoices, teamIdentity, record, navigation, renderInput, renderSchedule, liveFollowUp, renderFollowUpReminder, followUpPlayerIds, staffHandsetRoster = false, staffBridge, messagingEnabled = true, messageRestriction, legacyResults = false }: {
  teams: SharedTeam[]; active: number; onSelectTeam: (team: number) => void; teamChoices?: TeamChoices; teamIdentity?: string; record: RecordAction;
  navigation: ReportNavigation; renderInput?: () => ReactNode; renderSchedule?: () => ReactNode;
  liveFollowUp?: ReactNode; followUpPlayerIds?: readonly string[];
  renderFollowUpReminder?: (index: number, audience: FollowUpAudience) => ReactNode;
  messagingEnabled?: boolean; messageRestriction?: MessageRestriction; staffHandsetRoster?: boolean; staffBridge?: StaffBridge; legacyResults?: boolean;
}) {
  const [mode, setMode] = useState<TeamAnalysisMode>("standings");
  const team = teams[active];
  const [recipient, setRecipient] = useState<{ team: string; selection: FollowUpSelection }>();
  const choices = teamChoices ?? { names: teams.map(rosterName), active, onSelect: onSelectTeam };
  function choose(index: number) {
    setRecipient(undefined);
    choices.onSelect(index);
  }
  const picker = (controls: string) => <TeamTabs {...choices} onSelect={choose} label="Choose report team" controls={controls}/>;
  const panelPicker = choices.names.length > 1 ? picker("cr-panel-content") : undefined;
  function openMessageRecipient(player: number | null) {
    const keys = followUpPlayerIds ?? team.athletes.map(athlete => athlete.name);
    setRecipient({ team: team.team, selection: followUpSelection(keys, player ?? "demo", true) });
    record("messages", active);
    navigation.open("activity");
  }
  const [expandedRosters, setExpandedRosters] = useState<Record<string, boolean>>({});
  const [periods, setPeriods] = useState<Record<string, string>>({});
  const assessments = team.assessments ?? [];
  const period = assessments.find(item => item.id === periods[team.team]);
  const roster = assessmentTeam(team, period);
  // Latest scores can span different protocols. The standings always belong to one assessment.
  const standings = period ? roster : assessmentTeam(team, assessments[0]);
  const followUp = {
    team, playerIds: followUpPlayerIds, initialSelection: recipient?.team === team.team ? recipient.selection : undefined,
    onMessageOpen: () => record("messages", active),
  };
  const { reportRef } = navigation;
  return <main ref={reportRef} className="insights-shell cr-report">
    <div inert={navigation.section !== null}>
      <header className="cr-heading">
        <div><p>{team.club}</p><h1>{rosterName(team)}</h1></div>
        <RosterCount count={team.athletes.length}/>
        {choices.names.length > 1 && <div className="cr-team-choice">{picker("cr-home-content")}</div>}
      </header>
      <div id="cr-home-content" role={choices.names.length === 2 ? "tabpanel" : undefined}
        aria-labelledby={choices.names.length === 2 ? "cr-home-content-tab-" + choices.active : undefined}>
        <SectionCards messagingEnabled={messagingEnabled} tested={countTestedPlayers(team)} players={team.athletes.length} canAddNotes={Boolean(renderInput)} open={section => {
          setRecipient(undefined);
          navigation.open(section);
        }}/>
      </div>
      {usageEnabled && <p className="cv-usage-note">PoseTek records demo opens and which controls are used. Player details and message text stay private.</p>}
    </div>
    {navigation.section === "input" && renderInput ? renderInput() : navigation.section && (
      <ReportDialog key={navigation.section} section={navigation.section} teamPicker={panelPicker}
        teamTab={choices.names.length === 2 ? "cr-panel-content-tab-" + choices.active : undefined} close={navigation.close}>
        <Fragment key={teamIdentity ?? active}>
        {navigation.section === "input" && <p>Coaching notes are unavailable on this read-only report.</p>}
        {navigation.section === "schedule" && (renderSchedule ? renderSchedule() : <SnapshotSchedule team={team}/>)}
        {navigation.section === "results" && (legacyResults
          ? <><CoachStandings athletes={team.athletes}/><CoachRoster athletes={team.athletes}/></>
          : <RosterResults key={team.team} team={roster} index={active} onMessage={messagingEnabled ? openMessageRecipient : undefined} staffHandsetRoster={staffHandsetRoster}
              canMessage={i => allowsMessage(messageRestriction, followUpPlayerIds?.[i])}
              expanded={Boolean(expandedRosters[team.team])}
              onExpand={() => setExpandedRosters(open => ({ ...open, [team.team]: !open[team.team] }))}
              onOpen={() => record("one-pager", active)}>
              {assessments.length > 0 && <div className="cr-chart-filters cr-history-filter">
                <label>Results from<select value={period?.id ?? ""}
                  onChange={e => setPeriods({ ...periods, [team.team]: e.target.value })}>
                  <option value="">Latest score per test</option>{assessments.map(a => <option value={a.id} key={a.id}>{a.label}</option>)}
                </select></label>
              </div>}
              <TeamAnalysis team={standings} mode={mode} onModeChange={setMode}/>
            </RosterResults>)}
        {navigation.section === "activity" && (liveFollowUp ?? (staffHandsetRoster && messagingEnabled
          ? <StaffFollowUp key={team.team} {...followUp} bridge={staffBridge}/>
          : <CompactFollowUp key={team.team} {...followUp} showCompletions messagingEnabled={messagingEnabled} messageRestriction={messageRestriction}
              renderConversation={renderFollowUpReminder ? undefined : () => <ReportConversation/>} renderComposer={audience => renderFollowUpReminder?.(active, audience)}/>))}
        </Fragment>
      </ReportDialog>
    )}
  </main>;
}
