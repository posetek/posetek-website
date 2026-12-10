import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { clubCall } from "../../lib/organization-data";
import { acceptLeaderInvitation, authenticateLeaderSignup, inspectLeaderInvitation, sendLeaderInvitation, type LeaderInvitation } from "../../lib/organization-leader-invitations";
import { auth } from "../../lib/firebase";
import { LeaderPasswordForm } from "./LeaderInvitationPage";

vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));
vi.mock("../../lib/firebase", () => ({ auth: { createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn() } }));
const invitation: LeaderInvitation = { email: "leader@example.test", mode: "create", organizationId: "club-a",
  organizationName: "Club A", expiresAtMillis: Date.now() + 86_400_000 };
const token = "f".repeat(128);
const formProps = { email: invitation.email, onEmailChange: vi.fn(), busy: false, error: "", switchAccount: false, onSubmit: vi.fn() };

describe("organization leader invitation", () => {
  it.each(["create", "existing"] as const)("binds the recipient email and accepts only a password in %s mode", mode => {
    const html = renderToStaticMarkup(<LeaderPasswordForm invitation={{ ...invitation, mode }} {...formProps} create={mode === "create"} />);
    expect(html.match(/<input\b/g)).toHaveLength(2);
    const emailField = html.match(/<input[^>]*type="email"[^>]*>/i)?.[0];
    expect(emailField).toContain('value="leader@example.test"');
    expect(emailField).toMatch(/readonly/i);
    expect(emailField).toMatch(/autocomplete="username"/i);
    expect(html).toMatch(new RegExp('autocomplete="' + (mode === "create" ? "new-password" : "current-password") + '"', "i"));
    expect(html).toContain("Club A");
  });
  it("prefills an approved editable email and accepts one new password", () => {
    const html = renderToStaticMarkup(<LeaderPasswordForm {...formProps} invitation={{ ...invitation, allowEmailChoice: true }} create />);
    const emailField = html.match(/<input[^>]*type="email"[^>]*>/i)?.[0];
    expect(emailField).toContain('value="leader@example.test"');
    expect(emailField).not.toMatch(/readonly/i);
    expect(emailField).toContain('aria-describedby="leader-email-hint"');
    expect(html.match(/type="password"/g)).toHaveLength(1);
    expect(html).toContain("Set password and sign in");
  });
  it("checks a proposed new address before Firebase creates an account", async () => {
    const chosen = { email: "reserved@example.test", password: "demo-password", create: true };
    const issue = Object.assign(new Error("Unavailable"), { details: { reason: "signup-email-unavailable" } });
    vi.mocked(clubCall).mockRejectedValueOnce(issue);
    await expect(authenticateLeaderSignup(token, { ...invitation, allowEmailChoice: true }, chosen, () => true)).rejects.toBe(issue);
    expect(clubCall).toHaveBeenLastCalledWith("inspectOrganizationLeaderInvitation", { token, signupEmail: chosen.email });
    expect(auth.createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(auth.signInWithEmailAndPassword).not.toHaveBeenCalled();
  });
  it("authenticates only the selected account when resuming its interrupted signup", async () => {
    const chosen = { email: "chosen@example.test", password: "demo-password", create: false };
    const info = { ...invitation, allowEmailChoice: true };
    vi.mocked(clubCall).mockResolvedValueOnce(info);
    await authenticateLeaderSignup(token, info, chosen, () => true);
    expect(clubCall).toHaveBeenLastCalledWith("inspectOrganizationLeaderInvitation", { token });
    expect(auth.signInWithEmailAndPassword).toHaveBeenLastCalledWith(chosen.email, chosen.password);
  });
  it("claims an alternate email only when supplied and checks the returned club", async () => {
    vi.mocked(clubCall).mockResolvedValueOnce({ organizationId: "club-a" });
    await acceptLeaderInvitation(token, "club-a", "new@example.test");
    expect(clubCall).toHaveBeenLastCalledWith("acceptOrganizationLeaderInvitation", { token, signupEmail: "new@example.test" });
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
