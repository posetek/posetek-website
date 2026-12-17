import { useId, useState, type ReactNode, type Ref } from "react";
import "./leader-team-participation.css";
import type { WeeklyOutreach } from "./weeklyReminderReport";
import { dateInZone } from "../insights/lib/expandedQuery";
import { availableMetrics, formatDay, LEADER_TIMEZONE, realDay } from "./leaderReport";
import type { CoachOutreach, CoachTime, Dates, LeaderReport, Metrics, TeamMetrics, TeamPlayerRow } from "./leaderReport";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const timestamp = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: LEADER_TIMEZONE });
const known = (value: number | null | undefined): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const count = (value: number | null) => known(value) ? number.format(value) : "Unavailable";
const minutes = (value: number | null) => known(value) ? number.format(value) + " min" : "Unavailable";
const percentage = (value: number, roster: number) => Math.round(value * 100 / roster) + "%";

function participation(value: number | null, roster: number) {
  if (!known(value)) return "Unavailable";
  return number.format(value) + " of " + number.format(roster) + (roster ? " (" + percentage(value, roster) + ")" : "");
}

function HeadlineMetric({ label, value, detail, measured }: { label: string; value: string; detail: string; measured: boolean }) {
  return <div className="leader-metric" data-measured={measured}>
    <dt>{label}</dt>
    <dd><span className="leader-result">{value}<i className="leader-metric-ink" aria-hidden="true"/></span>
      <span className="leader-checkpoint" aria-hidden="true">
        <i className="leader-checkpoint-line"/><i className="leader-checkpoint-pin"/>
      </span>
    </dd>
    <small>{detail}</small>
  </div>;
}

export function HeadlineMetrics({ totals: input, sheetRef }: { totals: Metrics; sheetRef: Ref<HTMLDListElement> }) {
  const totals = availableMetrics(input);
  return <dl className="leader-metrics" data-opening="settled" ref={sheetRef}>
    <HeadlineMetric label="Active players" value={participation(totals.activePlayers, totals.roster)} measured={known(totals.activePlayers)}
      detail={known(totals.collectedPlayers) ? participation(totals.collectedPlayers, totals.roster) + " with tracking" : "Tracking coverage unavailable"}/>
    <HeadlineMetric label="Completed workouts" value={count(totals.workoutsCompleted)} measured={known(totals.workoutsCompleted)}
      detail={known(totals.workoutsStarted) ? count(totals.workoutsStarted) + " starts during this period" : "Workout starts unavailable"}/>
    <HeadlineMetric label="Recorded workout time" value={minutes(totals.recordedMinutes)} measured={known(totals.recordedMinutes)}
      detail="Time recorded by workout timers"/>
  </dl>;
}

function MetricCells({ row: input }: { row: Metrics }) {
  const row = availableMetrics(input);
  return <>
    <td data-label="Player activity"><strong>{participation(row.activePlayers, row.roster)}</strong><small>{known(row.returningPlayers) ? count(row.returningPlayers) + " returning" : "Returning count unavailable"}</small></td>
    <td data-label="Usage tracking"><strong>{participation(row.collectedPlayers, row.roster)}</strong><small>{known(row.activeMinutes) ? minutes(row.activeMinutes) + " estimated use" : "Usage time unavailable"}</small></td>
    <td data-label="Workouts"><strong>{known(row.workoutsCompleted) ? count(row.workoutsCompleted) + " completed" : "Completions unavailable"}</strong><small>{known(row.workoutsStarted) ? count(row.workoutsStarted) + " started" : "Starts unavailable"}</small></td>
    <td data-label="Training time"><strong>{known(row.recordedMinutes) ? minutes(row.recordedMinutes) + " recorded" : "Recorded time unavailable"}</strong><small>{known(row.estimatedMinutes) ? minutes(row.estimatedMinutes) + " estimated" : "Estimate unavailable"}</small></td>
  </>;
}

function ParticipationTable({ caption, children }: { caption: string; children: ReactNode }) {
  return <table className="leader-table">
    <caption className="leader-sr">{caption}</caption>
    <thead><tr><th scope="col">Team</th><th scope="col">Player activity</th><th scope="col">Usage tracking</th><th scope="col">Workouts</th><th scope="col">Training time</th></tr></thead>
    <tbody>{children}</tbody>
  </table>;
}

function TeamName({ team, onTeam }: { team: TeamMetrics; onTeam(teamId: string): void }) {
  const { teamId, teamName } = team;
  return teamId ? <button type="button" className="leader-team-link" onClick={() => onTeam(teamId)}>{teamName}</button> : <>Unassigned players</>;
}

