export const ORGANIZATION_LEADER_PATH = "/organization/leader";

/** Authority and current organization membership are checked by the reporting service. */
export function readAdminLeaderOrganization(search: string): string | null {
  const ids = new URLSearchParams(search).getAll("organizationId");
  return ids.length === 1 && /^[A-Za-z0-9_-]{1,128}$/.test(ids[0]) ? ids[0] : null;
}

export function adminLeaderDashboardPath(organizationId: string): string {
  const query = new URLSearchParams({ organizationId });
  return `${ORGANIZATION_LEADER_PATH}?${query}`;
}
