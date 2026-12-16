import { useCallback } from "react";
import { clubCall } from "../../lib/organization-data";
import { useAccountLoad } from "../admin/lib/useAccountLoad";
import { reminderOrganizations } from "../coach-reminders/reminders";
import type { MessageRestriction } from "./reminderChecks";

type Readiness = { sendingEnabled: boolean; coachFirstName?: string; pilotPlayerId?: string };
export type ReminderAccess = ReturnType<typeof useReminderAccess>;

// Read once per signed-in team, so both roster paths and the open draft use the same scope.
export function useReminderAccess(organizationId: string, teamId: string, enabled: boolean) {
  const supported = enabled && reminderOrganizations.has(organizationId);
  const load = useCallback(() => supported
    ? clubCall<Readiness>("getCoachReminderReadiness", { organizationId, teamId })
    : Promise.resolve<Readiness>({ sendingEnabled: false }), [supported, organizationId, teamId]);
  const { state, refresh } = useAccountLoad(load);
  const data = state.kind === "ready" ? state.data : null;
  const sendingEnabled = supported && data?.sendingEnabled === true;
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
