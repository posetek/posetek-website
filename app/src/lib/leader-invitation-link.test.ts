import { beforeEach, describe, expect, it, vi } from "vitest";
import { captureLeaderInvitation, forgetLeaderInvitation, initialLeaderInvitation, LEADER_INVITATION_PATH } from "./leader-invitation-link";

const origin = "https://posetek.example";
const token = "ab".repeat(64);
const capture = (path: string) => {
  const replaceState = vi.fn();
  const value = captureLeaderInvitation({
    location: new URL(path, origin) as unknown as Location,
    history: { state: { idx: 0 }, replaceState } as unknown as History,
  });
  return { value, replaceState };
};

describe("emailed organization leader links", () => {
  beforeEach(forgetLeaderInvitation);
  it("captures exactly one valid fragment in memory and removes all URL parameters", () => {
    const { value, replaceState } = capture(LEADER_INVITATION_PATH + "?campaign=email#invite=" + token);
    expect(value).toBe(token);
    expect(replaceState).toHaveBeenCalledWith({ idx: 0 }, "", LEADER_INVITATION_PATH);
    expect(initialLeaderInvitation()).toBe(token);
    forgetLeaderInvitation();
    expect(initialLeaderInvitation()).toBe("");
  });
  it.each(["?invite=" + token, "#invite=short", "#invite=" + token + "&invite=" + token, "#invite=" + "A".repeat(128)])(
    "cleans an unusable link without sending it for inspection", value => {
      const result = capture(LEADER_INVITATION_PATH + value);
      expect(result.value).toBe("");
      expect(result.replaceState).toHaveBeenCalled();
    },
  );
  it("leaves other workspace links alone", () => {
    const result = capture("/organization/leader?organizationId=club");
    expect(result.value).toBe(null);
    expect(result.replaceState).not.toHaveBeenCalled();
  });
});
