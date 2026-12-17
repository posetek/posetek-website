import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { canInviteParent, parentInvitation } from "./parentInvitation";
import { ParentAccount } from "./ParentAccount";
import { vacavilleId } from "./reminders";

const mocks = vi.hoisted(() => ({ call: vi.fn(), user: { uid: "admin", getIdTokenResult: vi.fn() } }));
vi.mock("../../lib/firebase", () => ({ auth: { currentUser: mocks.user } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: mocks.call }));

const selection = { organizationId: vacavilleId, teamId: "team", playerId: "child" };
const scope = { ...selection, uid: "admin", last4: "0101" };
const permission = { canInviteGuardian: true, playerId: "child", last4: "0101", state: "unreviewed" as const, linkedGuardianUids: [] };
const status = { playerId: "child", issuingEnabled: true, guardians: [], siblingCandidates: [], invitations: [], invitation: null, otherOpenInvitationCount: 0 };
const shown = { invitationId: "single", code: "PAR-" + "A".repeat(32) };
const issued = { ...shown, playerIds: ["child"], signupUrl: "private" };
const existing = { ...status, invitation: issued, invitations: [issued] };
const show = { action: "show" as const, verified: true };
const current = () => true;
const writes = () => mocks.call.mock.calls.filter(([name]) => !name.startsWith("get"));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.uid = "admin";
  mocks.user.getIdTokenResult.mockResolvedValue({ claims: { sub: "admin", email: "fixture@posetek.net", email_verified: true } });
});

describe("one selected player’s parent code", () => {
  it("does nothing on open or selection, requires explicit confirmation and limits controls to eligible admins", async () => {
    const html = renderToStaticMarkup(<ParentAccount scope={selection} last4="0101" />);
    expect(html).toContain("Get parent code");
    expect(html).toContain("No text is sent");
    expect(html).toContain("I checked all identity, contact and outreach holds and confirmed none apply.");
    expect(html).not.toMatch(/<input[^>]*checked|PAR-|href=/);
    expect(html).toMatch(/disabled="">Get parent code/);
    expect(canInviteParent("admin", permission, "child")).toBe(true);
    expect(canInviteParent("manager", permission, "child")).toBe(false);
    expect(canInviteParent("admin", permission, "second")).toBe(false);
    await expect(parentInvitation(scope, { ...show, verified: false }, current)).rejects.toThrow();
    expect(mocks.call).not.toHaveBeenCalled();
    expect(mocks.user.getIdTokenResult).not.toHaveBeenCalled();
  });

  it("checks authority, issues only for this one child and verifies the open code before showing it", async () => {
    mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce(status).mockResolvedValueOnce(issued)
      .mockResolvedValueOnce(permission).mockResolvedValueOnce(existing);
    await expect(parentInvitation(scope, show, current)).resolves.toEqual(shown);
    expect(mocks.user.getIdTokenResult).toHaveBeenCalledWith(true);
    expect(mocks.call.mock.calls).toEqual([
      ["getParentReminderRoute", selection], ["getPlayerGuardians", { playerId: "child" }],
      ["ensureGuardianInvitation", { playerIds: ["child"] }],
      ["getParentReminderRoute", selection], ["getPlayerGuardians", { playerId: "child" }],
    ]);
  });

  it("recovers one exact existing code without a write or signup URL, and revokes only the one already shown", async () => {
    mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce(existing);
    await expect(parentInvitation(scope, show, current)).resolves.toEqual(shown);
    expect(writes()).toHaveLength(0);
    mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce(existing)
      .mockResolvedValueOnce({ revoked: true }).mockResolvedValueOnce(permission).mockResolvedValueOnce(status);
    await expect(parentInvitation(scope, { action: "revoke", shown }, current)).resolves.toBeNull();
    expect(writes()).toEqual([["revokeGuardianInvitation", { invitationId: "single" }]]);
  });

  it("refuses an expired identity, changed player, or a hold before issuing", async () => {
    mocks.user.getIdTokenResult.mockResolvedValueOnce({ claims: { email: "fixture@posetek.net", email_verified: false } });
    await expect(parentInvitation(scope, show, current)).rejects.toThrow();
    for (const invalid of [{ canInviteGuardian: false }, { state: "held" }, { last4: "0102" },
      { linkedGuardianUids: ["parent"] }, { playerId: "other" }]) {
      mocks.call.mockResolvedValueOnce({ ...permission, ...invalid });
      await expect(parentInvitation(scope, show, current)).rejects.toThrow();
    }
    let selected = "child";
    mocks.call.mockResolvedValueOnce(permission).mockImplementationOnce(async () => { selected = "another"; return status; });
    await expect(parentInvitation(scope, show, () => selected === "child")).rejects.toThrow();
    mocks.call.mockResolvedValueOnce(permission).mockImplementationOnce(async () => { mocks.user.uid = "another"; return status; });
    await expect(parentInvitation(scope, show, current)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });

  it("never generates or revokes on ambiguous staff data, sibling matches, or mismatched invitations", async () => {
    const sibling = { ...issued, playerIds: ["child", "other"] };
    for (const invalid of [{ issuingEnabled: false }, { guardians: [{}] }, { playerId: "other" }, { siblingCandidates: [{}] },
      { otherOpenInvitationCount: 1 }, { invitations: [issued, issued] }, { invitations: [sibling], invitation: sibling }]) {
      mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce({ ...status, ...invalid });
      await expect(parentInvitation(scope, show, current)).rejects.toThrow();
    }
    mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce(existing);
    await expect(parentInvitation(scope, { action: "revoke", shown: { ...shown, invitationId: "different" } }, current)).rejects.toThrow();
    expect(writes()).toHaveLength(0);
  });

  it("does not expose codes from a failed call, a wrong player response, or a changed readback", async () => {
    mocks.call.mockRejectedValueOnce(new Error(shown.code));
    await expect(parentInvitation(scope, show, current)).rejects.not.toThrow(shown.code);
    mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce(status)
      .mockResolvedValueOnce({ ...issued, playerIds: ["other"] });
    await expect(parentInvitation(scope, show, current)).rejects.toThrow();
    mocks.call.mockResolvedValueOnce(permission).mockResolvedValueOnce(status)
      .mockResolvedValueOnce(issued).mockResolvedValueOnce({ ...permission, canInviteGuardian: false });
    await expect(parentInvitation(scope, show, current)).rejects.toThrow();
  });
});
