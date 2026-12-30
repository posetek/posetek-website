import { auth, cloud } from "../../../lib/firebase";
import { localDayString } from "../../../lib/contracts/planV3";
import { authErrorCode } from "../../landing/account-entry";

export const MAX_SUBSCRIPTION_SELECTION = 20;
export type AccessAction = "grant" | "remove";

// The access service reserves this instant for grants with no end date.
export const NO_END_MILLIS = Date.UTC(2100, 0, 1);
const validGrantEnd = (value: number, now: number) => Number.isSafeInteger(value) && value > now && value < NO_END_MILLIS;

export function grantDateBounds(today = new Date()) {
  const lastDay = new Date(NO_END_MILLIS);
  lastDay.setHours(0, 0, 0, -1);
  return { min: localDayString(today, null), max: localDayString(lastDay, null) };
}

// Parse a calendar date in the admin's time zone. Adding 24 hours to midnight
// can land on a different day when daylight saving time changes.
export function grantExpiryMillis(date: string, now = Date.now()): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const end = new Date(date + "T23:59:59.999");
  return validGrantEnd(end.getTime(), now) && localDayString(end, null) === date ? end.getTime() : null;
}

export type Expiry = { mode: "open" | "dated" | "end"; date: string };

export function expiryValue({ mode, date }: Expiry) {
  if (mode === "end") return 0;
  return mode === "dated" ? grantExpiryMillis(date) : undefined;
}

export function durationLabel(until: number | null | undefined) {
  if (until === 0) return "End now";
  if (until === undefined) return "No expiry";
  return until === null ? "Choose a date" : "Through " + new Date(until).toLocaleDateString("en-US", { dateStyle: "medium" });
}

const descriptions = {
  free: "Free", complimentary: "Complimentary", active: "Paid", trialing: "Trial",
  past_due: "Payment past due", canceling: "Cancellation scheduled", billing: "Managed by Stripe",
  club: "Club plan", group: "Group plan", group_expired: "Group plan ended",
  unlinked: "No player login", unavailable: "Account unavailable",
};

export interface PlayerSubscription {
  playerId: string;
  organizationId?: string | null;
  teamId?: string | null;
  status: keyof typeof descriptions;
  tier: "free" | "trial" | "full" | null;
  planInterval?: "month" | "year" | null;
  untilMillis: number | null;
  revision: string | null;
}

export function subscriptionLabel({ status, tier, planInterval }: PlayerSubscription) {
  const title = tier === "full" ? "Full" : tier === "trial" ? "Trial" : tier === "free" ? "Free" : descriptions[status];
  const detail = tier && descriptions[status] !== title ? descriptions[status] : "";
  const interval = planInterval === "month" ? "Monthly" : planInterval === "year" ? "Annual" : "";
  return { title, detail: [detail, interval].filter(Boolean).join(" · ") };
}

// A recurring billing period end is not an expiry. Missing Stripe dates also
// must not look like the indefinite grants represented by a null end date.
export function subscriptionDate({ status, untilMillis }: PlayerSubscription) {
  if (status === "unlinked" || status === "unavailable") return "—";
  if (untilMillis === null) {
    if (status === "free" || status === "complimentary" || status === "group" || status === "club") return "No expiry";
    return "Date unavailable";
  }
  const date = new Date(untilMillis).toLocaleDateString("en-US", { dateStyle: "medium" });
  switch (status) {
    case "active": return "Renews " + date;
    case "trialing": return "Trial ends " + date;
    case "past_due": return "Period end " + date;
    case "club": return "Paid through " + date;
    case "group_expired": return untilMillis === 0 ? "Ended" : "Expired " + date;
    default: return "Expires " + date;
  }
}

export function eligibleFor(action: AccessAction, row: PlayerSubscription) {
  return row.status === (action === "grant" ? "free" : "complimentary") && row.revision !== null;
}

export function canChangeAccess(row: PlayerSubscription) {
  return eligibleFor("grant", row) || eligibleFor("remove", row);
}

// A directory roster can be older than the subscription read. A player who
// moved between the two reads must not be selectable under their previous team.
export function inCurrentRoster(row: PlayerSubscription, player: { organizationId: string | null; teamId: string | null }) {
  return row.revision === null || (row.organizationId === player.organizationId && row.teamId === player.teamId);
}

