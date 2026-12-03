import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CoachParentReminders } from "./CoachParentReminders";
import { vacavilleId } from "../coach-reminders/reminders";

vi.mock("../../lib/firebase", () => ({ auth: { currentUser: { uid: "test-coach" } } }));
vi.mock("../../lib/organization-data", () => ({ clubCall: vi.fn() }));

const players = [{ id: "one", name: "First player" }, { id: "two", name: "Second player" }];

describe("reminders from Athlete Follow Up", () => {
  it("keeps team delivery history and recipient selection inside the team composer", () => {
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience="all"/>);
    expect(html).toContain("Recipients · 2 of 2 players");
    expect(html).toContain("Recent reminders and replies");
    expect(html.match(/type="checkbox" checked=""/g)).toHaveLength(3);
    expect(html).toContain("Preview recipients and text");
  });

  it("opens a single player's draft without displaying team history or sibling recipients", () => {
    const html = renderToStaticMarkup(<CoachParentReminders organizationId={vacavilleId} teamId="test"
      athletes={players} audience={0}/>);
    expect(html).toContain("Preview recipients and text");
    expect(html).not.toMatch(/Recent reminders and replies|Entire team|Second player/);
  });
});
