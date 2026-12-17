export const staffTestPath = "/coach-report?staffTest=niall";

type ReportAssignment = { organizationId: string; id: string };
type AssignedReports = { teams: ReportAssignment[] };

/** Select the report only after activation and a fresh check of this coach's grants. */
export async function coachReportDestination(
  organizationId: string, fallback: string, isCurrent: () => boolean,
  load: (organizationId: string) => Promise<AssignedReports>,
): Promise<string | null> {
  if (!isCurrent()) return null;
  let destination = fallback;
  try {
    const { teams } = await load(organizationId);
    if (Array.isArray(teams) && teams.some(team =>
      team?.organizationId === organizationId && typeof team.id === "string" && team.id.trim())) {
      destination = "/coach-report?" + new URLSearchParams({ orgId: organizationId });
    }
  } catch {
    // Activation already succeeded. Older deployments can still open the staff workspace.
  }
  return isCurrent() ? destination : null;
}
