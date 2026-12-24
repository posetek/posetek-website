import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { accountDestination } from "../landing/account-entry";
import { MyPlayers } from "./MyPlayers";

const mocks = vi.hoisted(() => ({
  auth: { currentUser: { uid: "coach" } as { uid: string } | null },
  context: vi.fn(), observe: vi.fn(),
}));
vi.mock("../../lib/firebase", () => ({
  auth: mocks.auth,
  db: { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ onSnapshot: mocks.observe }) }) }) }) },
}));
vi.mock("../../lib/organization-data", () => ({ getClubContext: mocks.context }));
import { myPlayersPath, watchCoachProfiles } from "./coachProfileList";

const player = { id: "a", firstName: "Alex", lastName: "River", organizationId: "club", teamId: "first" };
const context = {
  role: "coach", organization: { id: "club", schemaVersion: 2 },
  teams: [{ id: "first", organizationId: "club", name: "First", playerIds: ["a", "b", "other", "outside"] }],
  players: [player, player, { ...player, id: "b", firstName: "Taylor" }, { ...player, id: "unlisted" },
    { ...player, id: "other", organizationId: "another" }, { ...player, id: "outside", teamId: "second" }],
};
const membership = { userUID: "coach", role: "coach", status: "active", teamIds: ["first"] };
const snapshot = { data: () => membership, metadata: { fromCache: false, hasPendingWrites: false } };
let cleanup: () => void;
const update = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.currentUser = { uid: "coach" };
  mocks.context.mockResolvedValue(context);
  mocks.observe.mockReturnValue(vi.fn());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => { cleanup?.(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("keeps the direct roster link through sign-in and only displays the current assigned roster", async () => {
  const origin = "https://posetek.net";
  const route = myPlayersPath();
  expect(route).toBe("/insights?view=profiles");
  expect(accountDestination("coach", null, "?returnTo=" + encodeURIComponent(route), origin + "/signin", origin)).toBe(origin + route);
  cleanup = watchCoachProfiles("coach", undefined, undefined, update);
  await vi.waitFor(() => expect(mocks.observe).toHaveBeenCalledOnce());
  const receive = mocks.observe.mock.calls[0][1];
  receive({ ...snapshot, metadata: { fromCache: true } });
  receive({ ...snapshot, metadata: { hasPendingWrites: true } });
  expect(update).toHaveBeenCalledExactlyOnceWith({ status: "loading" });
  receive(snapshot);
  const list = update.mock.calls.at(-1)![0];
  expect(list.players).toEqual([{ id: "a", name: "Alex River" }, { id: "b", name: "Taylor River" }]);
  const html = renderToStaticMarkup(<MyPlayers teamName={list.team.name} players={list.players} />);
  expect(html).toContain("Alex River");
  expect(html).toContain("Taylor River");
  expect(html.match(/View profile/g)).toHaveLength(2);
  for (const id of ["a", "b"]) expect(html).toContain(`href="/athlete?player=${id}&amp;workspace=player&amp;view=stats&amp;from=coach"`);
  receive({ ...snapshot, data: () => ({ ...membership, teamIds: ["second"] }) });
  receive(snapshot);
  expect(update).toHaveBeenLastCalledWith({ status: "denied" });
});

it.each([
  ["manager", "club", "first"], ["coach", "another", "first"], ["coach", "club", "unassigned"],
])("rejects invalid scope %s/%s/%s", async (role, orgId, teamId) => {
  mocks.context.mockResolvedValueOnce({ ...context, role });
  cleanup = watchCoachProfiles("coach", orgId, teamId, update);
  await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith({ status: "denied" }));
  expect(mocks.observe).not.toHaveBeenCalled();
});

it.each([{ role: "manager" }, { userUID: "someone" }, { status: "inactive" }, { teamIds: [] }])("requires active membership %o", async stale => {
  cleanup = watchCoachProfiles("coach", "club", "first", update);
  await vi.waitFor(() => expect(mocks.observe).toHaveBeenCalledOnce());
  mocks.observe.mock.calls[0][1]({ ...snapshot, data: () => ({ ...membership, ...stale }) });
  expect(update).toHaveBeenLastCalledWith({ status: "denied" });
});

it("ignores pending requests across account changes", async () => {
  cleanup = watchCoachProfiles("coach", "club", "first", update);
  mocks.auth.currentUser = null;
  await Promise.resolve();
  expect(mocks.observe).not.toHaveBeenCalled();
  expect(update).toHaveBeenCalledExactlyOnceWith({ status: "loading" });
});

it("clears the roster on a failed foreground refresh", async () => {
  cleanup = watchCoachProfiles("coach", "club", "first", update);
  await vi.waitFor(() => expect(mocks.observe).toHaveBeenCalledOnce());
  const receive = mocks.observe.mock.calls[0][1];
  receive(snapshot);
  mocks.context.mockRejectedValueOnce(Error("offline"));
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() => expect(update).toHaveBeenLastCalledWith({ status: "error" }));
  receive(snapshot);
  expect(update).toHaveBeenLastCalledWith({ status: "error" });
});


it("offers a retry when cached access cannot be confirmed", async () => {
  vi.useFakeTimers();
  cleanup = watchCoachProfiles("coach", "club", "first", update);
  await vi.advanceTimersByTimeAsync(0);
  const receive = mocks.observe.mock.calls[0][1];
  receive({ ...snapshot, metadata: { fromCache: true } });
  await vi.advanceTimersByTimeAsync(15000);
  receive(snapshot);
  expect(update).toHaveBeenLastCalledWith({ status: "error" });
});
