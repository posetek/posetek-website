import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TeamResults } from "./TeamResults";
import type { ReportNavigation, ReportSection } from "./ReportNavigation";
import { staffRosterIndex, type SharedTeam } from "./reportData";

const teams: SharedTeam[] = [
  {
    team: "Varsity — Coach Example", shortName: "Varsity", club: "Example School", asOf: "2026-11-25",
    athletes: [{
      name: "Example Runner", workouts: 0, testingAttempts: 3, followUp: true,
      activity: { signedIn: true, firstWorkoutCompleted: false },
      report: {
        date: "2026-11-24", comparisonLabel: "Varsity average", notes: [],
        metrics: [
          { label: "Recorded sprint", result: "4.81 s", date: "2026-11-23" },
          { label: "Vertical jump", result: "18 in", date: "2026-11-24", estimated: true },
          { label: "Right-course dribble", result: null },
        ],
      },
    }],
  },
  {
    team: "JV — Coach Example", shortName: "JV", club: "Example School", asOf: "2026-11-25",
    athletes: [
      { name: "Example Legacy", workouts: 0, testingAttempts: 0, followUp: true },
      {
        name: "Example Finisher", workouts: 1, testingAttempts: 0, followUp: false,
        activity: { signedIn: null, firstWorkoutCompleted: true },
      },
    ],
  },
];

const navigation = (section: ReportSection | null): ReportNavigation => ({
  section, firstInput: false, open: () => {}, close: () => {}, reportRef: { current: null },
});
function render(active = 0, section: ReportSection | null = "results") {
  return renderToStaticMarkup(<TeamResults teams={teams} active={active} navigation={navigation(section)}
    onSelectTeam={() => {}} record={() => {}}/>);
}