function EngagementHighlights({ teams, onTeam }: { teams: { row: TeamMetrics; rate: number }[]; onTeam(teamId: string): void }) {
  if (!teams.length) return <p>Engagement rankings are unavailable for this period.</p>;
  const highest = teams[0].rate;
  const lowest = teams[teams.length - 1].rate;
  const groups = highest === lowest
    ? [{ label: teams.length === 1 ? "Only ranked team" : "Tied engagement", rate: highest }]
    : [{ label: "Highest engagement", rate: highest }, { label: "Lowest engagement", rate: lowest }];

  return <dl className="leader-team-highlights">{groups.map(({ label, rate }) => {
    const tied = teams.filter(team => team.rate === rate);
    const { row } = tied[0];
    return <div key={label}>
      <dt>{label}{tied.length > 1 && <span> · {tied.length} teams tied</span>}</dt>
      <dd><TeamName team={row} onTeam={onTeam}/>
        <strong>{participation(row.activePlayers, row.roster)} active</strong>
      </dd>
    </div>;
  })}</dl>;
}

export function TeamActivity({ rows, clubTotals, onTeam }: { rows: TeamMetrics[]; clubTotals?: Metrics; onTeam(teamId: string): void }) {
  const teams = rows.filter(row => row.teamId).map(row => {
    const { activePlayers, roster } = availableMetrics(row);
    return { row, rate: known(activePlayers) && roster > 0 ? activePlayers / roster : null };
  }).sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.row.teamName.localeCompare(b.row.teamName, "en", { numeric: true }));
  const ranked = teams.filter((team): team is { row: TeamMetrics; rate: number } => team.rate !== null);
  const unassigned = rows.find(row => !row.teamId);
  const teamRows = teams.map(({ row, rate }) => <tr key={row.teamId}>
    <th scope="row"><TeamName team={row} onTeam={onTeam}/>{clubTotals && rate === null && <small>{row.roster ? "Engagement unavailable" : "No rostered players"}</small>}</th>
    <MetricCells row={row}/>
  </tr>);
  const table = <ParticipationTable caption="Participation, tracking coverage and workouts by team">
    {teamRows}{unassigned && <tr><th scope="row">Unassigned players</th><MetricCells row={unassigned}/></tr>}
  </ParticipationTable>;

  return <section className="leader-panel leader-team-participation" aria-labelledby="leader-team-heading">
    <h2 id="leader-team-heading">Team participation</h2>
    {clubTotals && <ParticipationTable caption="Organization participation totals">
      <tr className="leader-organization-total"><th scope="row">Organization total</th><MetricCells row={clubTotals}/></tr>
    </ParticipationTable>}
    {teams.length > 0 && clubTotals && <>
      <p>Engagement is the share of each current roster with recorded activity during this period.</p>
      <EngagementHighlights teams={ranked} onTeam={onTeam}/>
    </>}
    {!teams.length && <p>No teams in this reporting scope.</p>}
    {teams.length > 0 && clubTotals ? <details className="leader-team-disclosure">
      <summary>All {teams.length} {teams.length === 1 ? "team" : "teams"}</summary>
      <p>Teams are sorted by engagement. Returning players were active on at least two days in the period.</p>
      {table}
    </details> : rows.length > 0 && table}
  </section>;
}

function AccountSignIn({ signIn, asOf }: { signIn: TeamPlayerRow["signIn"]; asOf?: number }) {
  if (signIn?.status === "unlinked") return <>No linked account</>;
  if (signIn?.status === "none") return <>No recorded sign-in</>;
  const time = signIn?.lastSignInAtMillis;
  if (signIn?.status !== "recorded" || !known(time) || time === 0 || (asOf !== undefined && time > asOf)) return <>Unavailable</>;
  const date = new Date(time);
  return Number.isFinite(date.valueOf())
    ? <time dateTime={date.toISOString()}>{timestamp.format(date)}</time>
    : <>Unavailable</>;
}

