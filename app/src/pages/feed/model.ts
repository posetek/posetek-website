import type { ModerationAction, SocialReport } from "./contracts";

/** Pure presentation helpers recovered from the live feed. */
export function formatMeasurement(value: number, unit: string): string {
  return `${Number.isInteger(value) ? value : value.toFixed(unit === "s" ? 2 : 1)}${unit ? ` ${unit}` : ""}`;
}

export function commentCountText(count: number, capped?: boolean): string {
  if (!capped) return String(count);
  return count > 0 ? `${count}+` : "";
}

/** Newer page data replaces an existing card while keeping its original position. */
export function mergeActivities<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  return [...new Map([...existing, ...incoming].map(activity => [activity.id, activity])).values()];
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("");
}

export function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(timestamp);
}

export function openReportAge(createdAt: number, now = Date.now()): string {
  if (!Number.isFinite(createdAt) || createdAt <= 0) return "Receipt time unavailable";
  const hours = Math.floor(Math.max(0, now - createdAt) / 3_600_000);
  if (hours === 0) return "Received less than an hour ago";
  if (hours < 24) return `Open for ${hours} ${hours === 1 ? "hour" : "hours"}`;
  const days = Math.floor(hours / 24);
  return `Open for ${days} ${days === 1 ? "day" : "days"}${hours >= 72 ? " · 3-day response due" : ""}`;
}

export function errorStatus(error: unknown): string {
  const code = String((error as { code?: unknown } | null)?.code ?? '').split('/').at(-1) || '';
  return code.toUpperCase().replace(/-/g, '_');
}

export function accessRevoked(error: unknown, operation: "feed" | "review" = "feed"): boolean {
  const code = errorStatus(error);
  // A failed preview or stale moderation decision does not revoke access to the feed.
  return code === "UNAUTHENTICATED" || code === "PERMISSION_DENIED" || (operation === "feed" && code === "FAILED_PRECONDITION");
}

export function moderationActions(report: Pick<SocialReport, "resolved" | "resolution" | "commentId" | "targetUid" | "availableActions">): ModerationAction[] {
  const { availableActions, resolution, resolved, commentId, targetUid } = report;
  if (availableActions !== undefined) {
    if (!Array.isArray(availableActions)) return [];
    return availableActions.filter(action => {
      if (action === "hide") return !commentId;
      if (action === "removeComment") return !!commentId && resolution !== "commentDeleted";
      return action !== "restore" || resolution !== "commentDeleted";
    });
  }
  // Older report queues only support reversing the single recorded decision.
  if (!resolved) {
    const actions: ModerationAction[] = [commentId ? "removeComment" : "hide", "dismiss"];
    if (targetUid) actions.push("suspend");
    return actions;
  }
  if (resolution === "hide" || resolution === "removeComment") return ["restore"];
  return resolution === "suspend" ? ["resume"] : [];
}

export function completedVideoReview(video: Pick<HTMLVideoElement, "duration" | "played" | "muted" | "volume">, playedSilently: boolean): boolean {
  const { duration, played, muted, volume } = video;
  // Allow one frame of timestamp rounding at either end, never a gap from seeking.
  const tolerance = Math.min(0.05, duration / 20);
  return !playedSilently && !muted && volume > 0 && Number.isFinite(duration) && duration > 0 &&
    played.length === 1 && played.start(0) <= tolerance && played.end(0) >= duration - tolerance;
}
