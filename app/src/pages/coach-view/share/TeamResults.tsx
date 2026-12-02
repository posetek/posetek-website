import { useState, type CSSProperties, type ReactNode } from "react";
import { CoachStandings, ordinal, testName, type Metric } from "../CoachStandings";
import { type createUsage, usageEnabled } from "./usage";
import { TeamAnalysis, type TeamAnalysisMode } from "./TeamAnalysis";
import type { FollowUpAudience } from "./FollowUpComposer";
import { CompactFollowUp, Milestone } from "./CompactFollowUp";
import { CoachRoster } from "../CoachRoster";
import { athleteCheckIn, CoachFollowUp } from "../CoachFollowUp";
import { assessmentTeam, hasScore, rosterName, type SharedAthlete, type SharedTeam } from "./reportData";
import { ReportMessages, StaffMessages } from "./StaffMessages";
import type { StaffBridge } from "./staffBridge";
import { TeamTabs, type TeamChoices } from "./TeamTabs";
import { ReportDialog, SectionCards, type ReportNavigation } from "./ReportNavigation";
import "./team-results.css";
import "./report-home.css";


type RecordAction = Awaited<ReturnType<typeof createUsage>>;

const shortDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

function TestDate({ date, full = false }: { date: string; full?: boolean }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return <>{date}</>;
  const parsed = new Date(date + "T12:00:00Z");
  if (!Number.isFinite(parsed.getTime())) return <>{date}</>;
  return <time dateTime={date} title={date}>{(full ? fullDateFormat : shortDateFormat).format(parsed)}</time>;
}

