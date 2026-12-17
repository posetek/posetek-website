import { describe, expect, it } from "vitest";
import { currentReminderPreview, queuedReminder, reviewedRecipients } from "./reminderChecks";

const draft = "Please do your supplementary work.";
const group = { playerIds: ["p1", "p2"] };
const preview = { previewToken: "a".repeat(48), message: "PoseTek · Example team: " + draft,
  eligibleHouseholds: 1, households: [group], excludedPlayers: 1 };
const players = ["p1", "p2", "p3"];

describe("coach reminder receipts", () => {
  it("allows siblings on a shared contact and accounts for excluded players", () => {
    expect(reviewedRecipients(preview, players, draft)).toBe(true);
    expect(reviewedRecipients({ ...preview, households: [], eligibleHouseholds: 0, excludedPlayers: 3 }, players, draft)).toBe(true);
  });
  it.each([
    { previewToken: "" }, { message: "A different reminder" }, { eligibleHouseholds: 2 },
    { excludedPlayers: -1 }, { excludedPlayers: 2 }, { households: [{ playerIds: [] }] },
    { households: [{ playerIds: ["p1", "other"] }] }, { households: [{ playerIds: ["p1", "p1"] }] },
  ])("rejects an incomplete or mismatched preview %#", patch => {
    expect(reviewedRecipients({ ...preview, ...patch }, players, draft)).toBe(false);
  });
  it("requires a new preview after ten minutes, including after resuming a suspended tab", () => {
    expect(currentReminderPreview(1000, 999)).toBe(false);
    expect(currentReminderPreview(1000, 1000)).toBe(true);
    expect(currentReminderPreview(1000, 600999)).toBe(true);
    expect(currentReminderPreview(1000, 601000)).toBe(false);
    expect(currentReminderPreview(1000, 700000)).toBe(false);
  });
  it("requires the queue receipt and never infers delivery", () => {
    const campaignId = "b".repeat(64);
    expect(queuedReminder({ campaignId, status: "queued" })).toBe(true);
    for (const reply of [undefined, null, {}, { campaignId }, { status: "queued" }, { campaignId, status: "sent" }]) {
      expect(queuedReminder(reply)).toBe(false);
    }
  });
});
