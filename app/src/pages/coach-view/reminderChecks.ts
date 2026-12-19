import type { ReminderPreview } from "../coach-reminders/reminders";

export type MessageRestriction = { playerId?: string; notice: string };

export function allowsMessage(restriction?: MessageRestriction, playerId?: string) {
  return !restriction || (!!playerId && restriction.playerId === playerId);
}

export function reviewedRecipients(data: ReminderPreview, playerIds: string[], draft: string) {
  if (!data || typeof data.previewToken !== "string" || !/^[a-f0-9]{48}$/.test(data.previewToken)
    || typeof data.message !== "string" || !data.message.includes(draft)
    || !Array.isArray(data.households) || data.households.length !== data.eligibleHouseholds
    || !Number.isSafeInteger(data.excludedPlayers) || data.excludedPlayers < 0
    || data.households.some(h => !Array.isArray(h?.playerIds) || !h.playerIds.length)) return false;
  const covered = data.households.flatMap(h => h.playerIds);
  return new Set(covered).size === covered.length && covered.every(id => playerIds.includes(id))
    && covered.length + data.excludedPlayers === playerIds.length;
}

export function queuedReminder(response: unknown) {
  if (!response || typeof response !== "object") return false;
  const { campaignId, status } = response as Record<string, unknown>;
  return status === "queued" && typeof campaignId === "string" && /^[a-f0-9]{64}$/.test(campaignId);
}

// Start the clock when requesting the preview, before server issuance.
export const PREVIEW_WINDOW = 10 * 60_000;

export function currentReminderPreview(requestedAt: number, now = Date.now()) {
  return now >= requestedAt && now - requestedAt < PREVIEW_WINDOW;
}
