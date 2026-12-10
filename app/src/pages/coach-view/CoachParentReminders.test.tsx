import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CoachParentReminders } from "./CoachParentReminders";
import { vacavilleId } from "../coach-reminders/reminders";

vi.mock("../../lib/firebase", () => ({ auth: { currentUser: { uid: "test-coach" } } }));
const mocks = vi.hoisted(() => ({ call: vi.fn(), load: vi.fn((_loader: () => Promise<unknown>) => ({ state: {kind: "loading"}, refresh: vi.fn() })) }));
vi.mock("../../lib/organization-data", () => ({ clubCall: mocks.call }));
vi.mock("../admin/lib/useAccountLoad", () => ({ useAccountLoad: mocks.load }));
beforeEach(() => { vi.clearAllMocks(); });

const players = [{ id: "one", name: "First player" }, { id: "two", name: "Second player" }];

describe("reminders from Athlete Follow Up", () => {
  it("keeps team delivery history and recipient selection inside the team composer", () => {
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience="all"/>);
    expect(html).toContain("Hey team, just sending out a reminder to do supplementary work");
    expect(html).toContain("Recipients · 2 of 2 players");
    expect(html).toContain("Recent team reminders and replies");
    expect(html.match(/type="checkbox" checked=""/g)).toHaveLength(3);
    expect(html).toContain("Preview recipients and text");
  });

  it("opens a single player's draft without displaying team history or sibling recipients", () => {
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience={0}/>);
    expect(html).toContain("Preview recipients and text");
    expect(html).not.toContain("supplementary work");
    expect(html).toContain("Messages linked to First player");
    expect(html).not.toMatch(/Recent team reminders and replies|Entire team|Second player/);
  });

  it("prefills Send to All from the verified coach even when sending is paused", () => {
    const state = { kind: "ready", data: { coachFirstName: "Niall", sendingEnabled: false } };
    mocks.load.mockReturnValueOnce({ state, refresh: vi.fn() });
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience="all"/>);
    expect(html).toContain("Hey Coach Niall here, just sending out a reminder to do supplementary work");
    expect(html).toContain("Family texting is paused");
    expect(html).toMatch(/disabled="">Preview recipients and text/);
  });

  it.each([
    { kind: "error", message: "unavailable/internal" },
    { kind: "ready", data: null },
    { kind: "ready", data: { sendingEnabled: "true", coachFirstName: 4 } },
  ])("keeps preview and submission off without verified readiness %#", state => {
    mocks.load.mockReturnValueOnce({ state, refresh: vi.fn() });
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience="all"/>);
    expect(html).toMatch(/disabled="">Preview recipients and text/);
    expect(html).not.toMatch(/Send reminder|unavailable\/internal|Reminder queued/);
  });

  it("keeps the composer unavailable outside the approved club", () => {
    expect(renderToStaticMarkup(<CoachParentReminders organizationId="other" teamId="test"
      athletes={players} audience="all"/>)).toBe("");
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("requires both history services to confirm the selected player", async () => {
    renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test" athletes={players} audience={1}/>);
    const [loadHistory] = mocks.load.mock.lastCall!;
    const selection = { organizationId: vacavilleId, teamId: "test", playerId: "two" };
    mocks.call.mockResolvedValueOnce({reminders: [], playerId: "two"}).mockResolvedValueOnce({replies: []});
    await expect(loadHistory()).rejects.toThrow("Individual message history is unavailable");
    expect(mocks.call.mock.calls).toEqual([["listCoachReminders", selection], ["listCoachParentReplies", selection]]);
    mocks.call.mockResolvedValueOnce({reminders: [], playerId: "two"}).mockResolvedValueOnce({replies: [], playerId: "two"});
    await expect(loadHistory()).resolves.toEqual({reminders: [], replies: []});
  });
});
