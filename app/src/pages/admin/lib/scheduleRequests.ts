import { cloud } from "../../../lib/firebase";

export interface ScheduleRequest {
  id: string;
  organizationId: string;
  organizationName: string;
  teamId: string;
  teamName: string;
  coachName: string;
  body: string;
  status: "pending" | "handled";
  createdAt: number;
  handledAt: number | null;
}

type Page = { requests: ScheduleRequest[]; nextCursor: string | null };

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 8.64e15;
}

function isScheduleRequest(value: unknown): value is ScheduleRequest {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  const fields = ["id", "organizationId", "organizationName", "teamId", "teamName", "coachName", "body"];
  return fields.every(key => typeof record[key] === "string" && record[key].trim().length > 0)
    && isTimestamp(record.createdAt)
    && ((record.status === "pending" && record.handledAt === null)
      || (record.status === "handled" && isTimestamp(record.handledAt)));
}

export async function listScheduleRequests(cursor: string | null): Promise<Page> {
  const { data } = await cloud.httpsCallable("listAdminCoachScheduleRequests")(cursor ? { cursor } : {});
  if (!Array.isArray(data?.requests) || !data.requests.every(isScheduleRequest)
    || !(data.nextCursor === null || (typeof data.nextCursor === "string" && data.nextCursor.length))) {
    throw new Error("Schedule requests could not be read. Refresh to try again.");
  }
  return { requests: data.requests, nextCursor: data.nextCursor };
}

export async function markScheduleRequestHandled(id: string): Promise<ScheduleRequest> {
  const { data } = await cloud.httpsCallable("markCoachScheduleRequestHandled")({ id });
  if (!isScheduleRequest(data?.request) || data.request.id !== id || data.request.status !== "handled") {
    throw new Error("The handled status could not be confirmed. Refresh to check this request.");
  }
  return data.request;
}
