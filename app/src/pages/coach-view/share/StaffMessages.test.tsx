import { renderToStaticMarkup } from "react-dom/server";
import { ReportMessages, StaffMessages } from "./StaffMessages";
import { describe, expect, it } from "vitest";
import type { SharedAthlete } from "./reportData";
import { demoThread, recipientStatus, rosterDigest, type StaffState } from "./staffBridge";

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

describe("coach conversations", () => {
  it("opens the roster without turning the unsent reminder into prior history", () => {
    const html = renderToStaticMarkup(<StaffMessages athletes={athletes} player={undefined} onSelect={() => {}}/>);
    expect(html).toContain('aria-label="Messaging roster"');
    expect(html).toContain('aria-label="Open conversation with Demo Player"');
    for (const athlete of athletes) expect(html).toContain('Open conversation with ' + athlete.name);
    expect(html).not.toContain('aria-label="Selected conversation"');
    expect(html).not.toContain('>Simulate reminder<');
    expect(demoThread(session)).toEqual([]);
  });

  it("shows an outgoing request at its claim time and only explicitly forwarded replies", () => {
    const state: StaffState = {
      ...session, mode: "live", deliveryStatus: "accepted", requestedAt: 1000,
      replies: [
        { id: "hidden", body: "Admin only", receivedAt: 2000, forwarded: false },
        { id: "keyword", body: "STOP", receivedAt: 3000, forwarded: true, command: "STOP" },
        { id: "shown", body: "Thanks", receivedAt: 4000, forwarded: true },
      ],
    };
    expect(demoThread(state)).toEqual([
      { key: "staff-reminder", source: "outgoing", body: session.reminder, label: "Reminder requested", at: 1000 },
      { key: "reply-shown", source: "forwarded", body: "Thanks", label: "Forwarded by Vacaville Admin", at: 4000 },
    ]);
    expect(demoThread({ ...state, mode: "rehearsal", requestedAt: null })[0]).toMatchObject({ label: "Simulated reminder", at: undefined });
    expect(demoThread({ ...state, deliveryStatus: "failed" })[0].label).toEqual("Reminder requested");
  });

  it("keeps team records out of personal history in generic and authenticated layouts", () => {
    const html = renderToStaticMarkup(<ReportMessages athletes={athletes} player={1} onSelect={() => {}}>
      <p>One reviewed team notice</p>
    </ReportMessages>);
    const thread = html.split('aria-label="Selected conversation"')[1];
    expect(thread).toContain("Example Keeper");
    expect(thread).toContain("Recipient unconfirmed");
    expect(thread).toContain("No messages yet");
    expect(thread).not.toContain("One reviewed team notice");
    expect(html).toContain("<summary>Team messages</summary>");
    expect(html).not.toContain("Demo Player");
    expect(html).not.toContain("Open staff messaging");
  });
});
