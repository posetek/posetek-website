export type LinkedChild = { playerId: string; firstName: string; teamName: string };
export type ReminderPermission = {
  status: "available" | "pending" | "approved" | "skipped" | "revoked" | "unavailable" | "parentRequired" | "stopped" | "held" | "verifyEmail";
  scopeToken?: string;
  canWithdraw?: boolean;
  organizationName?: string;
  teamName?: string;
  last4?: string;
  disclosureVersion?: string;
  disclosure?: string;
  termsUrl?: string;
  privacyUrl?: string;
};
export type ReminderAction = "request" | "skip" | "withdraw";

export const disclosureVersion = "guardian-workout-sms-v1";
export const termsUrl = "https://posetek.net/team-reminders/terms/";
export const privacyUrl = "https://posetek.net/team-reminders/privacy/";

function text(value: unknown): value is string {
  return typeof value === "string" && !!value.trim();
}

export function linkedChildren(data: unknown): LinkedChild[] {
  if (!data || typeof data !== "object" || !("children" in data) || !Array.isArray(data.children)) return [];
  return data.children.filter((child): child is LinkedChild =>
    !!child && text(child.playerId) && text(child.firstName) && text(child.teamName));
}

export function canRequest(view: ReminderPermission) {
  return ["available", "skipped", "revoked"].includes(view.status)
    && text(view.scopeToken) && text(view.organizationName) && text(view.teamName)
    && view.disclosureVersion === disclosureVersion && text(view.disclosure)
    && (!view.privacyUrl || view.privacyUrl === privacyUrl)
    && (!view.termsUrl || view.termsUrl === termsUrl);
}

export function canWithdraw(view: ReminderPermission) {
  if (!text(view.scopeToken)) return false;
  if (view.status === "approved" || view.status === "pending") return view.canWithdraw !== false;
  return (view.status === "held" || view.status === "stopped") && view.canWithdraw === true;
}

// A withdrawal may preserve STOP or a hold. A closed program cannot issue a new scope token.
export function confirmsReminderChange(action: ReminderAction, result?: (ReminderPermission & { withdrawn?: boolean }) | null) {
  if (!result) return false;
  const { status, scopeToken, canWithdraw, withdrawn } = result;
  if (action !== "withdraw") return status === (action === "request" ? "pending" : "skipped") && text(scopeToken);
  if (withdrawn !== undefined && withdrawn !== true) return false;
  if (status === "revoked") return text(scopeToken) && (canWithdraw === undefined || canWithdraw === false);
  if (canWithdraw !== false) return false;
  if (status === "held" || status === "stopped") return text(scopeToken);
  return (status === "unavailable" || status === "verifyEmail") && withdrawn === true;
}

export function usMobile(input: string) {
  const digits = input.replace(/[().\s-]/g, "");
  if (!/^(?:\+?1)?[0-9]{10}$/.test(digits)) return null;
  return "+1" + digits.slice(-10);
}

// All state changes include the opaque server scope for this account, child and team.
export function reminderChange(playerId: string, view: ReminderPermission, action: ReminderAction, form?: FormData) {
  if (!text(playerId) || !text(view.scopeToken)) return null;
  const base = { playerId, scopeToken: view.scopeToken, action };
  if (action === "withdraw") return canWithdraw(view) ? base : null;
  if (!canRequest(view)) return null;
  if (action === "skip") return view.status === "available" ? base : null;
  const guardianName = form?.get("guardianName"), phone = form?.get("mobile");
  if (!text(guardianName) || guardianName.trim().length > 100 || !text(phone)
    || form?.get("agreed") !== "on" || form?.get("privacyAcknowledged") !== "on") return null;
  const mobile = usMobile(phone);
  return mobile ? { ...base, guardianName: guardianName.trim(), mobile, agreed: true, privacyAcknowledged: true, disclosureVersion } : null;
}
