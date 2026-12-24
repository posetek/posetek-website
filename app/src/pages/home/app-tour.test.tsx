import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AppPage from "./AppPage";
import { appStoreUrl } from "../landing/player-app-store";

describe("public App page", () => {
  const html = renderToStaticMarkup(<AppPage />);

  it("starts on the populated iPhone gallery without fetching full-resolution images", () => {
    expect(html).toContain("Inside PoseTek.");
    expect(html).toContain("1.1 (52)");
    expect(html).toContain("demoStats-small");
    expect(html).toContain("01 / 12");
    expect(html).toContain("agility at 82 and ball control at 77");
    expect(html).not.toMatch(/<img[^>]*width="1206"/);
    expect(html).toContain(appStoreUrl);
  });

  it("goes straight from the iPhone tour to Start with evidence", () => {
    expect(html.match(/<section\b/g)).toHaveLength(1);
    expect(html).toMatch(/<\/section><\/main><footer class="marketing-footer"/);
    expect(html).toContain("Start with evidence. Train what’s next.");
    expect(html).not.toMatch(/marketing-footer-stage|#training-tools|#replays|#pathway|<form|<video|firebase|sulu/i);
  });
});
