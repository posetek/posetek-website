import { useCallback } from "react";
import { clubCall } from "../../lib/organization-data";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { vacavilleId } from "../coach-reminders/reminders";
import type { MessageRestriction } from "./reminderChecks";

type Readiness = { sendingEnabled: boolean; coachFirstName?: string; pilotPlayerId?: string };
export type ReminderAccess = ReturnType<typeof useReminderAccess>;

// Read once per signed-in team, so both roster paths and the open draft use the same scope.
export function useReminderAccess(organizationId: string, teamId: string, enabled: boolean) {
  const load = useCallback(() => enabled && organizationId === vacavilleId
    ? clubCall<Readiness>("getCoachReminderReadiness", { organizationId, teamId })
    : Promise.resolve<Readiness>({ sendingEnabled: false }), [enabled, organizationId, teamId]);
  const { state, refresh } = useAccountLoad(load);
  const data = state.kind === "ready" ? state.data : null;
  const sendingEnabled = data?.sendingEnabled === true;
  let restriction: MessageRestriction | undefined;
  if (state.kind === "loading") {
    restriction = { notice: "Checking family text availability…" };
  } else if (sendingEnabled && data && "pilotPlayerId" in data) {
    const id = data.pilotPlayerId;
    restriction = typeof id === "string" && id.trim() && id === id.trim()
      ? { playerId: id, notice: "One reminder is available for the selected household only." }
      : { notice: "The approved household could not be verified." };
  }
  return { state, refresh, restriction, sendingEnabled };
}
