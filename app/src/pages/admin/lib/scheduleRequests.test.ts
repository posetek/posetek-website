import { beforeEach, describe, expect, it, vi } from "vitest";

const { call, callable } = vi.hoisted(() => ({ call: vi.fn(), callable: vi.fn() }));
vi.mock("../../../lib/firebase", () => ({ cloud: { httpsCallable: callable } }));
import { listScheduleRequests, markScheduleRequestHandled } from "./scheduleRequests";

const pending = {
  id: "request-1", organizationId: "club", organizationName: "Sample Club", teamId: "team",
  teamName: "Varsity", coachName: "Coach A", body: "Move Friday to Saturday.",
  status: "pending", createdAt: 1800000000000, handledAt: null,
};
const handled = { ...pending, status: "handled", handledAt: 1800000001000 };

describe("staff schedule requests", () => {
  beforeEach(() => { call.mockReset(); callable.mockReset().mockReturnValue(call); });

  it("reads server-scoped pages with opaque cursors and each request's team", async () => {
    call.mockResolvedValue({ data: { requests: [pending], nextCursor: "next-page" } });
    await expect(listScheduleRequests(null)).resolves.toEqual({ requests: [pending], nextCursor: "next-page" });
    expect(callable).toHaveBeenCalledWith("listAdminCoachScheduleRequests");
    expect(call).toHaveBeenCalledWith({});
    await listScheduleRequests("next-page");
    expect(call).toHaveBeenLastCalledWith({ cursor: "next-page" });
  });

  it("acknowledges only a server-confirmed handled receipt for the chosen request", async () => {
    call.mockResolvedValueOnce({ data: { request: handled } });
    await expect(markScheduleRequestHandled(pending.id)).resolves.toEqual(handled);
    expect(callable).toHaveBeenCalledWith("markCoachScheduleRequestHandled");
    expect(call).toHaveBeenCalledWith({ id: pending.id });
    for (const request of [pending, { ...handled, id: "other" }, { ...handled, handledAt: null }]) {
      call.mockResolvedValueOnce({ data: { request } });
      await expect(markScheduleRequestHandled(pending.id)).rejects.toThrow("could not be confirmed");
    }
  });

  it("treats a denied or malformed page as a failed read", async () => {
    call.mockRejectedValueOnce(new Error("permission-denied"));
    await expect(listScheduleRequests(null)).rejects.toThrow("permission-denied");
    call.mockResolvedValueOnce({ data: { requests: [{ ...pending, teamName: null }], nextCursor: null } });
    await expect(listScheduleRequests(null)).rejects.toThrow("could not be read");
  });
});
