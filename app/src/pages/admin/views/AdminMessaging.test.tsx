import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClubContext } from "../../../lib/organization-data";
import type { AccountLoad } from "../lib/useAccountLoad";
import type { ParentReply } from "../../coach-reminders/reminders";

const mocks = vi.hoisted(() => ({
  load: vi.fn<(loader: () => Promise<unknown>) => { state: AccountLoad<unknown>; refresh: () => void }>(),
  clubCall: vi.fn(),
  getClubContext: vi.fn(),
}));
vi.mock("../../../lib/firebase", () => ({ auth: { currentUser: { uid: "test-admin" } } }));
vi.mock("../../../lib/organization-data", () => ({ clubCall: mocks.clubCall, getClubContext: mocks.getClubContext }));
vi.mock("../lib/useAccountLoad", () => ({ useAccountLoad: mocks.load }));

import AdminMessaging from "./AdminMessaging";
import { ConsentForm, GuardianConsent, ManagerReplyInbox, ReplyInbox } from "../../coach-reminders/ReminderAdmin";
import { guardianPermissionRoute, permissionChange, reviewableRequest, vacavilleId } from "../../coach-reminders/reminders";

const org = { id: vacavilleId, name: "Vacaville United", schemaVersion: 2 };
const context: ClubContext = {
  role: "admin", organizations: [org], organization: org, invitations: [], players: [],
  teams: [{ id: "blue", name: "Blue team", organizationId: org.id, coachUIDs: ["casey"], playerIds: [] }],
  staff: [{ userUID: "casey", firstName: "Casey", lastName: "Coach", email: "", role: "coach", status: "active", teamIds: ["blue"] }],
};
const pending: ParentReply = { id: "pending", body: "Pending household question", receivedAt: 1, teamIds: ["blue"] };
const forwarded: ParentReply = { id: "forwarded", body: "Forwarded household question", receivedAt: 2, forwardedCoachUid: "casey", forwardedTeamId: "blue" };
const ready = (data: unknown) => ({ state: { kind: "ready" as const, data }, refresh: vi.fn() });
const renderPage = (query = "", preview = false) => renderToStaticMarkup(
  <MemoryRouter initialEntries={["/admin/messaging" + query]}><AdminMessaging preview={preview} /></MemoryRouter>,
);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.load.mockReturnValue({ state: { kind: "loading" }, refresh: vi.fn() });
});

