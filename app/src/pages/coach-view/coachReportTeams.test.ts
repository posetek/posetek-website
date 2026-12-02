import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Snapshot = { data: () => { userUID: string; role: string; status: string; teamIds: string[] }; metadata: { fromCache: boolean; hasPendingWrites: boolean } };
type Observer = (snapshot: Snapshot) => void;
const mocks = vi.hoisted(() => ({
  auth: { currentUser: { uid: "coach" } as { uid: string } | null },
  call: vi.fn(),
  observe: vi.fn<(options: object, receive: Observer, failed: () => void) => () => void>(),
}));
vi.mock("../../lib/firebase", () => ({
  auth: mocks.auth,
  db: { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ onSnapshot: mocks.observe }) }) }) }) },
}));
vi.mock("../../lib/organization-data", () => ({ clubCall: mocks.call }));
import { selectedReportTeam, watchReportTeams } from "./coachReportTeams";

const boys = { id: "boys", name: "U16 Boys ECNL-RL", organizationId: "club", club: "Club" };
const girls = { id: "girls", name: "U16 Girls Premier", organizationId: "club", club: "Club" };
const membership = (teamIds: string[]) => ({ userUID: "coach", role: "coach", status: "active", teamIds });
const authoritative = { data: () => membership(["boys", "girls"]), metadata: { fromCache: false, hasPendingWrites: false } };
let cleanup: (() => void) | undefined;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.currentUser = { uid: "coach" };
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => { cleanup?.(); cleanup = undefined; vi.unstubAllGlobals(); });

it("opens one assigned team, offers a choice for two, and resolves duplicate team IDs only in the right club", () => {
  const other = { ...boys, organizationId: "another", club: "Another club" };
  expect(selectedReportTeam([boys], "club", "")).toBe(boys);
  expect(selectedReportTeam([boys, girls], "club", "")).toBeUndefined();
  expect(selectedReportTeam([boys, girls], "club", "girls")).toBe(girls);
  expect(selectedReportTeam([boys, other], "", "boys")).toBeUndefined();
  expect(selectedReportTeam([boys, other], "another", "boys")).toBe(other);
  expect(selectedReportTeam([boys, girls], "another", "boys")).toBeUndefined();
  expect(selectedReportTeam([girls], "club", "", false)).toBeUndefined();
  expect(selectedReportTeam([girls], "", "girls", false)).toBeUndefined();
  expect(selectedReportTeam([girls], "club", "girls", false)).toBe(girls);
});

it("updates an open two-team chooser after membership changes and discards an older in-flight result", async () => {
  const ready = vi.fn(), loading = vi.fn(), failed = vi.fn(), stop = vi.fn();
  mocks.observe.mockReturnValue(stop);
  mocks.call.mockResolvedValueOnce({ teams: [boys, girls] });
  cleanup = watchReportTeams("coach", "club", loading, ready, failed);
  await vi.waitFor(() => expect(ready).toHaveBeenCalledWith([boys, girls], true));
  const receive = mocks.observe.mock.calls[0][1];
  receive({ data: authoritative.data, metadata: { fromCache: true, hasPendingWrites: false } });
  expect(mocks.call).toHaveBeenCalledTimes(1);
  let resolveInitial!: (value: unknown) => void;
  mocks.call.mockReturnValueOnce(new Promise(resolve => { resolveInitial = resolve; }));
  receive(authoritative);
  mocks.call.mockResolvedValueOnce({ teams: [girls] });
  receive({ ...authoritative, data: () => membership(["girls"]) });
  expect(ready).toHaveBeenLastCalledWith([girls], false);
  await vi.waitFor(() => expect(ready).toHaveBeenCalledTimes(3));
  resolveInitial({ teams: [boys, girls] });
  await Promise.resolve();
  expect(ready).toHaveBeenCalledTimes(3);
  expect(loading).toHaveBeenCalledOnce();
  expect(failed).not.toHaveBeenCalled();
  cleanup();
  expect(stop).toHaveBeenCalledOnce();
  cleanup = undefined;
});

it("discovers new access after returning to an empty chooser and ignores a response after sign-out", async () => {
  const ready = vi.fn(), failed = vi.fn();
  mocks.observe.mockReturnValue(vi.fn());
  mocks.call.mockResolvedValueOnce({ teams: [] }).mockResolvedValueOnce({ teams: [girls] });
  cleanup = watchReportTeams("coach", "", vi.fn(), ready, failed);
  await vi.waitFor(() => expect(ready).toHaveBeenCalledWith([], true));
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  await vi.waitFor(() => expect(ready).toHaveBeenLastCalledWith([girls], true));
  let resolveNew!: (value: unknown) => void;
  mocks.call.mockReturnValueOnce(new Promise(resolve => { resolveNew = resolve; }));
  document.dispatchEvent(new Event("visibilitychange"));
  mocks.auth.currentUser = null;
  resolveNew({ teams: [boys, girls] });
  await Promise.resolve();
  expect(ready).toHaveBeenCalledTimes(2);
  expect(failed).not.toHaveBeenCalled();
});
