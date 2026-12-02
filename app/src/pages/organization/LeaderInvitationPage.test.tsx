import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { clubCall } from "../../lib/organization-data";
import { acceptLeaderInvitation, inspectLeaderInvitation, sendLeaderInvitation, type LeaderInvitation } from "../../lib/organization-leader-invitations";
import { LeaderPasswordForm } from "./LeaderInvitationPage";

vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));
vi.mock("../../lib/firebase", () => ({ auth: {} }));
const invitation: LeaderInvitation = { email: "leader@example.test", mode: "create", organizationId: "club-a",
  organizationName: "Club A", expiresAtMillis: Date.now() + 86_400_000 };
const token = "f".repeat(128);

describe("organization leader invitation", () => {
  it.each(["create", "existing"] as const)("binds the recipient email and accepts only a password in %s mode", mode => {
    const html = renderToStaticMarkup(<LeaderPasswordForm invitation={{ ...invitation, mode }} busy={false} error="" switchAccount={false} onSubmit={() => {}} />);
    expect(html.match(/<input\b/g)).toHaveLength(2);
    const emailField = html.match(/<input[^>]*type="email"[^>]*>/i)?.[0];
    expect(emailField).toContain('value="leader@example.test"');
    expect(emailField).toMatch(/readonly/i);
    expect(emailField).toMatch(/autocomplete="username"/i);
    expect(html).toMatch(new RegExp('autocomplete="' + (mode === "create" ? "new-password" : "current-password") + '"', "i"));
    expect(html).toContain("Club A");
  });
  it("requires an acknowledged send and preserves the caller’s retry identifier", async () => {
    vi.mocked(clubCall).mockResolvedValueOnce({ status: "pending" }).mockResolvedValueOnce({ status: "sent" });
    await expect(sendLeaderInvitation("club-a", invitation.email, "same-request")).rejects.toThrow();
    await sendLeaderInvitation("club-a", invitation.email, "same-request");
    expect(clubCall).toHaveBeenLastCalledWith("sendOrganizationLeaderInvitation", { organizationId: "club-a", email: invitation.email, requestId: "same-request" });
  });
  it("uses only the token when reading and accepting and verifies the confirmed club", async () => {
    vi.mocked(clubCall).mockResolvedValueOnce(invitation);
    await expect(inspectLeaderInvitation(token)).resolves.toEqual(invitation);
    expect(clubCall).toHaveBeenLastCalledWith("inspectOrganizationLeaderInvitation", { token });
    vi.mocked(clubCall).mockResolvedValueOnce({ ...invitation, mode: "unsafe" });
    await expect(inspectLeaderInvitation(token)).rejects.toThrow();
    vi.mocked(clubCall).mockResolvedValueOnce({ organizationId: "other" });
    await expect(acceptLeaderInvitation(token, invitation.organizationId)).rejects.toThrow();
    expect(clubCall).toHaveBeenLastCalledWith("acceptOrganizationLeaderInvitation", { token });
  });
});
