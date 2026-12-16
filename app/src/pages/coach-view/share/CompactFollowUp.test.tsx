import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { followUpMembers } from "./FollowUpComposer";
import { CompactFollowUp, followUpSelection } from "./CompactFollowUp";
import type { SharedTeam } from "./reportData";

type Activity = SharedTeam["athletes"][number]["activity"];

function renderRoster(activities: Activity[], signedInReport = false, staffPilot = false) {
  const team: SharedTeam = {
    team: "Example JV — Example Coach", club: "Example School", asOf: "2026-11-25",
    athletes: activities.map((activity, i) => ({
      name: `Athlete ${i + 1}`, workouts: 8, testingAttempts: 6, followUp: true, activity,
    })),
  };
  return renderToStaticMarkup(<CompactFollowUp team={team} showCompletions={signedInReport} staffPilot={staffPilot} renderConversation={() => <p>Example contact history</p>}/>);
}

const signedIn = { signedIn: true, firstWorkoutCompleted: true };

describe("compact athlete follow-up", () => {
  it("limits a pilot to one stable roster ID and keeps bulk messaging disabled", () => {
    const athlete = { name: "Same name", workouts: 0, testingAttempts: 0, followUp: true };
    const team = { team: "Example", club: "Club", asOf: "", athletes: [athlete, athlete] };
    const render = (playerIds: string[]) => renderToStaticMarkup(<CompactFollowUp team={team}
      playerIds={playerIds} messageRestriction={{ playerId: "a", notice: "One household only." }}/>);
    for (const ids of [["a", "b"], ["b", "a"], ["b", "c"]]) {
      const html = render(ids);
      const buttons = [...html.matchAll(/<button[^>]+>Send Message<\/button>/g)];
      expect(buttons.map(([markup]) => !markup.includes("disabled"))).toEqual(ids.map(id => id === "a"));
      expect(html).toContain("One household only.");
      expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Send to All/);
    }
  });

  it("shows sign-in and the actual workout timer beside each player and its message control", () => {
    const html = renderRoster([
      { ...signedIn, timerMinutes: 12.5, timerRecords: 2 },
      { ...signedIn, timerMinutes: 0, timerRecords: 1 },
      { signedIn: false, firstWorkoutCompleted: false, timerMinutes: 0, timerRecords: 0 },
      { ...signedIn, timerMinutes: 0.03, timerRecords: 1 },
      undefined,
      { ...signedIn, timerMinutes: 8 },
      { ...signedIn, timerRecords: 1, timerMinutes: null },
    ]);
    const rows = [...html.matchAll(/<tr class="cr-activity-row">([\s\S]*?)<\/tr>/g)]
      .map(match => match[1].replace(/<td class="cr-activity-action">[\s\S]*?<\/td>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
    expect(rows).toEqual([
      "Athlete 1 Yes 12.5 min",
      "Athlete 2 Yes 0 min",
      "Athlete 3 Not yet No timer recorded",
      "Athlete 4 Yes &lt;0.1 min",
      "Athlete 5 Unconfirmed Unconfirmed",
      "Athlete 6 Yes Unconfirmed",
      "Athlete 7 Yes Unconfirmed",
    ]);
    expect(html.match(/<th scope="col">[^<]+<\/th>/g)).toHaveLength(3);
    expect(html).toContain(">Workout timer</th>");
    expect(html).not.toContain("First workout");
  });

  it("shows verified completions separately from timer minutes in the signed-in report", () => {
    const html = renderRoster([{ ...signedIn, timerMinutes: 12, timerRecords: 2 }, undefined], true);
    expect(html).toContain(">Workouts completed</th>");
    expect(html).toContain('<td data-label="Workouts done">8</td><td data-label="Timer">12 min</td>');
    expect(html).toContain('<td data-label="Workouts done">Unconfirmed</td><td data-label="Timer">Unconfirmed</td>');
    expect(html).not.toContain("Try a team message");
  });

  it("labels the focusable activity roster by team and dates its data", () => {
    const html = renderRoster([signedIn]);
    expect(html).toMatch(/<div class="cr-activity-scroll" role="region" aria-label="Example JV follow-up roster" tabindex="0">/i);
    expect(html).toContain("All time · As of 2026-11-25");
  });

  it("targets each real row and places the team action below the full roster", () => {
    const html = renderRoster([signedIn, undefined], true);
    expect(html).toContain('aria-label="Send Message to Athlete 1">Send Message</button>');
    expect(html).toContain('aria-label="Send Message to Athlete 2">Send Message</button>');
    expect(html).toContain(">Send to All</button>");
    expect(html.indexOf("</table>")).toBeLessThan(html.indexOf("Send to All"));
    expect(html).not.toContain("<textarea");
  });

  it("places the opted-in demo at the start of the roster, separate from real activity and bulk recipients", () => {
    const staff = renderRoster([signedIn], true, true);
    expect(staff).toContain('aria-label="Send text to Demo Player">Send text</button>');
    expect(staff.indexOf("cr-activity-demo-row")).toBeLessThan(staff.indexOf('class="cr-activity-row"'));
    expect(staff.indexOf("Send text to Demo Player")).toBeLessThan(staff.indexOf("</tbody>"));
    expect(renderRoster([], true, true)).not.toContain("Send to All");
    expect(staff.match(/class="cr-activity-row"/g)).toHaveLength(1);
    expect(renderRoster([signedIn], true)).not.toContain("Demo Player");
  });

  it("binds a selected row to the ordered source IDs even when two player names match", () => {
    const first = { id: "A", name: "Same name" }, second = { id: "B", name: "Same name" };
    const team = [first, second];
    expect(followUpMembers(team, 1)).toEqual([second]);
    expect(followUpMembers([second, first], 1)).not.toEqual(followUpMembers(team, 1));
    expect(followUpMembers(team, "all")).toEqual([first, second]);
    expect(followUpMembers(team, 2)).toEqual([]);
    expect(followUpMembers(team, -1)).toEqual([]);
  });

  it("opens the matching conversation and draft from a team-results shortcut without another roster", () => {
    const team: SharedTeam = { team: "Example", club: "Club", asOf: "", athletes: [
      { name: "Player A", followUp: false, testingAttempts: 1, workouts: 0 },
      { name: "Player B", followUp: true, testingAttempts: 0, workouts: 1 },
    ] };
    const initialSelection = followUpSelection(["a", "b"], 1, true);
    const view = (ids: string[]) => renderToStaticMarkup(<CompactFollowUp team={team} playerIds={ids}
      initialSelection={initialSelection} renderConversation={i => <p>History {i}</p>} renderComposer={i => <p>Draft {i}</p>}/>);
    expect(view(["a", "b"])).toMatch(/<details class="cr-team-messages" open=""><summary>Contact and conversation<\/summary><p>History 1<\/p><\/details><p>Draft 1/);
    expect(view(["b", "a"])).toContain("The roster changed");
    expect(view(["b", "a"])).not.toContain("History 1");
  });

  it("holds a stale shortcut when its original player is already missing", () => {
    const team: SharedTeam = { team: "Example", club: "Club", asOf: "", athletes: [] };
    const html = renderToStaticMarkup(<CompactFollowUp team={team} playerIds={[]}
      initialSelection={followUpSelection([], 2, true)} renderComposer={() => <p>Message</p>}/>);
    expect(html).toContain("The roster changed");
    expect(html).not.toContain('id="cr-compose-title"');
  });

  it("reports an empty roster without offering a message", () => {
    const html = renderRoster([]);
    expect(html).toContain("No players on this roster.");
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<details");
    expect(html).not.toContain("Send to All");
  });
});
