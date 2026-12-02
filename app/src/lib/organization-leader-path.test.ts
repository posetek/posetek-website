import { describe, expect, it } from "vitest";
import { adminLeaderDashboardPath, ORGANIZATION_LEADER_PATH, readAdminLeaderOrganization } from "./organization-leader-path";

describe("organization leader links", () => {
  it("keeps the shared sign-in address independent of the administrator's selected organization", () => {
    expect(ORGANIZATION_LEADER_PATH).toBe("/organization/leader");
    const preview = new URL(adminLeaderDashboardPath("Vacaville_2026-u14"), "https://example.test");
    expect(preview.pathname).toBe(ORGANIZATION_LEADER_PATH);
    expect(readAdminLeaderOrganization(preview.search)).toBe("Vacaville_2026-u14");
  });

  it.each(["", "?organizationId=", "?orgId=club", "?organizationId=club&organizationId=another", "?organizationId=a%2Fb", "?organizationId=%20club", `?organizationId=${"a".repeat(129)}`])(
    "requires a single valid organization ID (%s)", search => expect(readAdminLeaderOrganization(search)).toBeNull(),
  );
});
