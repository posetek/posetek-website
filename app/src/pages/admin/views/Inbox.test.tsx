import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("../../../lib/firebase", () => ({ auth: { currentUser: null }, cloud: { httpsCallable: vi.fn() } }));
import Inbox, { InboxPanel } from "./Inbox";
import { applyInboxItem, type InboxItem } from "../lib/inbox";
import { previewAction, previewInbox } from "../lib/inboxPreview";

const at = 1800000000000;
const coach: InboxItem = {
  id: "schedule-" + "a".repeat(64), source: "coach", organizationId: "club", organizationName: "Sample Club",
  teamId: "team", teamName: "Varsity", senderName: "Coach A", body: "Move Friday\nto Saturday.",
  state: "open", claimedBy: null, claimedAt: null, createdAt: at, completedAt: null, completedBy: null,
};
const director: InboxItem = {
  ...coach, id: "leader-" + "b".repeat(64), source: "director", teamId: null, teamName: null, senderName: "Dana", body: "Add Wednesdays.",
  createdAt: at + 10,
};
const claimedByOther: InboxItem = { ...director, state: "claimed", claimedBy: { uid: "staff-2", name: "Sam" }, claimedAt: at + 20 };
const claimedByMe: InboxItem = { ...coach, state: "claimed", claimedBy: { uid: "me", name: "Me" }, claimedAt: at + 30 };
const done: InboxItem = { ...director, state: "done", completedAt: at + 40, completedBy: "Sam" };

const panel = (view: "open" | "done", items: InboxItem[], truncated = false) =>
  renderToStaticMarkup(<InboxPanel view={view} me="me" list={{ items, truncated }}/>);
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(match => match[1]);

describe("Inbox list", () => {
  it("tags only the open requests that arrived after the newest one already seen", () => {
    const tagged = (html: string) => (html.match(/<span class="inbox-new">New<\/span>/g) ?? []).length;
    const open = (seenBefore?: number) => renderToStaticMarkup(<InboxPanel view="open" me="me" list={{ items: [director, coach], truncated: false }} seenBefore={seenBefore}/>);
    expect(tagged(open(at))).toBe(1);
    expect(open(at)).toContain('data-source="director">Director</span><span class="inbox-new">New</span>');
    expect(tagged(open(0))).toBe(2);
    expect(tagged(open(at + 10))).toBe(0);
    expect(tagged(open())).toBe(0);
    expect(tagged(renderToStaticMarkup(<InboxPanel view="done" me="me" list={{ items: [done], truncated: false }} seenBefore={0}/>))).toBe(0);
  });

  it("shows coach and director requests as the same card in one list", () => {
    const html = panel("open", [director, coach]);
    expect(html).toContain('<p class="inbox-item-where"><span class="inbox-tag" data-source="director">Director</span><span>Sample Club</span></p>');
    expect(html).toContain('<p class="inbox-item-where"><span class="inbox-tag" data-source="coach">Coach</span><span>Sample Club · Varsity</span></p>');
    expect(html.indexOf("Director")).toBeLessThan(html.indexOf("Coach A"));
    expect(html).toContain('<p class="inbox-item-body">Move Friday\nto Saturday.</p>');
    expect(html).toMatch(/<p class="inbox-item-meta">Coach A · <time dateTime="2027-01-15T08:00:00.000Z">/);
    expect(buttons(html)).toEqual(["Claim", "Complete", "Claim", "Complete"]);
    expect(html).not.toContain("Claimed by");
    expect(html).not.toContain("Showing the newest 200.");
  });

  it("offers Release and Complete on a request I claimed", () => {
    const html = panel("open", [claimedByMe]);
    expect(html).toContain('<span class="inbox-claim">Claimed by you</span>');
    expect(buttons(html)).toEqual(["Release", "Complete"]);
    expect(html).toContain('class="primary-cta"');
  });

  it("names whoever else claimed a request, with Complete and a quiet Release", () => {
    const html = panel("open", [claimedByOther]);
    expect(html).toContain('<span class="inbox-claim">Claimed by Sam</span>');
    expect(buttons(html)).toEqual(["Complete", "Release"]);
    expect(html).toContain('<button type="button" class="inbox-text-button">Release</button>');
  });

  it("shows who completed a done request, without actions", () => {
    const html = panel("done", [done, { ...coach, state: "done", completedAt: at + 50, completedBy: null }]);
    expect(html).toMatch(/<p class="inbox-item-meta inbox-item-done">Completed by Sam · <time/);
    expect(html).toMatch(/<p class="inbox-item-meta inbox-item-done">Completed · <time/);
    expect(buttons(html)).toEqual([]);
  });

  it("has a short empty state for each tab and notes a truncated list", () => {
    expect(panel("open", [])).toBe('<p class="inbox-empty">Nothing open.</p>');
    expect(panel("done", [])).toBe('<p class="inbox-empty">Nothing done yet.</p>');
    expect(panel("open", [coach], true)).toContain('<p class="inbox-note">Showing the newest 200.</p>');
    expect(renderToStaticMarkup(<InboxPanel view="open" me="me"/>)).toBe('<p role="status">Loading…</p>');
  });
});

