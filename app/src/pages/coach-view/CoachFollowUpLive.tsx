import { useCallback, useState } from "react";
import { auth } from "../../lib/firebase";
import { useForegroundReport } from "../../lib/foreground-report";
import { clubCall } from "../../lib/organization-data";
import { useReadOnlyReport } from "../../lib/useReadOnlyReport";
import { CoachParentReminders } from "./CoachParentReminders";
import { type ReminderAccess } from "./useReminderAccess";
import { CompactFollowUp } from "./share/CompactFollowUp";
import { activityTeam, type AccountTeam, type TeamScope, type ActivityResponse } from "./coachFollowUpData";

export function CoachFollowUpLive({ uid, organizationId, teamId, team, onDenied, reminderAccess }: TeamScope & {
  uid: string; team: AccountTeam; reminderAccess?: ReminderAccess; onDenied: () => void;
}) {
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  const read = useCallback(async (current: () => boolean) => {
    const active = () => current() && auth.currentUser?.uid === uid;
    if (!active()) return null;
    try {
      const scope = { organizationId, teamId };
      const response = await clubCall<ActivityResponse>("getCoachTeamFollowUp", scope);
      return active() ? activityTeam(team, scope, response) : null;
    } catch (error) {
      const code = (error as { code?: string })?.code?.split("/").pop();
      if (active() && (code === "permission-denied" || code === "unauthenticated")) onDenied();
      throw error;
    }
  }, [uid, organizationId, teamId, team, onDenied]);
  const key = JSON.stringify([organizationId, teamId, team.athletes.map(player => player.id)]);
  const state = useReadOnlyReport({ key, read, revision });
  useForegroundReport({ key, refresh, busy: state.refreshing, interval: true });

  if (!state.data) return <p role="status">{state.kind === "loading" ? "Checking player activity…" :
    <>Player activity is unavailable. <button className="cr-schedule-refresh" type="button" onClick={refresh}>Try again</button></>}</p>;
  const { athletes } = state.data;
  return <>
    <p className="cr-asof" role="status">{state.stale
      ? "Couldn’t update activity. Showing the last successful check."
      : "Activity updates every minute while this tab is open."}</p>
    <CompactFollowUp team={state.data} showCompletions messagingEnabled={!!reminderAccess} messageRestriction={reminderAccess?.restriction}
      playerIds={athletes.map(player => player.id)}
      renderComposer={reminderAccess ? audience => (
        <CoachParentReminders organizationId={organizationId} teamId={teamId} athletes={athletes} audience={audience} access={reminderAccess}/>
      ) : undefined}/>
  </>;
}
