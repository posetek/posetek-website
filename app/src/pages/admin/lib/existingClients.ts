import { auth, cloud } from "../../../lib/firebase";
import { authErrorCode } from "../../landing/account-entry";
import { NO_END_MILLIS } from "./playerSubscriptions";

export interface GroupPlan {
  groupId: string;
  label: string;
  count: number;
  untilMillis: number | null;
  revision: string;
}

export const groupLabels = {
  club: "Club members", coach: "Independent coaches and players", "legacy-premium": "Legacy premium", existing: "Other existing clients",
};
export const groupKinds = Object.keys(groupLabels) as (keyof typeof groupLabels)[];

interface LaunchSummary {
  accounts: number;
  byKind: Record<keyof typeof groupLabels, number>;
  clubsToMarkPaid: number;
  alreadyPlanned: number;
  liveSubscriptions: number;
  accountsUnknownCreation: number;
  clubsUnknownCreation: number;
  completedApply: boolean;
  planHash: string;
}

const validCount = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validToken = (value: string) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

async function request(adminUid: string, name: string, payload: object) {
  const assertAdmin = () => {
    if (!adminUid || auth.currentUser?.uid !== adminUid) throw new Error("Admin session changed.");
  };
  assertAdmin();
  const { data } = await cloud.httpsCallable(name, { timeout: 300000 })(payload);
  assertAdmin();
  return data;
}

function validGroup(row: GroupPlan) {
  return row && typeof row.groupId === "string" && /^(?:(?:club|coach):[A-Za-z0-9_-]{1,128}|legacy-premium|existing)$/.test(row.groupId)
    && typeof row.label === "string" && row.label.trim() && validCount(row.count) && row.count > 0
    && (row.untilMillis === null || (validCount(row.untilMillis) && Number.isFinite(new Date(row.untilMillis).getTime())))
    && validToken(row.revision);
}

export async function loadGroupPlans(adminUid: string): Promise<GroupPlan[]> {
  const { groups } = await request(adminUid, "listGroupPlans", {});
  if (!Array.isArray(groups) || !groups.every(validGroup) || new Set(groups.map(row => row.groupId)).size !== groups.length) {
    throw new Error("Invalid group list.");
  }
  return groups;
}

export async function saveGroupPlan(adminUid: string, group: GroupPlan, untilMillis = NO_END_MILLIS) {
  if (!validGroup(group) || !validCount(untilMillis) || untilMillis > NO_END_MILLIS || (untilMillis !== 0 && untilMillis <= Date.now())) {
    throw new Error("Invalid group change.");
  }
  const result = await request(adminUid, "setGroupPlan", {
    groupId: group.groupId, expectedCount: group.count, revision: group.revision, untilMillis,
  });
  // A group can outlive its club, so a club group may save with no club to update.
  if (result?.updated !== group.count || typeof result.clubUpdated !== "boolean"
    || (result.clubUpdated && !group.groupId.startsWith("club:"))) {
    throw new Error("Incomplete group update.");
  }
}

// Only retain the four aggregate counts and the metadata needed to review the run.
// Older servers lack the Stripe preflight and must never enable Apply.
export async function launchPlan(adminUid: string, reviewed?: LaunchSummary): Promise<LaunchSummary> {
  if (reviewed && (!validToken(reviewed.planHash) || reviewed.accountsUnknownCreation || reviewed.clubsUnknownCreation
    || !(reviewed.accounts + reviewed.clubsToMarkPaid))) throw new Error("Invalid review.");
  const data = await request(adminUid, "planExistingClients", reviewed ? { apply: true, planHash: reviewed.planHash } : {});
  const { mode, checksLinkedStripe, accounts, byKind, clubsToMarkPaid, alreadyPlanned, liveSubscriptions, completedApply, planHash } = data;
  const { accountsUnknownCreation, clubsUnknownCreation } = data;
  if (mode !== (reviewed ? "apply" : "dry-run") || !validToken(planHash) || checksLinkedStripe !== true
    || ![accounts, clubsToMarkPaid, alreadyPlanned, liveSubscriptions, accountsUnknownCreation, clubsUnknownCreation].every(validCount)
    || typeof completedApply !== "boolean"
    || !groupKinds.every(kind => validCount(byKind?.[kind])) || groupKinds.reduce((sum, kind) => sum + byKind[kind], 0) !== accounts
    || (reviewed && (reviewed.planHash !== planHash || data.written !== accounts + clubsToMarkPaid
      || reviewed.clubsToMarkPaid !== clubsToMarkPaid || groupKinds.some(kind => reviewed.byKind[kind] !== byKind[kind])))) {
    throw new Error("Unconfirmed launch plan.");
  }
  return { accounts, byKind, clubsToMarkPaid, alreadyPlanned, liveSubscriptions, completedApply, planHash,
    accountsUnknownCreation, clubsUnknownCreation };
}

export function existingClientError(cause: unknown, saving: boolean) {
  const code = authErrorCode(cause);
  if (code === "unauthenticated" || code === "permission-denied") return "Sign in to PoseTek Admin again.";
  const reason = (cause as { details?: { reason?: string } } | null)?.details?.reason;
  if (reason === "invalid-expiry") return "The expiry date has passed. Select a new date and review again.";
  if (reason === "stripe-billing") return "Check subscriptions and open checkouts in Stripe, then review again.";
  if (reason === "stripe-customer-missing") return "An account’s saved Stripe customer no longer exists in Stripe. Correct that account’s billing link, then review again.";
  if (reason === "stripe-unavailable") return "Stripe couldn’t verify linked accounts. Review again later.";
  if (!saving) return "Couldn’t load the plan. Try again.";
  if (code === "aborted" || code === "failed-precondition") return "The plan changed. Review the latest counts before trying again.";
  return "Couldn’t confirm the update. Review the latest counts before trying again.";
}
