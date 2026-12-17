import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { activityTeam, type AccountTeam } from "./coachFollowUpData";
import { CompactFollowUp } from "./share/CompactFollowUp";

const scope = { organizationId: "school", teamId: "blue" };
const athlete = (id: string, name: string) => ({ id, name, testingAttempts: 4, workouts: 0, followUp: true });
const published: AccountTeam = {
  club: "Example Club", team: "Blue", asOf: "2026-10-06", athletes: [
    athlete("first", "Player One"), athlete("second", "Player Two"), athlete("third", "Player Three"),
    athlete("removed", "Transferred Player"),
  ],
};
const confirmed = { signedIn: true, firstWorkoutCompleted: true, timerMinutes: 12.5, timerRecords: 2 };
const none = { signedIn: true, firstWorkoutCompleted: false, timerMinutes: 0, timerRecords: 0 };
const unknown = { signedIn: null, firstWorkoutCompleted: null, timerMinutes: null, timerRecords: null };
const live = {
  ...scope, asOf: "2026-12-06T20:00:00.000Z", athletes: [
    { id: "third", workouts: 0, followUp: true, activity: unknown },
    { id: "outside-report", workouts: 3, followUp: false, activity: confirmed },
    { id: "second", workouts: 0, followUp: true, activity: none },
    { id: "first", workouts: 2, followUp: false, activity: confirmed },
  ],
};

describe("signed-in Athlete Follow Up", () => {
  it("joins current player IDs in published roster order and preserves unrelated report fields", () => {
    const result = activityTeam(published, scope, live);
    expect(result.athletes.map(player => [player.id, player.workouts, player.activity])).toEqual([
      ["first", 2, confirmed], ["second", 0, none], ["third", 0, unknown],
    ]);
    expect(result.athletes[0]).toMatchObject({ name: "Player One", testingAttempts: 4, followUp: false });
    expect(result.asOf).not.toEqual(published.asOf);
    expect(published.athletes[0].workouts).toBe(0);
    const markup = renderToStaticMarkup(<CompactFollowUp team={result} showCompletions messagingEnabled={false}/>);
    expect(markup).toContain("12.5 min");
    expect(markup).toContain("No timer recorded");
    expect(markup).toContain("Unconfirmed");
    expect(markup).not.toContain("Transferred Player");
    expect(markup).toContain("Team texting is coming soon.");
  });

  it("rejects a reply for the same team ID in another club or a different team in this club", () => {
    for (const changed of [{ organizationId: "other" }, { teamId: "red" }]) {
      expect(() => activityTeam(published, scope, { ...live, ...changed })).toThrow("does not match");
    }
  });

  it("requires a unique row per ID and a valid check time, and respects an empty live roster", () => {
    expect(() => activityTeam(published, scope, { ...live, athletes: [...live.athletes, live.athletes[0]] })).toThrow("duplicate");
    expect(() => activityTeam(published, scope, { ...live, asOf: "" })).toThrow("does not match");
    expect(activityTeam(published, scope, { ...live, athletes: [] }).athletes).toEqual([]);
  });
});
