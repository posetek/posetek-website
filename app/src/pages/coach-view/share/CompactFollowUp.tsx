import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { FollowUpComposer, followUpMembers, type FollowUpAudience } from "./FollowUpComposer";
import { allowsMessage, type MessageRestriction } from "../reminderChecks";
import { workoutMinutes } from "../../../lib/workout-duration";
import { ReportChevron } from "./ReportChevron";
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

type Target = FollowUpAudience | "demo";
export type FollowUpSelection = { audience: Target; recipients: string; conversation: boolean };

export function followUpSelection(keys: readonly string[], audience: Target, conversation = false): FollowUpSelection {
  return { audience, recipients: audience === "demo" ? "" : JSON.stringify(followUpMembers(keys, audience)), conversation };
}

function DemoReminder({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="cr-follow-compose" aria-labelledby="cr-demo-heading">
    <button type="button" className="cr-compose-back" onClick={onBack}><ReportChevron direction="back"/> Back to roster</button>
    <h3 tabIndex={-1} id="cr-demo-heading" ref={heading}>Demo Player</h3>
    {children}
  </section>;
}

export function CompactFollowUp({ team, showCompletions = Boolean(team.assessments), staffPilot, coachFirstName, renderComposer, playerIds,
  initialSelection, renderConversation, demoPreview, onMessageOpen, messagingEnabled = true, messageRestriction }: {
  team: SharedTeam; showCompletions?: boolean; staffPilot?: boolean; coachFirstName?: string; initialSelection?: FollowUpSelection;
  renderComposer?: (audience: FollowUpAudience) => ReactNode;
  playerIds?: readonly string[]; renderConversation?: (player: number | null) => ReactNode;
  messagingEnabled?: boolean; messageRestriction?: MessageRestriction; onMessageOpen?: () => void; demoPreview?: string;
}) {
  const name = rosterName(team);
  const [draft, setDraft] = useState(initialSelection);
  const demo = Boolean(messagingEnabled && staffPilot && renderConversation);
  const audience = !messagingEnabled || (draft?.audience === "demo" && !demo) ? undefined : draft?.audience;
  const keys = playerIds ?? team.athletes.map(athlete => athlete.name);
  const canCompose = (i: FollowUpAudience) => messagingEnabled && allowsMessage(messageRestriction, i === "all" ? undefined : playerIds?.[i]);
  const rosterChanged = draft && audience !== undefined && audience !== "demo" &&
    (!keys.length || keys.length !== team.athletes.length || (audience !== "all" && !keys[audience]) ||
      draft.recipients !== followUpSelection(keys, audience).recipients);
  const changedBack = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (rosterChanged) changedBack.current?.focus(); }, [rosterChanged]);
  const roster = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const restore = useRef(false);
  useLayoutEffect(() => {
    if (!draft && restore.current) {
      restore.current = false;
      (trigger.current ?? roster.current)?.focus({ preventScroll: true });
    }
  }, [draft]);
  function compose(event: MouseEvent<HTMLButtonElement>, selection: Target, conversation = false) {
    if (selection !== "demo" && !canCompose(selection)) return;
    trigger.current = event.currentTarget;
    onMessageOpen?.();
    setDraft(followUpSelection(keys, selection, conversation));
  }
  function back() {
    if (rosterChanged || trigger.current?.matches(":disabled")) trigger.current = roster.current;
    else if (!trigger.current && draft) {
      trigger.current = roster.current?.querySelector<HTMLElement>(`[data-follow-up="${draft.audience}"]`) ?? null;
    }
    restore.current = true;
    setDraft(undefined);
  }
  return <section className="cr-team-activity" aria-label={`${name} activity`}>
    <div hidden={audience !== undefined}>
      <div className="cr-activity-heading">
        {!messagingEnabled && <strong id="cr-texting-status">Team texting is coming soon.</strong>}
        {messagingEnabled && messageRestriction && <strong id="cr-texting-status">{messageRestriction.notice}</strong>}
        <span>{team.asOf ? `All time · As of ${team.asOf}` : "Activity history unavailable"}</span>
      </div>
      {team.athletes.length || demo ? <>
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
              {demo && <tr className="cr-activity-demo-row">
                <th scope="row" colSpan={showCompletions ? 4 : 3}>
                  <strong>Demo Player</strong>
                  {demoPreview ? <small id="cr-demo-latest" className="cr-demo-latest" title={demoPreview}>{demoPreview}</small> : <small>Staff handset test</small>}
                </th>
                <td className="cr-activity-action"><button type="button" data-follow-up="demo" aria-describedby={demoPreview ? "cr-demo-latest" : undefined} aria-label="Send text to Demo Player" onClick={event => compose(event, "demo")}>Send text</button></td>
              </tr>}
              {team.athletes.map((athlete, i) =>
              <tr className="cr-activity-row" key={i}>
                <th scope="row">{canCompose(i) && renderConversation ? <button type="button" className="cr-activity-name" data-follow-up={i}
                  aria-label={`Open conversation with ${athlete.name}`} onClick={e => compose(e, i, true)}>{athlete.name}</button> : athlete.name}</th>
                <td data-label="Signed in"><Milestone value={athlete.activity?.signedIn}/></td>
                {showCompletions && <td data-label="Workouts done">{athlete.activity?.firstWorkoutCompleted == null ? "Unconfirmed" : athlete.workouts}</td>}
                <td data-label="Timer">{timerText(athlete.activity)}</td>
                <td className="cr-activity-action">
                  <button type="button" disabled={!canCompose(i)} aria-describedby={canCompose(i) ? undefined : "cr-texting-status"} aria-label={`Send Message to ${athlete.name}`} onClick={e => compose(e, i)}>Send Message</button>
                </td>
              </tr>
            )}</tbody>
          </table>
        </div>
        {team.athletes.length === 0 && <p className="cr-no-results">No team players are on this roster.</p>}
        {team.athletes.length > 0 && <div className="cr-follow-bulk"><button type="button" disabled={!canCompose("all")} aria-describedby={canCompose("all") ? undefined : "cr-texting-status"} onClick={e => compose(e, "all")}>Send to All</button></div>}
      </> : <p className="cr-no-results">No players on this roster.</p>}
    </div>
    {rosterChanged ? <div className="cr-follow-compose">
      <p role="status">The roster changed. Choose the recipients again.</p>
      <button type="button" ref={changedBack} className="cr-compose-back" onClick={back}><ReportChevron direction="back"/> Back to roster</button>
    </div> : audience === "demo" ? <DemoReminder onBack={back}>{renderConversation?.(null)}</DemoReminder>
      : audience !== undefined && <FollowUpComposer key={audience} team={team} audience={audience} onBack={back} staffPilot={staffPilot} coachFirstName={coachFirstName}
          conversation={audience === "all" ? undefined : renderConversation?.(audience)} showConversation={draft?.conversation}>
      {renderComposer?.(audience)}
    </FollowUpComposer>}
  </section>;
}