describe("Inbox page", () => {
  it("opens on Open with a plain heading and no description", () => {
    const html = renderToStaticMarkup(<Inbox uid="me"/>);
    expect(html).toContain("<h1>Inbox</h1></div>");
    expect(html).not.toMatch(/<h1>Inbox<\/h1><p/);
    expect(html).toContain('role="tab" aria-selected="true" aria-controls="inbox-panel-open" tabindex="0">Open</button>');
    expect(html).toContain(">Done</button>");
    expect(html).toContain(">Refresh</button>");
    expect(html).toContain('<p role="status">Loading…</p>');
  });

  it("shows three sample requests in preview with the open count", () => {
    const html = renderToStaticMarkup(<Inbox preview uid="preview-admin"/>);
    expect(html).toContain('Open <span class="inbox-count">3</span>');
    expect(html.match(/<li class="inbox-item"/g)).toHaveLength(3);
    expect(html.match(/data-source="coach"/g)).toHaveLength(1);
    expect(html.match(/data-source="director"/g)).toHaveLength(2);
    expect(html).toContain("Claimed by Sam");
    expect(html).toContain("Claimed by you");
    expect(buttons(html)).toEqual(["Refresh", "Done", "Claim", "Complete", "Complete", "Release", "Release", "Complete"]);
  });
});

describe("Inbox updates", () => {
  const lists = { open: { items: [director, coach], truncated: false }, done: { items: [done], truncated: false } };

  it("replaces a claimed item in place and moves a completed one to Done, newest first", () => {
    const claimed = { ...coach, state: "claimed" as const, claimedBy: { uid: "me", name: "Me" }, claimedAt: at + 60 };
    expect(applyInboxItem(lists, claimed).open?.items).toEqual([director, claimed]);
    const completed = { ...coach, state: "done" as const, completedAt: at + 70, completedBy: "Me" };
    const next = applyInboxItem(lists, completed);
    expect(next.open?.items).toEqual([director]);
    expect(next.done?.items).toEqual([completed, done]);
    expect(applyInboxItem({ open: lists.open }, completed)).toEqual({ open: { items: [director], truncated: false } });
  });

  it("follows the server's rules in preview", () => {
    const me = { uid: "me", name: "Me" };
    expect(previewAction(coach, "claim", me, at + 1)).toMatchObject({ state: "claimed", claimedBy: me, claimedAt: at + 1 });
    expect(() => previewAction(claimedByOther, "claim", me, at + 1)).toThrow("Sam already claimed this.");
    expect(previewAction(claimedByOther, "release", me, at + 1)).toMatchObject({ state: "open", claimedBy: null, claimedAt: null });
    expect(previewAction(claimedByOther, "complete", me, at + 1)).toMatchObject({ state: "done", completedAt: at + 1, completedBy: "Me" });
    expect(previewAction(done, "release", me, at + 1)).toBe(done);
    const sample = previewInbox("me");
    expect(sample.open.items.map(item => [item.source, item.state, item.claimedBy?.uid ?? null]))
      .toEqual([["coach", "open", null], ["director", "claimed", "sample-staff"], ["director", "claimed", "me"]]);
    expect(sample.done.items).toEqual([]);
  });
});
