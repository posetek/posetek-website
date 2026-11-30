import { describe, expect, it } from "vitest";
import type { SharedAthlete } from "./reportData";
import { recipientStatus, rosterDigest, type StaffState } from "./staffBridge";

const athletes: SharedAthlete[] = ["Example Runner", "Example Keeper"].map(name => ({ name, followUp: false, testingAttempts: 0, workouts: 0 }));
const session: StaffState = {
  mode: "rehearsal", reminder: "Sample reminder", companyNumber: null, last4: "0121", deliveryStatus: "ready",
  canSend: true, stopped: false, replies: [],
};

describe("staff contact preview", () => {
  it("binds contact labels to the exact report order", async () => {
    const digest = await rosterDigest(athletes);
    const state: StaffState = { ...session, contacts: { rosterDigest: digest, rows: [
      { index: 0, playerContactStatus: "recorded", guardianContactStatus: "missing" },
      { index: 1, playerContactStatus: "placeholder", guardianContactStatus: "verified" },
    ] } };
    expect(recipientStatus(state, digest, 0)).toEqual({ player: "Player number on file", guardian: "No guardian contact on file" });
    expect(recipientStatus(state, digest, 1)).toEqual({ player: "Placeholder number", guardian: "Verified guardian contact" });
    expect(recipientStatus(state, await rosterDigest([...athletes].reverse()), 0)).toEqual({ player: "Unconfirmed", guardian: "Unconfirmed" });
    expect(recipientStatus(null, digest, 0)).toEqual({ player: "Unconfirmed", guardian: "Unconfirmed" });
    expect(recipientStatus(session, digest, 0)).toEqual({ player: "Unconfirmed", guardian: "Unconfirmed" });
  });
  it("treats missing or ambiguous contact entries as unconfirmed", async () => {
    const digest = await rosterDigest(athletes);
    const state: StaffState = { ...session, contacts: { rosterDigest: digest, rows: [
      { index: 0, playerContactStatus: "recorded", guardianContactStatus: "missing" },
      { index: 0, playerContactStatus: "missing", guardianContactStatus: "verified" },
    ] } };
    expect(recipientStatus(state, digest, 1)).toEqual({ player: "Unconfirmed", guardian: "Unconfirmed" });
    expect(recipientStatus(state, digest, 0)).toEqual({ player: "Unconfirmed", guardian: "Unconfirmed" });
  });
});
