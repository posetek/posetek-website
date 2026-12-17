import { cloud } from "../../lib/firebase";

export type LeaderRequest = { id: string; organizationId: string; teamId: string | null; body: string; createdAt: number };

/** Sends a director's change request and accepts only the server's matching echo. */
export async function submitLeaderRequest({ organizationId, teamId, requestId, body }: {
  organizationId: string; teamId: string | null; requestId: string; body: string;
}): Promise<LeaderRequest> {
  const { data } = await cloud.httpsCallable("submitOrganizationLeaderRequest")({
    organizationId, requestId, body, ...(teamId ? { teamId } : {}),
  });
  const request = data?.request;
  if (!request || typeof request.id !== "string" || !request.id
    || request.body !== body || request.organizationId !== organizationId || request.teamId !== (teamId || null)) {
    throw new Error("Request not confirmed");
  }
  return request;
}
