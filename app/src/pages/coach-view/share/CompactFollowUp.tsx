import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { FollowUpComposer, followUpMembers, type FollowUpAudience } from "./FollowUpComposer";
import { workoutMinutes } from "../../../lib/workout-duration";
import { rosterName, type SharedTeam } from "./reportData";
import "./compact-follow-up.css";

export function Milestone({ value }: { value?: boolean | null }) {
  if (value == null) return <span className="cr-status">Unconfirmed</span>;
  return <span className={value ? "cr-status is-done" : "cr-status"}>{value ? "Yes" : "Not yet"}</span>;
}

function timerText(activity: SharedTeam["athletes"][number]["activity"]) {
  const { timerRecords, timerMinutes } = activity ?? {};
  if (timerRecords == null) return "Unconfirmed";
  if (timerRecords === 0) return "No timer recorded";
  if (timerMinutes == null) return "Unconfirmed";
  if (timerMinutes > 0 && timerMinutes < 0.1) return "<0.1 min";
  return workoutMinutes(timerMinutes);
}

export function CompactFollowUp({ team, showCompletions = Boolean(team.assessments), staffPilot, renderComposer, playerIds, onDemoReminder }: {
  team: SharedTeam; showCompletions?: boolean; staffPilot?: boolean;
  renderComposer?: (audience: FollowUpAudience) => ReactNode;
  playerIds?: readonly string[]; onDemoReminder?: () => void;
}) {
  const name = rosterName(team);
  const [draft, setDraft] = useState<{ audience: FollowUpAudience; recipients: string }>();
  const audience = draft?.audience;
  function recipients(selection: FollowUpAudience) {
    const keys = playerIds ?? team.athletes.map(athlete => athlete.name);
    return JSON.stringify(followUpMembers(keys, selection));
  }
  const rosterChanged = draft && draft.recipients !== recipients(draft.audience);
  const changedBack = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (rosterChanged) changedBack.current?.focus(); }, [rosterChanged]);
  const roster = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  function compose(event: MouseEvent<HTMLButtonElement>, selection: FollowUpAudience) {
    trigger.current = event.currentTarget;
    setDraft({ audience: selection, recipients: recipients(selection) });
  }
  function back() {
    setDraft(undefined);
    requestAnimationFrame(() => (rosterChanged ? roster.current : trigger.current)?.focus({ preventScroll: true }));
  }
  return <section className="cr-team-activity" aria-label={`${name} activity`}>
    <div hidden={audience !== undefined}>
      <div className="cr-activity-heading">
        <h3>{name}</h3>
        <span>{team.asOf ? `All time · As of ${team.asOf}` : "Activity history unavailable"}</span>
      </div>
      {team.athletes.length || (staffPilot && onDemoReminder) ? <>
        <div ref={roster} className="cr-activity-scroll" role="region" aria-label={`${name} follow-up roster`} tabIndex={0}>
          <table className={showCompletions ? "cr-activity-table cr-activity-with-workouts" : "cr-activity-table"} aria-label={`${name} athlete activity`}>
            <thead><tr>
              <th scope="col">Player</th>
              <th scope="col">Signed in</th>
              {showCompletions && <th scope="col">Workouts completed</th>}
              <th scope="col">Workout timer</th>
              <th scope="col" className="cr-activity-action">Message</th>
            </tr></thead>
            <tbody>
              {staffPilot && onDemoReminder && <tr className="cr-activity-demo-row">
                <th scope="row" colSpan={showCompletions ? 4 : 3}>
                  <strong>Demo Player</strong><small>Staff handset test</small>
                </th>
                <td className="cr-activity-action"><button type="button" aria-label="Send text to Demo Player" onClick={onDemoReminder}>Send text</button></td>
              </tr>}
              {team.athletes.map((athlete, i) =>
              <tr className="cr-activity-row" key={i}>
                <th scope="row">{athlete.name}</th>
                <td data-label="Signed in"><Milestone value={athlete.activity?.signedIn}/></td>
                {showCompletions && <td data-label="Workouts completed">{athlete.activity?.firstWorkoutCompleted == null ? "Unconfirmed" : athlete.workouts}</td>}
                <td data-label="Workout timer">{timerText(athlete.activity)}</td>
                <td className="cr-activity-action">
                  <button type="button" aria-label={`Send Message to ${athlete.name}`} onClick={e => compose(e, i)}>Send Message</button>
                </td>
              </tr>
            )}</tbody>
          </table>
        </div>
        {team.athletes.length === 0 && <p className="cr-no-results">No team players are on this roster.</p>}
        {team.athletes.length > 0 && <div className="cr-follow-bulk"><button type="button" onClick={e => compose(e, "all")}>Send to All</button></div>}
      </> : <p className="cr-no-results">No players on this roster.</p>}
    </div>
    {rosterChanged ? <div className="cr-follow-compose">
      <p role="status">The roster changed. Choose the recipients again.</p>
      <button type="button" ref={changedBack} className="cr-compose-back" onClick={back}>‹ Back to roster</button>
    </div> : audience !== undefined && <FollowUpComposer key={audience} team={team} audience={audience} onBack={back} staffPilot={staffPilot}>
      {renderComposer?.(audience)}
    </FollowUpComposer>}
  </section>;
}
