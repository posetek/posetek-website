import { renderToStaticMarkup } from "react-dom/server";
import { latestStaffPreview, ReportConversation, StaffFollowUp, StaffTextPanel } from "./StaffMessages";
import { followUpSelection } from "./CompactFollowUp";
import { describe, expect, it } from "vitest";
import type { SharedAthlete } from "./reportData";
import { demoThread, recipientStatus, rosterDigest, staffSendReady, type StaffState } from "./staffBridge";

const athletes: SharedAthlete[] = ["Example Runner", "Example Keeper"].map(name => ({ name, followUp: false, testingAttempts: 0, workouts: 0 }));
const session: StaffState = {
  mode: "rehearsal", reminder: "Sample reminder", companyNumber: null, last4: "0121", deliveryStatus: "ready",
  canSend: true, stopped: false, replies: [],
};

function followUp(player: number | "demo") {
  return renderToStaticMarkup(<StaffFollowUp team={{ athletes, club: "School", team: "Varsity", asOf: "" }}
    initialSelection={followUpSelection(athletes.map(a => a.name), player, true)} onMessageOpen={() => {}}/>);
}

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
  it("only shows the fixed staff text once the connected staff session can supply its state", () => {
    const html = followUp("demo");
    expect(html).toContain("Open the connected staff report");
    expect(html).toContain("Open staff messaging");
    expect(html).not.toMatch(/Messaging roster|Simulate reminder|Send staff text/);
    expect(demoThread(session)).toEqual([]);
  });

  it("previews the latest linked staff message and labels forwarded rehearsal replies separately from live replies", () => {
    const claimed = { ...session, deliveryStatus: "accepted" as const, requestedAt: 1000 };
    expect(latestStaffPreview(session)).toBeUndefined();
    expect(latestStaffPreview(claimed)).toBe("Rehearsal · Simulated reminder · Sample reminder");
    const replies = [{ id: "forwarded", body: "Thanks!", receivedAt: 2000, forwarded: true },
      { id: "later-private", body: "Held by admin", receivedAt: 3000, forwarded: false }];
    expect(latestStaffPreview({ ...claimed, replies })).toBe("Rehearsal · Admin forwarded · Thanks!");
    expect(latestStaffPreview({ ...claimed, mode: "live", replies })).toBe("Live staff text · Admin forwarded · Thanks!");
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

  it("keeps the family contact screen distinct from the fixed staff recipient and aggregate records", () => {
    const html = followUp(1);
    expect(html).toContain("Guardian contact");
    expect(html).toContain("Family messaging is held");
    expect(html).not.toMatch(/Messaging roster|Staff rehearsal|Send staff text/);
    const plain = renderToStaticMarkup(<ReportConversation/>);
    expect(plain).toContain("Individual contact details and conversation history are unavailable");
    expect(plain).not.toMatch(/Demo Player|Open staff messaging/);
  });
});


describe("the staff handset send panel", () => {
  const gates = { staffConsent: true, senderApproved: true, credentialConfigured: true, liveEnabled: true };
  const live: StaffState = { ...session, mode: "live", companyNumber: "+12025550111", liveReadiness: gates };
  const panel = (state: StaffState) => renderToStaticMarkup(<StaffTextPanel state={state} blocked={false} onSend={() => {}}/>);

  it("shows the fixed live draft even after a completed rehearsal and labels that receipt separately", () => {
    const html = panel({ ...session, deliveryStatus: "accepted", requestedAt: 2000, canSend: false, liveReadiness: {
      staffConsent: false, senderApproved: true, credentialConfigured: false, liveEnabled: false,
    } });
    const [real, simulated] = html.split('aria-label="Staff rehearsal"');
    expect(real).toContain(session.reminder);
    expect(real).toContain("Waiting for staff consent and the sending credential.");
    expect(real).toContain('disabled="">Send staff text</button>');
    expect(real).not.toContain("Simulated reminder");
    expect(simulated).toContain("Simulated reminder");
    expect(simulated).not.toContain("Simulate reminder</button>");
  });

  it("permits a fresh live click only with current readiness, no earlier claim and every independent gate", () => {
    expect(staffSendReady(live, "live")).toBe(true);
    expect(panel(live)).toContain('type="button">Send staff text</button>');
    expect(panel(live)).not.toContain("Simulate reminder");
    for (const key of Object.keys(gates)) {
      expect(staffSendReady({ ...live, liveReadiness: { ...gates, [key]: false } }, "live")).toBe(false);
    }
    for (const unavailable of [{ ...live, liveReadiness: undefined }, { ...live, canSend: false }, { ...live, stopped: true }, session]) {
      expect(staffSendReady(unavailable, "live")).toBe(false);
    }
    expect(staffSendReady(live, "rehearsal")).toBe(false);
    expect(staffSendReady(session, "rehearsal")).toBe(true);
  });

  it("shows actual live receipt states without displaying a second send action", () => {
    for (const [deliveryStatus, label] of Object.entries({ accepted: "Accepted by Telnyx", sent: "Sent to carrier", delivered: "Delivered", unknown: "Delivery unconfirmed" }) as [StaffState["deliveryStatus"], string][]) {
      const html = panel({ ...live, deliveryStatus, requestedAt: 2000, canSend: false });
      expect(html).toContain(label);
      expect(html).toContain('dateTime="1970-01-01T00:00:02.000Z"');
      expect(html).not.toContain(">Send staff text</button>");
      expect(html).not.toContain("Rehearsal");
    }
  });
});
