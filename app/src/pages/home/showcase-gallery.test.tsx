import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomePage from "./HomePage";
import CoachesPage from "../coaches/CoachesPage";
import { DemoPanelContent, useDemoDisclosure } from "./DemoDisclosure";
import recordings from "./movement/recorded-movement.json";
import { TEAM_ENQUIRY_HREF } from "./marketing-links";

describe("public showcase initial document", () => {
  it("pairs every public test with its recorded result and offers booking before hydration", () => {
    const html = renderToStaticMarkup(<HomePage />);
    const tests = html.split('<section id="tests"')[1].split("</section>")[0];
    const rows = [...tests.matchAll(/data-test-replay="([^"]+)"[^>]*>(.*?)<\/button>/g)];
    expect(rows.map(row => row[1])).toEqual(recordings.sequences.map(rep => rep.key));
    const labels = ["Top speed", "Jump height", "Distance", "Total", "Total", "Ball speed"];
    recordings.sequences.forEach((rep, index) => {
      const metric = rep.metrics.find(([name]) => name === labels[index]);
      expect(metric).toBeDefined();
      expect(rows[index][2]).toContain(`<b>${metric![1]}</b>`);
    });
    expect(tests).toContain("Est. top speed");
    expect(tests).toContain('href="/bookPerformanceTest.html"');
    expect(tests).toContain(`href="${TEAM_ENQUIRY_HREF}"`);
  });

  it("opts only the Players page into the fluid chapter policy", () => {
    expect(renderToStaticMarkup(<HomePage />)).toContain('data-showcase-motion-policy="fluid"');
    expect(renderToStaticMarkup(<CoachesPage />)).not.toContain('data-showcase-motion-policy="fluid"');
  });
  it.each([
    ["players", HomePage, ["tests", "profile", "training", "ai-coach", "mobile-app"]],
    ["coaches", CoachesPage, ["club", "players", "development", "contact"]],
  ] as const)("retains the %s story, ordinary links and artwork before JavaScript", (_audience, Page, chapters) => {
    const html = renderToStaticMarkup(<Page />);
    const offsets = chapters.map(id => html.indexOf(`data-showcase-chapter="${id}"`));
    expect(offsets.every(offset => offset > 0)).toBe(true);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect((html.match(/data-showcase-image=""/g) || []).length).toBe(chapters.length);
    expect(html).toContain("Enable JavaScript to explore");
    expect(html).not.toContain('data-demo="movement"');
    expect(html).not.toContain('data-demo="workout"');
    expect(html).toContain('href="/signin"');
  });

  it("keeps each legacy alias unique before any full demo has mounted", () => {
    const html = renderToStaticMarkup(<HomePage />);
    for (const id of ["how-it-works", "technique", "retest"]) expect(html.split(`id="${id}"`).length - 1).toBe(1);
    expect(html).toContain('data-showcase-demo-alias="tests"');
    expect(html).toMatch(/id="demo-panel-tests"[^>]*hidden=""[^>]*inert=""/);
  });

  it("exposes complete demo presentation only for the active retained panel", () => {
    function State() { const { expanded, managed } = useDemoDisclosure(); return <span>{`${managed}:${expanded}`}</span>; }
    expect(renderToStaticMarkup(<DemoPanelContent kind="workout" expanded><State /></DemoPanelContent>)).toContain("true:true");
    expect(renderToStaticMarkup(<DemoPanelContent kind="workout" expanded={false}><State /></DemoPanelContent>)).toContain("true:false");
  });
});