function Chevron() {
  return <svg className="cr-chevron" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="m6 3.5 4.5 4.5L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

function ScoreCell({ metric, fallbackDate }: { metric?: Metric; fallbackDate?: string }) {
  if (!hasScore(metric)) return <span className="cr-empty-score" aria-label="Unavailable">—</span>;
  const date = metric.date || fallbackDate;
  return <><b>{metric.result}</b>{date && <small><TestDate date={date}/></small>}</>;
}

function AthleteProfile({ athlete, tests, team }: { athlete: SharedAthlete; tests: string[]; team: SharedTeam }) {
  const report = athlete.report;
  return <div className="cr-profile">
    <h4>{athlete.name} <span>· {rosterName(team)}</span></h4>
    {report && report.metrics.some(hasScore) ? <ul className="cr-profile-grid">
      {tests.map(test => {
        const metric = report.metrics.find(m => testName(m.label) === test);
        const reviewed = hasScore(metric);
        const date = metric?.date || report.date;
        return <li className="cr-profile-metric" key={test}>
          <span>{test}</span>
          <div className="cr-profile-score"><strong>{reviewed ? metric.result : "Unavailable"}</strong></div>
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

function RosterResults({ team, index, children, onOpen, onMessage, staffHandsetRoster, expanded, onExpand }: {
  team: SharedTeam; index: number; children: ReactNode; onOpen: () => void; onMessage: (player: number | null) => void; staffHandsetRoster: boolean;
  expanded: boolean; onExpand: () => void;
}) {
  const tests = [...new Set(team.athletes.flatMap(athlete => athlete.report?.metrics.map(metric => testName(metric.label)) ?? []))];
  const playersWithResults = team.athletes.filter(athlete => athlete.report?.metrics.some(hasScore)).length;
  return <section className="cr-roster" id="cr-team-results" data-results-team={index} aria-label={`${rosterName(team)} results`}>
    {children}
    <button type="button" className="cr-roster-toggle" aria-expanded={expanded} aria-controls={`cr-players-${index}`} onClick={onExpand}>
      <span>Team roster</span>
      <small>{team.athletes.length} {team.athletes.length === 1 ? "player" : "players"} · {playersWithResults} with results</small>
      <Chevron/>
    </button>
    <div id={`cr-players-${index}`} hidden={!expanded}>
      {staffHandsetRoster && <button type="button" className="cr-staff-player" aria-label="Send text to Demo Player" onClick={() => onMessage(null)}>
        <span className="cr-name"><strong>Demo Player</strong><small>Staff test</small></span>
        <span>Send text</span><Chevron/>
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
              <Chevron/>
            </summary>
            <AthleteProfile athlete={athlete} team={team} tests={tests}/>
            <button type="button" className="cr-profile-contact" onClick={() => onMessage(player)}>View messaging contact</button>
          </details>;
        })}
        {team.athletes.length === 0 && <p className="cr-no-results">No players on this roster.</p>}
      </div>
    </div>
  </section>;
}

export function TeamResults({ teams, active, onSelectTeam, teamChoices, record, navigation, renderInput, renderReminder, renderFollowUpReminder, followUpPlayerIds, staffHandsetRoster = false, staffBridge, legacyResults = false }: {
  teams: SharedTeam[]; active: number; onSelectTeam: (team: number) => void; teamChoices?: TeamChoices; record: RecordAction;
  navigation: ReportNavigation; renderInput?: () => ReactNode; renderReminder?: (index: number) => ReactNode;
  followUpPlayerIds?: readonly string[];
  renderFollowUpReminder?: (index: number, audience: FollowUpAudience) => ReactNode;
  staffHandsetRoster?: boolean; staffBridge?: StaffBridge; legacyResults?: boolean;
}) {
  const [mode, setMode] = useState<TeamAnalysisMode>("standings");
  const team = teams[active];
  const [recipient, setRecipient] = useState<{ team: string; player: number | null }>();
  const messagePlayer = recipient?.team === team.team ? recipient.player : undefined;
  function setMessagePlayer(player: number | null | undefined) {
    setRecipient(player === undefined ? undefined : { team: team.team, player });
  }
  const choices = teamChoices ?? { names: teams.map(rosterName), active, onSelect: onSelectTeam };
  function choose(index: number) {
    setRecipient(undefined);
    choices.onSelect(index);
  }
  const picker = (controls: string) => <TeamTabs {...choices} onSelect={choose} label="Choose report team" controls={controls}/>;
  const panelPicker = choices.names.length > 1 ? picker("cr-panel-content") : undefined;
  function openMessageRecipient(player: number | null) {
    setMessagePlayer(player);
    navigation.open("messages");
  }
  const [expandedRosters, setExpandedRosters] = useState<Record<string, boolean>>({});
  const [periods, setPeriods] = useState<Record<string, string>>({});
  const assessments = team.assessments ?? [];
  const period = assessments.find(item => item.id === periods[team.team]);
  const roster = assessmentTeam(team, period);
  // Latest scores can span different protocols. The standings always belong to one assessment.
  const standings = period ? roster : assessmentTeam(team, assessments[0]);
  const { reportRef } = navigation;
  return <main ref={reportRef} className="insights-shell cr-report">
    <div inert={navigation.section !== null}>
      <header className="cr-heading">
        <div><p>{team.club}</p><h1>{rosterName(team)}</h1></div>
        <dl className="cr-count"><dt>Players</dt><dd>{team.athletes.length}</dd></dl>
        {choices.names.length > 1 && <div className="cr-team-choice">{picker("cr-home-content")}</div>}
      </header>
      <div id="cr-home-content" role={choices.names.length === 2 ? "tabpanel" : undefined}
        aria-labelledby={choices.names.length === 2 ? "cr-home-content-tab-" + choices.active : undefined}>
        <SectionCards canAddNotes={Boolean(renderInput)} open={section => {
          setMessagePlayer(undefined);
          if (section === "messages") record("messages", active);
          navigation.open(section);
        }}/>
      </div>
      {usageEnabled && <p className="cv-usage-note">PoseTek records demo opens and which controls are used. Player details and message text stay private.</p>}
    </div>
    {navigation.section === "input" && renderInput ? renderInput() : navigation.section && (
      <ReportDialog key={`${navigation.section}-${team.team}`} section={navigation.section} teamPicker={panelPicker}
        teamTab={choices.names.length === 2 ? "cr-panel-content-tab-" + choices.active : undefined} close={navigation.close}>
        {navigation.section === "input" && <p>Coaching notes are unavailable on this read-only report.</p>}
        {navigation.section === "results" && (legacyResults
          ? <><CoachStandings athletes={team.athletes}/><CoachRoster athletes={team.athletes}/></>
          : <RosterResults key={team.team} team={roster} index={active} onMessage={openMessageRecipient} staffHandsetRoster={staffHandsetRoster}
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
        {navigation.section === "messages" && (staffHandsetRoster
          ? <StaffMessages key={team.team} athletes={team.athletes} player={messagePlayer} onSelect={setMessagePlayer} bridge={staffBridge}/>
          : <ReportMessages key={team.team} athletes={team.athletes} player={messagePlayer} onSelect={setMessagePlayer}>
            {team.athletes.length > 0 && (renderReminder?.(active) ?? <CoachFollowUp
              items={team.athletes.map(athlete => athleteCheckIn(athlete.name, legacyResults && athlete.followUp
                ? "No app activity or completed workout recorded in the seven-day window." : "Team check-in"))} heading="Message athletes" idSuffix={`-review-${active}`}/>)}
          </ReportMessages>)}
        {navigation.section === "activity" && <CompactFollowUp key={team.team} team={team} showCompletions staffPilot={staffHandsetRoster} playerIds={followUpPlayerIds}
          onDemoReminder={staffHandsetRoster ? () => openMessageRecipient(null) : undefined}
          renderComposer={staffHandsetRoster ? undefined : audience => renderFollowUpReminder?.(active, audience)}/>}
      </ReportDialog>
    )}
  </main>;
}
