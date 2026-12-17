import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { CoachParentReminders as Composer } from "./CoachParentReminders";
import { useReminderAccess } from "./useReminderAccess";
import { vacavilleId } from "../coach-reminders/reminders";

vi.mock("../../lib/firebase", () => ({ auth: { currentUser: { uid: "test-coach" } } }));
const mocks = vi.hoisted(() => ({
  call: vi.fn(),
  load: vi.fn((_loader: () => Promise<unknown>): { state: { kind: string; data?: unknown }; refresh: () => void } =>
    ({ state: { kind: "loading" }, refresh: vi.fn() })),
}));
vi.mock("../../lib/organization-data", () => ({ clubCall: mocks.call }));
vi.mock("../admin/lib/useAccountLoad", () => ({ useAccountLoad: mocks.load }));
beforeEach(() => { vi.clearAllMocks(); });

const players = [{ id: "one", name: "First player" }, { id: "two", name: "Second player" }];

function CoachParentReminders(props: Omit<ComponentProps<typeof Composer>, "access">) {
  const access = useReminderAccess(props.organizationId, props.teamId, true);
  return <Composer {...props} access={access}/>;
}

describe("reminders from Athlete Follow Up", () => {
  it.each([
    ["all", "one", false], [0, "one", true], [1, "one", false], [0, "", false], [0, null, false], [0, 42, false],
  ] as const)("restricts audience %s to the approved pilot player %s", (audience, pilotPlayerId, permitted) => {
    const state = { kind: "ready", data: { sendingEnabled: true, pilotPlayerId } };
    mocks.load.mockReturnValueOnce({ state, refresh: vi.fn() });
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience={audience}/>);
    expect(html).not.toContain("Family texting is enabled for eligible households.");
    expect(html.includes("Preview recipients and text")).toBe(permitted);
    expect(html).not.toMatch(/Entire team|type="datetime/);
  });

  it("preserves unrestricted team previews when the server enables club-wide sending", () => {
    const state = { kind: "ready", data: { sendingEnabled: true } };
    mocks.load.mockReturnValueOnce({ state, refresh: vi.fn() });
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience="all"/>);
    expect(html).toContain("Entire team");
    expect(html).toContain('<button type="submit">Preview recipients and text');
  });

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

  it.each(["SpFRNYcw6BjuGPDXKeFT", "cfXVQEf8khdMOTCq1jEC"])(
    "checks server readiness and history for the exact coach team in %s", async organizationId => {
      const scope = { organizationId, teamId: "team" };
      const view = <CoachParentReminders {...scope} athletes={players} audience="all"/>;
      mocks.load.mockReturnValueOnce({ state: { kind: "ready", data: { sendingEnabled: false } }, refresh: vi.fn() });
      expect(renderToStaticMarkup(view)).toContain('disabled="">Preview recipients and text');
      await mocks.load.mock.calls[0][0]();
      mocks.call.mockResolvedValueOnce({ reminders: [] }).mockResolvedValueOnce({ replies: [{ staffTest: true }] });
      await expect(mocks.load.mock.calls[1][0]()).resolves.toEqual({ reminders: [], replies: [] });
      expect(mocks.call.mock.calls).toEqual([
        ["getCoachReminderReadiness", scope], ["listCoachReminders", scope], ["listCoachParentReplies", scope],
      ]);
      mocks.load.mockReturnValueOnce({ state: { kind: "ready", data: { sendingEnabled: true } }, refresh: vi.fn() });
      expect(renderToStaticMarkup(view)).toContain('<button type="submit">Preview recipients and text');
      mocks.load.mockReturnValueOnce({ state: { kind: "ready", data: { sendingEnabled: true, pilotPlayerId: "one" } }, refresh: vi.fn() });
      expect(renderToStaticMarkup(view)).not.toContain("Preview recipients and text");
    });

  it("keeps the composer unavailable outside the approved clubs", async () => {
    expect(renderToStaticMarkup(<CoachParentReminders organizationId="other" teamId="test"
      athletes={players} audience="all"/>)).toBe("");
    await expect(mocks.load.mock.calls[0][0]()).resolves.toEqual({ sendingEnabled: false });
    expect(mocks.call).not.toHaveBeenCalled();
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
