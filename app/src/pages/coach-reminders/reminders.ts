import { useEffect, useRef, useState } from "react";
import { auth } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";

export const vacavilleId = "vacaville-united-soccer-club";
// These clubs can ask the server for access. Only readiness can enable a send.
export const reminderOrganizations: ReadonlyMap<string, { name: string; shortName: string }> = new Map([
  [vacavilleId, { name: "Vacaville United Soccer Club", shortName: "Vacaville" }],
  ["SpFRNYcw6BjuGPDXKeFT", { name: "Fremont Rush", shortName: "Fremont Rush" }],
  ["cfXVQEf8khdMOTCq1jEC", { name: "James Logan High School", shortName: "James Logan" }],
]);

type Route = {
  state: "approved" | "held" | "revoked" | "unreviewed";
  last4?: string;
  guardianLabel?: string;
  linkedGuardianUids?: string[];
  guardianUid?: string;
  consentedAt?: number;
};
export type PermissionScope = { organizationId: string; teamId: string; playerId: string };

// Keep the reviewed team on both operations so a transfer cannot silently move consent.
export function guardianPermissionRoute({ organizationId, teamId, playerId }: PermissionScope) {
  const scope = { organizationId, teamId, playerId };
  return {
    load: () => clubCall<Route>("getParentReminderRoute", scope),
    save: (change: Record<string, unknown>) => clubCall("setParentReminderRoute", { ...change, ...scope }),
  };
}

export type ReminderAthlete = { id: string; name: string };
export type ReminderPreview = {
  eligibleHouseholds: number;
  households: { playerIds: string[] }[];
  excludedPlayers: number;
  previewToken: string;
  message: string;
};
export type Campaign = {
  id: string;
  body: string;
  status: string;
  createdAt: number;
  counts: Record<string, number>;
};
export type ParentReply = {
  id: string;
  staffTest?: boolean;
  body: string;
  receivedAt: number;
  parentLabel?: string;
  fromLast4?: string;
  command?: "STOP" | "START" | "HELP" | null;
  teamIds?: string[];
  context?: { campaignId: string; teamId: string; teamName: string; body: string; createdAt: number }[];
  forwardedTeamId?: string;
  forwardedCoachUid?: string;
};
export function dateLabel(millis: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(millis),
  );
}

// Private operations should never publish a response into another user's or team's view.
// Mount the owning form with a key that includes its current organization/team.
export function usePrivateAction() {
  const lifetime = useRef(0);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      lifetime.current++;
    },
    [],
  );
  async function run<T>(operation: () => Promise<T>, apply: (result: T) => void) {
    const uid = auth.currentUser?.uid;
    if (!uid || inFlight.current) return;
    const generation = lifetime.current;
    const current = () => lifetime.current === generation && auth.currentUser?.uid === uid;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await operation();
      if (current()) apply(result);
    } catch (cause) {
      if (current())
        setError(cause instanceof Error ? cause.message : "Could not complete this request. Try again.");
    } finally {
      if (current()) {
        inFlight.current = false;
        setBusy(false);
      }
    }
  }
  return { busy, error, run };
}
