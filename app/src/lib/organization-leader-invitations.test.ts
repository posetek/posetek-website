import { describe, expect, it, vi } from "vitest";
import { clubCall } from "./organization-data";
import { createLeaderInvitationLink, inspectLeaderInvitation, verifiedLeaderSignIn } from "./organization-leader-invitations";

vi.mock("./firebase", () => ({ auth: {} }));
vi.mock("./organization-data", () => ({ clubCall: vi.fn() }));
const token = "a".repeat(128);
const url = "https://posetek.net/organization/leader/invite#invite=" + token;
const email = "leader@example.test";
const expiresAtMillis = Date.now() + 86_400_000;

describe("privately shared organization leader links", () => {
  it("binds the issuance to the organization, email and retry identifier", async () => {
    vi.mocked(clubCall).mockResolvedValueOnce({ invitationUrl: url, expiresAtMillis });
    expect(await createLeaderInvitationLink("club-a", email, "retry-id")).toEqual({ invitationUrl: url, expiresAtMillis });
    expect(clubCall).toHaveBeenLastCalledWith("createOrganizationLeaderInvitationLink", { organizationId: "club-a", email, requestId: "retry-id" });
  });
  it("rejects a different origin, route, token location, or an expired response", async () => {
    for (const invitationUrl of [url.replace("posetek.net", "posetek.net.example.test"), url.replace("/invite", "/join"), url.replace("#", "?"), url.replace("https://posetek.net", "http://127.0.0.1:5173"), url + "&extra=1"]) {
      vi.mocked(clubCall).mockResolvedValueOnce({ invitationUrl, expiresAtMillis });
      await expect(createLeaderInvitationLink("club-a", email, "id")).rejects.toThrow();
    }
    vi.mocked(clubCall).mockResolvedValueOnce({ invitationUrl: url, expiresAtMillis: 1 });
    await expect(createLeaderInvitationLink("club-a", email, "id")).rejects.toThrow();
  });
  it("permits only the frontend’s exact loopback origin in emulator development mode", async () => {
    vi.stubEnv("MODE", "posetek-emulator-e2e");
    vi.stubEnv("DEV", true);
    vi.stubGlobal("window", { location: { origin: "http://127.0.0.1:5173" } });
    try {
      const invitationUrl = url.replace("https://posetek.net", "http://127.0.0.1:5173");
      vi.mocked(clubCall).mockResolvedValueOnce({ invitationUrl, expiresAtMillis });
      await expect(createLeaderInvitationLink("club-a", email, "id")).resolves.toEqual({ invitationUrl, expiresAtMillis });
      vi.mocked(clubCall).mockResolvedValueOnce({ invitationUrl: invitationUrl.replace("5173", "5174"), expiresAtMillis });
      await expect(createLeaderInvitationLink("club-a", email, "id")).rejects.toThrow();
    } finally { vi.unstubAllEnvs(); vi.unstubAllGlobals(); }
  });
  it("retains the verified-email requirement supplied by inspection", async () => {
    const info = { email, organizationId: "club-a", organizationName: "Club A", mode: "create", expiresAtMillis, requiresVerifiedEmail: true };
    vi.mocked(clubCall).mockResolvedValueOnce(info);
    await expect(inspectLeaderInvitation(token)).resolves.toEqual(info);
    vi.mocked(clubCall).mockResolvedValueOnce({ ...info, requiresVerifiedEmail: "true" });
    await expect(inspectLeaderInvitation(token)).rejects.toThrow();
  });

  it("enables email choice only on an explicit new-account handoff", async () => {
    const info = { email, organizationId: "club-a", organizationName: "Club A", mode: "create", expiresAtMillis, allowEmailChoice: true };
    vi.mocked(clubCall).mockResolvedValueOnce(info);
    await expect(inspectLeaderInvitation(token)).resolves.toEqual(info);
    for (const invalid of [{ allowEmailChoice: "true" }, { mode: "existing" }, { requiresVerifiedEmail: true }]) {
      vi.mocked(clubCall).mockResolvedValueOnce({ ...info, ...invalid });
      await expect(inspectLeaderInvitation(token)).rejects.toThrow();
    }
  });
  const claims = { email, email_verified: true, auth_time: Math.floor(Date.now() / 1000) };
  const user = (emailVerified: boolean, values = claims) => ({
    email, emailVerified, reload: vi.fn(async () => {}),
    getIdTokenResult: vi.fn(async () => ({ claims: values })),
  });
  it("requires the fresh email-verification evidence from both Auth and the token", async () => {
    const verified = user(true);
    await expect(verifiedLeaderSignIn(verified, email, () => true)).resolves.toBe("verified");
    expect(verified.reload).toHaveBeenCalledOnce();
    expect(verified.getIdTokenResult).toHaveBeenCalledWith(true);
    await expect(verifiedLeaderSignIn(user(false), email, () => true)).resolves.toBe("unverified");
    await expect(verifiedLeaderSignIn(user(true, { ...claims, email_verified: false }), email, () => true)).resolves.toBe("unverified");
  });
  it("rejects a different identity or an account switch during refresh", async () => {
    const switched = user(true);
    await expect(verifiedLeaderSignIn(switched, email, () => false)).resolves.toBe("changed");
    expect(switched.getIdTokenResult).not.toHaveBeenCalled();
    await expect(verifiedLeaderSignIn(switched, email, vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false))).resolves.toBe("changed");
    await expect(verifiedLeaderSignIn(user(true, { ...claims, email: "other@example.test" }), email, () => true)).resolves.toBe("changed");
  });
});
