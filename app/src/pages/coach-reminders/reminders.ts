import { useEffect, useRef, useState } from "react";
import { auth } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";
import { disclosureVersion } from "../guardian-sms/workoutSms";

export const vacavilleId = "vacaville-united-soccer-club";
// These clubs can ask the server for access. Only readiness can enable a send.
export const reminderOrganizations: ReadonlyMap<string, { name: string; shortName: string }> = new Map([
  [vacavilleId, { name: "Vacaville United Soccer Club", shortName: "Vacaville" }],
  ["SpFRNYcw6BjuGPDXKeFT", { name: "Fremont Rush", shortName: "Fremont Rush" }],
  ["cfXVQEf8khdMOTCq1jEC", { name: "James Logan High School", shortName: "James Logan" }],
]);

type Route = {
  revision?: string | null;
  playerId?: string;
  canInviteGuardian?: boolean;
  digitalRequired?: boolean;
  enrollmentOnly?: boolean;
  pendingReview?: boolean;
  phoneVerification?: {
    guardianName: string;
    relationship: "parent" | "legalGuardian";
    consentedAt: number;
    disclosureVersion: string;
    evidenceRef: string;
  };
  pendingRequest?: {
    guardianUid: string;
    guardianName: string;
    consentedAt: number;
    disclosureVersion: string;
    evidenceRef: string;
  };
  state: "approved" | "held" | "revoked" | "unreviewed";
  last4?: string;
  guardianLabel?: string;
  linkedGuardianUids?: string[];
  guardianUid?: string;
  consentedAt?: number;
};
// Phone control is evidence for review only. Never treat it as a linked guardian.
export function phoneReview(route: Route) {
  const phone = route.phoneVerification;
  if ((!route.enrollmentOnly && !reviewablePhone(route)) || !route.pendingReview || !phone
    || !phone.guardianName?.trim() || !["parent", "legalGuardian"].includes(phone.relationship)
    || !Number.isSafeInteger(phone.consentedAt) || phone.consentedAt <= 0
    || phone.disclosureVersion !== "guardian-phone-sms-v1" || !/^guardian-phone\/[a-f0-9]{64}$/.test(phone.evidenceRef)) return null;
  return phone;
}

// A server-side revision pins the exact request to the reviewed roster entry.
// Earlier servers expose phone evidence during enrollment without permitting review.
export function reviewablePhone(route: Route) {
  return !route.enrollmentOnly && route.pendingReview === true && route.state === "unreviewed"
    && !!route.last4 && !route.pendingRequest && !route.guardianUid
    && typeof route.revision === "string" && route.phoneVerification?.evidenceRef === "guardian-phone/" + route.revision;
}

export function reviewableRequest(route: Route) {
  const request = route.pendingRequest;
  if (route.enrollmentOnly || route.phoneVerification || route.state !== "unreviewed" || !request || !route.linkedGuardianUids?.includes(request.guardianUid)
    || !request.guardianName?.trim() || !Number.isSafeInteger(request.consentedAt) || request.consentedAt <= 0
    || request.disclosureVersion !== disclosureVersion || !request.evidenceRef?.startsWith("guardian-sms/")) return null;
  return request;
}

// Older servers omit the flag. Only the original Vacaville program accepts paper records.
export function canRecordPaper(route: Route, organizationId: string) {
  return organizationId === vacavilleId && !route.enrollmentOnly && !route.phoneVerification && !route.digitalRequired && !route.pendingRequest;
}

export function permissionChange(route: Route, form: FormData, organizationId: string): Record<string, unknown> | null {
  const choice = form.get("choice");
  const revision = route.revision === undefined ? {} : { expectedRevision: route.revision };
  if (choice === "held" || choice === "revoked") return { state: choice, ...revision };
  const expectedLast4 = form.get("suffix");
  if (typeof expectedLast4 !== "string" || !/^[0-9]{4}$/.test(expectedLast4) || expectedLast4 !== route.last4
    || form.get("guardianVerified") !== "on" || form.get("consentVerified") !== "on" || form.get("holdsReviewed") !== "on") return null;
  const approval = { state: "approved", ...revision, expectedLast4, guardianVerified: true, consentVerified: true, holdsReviewed: true };
  if (choice === "phone") {
    const request = phoneReview(route);
    if (!request || !reviewablePhone(route)) return null;
    return { ...approval, unlinkedGuardian: true, relationship: request.relationship,
      guardianLabel: request.guardianName, consentedAt: request.consentedAt,
      evidenceRef: request.evidenceRef, digitalEvidenceRef: request.evidenceRef };
  }
  if (choice === "digital") {
    const request = reviewableRequest(route);
    if (!request) return null;
    // Preserve the exact recorded instant and identifiers. No date-field round trip.
    return { ...approval, guardianUid: request.guardianUid, guardianLabel: request.guardianName,
      consentedAt: request.consentedAt, evidenceRef: request.evidenceRef, digitalEvidenceRef: request.evidenceRef };
  }
  if (choice !== "approved" || !canRecordPaper(route, organizationId)) return null;
  const guardianUid = form.get("guardianUid");
  const evidenceRef = String(form.get("reference") || "").trim();
  const guardianLabel = String(form.get("guardian") || "").trim();
  const consentedAt = new Date(String(form.get("date") || "")).getTime();
  if (!guardianLabel || !evidenceRef || /^(?:guardian-sms|guardian-phone)\//.test(evidenceRef) || !Number.isFinite(consentedAt)) return null;
  return { ...approval, evidenceRef, guardianLabel, consentedAt,
    ...(guardianUid && guardianUid !== "unlinked" ? { guardianUid } : { unlinkedGuardian: true }) };
}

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
