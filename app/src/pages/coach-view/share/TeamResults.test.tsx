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
  section, open: () => {}, close: () => {}, reportRef: { current: null },
});
function render(active = 0, section: ReportSection | null = "results") {
  return renderToStaticMarkup(<TeamResults teams={teams} active={active} navigation={navigation(section)}
    onSelectTeam={() => {}} record={() => {}}/>);
}

function textContent(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

describe("coach team results", () => {
  it("limits the messaging shortcut to the approved pilot player", () => {
    const report = (playerId: string) => renderToStaticMarkup(
      <TeamResults teams={teams} active={0} navigation={navigation("results")} followUpPlayerIds={["one"]}
        messageRestriction={{ playerId, notice: "One household only." }} onSelectTeam={() => {}} record={() => {}}/>);
    expect(report("one")).toContain("View messaging contact");
    expect(report("two")).not.toContain("View messaging contact");
  });

  it("mounts the supplied live follow-up only inside Athlete Follow Up", () => {
    for (const section of [null, "results", "activity"] as const) {
      const html = renderToStaticMarkup(<TeamResults teams={teams} active={0} onSelectTeam={() => {}}
        navigation={navigation(section)} record={() => {}} liveFollowUp={<p>Current activity</p>}/>);
      expect(html.includes("Current activity")).toBe(section === "activity");
      expect(html).not.toContain('class="cr-team-activity"');
    }
    expect(render(0, "activity")).toContain('class="cr-team-activity"');
  });

  it("offers four section choices on the home screen and mounts no report detail until opened", () => {
    const html = render(0, null);
    expect([...html.matchAll(/aria-haspopup="dialog" aria-label="([^"]+)"/g)].map(match => match[1])).toEqual(
      ["Coaches Input", "Team Results", "Athlete Follow Up", "Schedule"]);
    expect(html).not.toMatch(/<dialog|class="cr-player"|cv-followup|cr-activity-table|cr-thread-roster/);
  });
  it("keeps the roster usable and shows unavailable texting with disabled controls", () => {
    const scoped = (section: ReportSection | null) => renderToStaticMarkup(
      <TeamResults teams={teams} active={0} navigation={navigation(section)}
        messagingEnabled={false} onSelectTeam={() => {}} record={() => {}}/>);
    expect(scoped(null)).toContain("See sign-ins, completed workouts and training time.");
    expect(scoped("results")).not.toContain("View messaging contact");
    const activity = scoped("activity");
    expect(activity).toContain("Workouts completed");
    expect(activity).toContain("Team texting is coming soon.");
    expect(activity.match(/<button[^>]*disabled=""[^>]*aria-describedby="cr-texting-status"[^>]*>/g)).toHaveLength(2);
    expect(activity).toContain("Send to All");
    expect(activity).not.toMatch(/Open conversation|<textarea/);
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
    const count = html.match(/<dl class="cr-count">([\s\S]*?)<\/dl>/)?.[1] ?? "";
    expect(textContent(count)).toBe(`Players ${teams[active].athletes.length}`);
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
    for (const section of ["results", "activity"] as const) {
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
    const messages = renderToStaticMarkup(<TeamResults teams={[teams[0]]} active={0} navigation={navigation("activity")}
      onSelectTeam={() => {}} record={() => {}} staffHandsetRoster/>);
    expect(messages).toContain('aria-label="Send text to Demo Player"');
    expect(messages).toContain('aria-label="Open conversation with Example Runner"');
    expect(messages).toContain('aria-label="Send Message to Example Runner"');
    expect(roster).toContain("View messaging contact");
    expect(messages).not.toMatch(/Messaging roster|Open staff messaging|Simulate reminder|>Send reminder<|>Team messages</);
  });

  it("offers individual conversations and a single team compose action on the active roster", () => {
    const messages = render(1, "activity");
    expect(messages).not.toContain('<summary>Team messages</summary>');
    expect(messages.match(/>Send to All<\/button>/g)).toHaveLength(1);
    expect(messages).toContain('aria-label="Send Message to Example Finisher"');
    expect(messages).toContain('aria-label="Open conversation with Example Finisher"');
    expect(messages).not.toContain("Example Runner");
    expect(messages.match(/class="cr-activity-table/g)).toHaveLength(1);
    expect(messages).not.toMatch(/Messaging roster|cv-followup-review|class="cr-roster"/);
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