function validRow(value: unknown): value is PlayerSubscription {
  if (!value || typeof value !== "object") return false;
  const { playerId, status, tier, planInterval, untilMillis, revision, organizationId, teamId } = value as Partial<PlayerSubscription>;
  if (typeof playerId !== "string" || typeof status !== "string" || !Object.hasOwn(descriptions, status)
    || (planInterval != null && (!["month", "year"].includes(planInterval) || !["active", "trialing", "past_due", "canceling"].includes(status)))
    || (untilMillis !== null && (typeof untilMillis !== "number" || !Number.isSafeInteger(untilMillis)
      || untilMillis < 0 || !Number.isFinite(new Date(untilMillis).valueOf())))) return false;
  if (status === "free" || status === "complimentary") {
    return [organizationId, teamId].every(id => id === null || (typeof id === "string" && id.length > 0))
      && typeof revision === "string" && /^[a-f0-9]{64}$/.test(revision)
      && (status === "free" ? tier === "free" && untilMillis === null : tier === "full");
  }
  return revision === null && (status === "unlinked" || status === "unavailable"
    ? tier === null : tier === "full" || tier === "free" || tier === "trial");
}

// Align by player ID, never by response position. A partial, duplicate or
// unexpected result cannot confirm a write or offer a player for selection.
export function readSubscriptions(data: unknown, ids: string[], action?: AccessAction) {
  const rows = (data as { players?: unknown } | null)?.players;
  const byId = new Map<string, PlayerSubscription>();
  if (!Array.isArray(rows) || rows.length !== ids.length) throw new Error("Incomplete subscription response.");
  for (const row of rows) {
    if (!validRow(row) || !ids.includes(row.playerId) || byId.has(row.playerId)
      || (action && row.status !== (action === "grant" ? "complimentary" : "free"))) {
      throw new Error("Unexpected subscription response.");
    }
    byId.set(row.playerId, row);
  }
  return byId;
}

export function subscriptionError(cause: unknown, selected?: { name: string; access: PlayerSubscription }[]) {
  const details = (cause as { details?: { reason?: unknown; playerId?: unknown } } | null)?.details;
  if (details?.reason === "invalid-expiry") return "Choose a valid expiry date or No expiry. No changes were made.";
  if (details?.reason === "stripe-billing") {
    const player = selected?.find(row => row.access.playerId === details.playerId);
    return "Stripe found a subscription or open checkout for " + (player?.name || "a selected player") + ". No changes were made.";
  }
  if (details?.reason === "stripe-customer-missing") {
    const player = selected?.find(row => row.access.playerId === details.playerId);
    return "The saved Stripe customer for " + (player?.name || "a selected player") + " no longer exists in Stripe. No changes were made. Correct that account’s billing link, then review again.";
  }
  if (details?.reason === "stripe-unavailable") return "Couldn’t verify billing with Stripe. No changes were made. Try again later.";
  switch (authErrorCode(cause)) {
    case "unauthenticated": case "permission-denied": return "Sign in to PoseTek Admin again to manage subscriptions.";
    case "aborted": case "failed-precondition":
      return "A selected account changed. Check the latest statuses and select the players again.";
    default: return selected ? "Couldn’t confirm the change. Check the latest statuses before trying again."
      : "Couldn’t load subscription statuses. Please try again.";
  }
}

export async function loadSubscriptions(playerIds: string[]) {
  const uid = auth.currentUser?.uid;
  if (!uid || playerIds.length > MAX_SUBSCRIPTION_SELECTION || new Set(playerIds).size !== playerIds.length) throw new Error("Invalid selection.");
  if (!playerIds.length) return new Map<string, PlayerSubscription>();
  try {
    const { data } = await cloud.httpsCallable("getAdminPlayerSubscriptions")({ playerIds });
    if (uid !== auth.currentUser?.uid) throw new Error("Account changed.");
    return readSubscriptions(data, playerIds);
  } catch (cause) {
    throw new Error(subscriptionError(cause));
  }
}

export async function updateSubscriptions(action: AccessAction, rows: PlayerSubscription[], adminUid: string, untilMillis?: number) {
  const ids = rows.map(row => row.playerId);
  if (!adminUid || adminUid !== auth.currentUser?.uid || !rows.length || rows.length > MAX_SUBSCRIPTION_SELECTION
    || new Set(ids).size !== ids.length || !rows.every(row => eligibleFor(action, row))) throw new Error("Invalid selection.");
  if (untilMillis !== undefined && (action !== "grant" || !validGrantEnd(untilMillis, Date.now()))) {
    throw Object.assign(new Error("Invalid expiry."), { details: { reason: "invalid-expiry" } });
  }
  const players = rows.map(({ playerId, revision }) => ({ playerId, revision }));
  const request = untilMillis === undefined ? { action, players } : { action, players, untilMillis };
  const { data } = await cloud.httpsCallable("updateAdminPlayerSubscriptions")(request);
  if (adminUid !== auth.currentUser?.uid) throw new Error("Account changed.");
  const updated = readSubscriptions(data, ids, action);
  for (const row of updated.values()) {
    if (row.untilMillis !== (untilMillis ?? null)) throw new Error("Unexpected subscription expiry.");
  }
  return updated;
}
