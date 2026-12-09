import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { call, callable } = vi.hoisted(() => ({ call: vi.fn(), callable: vi.fn() }));
vi.mock("../../lib/firebase", () => ({ auth: { currentUser: { uid: "leader" } }, cloud: { httpsCallable: callable } }));
import LeaderChangeRequest from "./LeaderChangeRequest";
import { submitLeaderRequest } from "./leaderRequests";

const input = { organizationId: "club", teamId: "u12", requestId: "6f1c2d3e-4b5a-4c6d-8e7f-a0b1c2d3e4f5", body: "Move U12 Girls to Thursdays." };
const echo = { id: "leader-" + "a".repeat(64), organizationId: "club", teamId: "u12", body: input.body, createdAt: 1800000000000 };

describe("director change box", () => {
  it("renders the shared form as one bar with the director's words", () => {
    const html = renderToStaticMarkup(<LeaderChangeRequest uid="leader" organizationId="club" teamId="u12"/>);
    expect(html).toMatch(/^<div class="leader-panel leader-change-request"><form class="cr-schedule-request cr-request-bar">/);
    expect(html).toContain(">Want something changed?</label>");
    expect(html).toContain('placeholder="Tell us. Example: move U12 Girls to Thursdays in January."');
    expect(html).toContain(">Send</button>");
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("<p");
    expect(html).not.toMatch(/<textarea[^>]* disabled=""/);
  });

  it("keeps the draft across team switches, scoping its request id and the send to the team shown", async () => {
    type Form = ReactElement<{ scope?: string; submit(requestId: string, body: string): Promise<void> }>;
    const form = (teamId: string | null) =>
      (LeaderChangeRequest({ uid: "leader", organizationId: "club", teamId }) as ReactElement<{ children: Form }>).props.children;
    // Same key: React keeps the one form (and its typed text) mounted while the team changes.
    expect(form("u14").key).toBe(form("u12").key);
    expect(form(null).key).toBe(form("u12").key);
    expect([form("u12").props.scope, form("u14").props.scope, form(null).props.scope]).toEqual(["u12", "u14", ""]);
    callable.mockReset().mockReturnValue(call);
    call.mockReset().mockResolvedValueOnce({ data: { request: { ...echo, teamId: "u14" } } });
    await form("u14").props.submit(input.requestId, input.body);
    expect(call).toHaveBeenCalledWith({ ...input, teamId: "u14" });
  });

  it("is disabled in Admin preview with a short reason", () => {
    const html = renderToStaticMarkup(<LeaderChangeRequest uid="leader" organizationId="club" teamId={null} adminPreview/>);
    expect(html).toMatch(/<textarea[^>]* disabled=""/);
    expect(html).toContain('<button type="submit" disabled="">Send</button>');
    expect(html).toContain("Preview only");
  });
});

describe("submitLeaderRequest", () => {
  beforeEach(() => { call.mockReset(); callable.mockReset().mockReturnValue(call); });

  it("sends the shown team and accepts the matching echo", async () => {
    call.mockResolvedValueOnce({ data: { request: echo } });
    await expect(submitLeaderRequest(input)).resolves.toEqual(echo);
    expect(callable).toHaveBeenCalledWith("submitOrganizationLeaderRequest");
    expect(call).toHaveBeenCalledWith(input);
  });

  it("omits teamId when no team is shown and expects a null team back", async () => {
    call.mockResolvedValueOnce({ data: { request: { ...echo, teamId: null } } });
    await submitLeaderRequest({ ...input, teamId: null });
    expect(call).toHaveBeenCalledWith({ organizationId: "club", requestId: input.requestId, body: input.body });
  });

  it("rejects an echo that does not match what was sent", async () => {
    for (const request of [undefined, { ...echo, id: "" }, { ...echo, body: "Other" }, { ...echo, organizationId: "other" },
      { ...echo, teamId: "u14" }, { ...echo, teamId: null }]) {
      call.mockResolvedValueOnce({ data: { request } });
      await expect(submitLeaderRequest(input)).rejects.toThrow("Request not confirmed");
    }
  });
});
