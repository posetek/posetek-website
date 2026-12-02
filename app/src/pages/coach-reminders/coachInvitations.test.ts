import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../../lib/firebase", () => ({ auth: {} }));
vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));
import { clubCall } from "../../lib/organization-data";
import { issueCoachInvitation } from "./coachInvitations";
import { vacavilleId } from "./reminders";

describe("one private coach link for all assigned teams", () => {
  const teams = ["first", "second"];
  const name = { firstName: " Casey ", lastName: " Example " };
  beforeEach(() => { vi.mocked(clubCall).mockReset(); });

  it("uses the existing email-bound activation once when the admin provides an email", async () => {
    const link = { grantId: "named", invitationId: "staff", expiresAtMillis: 1000 };
    vi.mocked(clubCall).mockResolvedValue(link);
    await expect(issueCoachInvitation({ ...name, email: " coach@example.test " }, teams, "retry"))
      .resolves.toEqual({ kind: "named", link });
    expect(clubCall).toHaveBeenCalledExactlyOnceWith("createClubStaffInvitation", {
      organizationId: vacavilleId, role: "coach", activationMode: "manual", coachReportAccess: true, firstName: "Casey",
      lastName: "Example", email: "coach@example.test", teamIds: teams,
    });
  });

  it("uses one self-enrollment link when the coach will supply their own email", async () => {
    const link = { id: "open", expiresAtMillis: 1000 };
    vi.mocked(clubCall).mockResolvedValue(link);
    await expect(issueCoachInvitation({ ...name, email: "  " }, teams, "retry"))
      .resolves.toEqual({ kind: "open", link });
    expect(clubCall).toHaveBeenCalledExactlyOnceWith("createCoachEnrollmentLink", {
      organizationId: vacavilleId, label: "Casey Example", teamIds: teams, requestId: "retry",
    });
  });

  it("keeps single-name open invitations and checks the grant’s required fields before issuance", async () => {
    await issueCoachInvitation({ ...name, lastName: "", email: "" }, teams, "retry");
    expect(clubCall).toHaveBeenCalledExactlyOnceWith("createCoachEnrollmentLink", {
      organizationId: vacavilleId, label: "Casey", teamIds: teams, requestId: "retry",
    });
    vi.mocked(clubCall).mockClear();
    await expect(issueCoachInvitation({ ...name, email: "" }, [], "retry")).rejects.toThrow();
    await expect(issueCoachInvitation({ ...name, lastName: "", email: "coach@example.test" }, teams, "retry")).rejects.toThrow();
    await expect(issueCoachInvitation({ ...name, lastName: "X".repeat(80), email: "" }, teams, "retry")).rejects.toThrow();
    expect(clubCall).not.toHaveBeenCalled();
  });
});
