import { clubCall } from "./organization-data";

export type LeaderAccess = { role: "none" } | {
  role: "leader";
  organizationId: string;
  organizationName: string;
};

export type AdminLeaderPreviewAccess = {
  role: "admin-preview";
  organizationId: string;
  organizationName: string;
};

export async function getAdminLeaderPreviewAccess(organizationId: string): Promise<AdminLeaderPreviewAccess> {
  const access = await clubCall<AdminLeaderPreviewAccess>("getOrganizationLeaderAccess", { adminPreview: true, organizationId });
  if (access?.role !== "admin-preview" || access.organizationId !== organizationId
    || typeof access.organizationName !== "string" || !access.organizationName.trim()) {
    throw new Error("PoseTek could not verify administrator access to this organization.");
  }
  return access;
}

/** The server resolves the club from the current identity, including on a direct visit. */
export async function getOrganizationLeaderAccess(): Promise<LeaderAccess> {
  const access = await clubCall<LeaderAccess>("getOrganizationLeaderAccess", {});
  if (access?.role === "none") return access;
  if (access?.role === "leader" && typeof access.organizationId === "string" && access.organizationId
    && typeof access.organizationName === "string" && access.organizationName) return access;
  throw new Error("PoseTek could not verify organization leader access.");
}
