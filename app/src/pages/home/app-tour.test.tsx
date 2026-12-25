import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tourSteps, stepDuration } from "./app-walkthrough";
import recordings from "./movement/recorded-movement.json";
import AppPage from "./AppPage";
import { appStoreUrl } from "../landing/player-app-store";

describe("public App page", () => {
  const html = renderToStaticMarkup(<AppPage />);

  it("starts on the populated iPhone gallery without fetching full-resolution images", () => {
    expect(html).toContain("Inside PoseTek.");
    expect(html).toContain("1.1 (52)");
    expect(html).toContain("demoStats-small");
    expect(html).toContain("Step 01 / 16");
    expect(html).toContain("82 for agility and 77 for ball control");
    expect(html).not.toMatch(/<img[^>]*width="1206"/);
    expect(html).toContain(appStoreUrl);
    expect(html).toContain("Play tour");
    expect(html).toContain("Open left-course dribble");
  });

  it("links the actual Stats flow with complete paired capture assets", () => {
    expect(tourSteps.slice(0, 4).map(step => step.image)).toEqual(["demoStats", "reposition", "attempts", "turnSplit"]);
    const files = Object.keys(import.meta.glob("./app-screens/*.webp")).sort();
    expect(files).toEqual(tourSteps.flatMap(({ image }) =>
      ["", "-small"].map(size => "./app-screens/" + image + size + ".webp")).sort());
    for (const { target } of tourSteps) {
      if (!target) continue;
      expect(target[0]).toBeGreaterThan(0);
      expect(target[0]).toBeLessThan(603);
      expect(target[1]).toBeGreaterThan(0);
      expect(target[1]).toBeLessThan(1311);
    }
  });

  it("leaves time for the original capture and a complete recorded replay", () => {
    const replays = tourSteps.filter(step => step.replay);
    expect(replays.map(step => step.replay)).toEqual(["dribbling", "sprint", "broadJump", "jump"]);
    for (const step of replays) {
      const sequence = recordings.sequences.find(rep => rep.key === step.replay)!;
      const speed = step.replay === "dribbling" ? 1 : .5;
      const fps = sequence.fps ?? recordings.fps;
      expect(stepDuration(step) - 2400).toBeGreaterThan(1000 * sequence.frames.length / fps / speed);
    }
  });

  it("goes straight from the iPhone tour to Start with evidence", () => {
    expect(html.match(/<section\b/g)).toHaveLength(1);
    expect(html).toMatch(/<\/section><\/main><footer class="marketing-footer"/);
    expect(html).toContain("Start with evidence. Train what’s next.");
    expect(html).not.toMatch(/marketing-footer-stage|#training-tools|#replays|#pathway|<form|<video|firebase|sulu/i);
  });
});
