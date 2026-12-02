import { clubCall } from "../../lib/organization-data";
import type { IssuedAccessLink } from "../../lib/access-link-issuer";
import { vacavilleId } from "./reminders";

export type OpenCoachInvitation = { id: string; activationUrl: string; expiresAtMillis: number };

export async function issueCoachInvitation(
  coach: { firstName: string; lastName: string; email: string },
  teamIds: string[],
  requestId: string,
) {
  const firstName = coach.firstName.trim(), lastName = coach.lastName.trim(), email = coach.email.trim();
  if (!firstName || (email && !lastName) || !teamIds.length) throw new Error("Enter the coach’s name and select their teams.");
  if (email) {
    const link = await clubCall<IssuedAccessLink>("createClubStaffInvitation", {
      organizationId: vacavilleId, role: "coach", activationMode: "manual", coachReportAccess: true,
      firstName, lastName, email, teamIds,
    });
    return { kind: "named", link } as const;
  }
  const label = [firstName, lastName].filter(Boolean).join(" ");
  if (label.length > 80) throw new Error("Use a coach name of 80 characters or fewer for this invitation.");
  const link = await clubCall<OpenCoachInvitation>("createCoachEnrollmentLink", {
    organizationId: vacavilleId, label, teamIds, requestId,
  });
  return { kind: "open", link } as const;
}
