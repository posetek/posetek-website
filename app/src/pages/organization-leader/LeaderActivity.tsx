import type { Ref } from "react";
import { dateInZone } from "../insights/lib/expandedQuery";
import { availableMetrics, formatDay, LEADER_TIMEZONE } from "./leaderReport";
import type { CoachOutreach, CoachTime, Dates, Metrics, TeamMetrics } from "./leaderReport";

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

export function TeamActivity({ rows, clubTotals, onTeam }: { rows: TeamMetrics[]; clubTotals?: Metrics; onTeam(teamId: string): void }) {
  return <section className="leader-panel" aria-labelledby="leader-team-heading">
    <h2 id="leader-team-heading">Team participation</h2>
    <p>Usage and workout totals use current rosters. Returning players were active on at least two days in the period.</p>
    {!rows.length && <p>No teams in this reporting scope.</p>}
    {(rows.length > 0 || clubTotals) && <table className="leader-table">
      <caption className="leader-sr">Participation, tracking coverage and workouts by team</caption>
      <thead><tr><th>Team</th><th>Player activity</th><th>Usage tracking</th><th>Workouts</th><th>Training time</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.teamId ?? "__unassigned"}>
        <th scope="row">{row.teamId ? <button type="button" className="leader-team-link" onClick={() => onTeam(row.teamId!)}>{row.teamName}</button> : "Unassigned players"}</th>
        <MetricCells row={row}/>
      </tr>)}</tbody>
      {clubTotals && <tfoot><tr><th scope="row">Organization total</th><MetricCells row={clubTotals}/></tr></tfoot>}
    </table>}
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

export function CoachActivity({ rows, dates, unavailable }: { rows: CoachOutreach[]; dates: Dates; unavailable?: boolean }) {
  return <section className="leader-panel" aria-labelledby="leader-outreach-heading">
    <h2 id="leader-outreach-heading">Coach outreach</h2>
    <p>Each player counts once per coach and team. Last sent shows when PoseTek started sending a reminder the provider later confirmed was sent.</p>
    {unavailable ? <p role="status">Coach outreach is unavailable for this selection.</p> : !rows.length ? <p>No coach assignments reported for this selection.</p> : <table className="leader-table">
      <caption className="leader-sr">Coach outreach by team</caption>
      <thead><tr><th>Coach and team</th><th>Players sent a reminder</th><th>Unavailable for messaging</th><th>Last sent (Pacific)</th></tr></thead>
      <tbody>{rows.map(row => {
        const sent = measuredCount(row.sentPlayers, row.coverage), delivered = measuredCount(row.deliveredPlayers, row.coverage);
        const latest = known(row.lastSentAtMs) && row.lastSentAtMs > 0 ? new Date(row.lastSentAtMs) : null;
        const lastDay = latest && Number.isFinite(latest.valueOf()) ? dateInZone(latest, LEADER_TIMEZONE) : "";
        const lastKnown = latest && lastDay && lastDay <= dates.endDate;
        return <tr key={row.coachUid + "/" + row.teamId}>
          <th scope="row">{row.coachName}<small>{row.teamName}</small>{row.assignmentRanges?.length || row.assignmentStartDate || row.assignmentEndDate
            ? <ObservationPeriods label="Assignment observed" ranges={row.assignmentRanges} first={row.assignmentStartDate} last={row.assignmentEndDate}/>
            : <small>Assignment dates unavailable</small>}</th>
          <td data-label="Players sent a reminder"><strong>{sent === null ? "Unavailable" : sent + (known(row.rosterPlayers) ? " of " + number.format(row.rosterPlayers) : " · roster unknown")}</strong>
            {delivered !== null ? <small>{delivered} confirmed delivered</small> : row.coverage !== "unavailable" && <small>Delivery confirmation unavailable</small>}
            <TrackingCoverage row={row}/></td>
          <td data-label="Unavailable for messaging">{known(row.unavailablePlayers) ? count(row.unavailablePlayers) : "Eligibility unknown"}
            {known(row.eligibilityUnknownPlayers) && row.eligibilityUnknownPlayers > 0 && <small>{count(row.eligibilityUnknownPlayers)} with unknown eligibility</small>}</td>
          <td data-label="Last sent (Pacific)">{lastKnown ? <time dateTime={latest.toISOString()}>{timestamp.format(latest)}</time>
            : row.coverage === "complete" ? "No known send" : "Unknown"}
            {lastKnown && lastDay < dates.startDate && <small>Before selected period</small>}</td>
        </tr>;
      })}</tbody>
    </table>}
  </section>;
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
