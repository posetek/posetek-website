import { clubCall } from "./organization-data";

export type LeaderInvitation = {
  email: string;
  organizationId: string;
  organizationName: string;
  mode: "create" | "existing";
  expiresAtMillis: number;
};

export async function sendLeaderInvitation(organizationId: string, email: string, requestId: string) {
  const sent = await clubCall<{ status: string }>("sendOrganizationLeaderInvitation", { organizationId, email, requestId });
  if (sent?.status !== "sent") throw new Error("Invitation was not confirmed.");
}

export async function inspectLeaderInvitation(token: string): Promise<LeaderInvitation> {
  const value = await clubCall<LeaderInvitation>("inspectOrganizationLeaderInvitation", { token });
  if (!value || typeof value.email !== "string" || !value.email.trim() || typeof value.organizationName !== "string"
    || !value.organizationName.trim() || !/^[A-Za-z0-9_-]{1,128}$/.test(value.organizationId ?? "")
    || !["create", "existing"].includes(value.mode) || !Number.isFinite(value.expiresAtMillis)) {
    throw new Error("Invitation could not be verified.");
  }
  return value;
}

export async function acceptLeaderInvitation(token: string, organizationId: string) {
  const value = await clubCall<{ organizationId: string }>("acceptOrganizationLeaderInvitation", { token });
  if (value?.organizationId !== organizationId) throw new Error("Organization could not be verified.");
}
