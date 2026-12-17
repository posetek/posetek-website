import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScheduleChangeRequest } from "./ScheduleChangeRequest";
import { requestFor } from "./requestForm";

// Captured from the coach form before it became the shared form (main a3faff74).
const COACH_LIVE = '<details class="cr-schedule-request"><summary>Request a schedule change</summary><form><p>PoseTek staff review your request before changing the team schedule.</p><label for="_R_0_">What would you like to change?</label><textarea id="_R_0_" rows="3" maxLength="1200" required="" placeholder="Include the date, the workout and what should change."></textarea><button type="submit" disabled="">Send request</button></form></details>';
const COACH_DEMO = '<details class="cr-schedule-request"><summary>Request a schedule change</summary><form><p>Try a request for this sample team. This preview stays in your browser.</p><label for="_R_0_">What would you like to change?</label><textarea id="_R_0_" rows="3" maxLength="1200" required="" placeholder="Include the date, the workout and what should change."></textarea><button type="submit" disabled="">Preview request</button></form></details>';

describe("shared request form", () => {
  it("keeps the coach page and public reader markup and wording unchanged by default", () => {
    expect(renderToStaticMarkup(<ScheduleChangeRequest submit={async () => {}}/>)).toBe(COACH_LIVE);
    expect(renderToStaticMarkup(<ScheduleChangeRequest/>)).toBe(COACH_DEMO);
  });

  it("renders an always-open bar with overridden words and no collapsed summary", () => {
    const html = renderToStaticMarkup(<ScheduleChangeRequest layout="bar" submit={async () => {}} copy={{
      intro: "", label: "Want something changed?", placeholder: "Tell us.", button: "Send",
    }}/>);
    expect(html).toMatch(/^<form class="cr-schedule-request cr-request-bar">/);
    expect(html).not.toContain("<details");
    expect(html).not.toContain("<summary");
    expect(html).not.toContain("<p>");
    expect(html).toContain(">Want something changed?</label>");
    expect(html).toContain('<div class="cr-request-row"><textarea');
    expect(html).toContain('rows="1"');
    expect(html).toContain('maxLength="1200"');
    expect(html).toContain('placeholder="Tell us."');
    expect(html).toContain('<button type="submit" disabled="">Send</button></div>');
  });

  it("shows an optional intro line in either layout", () => {
    expect(renderToStaticMarkup(<ScheduleChangeRequest layout="bar" copy={{ intro: "One line." }}/>)).toContain("<p>One line.</p>");
  });

  it("reuses the request id only when the same text is retried", () => {
    let n = 0;
    const id = () => `id-${++n}`;
    const first = requestFor(null, "Move Friday", id);
    expect(first).toEqual({ id: "id-1", body: "Move Friday" });
    expect(requestFor(first, "Move Friday", id)).toBe(first);
    expect(requestFor(first, "Move Saturday", id)).toEqual({ id: "id-2", body: "Move Saturday" });
  });

  it("never reuses a request id for the same text about another scope", () => {
    let n = 0;
    const id = () => `id-${++n}`;
    const u12 = requestFor(null, "Move Friday", id, "u12");
    expect(u12).toEqual({ id: "id-1", body: "Move Friday", scope: "u12" });
    expect(requestFor(u12, "Move Friday", id, "u12")).toBe(u12);
    expect(requestFor(u12, "Move Friday", id, "u14")).toEqual({ id: "id-2", body: "Move Friday", scope: "u14" });
    expect(requestFor(u12, "Move Friday", id, "")).toEqual({ id: "id-3", body: "Move Friday", scope: "" });
    expect(requestFor(u12, "Move Friday", id)).toEqual({ id: "id-4", body: "Move Friday" });
  });

  it("adds no markup for a scope", () => {
    expect(renderToStaticMarkup(<ScheduleChangeRequest submit={async () => {}} scope="u12"/>)).toBe(COACH_LIVE);
  });

  it("disables the field and button with a short reason", () => {
    for (const layout of ["bar", "details"] as const) {
      const html = renderToStaticMarkup(<ScheduleChangeRequest layout={layout} submit={async () => {}} disabled disabledReason="Preview only"/>);
      expect(html).toMatch(/<textarea[^>]* disabled=""/);
      expect(html).toContain('<button type="submit" disabled="">');
      expect(html).toContain('<p class="cr-request-note">Preview only</p>');
    }
  });
});
