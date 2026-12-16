import { auth } from "../../lib/firebase";
import { clubCall } from "../../lib/organization-data";
import { refreshAdminIdentity } from "../admin/lib/identity";

export const notices = {
  unavailable: "The staff test is unavailable.",
  queued: "Queued for sending.",
  sending: "Sending the test text…",
  accepted: "The provider accepted the text. Delivery is pending.",
  sent: "Sent. Delivery is pending.",
  delivered: "Delivered to the staff phone.",
  failed: "The test text failed.",
  suppressed: "The test text was blocked.",
  unknown: "The outcome is unknown. Refresh the status before taking any other action.",
};
export type Status = keyof typeof notices;
type Preview = { status: "ready"; message: string; last4: string; permitId: string };
type Result = Preview | { status: Status };

function parseResult(value: unknown): Result {
  if (!value || typeof value !== "object") return { status: "unknown" };
  const result = value as Record<string, unknown>;
  const status = result.status;
  if (typeof status === "string" && Object.hasOwn(notices, status)) return { status: status as Status };
  if (status === "ready" && typeof result.message === "string" && result.message.trim()
    && typeof result.last4 === "string" && /^\d{4}$/.test(result.last4)
    && typeof result.permitId === "string" && /^[a-f0-9]{64}$/.test(result.permitId)) {
    return { status, message: result.message, last4: result.last4, permitId: result.permitId };
  }
  return { status: "unknown" };
}

export async function readStaffTest(uid: string) {
  const user = auth.currentUser;
  if (user?.uid !== uid || !(await refreshAdminIdentity(user)).isAdmin || auth.currentUser?.uid !== uid) return null;
  return parseResult(await clubCall("getCoachReminderReadiness", { staffTest: true }));
}

export function confirmStaffTest(uid: string, preview: Preview) {
  return auth.currentUser?.uid === uid
    && window.confirm(`Send one real text to the staff phone ending in ${preview.last4}?`)
    && auth.currentUser?.uid === uid;
}

// A missing response can mean the server already claimed the permit. Never replay it.
export async function sendStaffTest(permitId: string): Promise<Status> {
  try {
    const { status } = parseResult(await clubCall("submitCoachReminder", { staffTest: true, permitId }));
    if (status !== "ready" && status !== "unavailable") return status;
  } catch { /* Check status manually. */ }
  return "unknown";
}
