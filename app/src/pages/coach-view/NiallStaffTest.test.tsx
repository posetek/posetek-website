import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountDestination } from "../landing/account-entry";
import { StaffReminder } from "./NiallStaffTest";
import { confirmStaffTest, notices, readStaffTest, sendStaffTest } from "./staffTest";

const mocks = vi.hoisted(() => ({
  user: { uid: "staff" }, identity: vi.fn(), call: vi.fn(), load: vi.fn(),
}));
vi.mock("../../lib/firebase", () => ({ auth: { currentUser: mocks.user } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: mocks.call }));
vi.mock("../admin/lib/identity", () => ({ refreshAdminIdentity: mocks.identity }));
vi.mock("../admin/lib/useAccountLoad", () => ({ useAccountLoad: mocks.load }));

const ready = { status: "ready", message: "Staff reminder.", last4: "0101", permitId: "a".repeat(64) } as const;
async function view(response: unknown) {
  mocks.call.mockResolvedValueOnce(response);
  const data = await readStaffTest("staff");
  mocks.load.mockReturnValueOnce({ state: { kind: "ready", data } });
  return renderToStaticMarkup(<MemoryRouter><StaffReminder uid="staff" /></MemoryRouter>);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.user.uid = "staff";
  mocks.identity.mockResolvedValue({ isAdmin: true });
});
afterEach(() => vi.unstubAllGlobals());

describe("Niall’s isolated staff test", () => {
  it("keeps the admin sign-in link in the coach app and returns to the exact test", async () => {
    mocks.identity.mockResolvedValueOnce({ isAdmin: false });
    const html = await view(ready);
    const url = new URL(html.match(/href="([^"]+)"/)![1], "https://posetek.example");
    expect(url.pathname).toBe("/kickai.html");
    expect(accountDestination("admin", null, url.search, url.href, url.origin))
      .toBe(url.origin + "/coach-report?staffTest=niall");
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it("checks the current admin before loading any details", async () => {
    mocks.identity.mockResolvedValueOnce({ isAdmin: false });
    expect(await view(ready)).toContain("Sign in with a verified PoseTek Admin account");
    mocks.identity.mockImplementationOnce(async () => {
      mocks.user.uid = "other";
      return { isAdmin: true };
    });
    expect(await readStaffTest("staff")).toBeNull();
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it("only reads on open and refresh, and keeps the permit out of markup", async () => {
    const html = await view(ready);
    expect(html).toContain("Demo Player · Staff test");
    expect(html).toContain("/admin/messaging?orgId=vacaville-united-soccer-club");
    expect(html).toContain(ready.message);
    expect(html).toContain(ready.last4);
    expect(html).toContain("Send test text");
    expect(html).not.toContain(ready.permitId);
    await mocks.load.mock.calls[0][0]();
    expect(mocks.call.mock.calls).toEqual(Array(2).fill(["getCoachReminderReadiness", { staffTest: true }]));
  });

  it.each([null, { sendingEnabled: true }, { ...ready, message: " " }, { ...ready, permitId: "wrong" },
    { ...ready, last4: "12345678" }, ...Object.keys(notices).map(status => ({ ...ready, status })),
  ])("shows no preview or send action without a valid ready response %#", async response => {
    expect(await view(response)).not.toMatch(/Send test text|Staff reminder|0101|12345678/);
  });

  it("needs explicit confirmation by the same account", () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true).mockImplementationOnce(() => {
      mocks.user.uid = "other";
      return true;
    });
    vi.stubGlobal("window", { confirm });
    expect(confirmStaffTest("staff", ready)).toBe(false);
    expect(confirmStaffTest("staff", ready)).toBe(true);
    expect(confirmStaffTest("staff", ready)).toBe(false);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("0101"));
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it("submits only the permit and never retries a lost response", async () => {
    mocks.call.mockRejectedValueOnce(new Error("private failure detail"));
    expect(await sendStaffTest(ready.permitId)).toBe("unknown");
    expect(mocks.call.mock.calls).toEqual([["submitCoachReminder", { staffTest: true, permitId: ready.permitId }]]);
  });
});
