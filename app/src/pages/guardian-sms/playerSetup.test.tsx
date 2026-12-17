import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlayerGuardianInfo } from "./PlayerGuardianInfo";
import { setupFrom, privateLink } from "./playerSetup";
import type { Setup } from "./playerSetup";

const scopeToken = "a".repeat(64);
const setup = { status: "available" as const, teamName: "Example team", organizationName: "Example club", last4: "0123", scopeToken };

function notice(setup: Setup, settings = false) {
  const choose = vi.fn();
  const html = renderToStaticMarkup(<PlayerGuardianInfo notice={{ setup, dismissed: false, dismiss: vi.fn(), choose }} settings={settings} />);
  expect(choose).not.toHaveBeenCalled();
  expect(html).not.toContain(scopeToken);
  return html;
}

it("offers an explicit player handoff on return and after skipping, never a consent checkbox", () => {
  const prompt = notice(setup);
  expect(prompt).toContain("Show parent QR code");
  expect(prompt).toContain("Skip for now");
  expect(prompt).toContain("ending in 0123");
  expect(prompt).not.toMatch(/checkbox|Request reminders|<canvas/);
  const settings = notice({ ...setup, status: "skipped" }, true);
  expect(settings).toContain("Show parent QR code");
  expect(settings).not.toContain("Skip for now");
  expect(notice({ status: "linkedHelp" })).toContain("parent invitation code");
  for (const status of ["needsReview", "pending", "approved"] as const)
    expect(notice({ status }, true)).not.toContain("Show parent QR code");
});

it("drops unknown fields and rejects invalid scopes, numbers and setup states", () => {
  expect(setupFrom({ ...setup, token: "hidden", mobile: "hidden" })).toEqual(setup);
  for (const status of ["pending", "approved"] as const) {
    expect(setupFrom({ status })).toEqual({ status });
    const manage = setupFrom({ ...setup, status });
    expect(manage).toEqual({ ...setup, status });
    const html = notice(manage!, true);
    expect(html).toContain("Manage parent reminders");
    expect(html).not.toContain("Skip for now");
    expect(html).toContain("STOP");
  }
  for (const change of [{ scopeToken: "X" }, { last4: "12345" }, { teamName: "" }, { status: "unavailable" }])
    expect(setupFrom({ ...setup, ...change })).toBeUndefined();
});

it("builds a short-lived private fragment using only a valid share token", () => {
  const response = { token: "b".repeat(64), expiresAt: 901000, ...setup };
  expect(privateLink(response, 1000)).toEqual({ url: "https://posetek.net/team-reminders/verify/#" + response.token, expiresAt: 901000 });
  for (const change of [{ token: "" }, { token: scopeToken.toUpperCase() }, { expiresAt: 1000 }, { expiresAt: 3600000 }])
    expect(privateLink({ ...response, ...change }, 1000)).toBeUndefined();
});