describe("organization admin messaging", () => {
  it.each([
    ["SpFRNYcw6BjuGPDXKeFT", "Fremont Rush"],
    ["cfXVQEf8khdMOTCq1jEC", "James Logan"],
  ])("scopes navigation, permissions and replies to %s", async (id, name) => {
    const scope = {
      ...context, organization: { ...org, id, name },
      teams: [...context.teams, { ...context.teams[0], organizationId: id, id: "red", name: "Red team" }],
    };
    mocks.load.mockReturnValueOnce(ready(scope));
    const html = renderPage("?orgId=" + id);
    expect(html).toContain(`value="${id}" selected=""`);
    expect(html).toContain("Refresh inbox");
    expect(html).toContain("Guardian SMS permissions");
    expect(html.match(/href="[^"]+"/g)).toEqual([
      `href="/admin/messaging?orgId=${id}"`,
      `href="/admin/messaging?orgId=${id}&amp;section=forwarded"`,
      `href="/admin/messaging?orgId=${id}&amp;section=plan"`,
    ]);
    await mocks.load.mock.calls[0][0]();
    expect(mocks.getClubContext).toHaveBeenCalledWith(id);
    mocks.clubCall.mockResolvedValueOnce({ replies: [pending, { ...pending, id: "staff", staffTest: true }] });
    expect(await mocks.load.mock.calls[1][0]()).toEqual({ replies: [pending] });
    expect(mocks.clubCall).toHaveBeenCalledWith("listAdminParentReplies", { organizationId: id });
    const consent = renderToStaticMarkup(<GuardianConsent context={scope} />);
    expect(consent).toContain("Red team");
    expect(consent).not.toContain("Blue team");
    mocks.load.mockReturnValueOnce(ready({ replies: [pending] }));
    const forwarding = renderToStaticMarkup(<ReplyInbox context={scope} />);
    expect(forwarding).toContain("Verify this household");
    expect(forwarding).not.toMatch(/Blue team|Casey Coach/);
    expect(renderPage("?orgId=" + id + "&section=plan")).toContain(name + " Admin reviews");
    expect(renderToStaticMarkup(<ManagerReplyInbox context={{ ...scope, role: "manager" }} />)).toContain("Parent inbox");
  });

  it("shows phone-only evidence while keeping both approval routes closed", () => {
    const phoneVerification = { guardianName: "Example Parent", relationship: "legalGuardian" as const,
      consentedAt: 1772208894123, disclosureVersion: "guardian-phone-sms-v1", evidenceRef: "guardian-phone/" + "f".repeat(64) };
    const scope = { organizationId: vacavilleId, teamId: "blue", playerId: "sample" };
    const route = { state: "unreviewed" as const, phoneVerification, enrollmentOnly: true, pendingReview: true };
    for (const model of [route, { ...route, pendingReview: false }, { ...route, enrollmentOnly: false },
      { ...route, phoneVerification: { ...phoneVerification, disclosureVersion: "other" } }]) {
      mocks.load.mockReturnValueOnce(ready(model));
      const html = renderToStaticMarkup(<ConsentForm {...scope} role="admin" />);
      expect(html.includes("Example Parent")).toBe(model === route);
      if (model === route) expect(html).toMatch(/Legal guardian.*guardian-phone\/f{64}.*guardian-phone-sms-v1/);
      expect(html).not.toMatch(/Approve guardian request|Record verified opt-in|Guardian account/);
    }
  });

  it("approves only the exact reviewed phone request and protects holds against stale changes", () => {
    const phoneVerification = { guardianName: "Example Parent", relationship: "parent" as const,
      consentedAt: 1772208894123, disclosureVersion: "guardian-phone-sms-v1", evidenceRef: "guardian-phone/" + "b".repeat(64) };
    const scope = { organizationId: vacavilleId, teamId: "blue", playerId: "sample" };
    const route = { state: "unreviewed" as const, phoneVerification,
      revision: "b".repeat(64), pendingReview: true, last4: "0101" };
    mocks.load.mockReturnValueOnce(ready(route));
    const html = renderToStaticMarkup(<ConsentForm {...scope} role="admin" />);
    expect(html).toContain("Approve verified phone request");
    expect(html).toContain("Example Parent");
    expect(html).not.toMatch(/Record verified opt-in|Guardian account/);
    const form = new FormData();
    form.set("choice", "phone");
    form.set("suffix", route.last4);
    form.set("guardianUid", "forged");
    form.set("guardian", "forged");
    for (const name of ["guardianVerified", "consentVerified", "holdsReviewed"]) {
      expect(permissionChange(route, form, vacavilleId)).toBeNull();
      form.set(name, "on");
    }
    for (const patch of [{ revision: undefined }, { revision: "f".repeat(64) }, { last4: "9999" }, { enrollmentOnly: true },
      { pendingReview: false }, { state: "held" as const }, { state: "revoked" as const }, { phoneVerification: undefined },
      { phoneVerification: { ...phoneVerification, evidenceRef: "guardian-sms/forged" } },
      { phoneVerification: { ...phoneVerification, disclosureVersion: "other" } }])
      expect(permissionChange({ ...route, ...patch }, form, vacavilleId)).toBeNull();
    expect(permissionChange(route, form, vacavilleId)).toEqual({ state: "approved", expectedRevision: route.revision,
      expectedLast4: "0101", guardianLabel: phoneVerification.guardianName, unlinkedGuardian: true, relationship: "parent",
      consentedAt: phoneVerification.consentedAt, evidenceRef: phoneVerification.evidenceRef, digitalEvidenceRef: phoneVerification.evidenceRef,
      guardianVerified: true, consentVerified: true, holdsReviewed: true });
    for (const state of ["held", "revoked"]) {
      form.set("choice", state);
      expect(permissionChange(route, form, vacavilleId)).toEqual({ state, expectedRevision: route.revision });
      expect(permissionChange({ ...route, revision: null }, form, vacavilleId)).toEqual({ state, expectedRevision: null });
    }
  });

  it("binds digital review to the current guardian and preserves the exact consent instant", async () => {
    const pendingRequest = { guardianName: "Test Parent", guardianUid: "parent", consentedAt: 1772208894123,
      disclosureVersion: "guardian-workout-sms-v1", evidenceRef: "guardian-sms/fixture" };
    const route = { state: "unreviewed" as const, digitalRequired: true, pendingRequest, linkedGuardianUids: ["parent"], last4: "0101" };
    const scope = { organizationId: vacavilleId, teamId: "blue", playerId: "sample" };
    mocks.load.mockReturnValueOnce(ready(route));
    const html = renderToStaticMarkup(<ConsentForm {...scope} role="admin" />);
    expect(html).toContain("Approve guardian request after review");
    expect(html).not.toContain("Record verified opt-in");
    const form = new FormData();
    form.set("choice", "digital");
    form.set("suffix", "0101");
    expect(reviewableRequest(route)).toEqual(pendingRequest);
    const enrollment = { ...route, enrollmentOnly: true };
    for (const pendingReview of [true, false]) {
      mocks.load.mockReturnValueOnce(ready({ ...enrollment, pendingRequest: undefined, pendingReview }));
      const notice = renderToStaticMarkup(<ConsentForm {...scope} role="admin" />);
      expect(notice.includes("Guardian request received.")).toBe(pendingReview);
      expect(notice).toContain("Approval and team texts are unavailable.");
      expect(notice).not.toMatch(/Approve guardian request|Record verified opt-in|No request/i);
      expect(notice).toContain("Hold reminders");
      expect(notice).toContain("Revoke permission");
    }
    for (const name of ["guardianVerified", "consentVerified", "holdsReviewed"]) {
      expect(permissionChange(route, form, vacavilleId)).toBeNull();
      form.set(name, "on");
    }
    form.set("guardianUid", "forged");
    form.set("date", "2026-01-01");
    expect(permissionChange(enrollment, form, vacavilleId)).toBeNull();
    const approved = permissionChange(route, form, vacavilleId);
    expect(approved).toEqual({ state: "approved", expectedLast4: "0101", guardianUid: "parent",
      guardianLabel: "Test Parent", consentedAt: 1772208894123, evidenceRef: "guardian-sms/fixture",
      digitalEvidenceRef: "guardian-sms/fixture", guardianVerified: true, consentVerified: true, holdsReviewed: true });
    expect(permissionChange({ ...route, state: "held" }, form, vacavilleId)).toBeNull();
    expect(permissionChange({ ...route, last4: "0102" }, form, vacavilleId)).toBeNull();
    expect(permissionChange({ ...route, linkedGuardianUids: ["someone-else"] }, form, vacavilleId)).toBeNull();
    expect(permissionChange({ ...route, pendingRequest: undefined }, form, vacavilleId)).toBeNull();
    await guardianPermissionRoute(scope).save(approved!);
    expect(mocks.clubCall).toHaveBeenCalledWith("setParentReminderRoute", { ...scope, ...approved });
  });

  it.each([
    { organizationId: vacavilleId, digitalRequired: undefined, manual: true },
    { organizationId: vacavilleId, digitalRequired: true, manual: false },
    { organizationId: "SpFRNYcw6BjuGPDXKeFT", digitalRequired: undefined, manual: false },
    { organizationId: "cfXVQEf8khdMOTCq1jEC", digitalRequired: undefined, manual: false },
  ])("limits manual approval to legacy Vacaville ($organizationId, digitalRequired=$digitalRequired)", ({ organizationId, digitalRequired, manual }) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ choice: "approved", guardian: "Parent", date: "2026-01-01T10:45",
      reference: "form-01", suffix: "0101", guardianVerified: "on", consentVerified: "on", holdsReviewed: "on" })) form.set(key, value);
    const route = { state: "unreviewed" as const, last4: "0101", digitalRequired };
    mocks.load.mockReturnValueOnce(ready(route));
    const html = renderToStaticMarkup(<ConsentForm organizationId={organizationId} teamId="blue" playerId="sample" role="admin" />);
    expect(html.includes("Record verified opt-in")).toBe(manual);
    expect(html).toContain("Hold reminders");
    expect(html).toContain("Revoke permission");
    expect(permissionChange({ ...route, enrollmentOnly: true }, form, organizationId)).toBeNull();
    const change = permissionChange(route, form, organizationId);
    if (manual) expect(change).toMatchObject({ guardianLabel: "Parent", evidenceRef: "form-01", unlinkedGuardian: true });
    else expect(change).toBeNull();
    form.set("reference", "guardian-sms/fixture");
    expect(permissionChange(route, form, organizationId)).toBeNull();
    form.set("reference", "guardian-phone/" + "c".repeat(64));
    expect(permissionChange(route, form, organizationId)).toBeNull();
    form.set("choice", "held");
    expect(permissionChange(route, form, organizationId)).toEqual({ state: "held" });
    form.set("choice", "revoked");
    expect(permissionChange(route, form, organizationId)).toEqual({ state: "revoked" });
  });

  it("binds permission reads and changes to the team reviewed by the administrator", async () => {
    const scope = { organizationId: "SpFRNYcw6BjuGPDXKeFT", teamId: "red", playerId: "fixture-player" };
    const route = guardianPermissionRoute(scope);
    await route.load();
    await route.save({ state: "approved", teamId: "new-team", organizationId: vacavilleId });
    expect(mocks.clubCall.mock.calls).toEqual([
      ["getParentReminderRoute", scope],
      ["setParentReminderRoute", { ...scope, state: "approved" }],
    ]);
  });

  it("rejects even another supported club when it differs from the selected organization", () => {
    mocks.load.mockReturnValueOnce(ready(context));
    expect(renderPage("?orgId=SpFRNYcw6BjuGPDXKeFT")).toContain("need Fremont Rush messaging access");
    expect(mocks.load).toHaveBeenCalledTimes(1);
  });

  it.each(["?orgId=", "?orgId=__proto__", "?orgId=" + vacavilleId + "&orgId=SpFRNYcw6BjuGPDXKeFT"])(
    "does not read private content for an ambiguous or unsupported selection %s", query => {
      expect(renderPage(query)).toContain("Choose an organization");
      expect(mocks.load).not.toHaveBeenCalled();
    });

  it("does not expose enrollment or forwarding directly to coaches", () => {
    const coach = { ...context, role: "coach" as const };
    expect(renderToStaticMarkup(<GuardianConsent context={coach} />)).toBe("");
    expect(renderToStaticMarkup(<ReplyInbox context={coach} />)).toBe("");
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("opens the parent inbox only for a supported manager in the club workspace", () => {
    const render = (scope: ClubContext) => renderToStaticMarkup(<ManagerReplyInbox context={scope}/>);
    expect(render({ ...context, role: "manager" })).toContain("Parent inbox");
    expect(render({ ...context, role: "manager", organization: { ...org, id: "other-club" } })).toBe("");
    expect(render({ ...context, role: "coach" })).toBe("");
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("links each primary view to Vacaville and marks only the current location", () => {
    const base = "/admin/messaging?orgId=" + vacavilleId;
    for (const [section, label] of [["", "Inbox"], ["forwarded", "Forwarded replies"], ["plan", "Texting plan"]]) {
      const html = renderPage("?orgId=" + vacavilleId + (section ? "&section=" + section : ""), true);
      const links = [...html.matchAll(/<a\b([^>]*)>(Inbox|Forwarded replies|Texting plan)<\/a>/g)];
      expect(links.map(match => match[2])).toEqual(["Inbox", "Forwarded replies", "Texting plan"]);
      expect(links.filter(match => match[1].includes('aria-current="page"')).map(match => match[2])).toEqual([label]);
      expect(links.map(match => match[1].match(/href="([^"]+)"/)?.[1])).toEqual([
        base, base + "&amp;section=forwarded", base + "&amp;section=plan",
      ]);
    }
  });

  it("offers an explicit switch from another club without reading a Vacaville conversation", () => {
    const html = renderPage("?orgId=other-club&section=forwarded");
    expect(html).toContain("Open Vacaville messaging");
    expect(html).toContain('href="/admin/messaging?orgId=' + vacavilleId + '"');
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it.each(["inbox", "forwarded"])("keeps private %s conversations out of the local preview", section => {
    expect(renderPage("?section=" + section, true)).toContain("available after admin sign-in");
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("requires the returned club and an admin or manager role before requesting replies", async () => {
    for (const gate of [{ ...context, role: "coach" }, { ...context, organization: { ...org, id: "other" } }, { ...context, organization: null }]) {
      mocks.load.mockClear().mockReturnValueOnce(ready(gate));
      expect(renderPage()).toContain("need Vacaville messaging access");
      expect(mocks.load).toHaveBeenCalledTimes(1);
      await mocks.load.mock.calls[0][0]();
      expect(mocks.getClubContext).toHaveBeenCalledWith(vacavilleId);
      expect(mocks.clubCall).not.toHaveBeenCalled();
    }
  });

  it.each(["admin", "manager"])("exposes the inbox and permission disclosure to the authorized %s", role => {
    mocks.load.mockReturnValueOnce(ready({ ...context, role }));
    const html = renderPage("?section=unknown");
    expect(html).toContain("Refresh inbox");
    expect(html).toContain("Guardian SMS permissions");
    expect(html).not.toContain("Refresh forwarded replies");
  });

  it("keeps private account errors distinct from an empty inbox", () => {
    mocks.load.mockReturnValueOnce({ state: { kind: "error", message: "Access denied." }, refresh: vi.fn() });
    const html = renderPage();
    expect(html).toContain('role="alert"');
    expect(html).toContain("Access denied.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("No parent replies");
  });
});

async function renderReplies(replies: ParentReply[], forwardedOnly: boolean, nextCursor?: string) {
  const inbox = <ReplyInbox context={context} forwardedOnly={forwardedOnly} />;
  renderToStaticMarkup(inbox);
  mocks.clubCall.mockResolvedValueOnce({ replies, nextCursor });
  const data = await mocks.load.mock.lastCall![0]();
  expect(mocks.clubCall).toHaveBeenCalledWith("listAdminParentReplies", { organizationId: vacavilleId });
  mocks.load.mockReturnValueOnce(ready(data));
  return renderToStaticMarkup(inbox);
}

describe("parent reply history", () => {
  it("keeps staff test replies in the inbox without forwarding or household details", async () => {
    const html = await renderReplies([{ ...pending, staffTest: true, parentLabel: "Demo Player · Staff test",
      context: [{ campaignId: "previous", teamId: "blue", teamName: "Blue team", createdAt: 1, body: "Household reminder" }],
    }], false);
    expect(html).toContain("Demo Player · Staff test");
    expect(html).toContain(pending.body);
    expect(html).toContain("Staff only");
    expect(html).not.toMatch(/Forward to coach|Verify this household|Household reminder|<form/);
  });

  it("shows pending replies with a forwarding action and identifies previously forwarded replies in the inbox", async () => {
    const html = await renderReplies([pending, forwarded], false);
    expect(html).toContain(pending.body);
    expect(html).toContain("Forward to coach");
    expect(html).toContain(forwarded.body);
    expect(html).toContain("Casey Coach");
    expect(html).toContain("Blue team");
  });

  it("filters pending replies out of forwarded history and identifies the recipient without offering another send", async () => {
    const html = await renderReplies([pending, forwarded], true);
    expect(html).not.toContain(pending.body);
    expect(html).not.toContain("Forward to coach");
    expect(html).toContain(forwarded.body);
    expect(html).toContain("Casey Coach");
    expect(html).toContain("Blue team");
  });

  it("preserves Older replies when a page has no forwarded matches", async () => {
    const html = await renderReplies([pending], true, "older-next");
    expect(html).not.toContain(pending.body);
    expect(html).toContain("No forwarded replies on this page.");
    expect(html).toContain(">Older replies</button>");
  });
});

it("shows the published pilot estimate as a monthly base for one number and 360 billed segments", () => {
  const html = renderPage("?section=plan");
  expect(mocks.load).not.toHaveBeenCalled();
  expect(html).toContain("Handset test · 1 sent / 1 received");
  expect(html).toContain("Club pilot · 300 sent / 60 received");
  expect(html).toContain("Larger rollout · 1,000 sent / 200 received");
  const amounts = [...html.matchAll(/<tr><th scope="row"><a href="[^"]+">([^<]+)<\/a><\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><td><strong>([^<]+)<\/strong>/g)];
  expect(amounts.map(row => row.slice(1))).toEqual([
    ["Telnyx", "$1.10", "$0.0055", "$3.08"],
    ["SignalWire", "$0.80", "$0.0068", "$3.25"],
    ["Twilio", "$2.15", "$0.0083", "$5.14"],
  ]);
  expect(html).toContain("exclude carrier fees and taxes");
  expect(html).toContain("Rates published Nov 27, 2026");
});

it("points admins to the live team availability check", () => {
  const html = renderPage("?section=plan");
  expect(html).toContain("<dt>Provider</dt><dd>Telnyx</dd>");
  expect(html).toContain("check its current status");
});
