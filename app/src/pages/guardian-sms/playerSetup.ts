export type Setup =
  | { status: "pending" | "approved" | "needsReview" | "linkedHelp" }
  | { status: "available" | "skipped" | "pending" | "approved"; organizationName: string; teamName: string; last4: string; scopeToken: string };

const key = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const label = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= 120;

export function setupFrom(value: unknown): Setup | undefined {
  if (!value || typeof value !== "object") return;
  const { status, organizationName, teamName, last4, scopeToken } = value as Record<string, unknown>;
  if ((status === "available" || status === "skipped" || status === "pending" || status === "approved") && label(organizationName) && label(teamName)
    && typeof last4 === "string" && /^\d{4}$/.test(last4) && key(scopeToken)) {
    // Deliberately exclude the share token from the persistent workspace state.
    return { status, organizationName, teamName, last4, scopeToken };
  }
  if (status === "pending" || status === "approved" || status === "needsReview") return { status };
}

export function privateLink(value: unknown, now = Date.now()) {
  if (!value || typeof value !== "object") return;
  const { token, expiresAt } = value as Record<string, unknown>;
  if (!key(token) || typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt)
    || expiresAt <= now || expiresAt > now + 16 * 60_000) return;
  return { url: "https://posetek.net/team-reminders/verify/#" + token, expiresAt };
}
