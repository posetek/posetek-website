import { MarketingHeader } from "./MarketingHeader";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomePage from "./HomePage";
import { athleticTests } from "./station-results";
import PerformanceTestsPage from "./PerformanceTestsPage";
import CoachesPage from "../coaches/CoachesPage";
import { DemoPanelContent, useDemoDisclosure } from "./DemoDisclosure";
import recordings from "./movement/recorded-movement.json";
import { TEAM_ENQUIRY_HREF } from "./marketing-links";

describe("public showcase initial document", () => {
  it("renders the Players story and app visuals before JavaScript", () => {
    const html = renderToStaticMarkup(<HomePage />);
    const offsets = ["profile", "training", "mobile-app", "ai-coach", "tests"].map(id => html.indexOf(`id="${id}"`));
    expect(offsets.every(offset => offset > 0)).toBe(true);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(html).toContain("Pro-level training for every player.");
    expect(html).toContain('href="#profile"');
    expect(html).toContain('href="https://apps.apple.com/app/id6744976472"');
    expect(html).toContain("Technique Lab");
    expect(html).toContain("Athletic tests");
    expect(html).not.toMatch(/What do I train next|What am I doing well/);
    const clips = html.match(/<video[^>]*>/g) ?? [];
    expect(clips.length).toBeGreaterThanOrEqual(8);
    expect(html).toContain('class="players-week-film"');
    expect(html).toContain("A 14-year-old midfielder");
    for (const clip of clips) {
      expect(clip).toMatch(/poster="[^"]+"/);
      expect(clip).toContain("aria-label=");
      expect(clip).toContain("muted");
      expect(clip).toMatch(/playsinline/i);
      expect(clip).not.toMatch(/controls| src=|autoplay/i);
    }
  });

  it("ties all athletic results to the recorded tracks and offers both bookings before hydration", () => {
    const html = renderToStaticMarkup(<PerformanceTestsPage />);
    const rows = [...html.matchAll(/data-test-replay="([^"]+)"[^>]*>(.*?)<\/button>/g)];
    expect(rows.map(row => row[1])).toEqual(recordings.sequences.map(rep => rep.key));
    const primary = ["Top speed", "Jump height", "Distance", "Total", "Total", "Ball speed"];
    recordings.sequences.forEach((rep, index) => {
      const metric = rep.metrics.find(([name]) => name === primary[index]);
      expect(rows[index][2]).toContain("<b>" + metric![1] + "</b>");
      expect(athleticTests[index].results.map(pair => pair[1])).toEqual(rep.metrics.map(pair => pair[1]));
    });
    expect(html).toContain("Est. top speed");
    expect(html).toContain('href="/bookPerformanceTest.html"');
    expect(html).toContain('href="' + TEAM_ENQUIRY_HREF + '"');
  });

  it("opens directly on the three stations with a separate practice diagram", () => {
    const html = renderToStaticMarkup(<PerformanceTestsPage />);
    expect(html.match(/data-marketing-action="performance_test_selected"/g)).toHaveLength(12);
    expect(html.match(/class="test-booking"/g)).toHaveLength(1);
    for (const id of ["tests", "ball-mastery", "technique", "how-it-works"]) {
      expect(html).toContain('href="#' + id + '"');
      expect(html.split('id="' + id + '"')).toHaveLength(2);
    }
    expect(html).toContain("3:31 of recording per player");
    expect(html.match(/class="circuit-runner"/g)).toHaveLength(2);
    expect(html).not.toMatch(/Recorded movement|ArUco calibration|Close demo|Pro-level training|players-intro|players-tests|A week built around/);
  });


  it("shows the player, test and goal before the sample week and first app review", () => {
    const html = renderToStaticMarkup(<HomePage />);
    const steps = ["14 years old", "Midfielder", "Goal", "Dribble test", "PoseTek workout builder",
      "Sample week", "Passing + Dribbling", "Finishing + Dribbling", "Match day", "Monday’s workout"];
    const positions = steps.map(text => html.indexOf(text));
    expect(positions.every((position, i) => position > (positions[i - 1] ?? -1))).toBe(true);
    expect(html).toContain("3 drills · 17 min");
    expect(html).toContain("over 600 drills");
  });

  it("keeps the Players legacy anchors unique", () => {
    const html = renderToStaticMarkup(<HomePage />);
    for (const id of ["top", "how-it-works", "technique", "retest"]) expect(html.split(`id="${id}"`).length - 1).toBe(1);
  });

  it("renders the Coaches testing story and both enquiry forms before JavaScript", () => {
    const html = renderToStaticMarkup(<><MarketingHeader audience="coaches" /><CoachesPage /></>);
    const offsets = ["testing", "players", "development", "retest", "contact"].map(id => html.indexOf(`id="${id}"`));
    expect(offsets.every(offset => offset > 0)).toBe(true);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(html).not.toMatch(/\bsample\b/i);
    for (const name of ["One practice. Three stations.", "You run practice as usual.", "They rejoin practice", "Ball Mastery", "Technique Lab", "Athletic Performance", "over 500 drills", "Watch the club overview", "Last time", "This time", "New focus area", "Coach input"]) {
      expect(html).toContain(name);
    }
    expect(html.match(/type="email"/g)).toHaveLength(2);
    expect(html.match(/Learn more/g)).toHaveLength(2);
    expect(html).toContain('href="/performance-tests/"');
    expect(html).toContain('id="team-report"');
    expect(html).toContain('id="workout-time"');
    expect(html.match(/href="\/signin"/g)).toHaveLength(1);
    expect(html).toMatch(/<video[^>]*club-platform[^>]*preload="none"/);
  });

  it("exposes complete demo presentation only for the active retained panel", () => {
    function State() { const { expanded, managed } = useDemoDisclosure(); return <span>{`${managed}:${expanded}`}</span>; }
    expect(renderToStaticMarkup(<DemoPanelContent kind="workout" expanded><State /></DemoPanelContent>)).toContain("true:true");
    expect(renderToStaticMarkup(<DemoPanelContent kind="workout" expanded={false}><State /></DemoPanelContent>)).toContain("true:false");
  });
});
