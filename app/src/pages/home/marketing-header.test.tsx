import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarketingFooter } from "./MarketingFooter";
import { MarketingHeader } from "./MarketingHeader";

describe("marketing navigation", () => {
  it.each(["players", "coaches", "app", "performance-tests"] as const)("shows the same destinations in the %s header before hydration", audience => {
    const html = renderToStaticMarkup(<MarketingHeader audience={audience} />);
    const header = html.match(/<nav class="pt-marketing-bar"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const destinations = [
      ["/", "Players"],
      ["/coaches", "Coaches/Clubs"],
      ["/app", "App"],
      ["/performance-tests/", "Performance Tests"],
    ];

    const headerLinks = Array.from(header.matchAll(/<a href="([^"]+)"[^>]*><span[^>]*><span class="interaction-text-source">([^<]+)/g));
    expect(headerLinks.map(([, href, label]) => [href, label])).toEqual(destinations);

    expect(header.match(/aria-current="page"/g)).toHaveLength(1);
    const activeHref = audience === "players" ? "/" : audience === "coaches" ? "/coaches" : audience === "app" ? "/app" : "/performance-tests/";
    expect(header).toContain('href="' + activeHref + '" aria-current="page"');
    expect(html.match(/href="\/signin"/g)).toHaveLength(1);
    expect(html).toContain("Sign in / Sign up");
    expect(html).not.toMatch(/<details|<summary|Open navigation|pt-menu/);
  });

  it("keeps only the linked mark, wordmark and copyright in the footer", () => {
    const html = renderToStaticMarkup(<MarketingFooter />);
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).toContain('href="/" aria-label="PoseTek home"');
    expect(html).toContain('src="/brand/posetek-p.svg"');
    expect(html.replace(/<[^>]+>/g, "")).toBe("POSETEK© 2026 PoseTek");
  });
});
