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
    expect(html).toContain("Recipients · 2 of 2 players");
    expect(html).toContain("Recent team reminders and replies");
    expect(html.match(/type="checkbox" checked=""/g)).toHaveLength(3);
    expect(html).toContain("Preview recipients and text");
  });

  it("opens a single player's draft without displaying team history or sibling recipients", () => {
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience={0}/>);
    expect(html).toContain("Preview recipients and text");
    expect(html).toContain("Messages linked to First player");
    expect(html).not.toMatch(/Recent team reminders and replies|Entire team|Second player/);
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
