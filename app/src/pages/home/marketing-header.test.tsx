import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarketingHeader } from "./MarketingHeader";

describe("marketing navigation", () => {
  it.each(["players", "coaches", "app"] as const)("shows the same destinations in the %s header and menu", audience => {
    const html = renderToStaticMarkup(<MarketingHeader audience={audience} />);
    const header = html.match(/<nav class="pt-marketing-bar"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const menu = html.match(/<nav class="pt-menu-pages"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const home = audience === "players" ? "" : "/";
    const destinations = [
      ["/", "Players"],
      ["/coaches", "Coaches/Clubs"],
      ["/app", "App"],
      [home + "#tests", "Performance Tests"],
    ];

    const headerLinks = Array.from(header.matchAll(/<a href="([^"]+)"[^>]*><span[^>]*><span class="interaction-text-source">([^<]+)/g));
    expect(headerLinks.map(([, href, label]) => [href, label])).toEqual(destinations);

    const menuLinks = Array.from(menu.matchAll(/<a href="([^"]+)" aria-label="([^"]+)"[^>]*>\s*<strong aria-hidden="true">([\s\S]*?)<\/strong>/g));
    expect(menuLinks.map(([, href, label]) => [href, label])).toEqual(destinations);
    for (const [, , label, animated] of menuLinks) {
      expect(animated.replace(/<[^>]+>/g, "")).toBe(label);
    }
    for (const nav of [header, menu]) {
      expect(nav.match(/aria-current="page"/g)).toHaveLength(1);
      const activeHref = audience === "players" ? "/" : audience === "coaches" ? "/coaches" : "/app";
      expect(nav).toMatch(new RegExp(`href="${activeHref}"[^>]* aria-current="page"`));
    }

    expect(Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g), match => match[1])).toEqual([
      "/", ...destinations.map(([href]) => href), "/signin",
      "/", ...destinations.map(([href]) => href), "/signin",
    ]);
    expect(html.match(/class="interaction-text-source">Sign in \/ Sign up<\/span>/g)).toHaveLength(2);
  });

  it("renders a native disclosure before enhancement so the first click needs no hydration", () => {
    const html = renderToStaticMarkup(<MarketingHeader audience="coaches" />);
    const controlled = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(controlled).toBeTruthy();
    expect(html).toContain(`id="${controlled}"`);
    expect(html).toContain('aria-label="Open navigation"');
    expect(html).toContain('<details class="pt-navigation-disclosure"><summary');
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toMatch(/class="pt-marketing-menu"[^>]* hidden=/);
    expect(html).toContain('aria-label="Close navigation"');
  });

  it("keeps the PoseTek badge and decorative curtain", () => {
    const html = renderToStaticMarkup(<MarketingHeader audience="players" />);
    expect(html.match(/class="pt-marketing-mark" src="\/brand\/posetek-p.svg"/g)).toHaveLength(2);
    expect(html.match(/class="pt-menu-curtain-slice"/g)).toHaveLength(10);
    expect(html).toContain('class="pt-menu-curtain" aria-hidden="true"');
  });
});