function textContent(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

describe("coach team results", () => {
  it("offers exactly four section choices on the home screen and mounts no report detail until opened", () => {
    const html = render(0, null);
    expect([...html.matchAll(/aria-haspopup="dialog" aria-label="([^"]+)"/g)].map(match => match[1])).toEqual(
      ["Coaches Input", "Team Results", "Messages", "Athlete Follow Up"]);
    expect(html).not.toMatch(/<dialog|class="cr-player"|cv-followup|cr-activity-table|cr-thread-roster/);
  });
  it("shows one scoped activity dialog with the three distinct activity measures", () => {
    const html = render(1, "activity");
    expect(html.match(/<dialog/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Close Athlete Follow Up"');
    for (const label of ["Signed in", "Workouts completed", "Workout timer", "Example Finisher"]) expect(html).toContain(label);
    expect(html).not.toContain("Example Runner");
    expect(html).not.toContain('class="cr-player"');
  });
  it.each([0, 1])("shows profiles and counts only for the selected team %i", active => {
    const html = render(active);
    expect(html.match(/class="cr-roster"/g)).toHaveLength(1);
    expect(html).toContain(`id="cr-team-results" data-results-team="${active}"`);
    expect(html).toContain(`<dl class="cr-count"><dt>Players</dt><dd>${teams[active].athletes.length}</dd></dl>`);
    for (const [i, team] of teams.entries()) {
      expect(html).toContain(`aria-selected="${i === active}" tabindex="${i === active ? 0 : -1}">${team.shortName}</button>`);
      for (const athlete of team.athletes) expect(html.includes(`aria-label="Open ${athlete.name} profile"`)).toBe(i === active);
      expect(html).not.toContain("cr-activity-table");
    }
  });

  it("limits the staff demo to a uniquely bound team in multi-team offline reports", () => {
    expect(staffRosterIndex(teams, teams[0].team)).toBe(0);
    expect(staffRosterIndex(teams, teams[1].team)).toBe(1);
    expect(staffRosterIndex(teams.slice(0, 1), undefined)).toBe(0);
    for (const invalid of [null, "", "unknown", 0, teams[0].shortName]) {
      expect(staffRosterIndex(teams, invalid)).toBe(-1);
      expect(staffRosterIndex(teams.slice(0, 1), invalid)).toBe(-1);
    }
    expect(staffRosterIndex(teams, undefined)).toBe(-1);
    expect(staffRosterIndex([teams[0], teams[0]], teams[0].team)).toBe(-1);
    for (const section of ["results", "messages", "activity"] as const) {
      for (const [index, team] of teams.entries()) {
        const html = renderToStaticMarkup(<TeamResults teams={teams} active={index} onSelectTeam={() => {}}
          record={() => {}} navigation={navigation(section)} staffHandsetRoster={index === staffRosterIndex(teams, teams[0].team)}/>);
        expect(html.includes("Demo Player")).toBe(index === 0);
        expect(html).toContain(`id="cr-panel-content-tab-${index}" aria-controls="cr-panel-content" aria-selected="true"`);
        for (const athlete of team.athletes) expect(html).toContain(athlete.name);
      }
    }
  });

  it("adds the staff reminder to the opted-in roster without counting the demo athlete", () => {
    const html = renderToStaticMarkup(<TeamResults teams={[teams[0]]} active={0} navigation={navigation("results")} onSelectTeam={() => {}} record={() => {}} staffHandsetRoster/>);
    const roster = html.slice(html.indexOf('<section class="cr-roster"'));
    const row = roster.match(/<button type="button" class="cr-staff-player"[^>]*>[\s\S]+?<\/button>/)?.[0] ?? "";
    expect(textContent(row)).toBe("Demo Player Staff test Send text");
    expect(roster.indexOf(row)).toBeLessThan(roster.indexOf('class="cr-score-list"'));
    expect(textContent(roster)).toContain("Team roster 1 player · 1 with results");
    expect(roster).toContain('aria-expanded="false" aria-controls="cr-players-0"');
    expect(roster).toContain('<div id="cr-players-0" hidden=""><button type="button" class="cr-staff-player"');
    expect(html.match(/<details[^>]+class="cr-player"/g)).toHaveLength(1);
    expect(html).not.toContain("Try a team message");
    expect(render()).not.toContain("Demo Player");
    const messages = renderToStaticMarkup(<TeamResults teams={[teams[0]]} active={0} navigation={navigation("messages")}
      onSelectTeam={() => {}} record={() => {}} staffHandsetRoster/>);
    expect(messages).toContain("Open staff messaging");
    expect(messages).toContain('aria-label="Open conversation with Demo Player"');
    expect(messages).toContain('aria-label="Open conversation with Example Runner"');
    expect(roster).toContain("View messaging contact");
    expect(messages).not.toContain("Simulate reminder");
    expect(messages).not.toContain("Send reminder");
    expect(messages).not.toContain("Send to all");
  });

  it("keeps simulated team messages separate from individual conversations, scoped to the selected team", () => {
    const messages = render(1, "messages");
    expect(messages).toContain('class="cr-team-messages"');
    expect(messages).not.toContain('id="cv-followup-review-0"');
    expect(messages).toContain('id="cv-followup-review-1"');
    expect(messages).toContain("Demo messages stay in this tab.");
    expect(messages).not.toContain('class="cr-roster"');
  });

  it("uses only the signed-in reminder workflow when one is provided", () => {
    const component = (staffHandsetRoster: boolean) => <TeamResults teams={[teams[0]]} active={0} onSelectTeam={() => {}}
      record={() => {}} navigation={navigation("messages")} staffHandsetRoster={staffHandsetRoster} renderReminder={() => <button>Review parent recipients</button>}/>;
    const signedIn = renderToStaticMarkup(component(false));
    expect(signedIn).toContain("Review parent recipients");
    expect(signedIn).not.toContain("Try a team message");
    expect(renderToStaticMarkup(component(true))).not.toContain("Review parent recipients");
  });

  it("shows reviewed values and their dates without estimate badges and keeps failed tests unavailable", () => {
    const metrics = Array.from(render().matchAll(/<li class="cr-profile-metric">([\s\S]*?)<\/li>/g), match => textContent(match[1]));
    expect(metrics).toEqual(["Sprint 4.81 s Nov 23, 2026", "Vertical jump 18 in Nov 24, 2026", "Right dribble Unavailable"]);
  });

  it("excludes legacy missing scores from counts, dates, ranks and highlights while showing unranked measurements", () => {
    const legacy: SharedTeam = {
      ...teams[0],
      athletes: [{
        ...teams[0].athletes[0], report: {
          date: "2026-11-23", comparisonLabel: "Team average", notes: [], metrics: [
            { label: "Recorded sprint", result: "Unavailable", date: "2026-11-21", percentile: 95, estimated: true },
            { label: "Vertical jump", result: "15 in", percentile: null },
          ],
        },
      }],
    };
    const html = renderToStaticMarkup(<TeamResults teams={[legacy]} active={0} navigation={navigation("results")} onSelectTeam={() => {}} record={() => {}}/>);
    const summary = html.match(/<summary class="cr-grid"[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? "";
    expect(textContent(summary)).toContain("1 of 2 tests");
    expect(textContent(summary)).toContain("Vertical jump 15 in");
    expect(html).not.toContain("2026-11-21");
    expect(html).not.toContain("95th percentile");
    expect(html).not.toContain("Compare session percentiles");
    expect(html).not.toContain("Estimate");
    expect(textContent(html)).toContain("Sprint Unavailable");
  });

  it("keeps distinct milestones in the expanded profile", () => {
    const html = render(0) + render(1);
    const profiles = [...html.matchAll(/<dl class="cr-profile-activity">([\s\S]*?)<\/dl>/g)].map(match => textContent(match[1]));
    expect(profiles).toContain("Signed in Yes First workout completed Not yet");
    expect(profiles).toContain("Signed in Unconfirmed First workout completed Yes");
    expect(html).toContain("No reviewed results available.");
  });
});