export function TeamPlayers({ report, headingRef }: { report: LeaderReport; headingRef?: Ref<HTMLHeadingElement> }) {
  if (!report.teamId) return null;
  const team = report.teams.find(item => item.id === report.teamId);
  if (!team) return null;
  const players = report.playerRows?.slice().sort((a, b) => (b.activeMinutes ?? -1) - (a.activeMinutes ?? -1)
    || a.displayName.localeCompare(b.displayName, "en", { sensitivity: "base" }));

  return <section className="leader-panel leader-team-players" aria-labelledby="leader-players-heading">
    <h2 ref={headingRef} id="leader-players-heading" tabIndex={-1}>Team players</h2>
    <p><strong>{team.name}</strong> · {report.totals.roster} rostered {report.totals.roster === 1 ? "player" : "players"}</p>
    {!players ? <p role="status">Player activity is unavailable for this report.</p>
      : !players.length ? <p>No players on this team’s reporting roster.</p> : <>
        <p>Active time and workouts cover the selected period. Profile activity can include a linked guardian’s use.
          Latest account sign-in shows the last recorded login across all dates, in Pacific time.</p>
        <table className="leader-table"><caption className="leader-sr">Player activity for {team.name}</caption>
          <thead><tr><th scope="col">Player</th><th scope="col">Latest account sign-in</th>
            <th scope="col">Active time</th><th scope="col">Workouts</th></tr></thead>
          <tbody>{players.map((row, index) => <tr key={index}>
            <th scope="row">{row.displayName.trim() || "Unnamed player"}</th>
            <td data-label="Latest account sign-in"><AccountSignIn signIn={row.signIn} asOf={report.asOfMillis}/></td>
            <td data-label="Active time"><strong>{known(row.activeMinutes)
              ? row.activeMinutes > 0 && row.activeMinutes < 0.1 ? "<0.1 min" : minutes(row.activeMinutes)
              : "Tracking unavailable"}</strong>
              {row.lastActiveDate && realDay(row.lastActiveDate) && row.lastActiveDate >= report.startDate && row.lastActiveDate <= report.endDate &&
                <small>Last active <time dateTime={row.lastActiveDate}>{formatDay(row.lastActiveDate)}</time></small>}</td>
            <td data-label="Workouts"><strong>{known(row.workoutsCompleted) ? count(row.workoutsCompleted) + " completed" : "Completions unavailable"}</strong>
              <small>{known(row.workoutsStarted) ? count(row.workoutsStarted) + " started" : "Starts unavailable"}</small></td>
          </tr>)}</tbody>
        </table>
      </>}
  </section>;
}

function observedDates({ startDate, endDate }: Dates) {
  return startDate === endDate ? formatDay(startDate) : formatDay(startDate) + " – " + formatDay(endDate);
}

function ObservationPeriods({ label, ranges, first, last }: {
  label: string; ranges?: Dates[]; first?: string | null; last?: string | null;
}) {
  if (ranges && ranges.length > 1) return <details className="leader-observations">
    <summary>{label} · {ranges.length} intervals</summary>
    <ul>{ranges.map((period, index) => <li key={index}>{observedDates(period)}</li>)}</ul>
  </details>;
  if (ranges?.length === 1) return <small>{label} · {observedDates(ranges[0])}</small>;
  return <small>{label}{first && " · first observed " + formatDay(first)}{last && " · last observed " + formatDay(last)}</small>;
}

function TrackingCoverage({ row }: { row: CoachOutreach | CoachTime }) {
  if (row.coverage === "complete") return null;
  return <ObservationPeriods label={row.coverage === "partial" ? "Partial tracking" : "Tracking unavailable"}
    ranges={row.coverageRanges} first={row.coverageStartDate} last={row.coverageEndDate}/>;
}

function measuredCount(value: number | null, coverage: CoachOutreach["coverage"]) {
  if (!known(value) || (coverage !== "complete" && value === 0)) return null;
  return (coverage === "complete" ? "" : "At least ") + number.format(value);
}

type OutreachProps = {
  rows: WeeklyOutreach[]; dates: Dates; unavailable?: boolean;
  history?: (row: WeeklyOutreach) => ReactNode;
};

function OutreachRow({ row, dates, history }: Pick<OutreachProps, "dates" | "history"> & { row: WeeklyOutreach }) {
  const [expanded, setExpanded] = useState(false);
  const historyId = useId();
  const sent = measuredCount(row.sentPlayers, row.coverage), delivered = measuredCount(row.deliveredPlayers, row.coverage);
  const latest = known(row.lastSentAtMs) && row.lastSentAtMs > 0 ? new Date(row.lastSentAtMs) : null;
  const lastDay = latest && Number.isFinite(latest.valueOf()) ? dateInZone(latest, LEADER_TIMEZONE) : "";
  const lastKnown = latest && lastDay && lastDay <= dates.endDate;
  const status = row.coverage === "complete" ? row.weeklyStatus : "unknown";
  const mark = { complete: "✓", partial: "◐", none: "×", empty: "–", unknown: "?" }[status];
  return <>
    <tr>
      <th scope="row">{row.coachName}<small>{row.teamName}</small>
        {history && <button type="button" aria-expanded={expanded} aria-controls={expanded ? historyId : undefined}
          aria-label={(expanded ? "Hide messages" : "View messages") + " for " + row.coachName + " · " + row.teamName}
          onClick={() => setExpanded(!expanded)}>{expanded ? "Hide messages" : "View messages"}</button>}
      </th>
      <td data-label="Roster coverage">
        <strong className="reminder-coverage" data-status={status}><span aria-hidden="true">{mark}</span>
          {status === "empty" ? "No players" : status === "unknown" || sent === null ? "Tracking unavailable"
            : sent + " of " + count(row.rosterPlayers) + " rostered players contacted"}</strong>
        {status === "unknown" && row.sentPlayers && sent !== null
          ? <small>{sent}{known(row.rosterPlayers) ? " of " + count(row.rosterPlayers) : ""} observed in available records</small> : null}
        {delivered !== null ? <small>{delivered} confirmed delivered</small> : row.coverage !== "unavailable" && <small>Delivery confirmation unavailable</small>}
        {row.coverage !== "unavailable" && <TrackingCoverage row={row}/>}
      </td>
      <td data-label="Reminders"><strong>{measuredCount(row.reminderCount, row.coverage) ?? "Unknown"}</strong>
        <small>Texts sent · {measuredCount(row.textsSent, row.coverage) ?? "Unknown"}</small>
        <small>Texts delivered · {measuredCount(row.textsDelivered, row.coverage) ?? "Unknown"}</small>
      </td>
      <td data-label="Contact status">Missing contact · {count(row.missingContactPlayers)}
        <small>Opted out · {count(row.optedOutPlayers)}</small>
        {known(row.eligibilityUnknownPlayers) && row.eligibilityUnknownPlayers > 0 && <small>{count(row.eligibilityUnknownPlayers)} with unknown eligibility</small>}
      </td>
      <td data-label="Last sent (Pacific)">{lastKnown ? <time dateTime={latest.toISOString()}>{timestamp.format(latest)}</time>
        : row.coverage === "complete" ? "No known send" : "Unknown"}
        {lastKnown && lastDay < dates.startDate && <small>Before selected period</small>}
      </td>
    </tr>
    {expanded && history && <tr className="reminder-history"><td colSpan={5} id={historyId}>{history(row)}</td></tr>}
  </>;
}

