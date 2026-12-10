import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { compile } from "sass";
import { fileURLToPath } from "node:url";
import AdminHeader from "./AdminHeader";
import { adminWorkspaceContext, findAdminTools } from "../lib/adminWorkspace";

describe("admin navigation", () => {
  it("combines the directory while retaining Device performance, User issues and the account menu", () => {
    const html = renderToStaticMarkup(<MemoryRouter><AdminHeader ready email="admin@example.test" onSignOut={() => {}} /></MemoryRouter>);
    for (const path of ["accounts", "programs", "analysis", "ball-striking-sessions", "drills", "ai-incidents", "device-performance", "user-issues", "feedback", "inbox", "messaging", "academy-referrals"]) expect(html).toContain(`href="/admin/${path}"`);
    expect(html).not.toContain('href="/admin"');
    expect(html).not.toContain("schedule-requests");
    expect(html).not.toContain("Schedule requests");
    expect(html).toMatch(/href="\/admin\/inbox"[^>]*><svg[^]*?<\/svg><span>Inbox<\/span><\/a>/);
    expect((html.match(/class="admin-section-link/g) ?? []).length).toBe(15);
    expect(html).toContain("People &amp; organizations");
    expect(html).toContain("Device performance");
    expect(html.indexOf("AI incidents")).toBeLessThan(html.indexOf("Device performance"));
    expect(html).toContain('href="/feed"');
    expect(html).toContain("Community feed");
    expect(html).toContain('href="/admin/access"');
    expect(html).toContain("Account access");
    expect(html).toContain("Technique review");
    expect(html).toContain("Result validation");
    expect(html).toContain('href="/insights?from=organization&amp;view=overview"');
    expect(html).toContain("Training");
    expect(html).toContain("Review tools");
    expect(html).toContain("System &amp; support");
    expect(html).toContain(">Overview<");
  });

  it("shows the open Inbox count beside Inbox only when something is open, leaving the referral badge as it was", () => {
    const render = (counts: Partial<Record<string, number>>) => renderToStaticMarkup(<MemoryRouter><AdminHeader ready counts={counts} onSignOut={() => {}} /></MemoryRouter>);
    const inbox = render({ "/admin/inbox": 3 });
    expect(inbox).toMatch(/href="\/admin\/inbox"[^>]*><svg[^]*?<\/svg><span>Inbox<\/span><span class="admin-workspace__review-count" aria-label="3 open requests" title="Open requests">3<\/span><\/a>/);
    expect(render({ "/admin/inbox": 1 })).toContain('aria-label="1 open request"');
    for (const counts of [{ "/admin/inbox": 0 }, {}]) expect(render(counts)).not.toContain("admin-workspace__review-count");
    const both = render({ "/admin/inbox": 2, "/admin/academy-referrals": 4 });
    expect(both).toContain('<span>Academy referrals</span><span class="admin-workspace__review-count" aria-label="4 players need review" title="Qualifying players awaiting approval or rejection">4</span></a>');
    expect(both.match(/admin-workspace__review-count/g)).toHaveLength(2);
    const withNew = renderToStaticMarkup(<MemoryRouter><AdminHeader ready counts={{ "/admin/inbox": 5, "/admin/academy-referrals": 4 }} fresh={{ "/admin/inbox": 2, "/admin/academy-referrals": 3 }} onSignOut={() => {}} /></MemoryRouter>);
    expect(withNew).toContain('<span>Inbox</span><span class="admin-workspace__review-count" data-new="true" aria-label="2 new requests" title="New requests">2 new</span></a>');
    expect(withNew).toContain('aria-label="4 players need review"');
    expect(renderToStaticMarkup(<MemoryRouter><AdminHeader ready counts={{ "/admin/inbox": 5 }} fresh={{ "/admin/inbox": 1 }} onSignOut={() => {}} /></MemoryRouter>)).toContain('aria-label="1 new request"');
  });

  it("finds the Inbox by what staff call it", () => {
    for (const query of ["inbox", "director", "coach requests", "schedule changes", "support"]) {
      expect(findAdminTools(query).map(tool => tool.path), query).toContain("/admin/inbox");
    }
    expect(adminWorkspaceContext("/admin/inbox")).toEqual({ title: "Inbox", section: "Review tools", icon: "inbox" });
  });

  it("marks Device performance active on its fleet and device routes", () => {
    for (const route of ["/admin/device-performance", "/admin/device-performance/0d5c9a1e-2b3f-4c6d-8e7f-a0b1c2d3e4f5"]) {
      const html = renderToStaticMarkup(<MemoryRouter initialEntries={[route]}><AdminHeader ready onSignOut={() => {}} /></MemoryRouter>);
      expect(html, route).toMatch(/class="admin-section-link active"[^>]*href="\/admin\/device-performance"/);
    }
  });

  it("does not expose ready-only navigation or account actions while signed out", () => {
    const html = renderToStaticMarkup(<MemoryRouter><AdminHeader ready={false} onSignOut={() => {}} /></MemoryRouter>);
    expect(html).not.toContain('href="/admin/analysis"');
    expect(html).not.toContain('aria-label="Admin sections"');
    expect(html).not.toContain('aria-label="Admin account menu"');
    expect(html).not.toContain("Sign out");
  });

  it("carries organization and team only into tools that support their scope", () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/admin/accounts?orgId=club&teamId=team"]}><AdminHeader ready onSignOut={() => {}} /></MemoryRouter>);
    expect(html).not.toContain('href="/admin?orgId=club&amp;teamId=team"');
    expect(html).toContain('href="/admin/accounts?orgId=club&amp;teamId=team"');
    expect(html).toContain('href="/admin/analysis"');
    expect(html).toContain('href="/admin/device-performance"');
  });

  it("keeps the admin scope when leaving Device performance, whose own filters stay behind", () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/admin/device-performance?orgId=club&teamId=team&drill=sprint&cursor=p2"]}><AdminHeader ready onSignOut={() => {}} /></MemoryRouter>);
    expect(html).toContain('href="/admin/accounts?orgId=club&amp;teamId=team&amp;page=1&amp;directoryLevel=people&amp;directoryPane=list"');
    expect(html).not.toContain("drill=sprint");
    expect(html).not.toContain('aria-label="Admin organization scope"');
  });

  it("omits header scope selectors while retaining the accessible account menu", () => {
    const html = renderToStaticMarkup(<MemoryRouter><AdminHeader ready preview email="admin@posetek.test" onSignOut={() => {}} /></MemoryRouter>);
    expect(html).not.toContain('aria-label="Current scope: All organizations"');
    expect(html).not.toContain('aria-label="Admin organization scope"');
    expect(html).not.toContain('aria-label="Admin team scope"');
    expect(html).toContain('aria-label="Admin account menu"');
  });
});

// A static check of the compiled cascade, not a browser measurement: between
// 761 and 1250px the ten tabs must wrap rather than overflow a horizontal
// scroller whose scrollbar is hidden (admin-dashboard.scss sets
// scrollbar-width: none). The 1024px browser check is recorded as pending.
describe("admin navigation layout rules", () => {
  const css = (file: string) => compile(fileURLToPath(new URL(`../${file}`, import.meta.url)), { style: "compressed" }).css;
  const block = (source: string, query: string) => {
    const start = source.indexOf(`@media(${query})`);
    if (start < 0) return "";
    let depth = 0;
    for (let index = source.indexOf("{", start); index < source.length; index += 1) {
      if (source[index] === "{") depth += 1;
      if (source[index] === "}" && --depth === 0) return source.slice(start, index + 1);
    }
    return "";
  };

  it("wraps the ten tabs between 761 and 1250px instead of hiding one behind the scroller", () => {
    const dashboard = css("admin-dashboard.scss");
    const tablet = block(dashboard, "min-width: 761px)and (max-width: 1250px") || block(dashboard, "min-width:761px)and (max-width:1250px");
    expect(tablet).toMatch(/\.pt-admin \.admin-nav\{[^}]*flex-wrap:wrap/);
    expect(tablet).toMatch(/\.pt-admin \.admin-nav\{[^}]*overflow-x:visible/);
    expect(tablet).toMatch(/\.pt-admin \.admin-nav-link\{[^}]*flex:0 0 auto/);
    const narrowTablet = block(dashboard, "min-width: 761px)and (max-width: 1100px") || block(dashboard, "min-width:761px)and (max-width:1100px");
    expect(narrowTablet).toMatch(/\.admin-nav-link \.material-symbols-outlined\{display:none/);
    // The dashboard stylesheet is imported after admin-surfaces.scss (AdminPage.tsx), so these rules win the tie.
  });

  it("no longer hard-codes seven columns for the phone tab bar", () => {
    const surfaces = css("admin-surfaces.scss");
    expect(surfaces).not.toMatch(/repeat\(7,/);
    expect(surfaces).toMatch(/repeat\(10,/);
  });
});
