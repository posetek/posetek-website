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

export function accessRevoked(error: unknown): boolean {
  const code = errorStatus(error);
  return code === "UNAUTHENTICATED" || code === "PERMISSION_DENIED" || code === "FAILED_PRECONDITION";
}