export function CoachActivity({ rows, dates, unavailable, history }: OutreachProps) {
  if (unavailable) return <p role="status">Coach outreach is unavailable for this selection.</p>;
  if (!rows.length) return <p>No coach assignments reported for this selection.</p>;
  return <>
    <table aria-label="Coach outreach by team" className="reminder-table">
      <thead><tr><th>Coach and team</th><th>Roster coverage</th><th>Reminders</th><th>Contact status</th><th>Last sent (Pacific)</th></tr></thead>
      <tbody>{rows.map(row => <OutreachRow key={row.coachUid + "/" + row.teamId} dates={dates} row={row} history={history}/>)}</tbody>
    </table>
    <details className="reminder-method"><summary>How reminders are counted</summary>
      <p>Each send action counts as one reminder. Texts are counted individually. Each player counts once toward coverage. The roster includes players without a contact and those who opted out.</p>
      <p>Last sent shows when PoseTek started sending a reminder the provider later confirmed was sent. Confirmed delivery is counted separately.</p>
      <ul>{rows.map(row => <li key={row.coachUid + "/" + row.teamId}>{row.coachName} · {row.teamName} · {row.assignmentRanges?.length || row.assignmentStartDate || row.assignmentEndDate
        ? <ObservationPeriods label="Assignment observed" ranges={row.assignmentRanges} first={row.assignmentStartDate} last={row.assignmentEndDate}/>
        : <small>Assignment dates unavailable</small>}</li>)}</ul>
    </details>
  </>;
}

export function CoachRanking({ rows, unavailable }: { rows: CoachTime[]; unavailable?: boolean }) {
  const ranked = rows.filter(row => row.coverage === "complete" && known(row.activeMinutes))
    .sort((a, b) => b.activeMinutes! - a.activeMinutes! || a.coachName.localeCompare(b.coachName));
  const other = rows.filter(row => row.coverage !== "complete" || !known(row.activeMinutes));
  return <section className="leader-panel" aria-labelledby="leader-time-heading">
    <h2 id="leader-time-heading">Coach page time</h2>
    <p>Estimated active minutes on the signed-in coach page. Timing pauses when the page loses focus or after two minutes without activity.</p>
    {!unavailable && ranked.length > 0 && <ol className="leader-ranking" aria-label="Coaches ranked by active time">{ranked.map(row =>
      <li key={row.coachUid}><span>{row.coachName}</span><strong>{minutes(row.activeMinutes)}</strong></li>)}</ol>}
    {!unavailable && other.length > 0 && <ul className="leader-incomplete" aria-label="Coaches without complete time tracking">{other.map(row => <li key={row.coachUid}>
      <strong>{row.coachName}</strong>{row.coverage !== "complete" && known(row.activeMinutes) && row.activeMinutes > 0 && <span>{minutes(row.activeMinutes)} observed</span>}
      {row.coverage === "complete" ? <small>Tracking unavailable</small> : <TrackingCoverage row={row}/>}</li>)}</ul>}
    {unavailable ? <p role="status">Coach time tracking is unavailable for this selection.</p> : !rows.length && <p>No coach time records available for this selection.</p>}
  </section>;
}
