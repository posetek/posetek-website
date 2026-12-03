import { expect, it, vi } from "vitest";
import { coachReportDestination } from "./coach-report-destination";

const school = "example-school";
const home = "/organization?orgId=" + school;
const choices = { teams: [{ organizationId: school, id: "varsity" }, { organizationId: school, id: "jv" }] };

it("opens the bound school's chooser without a team selection, email or invitation secret", async () => {
  const read = vi.fn().mockResolvedValue(choices);
  expect(await coachReportDestination(school, home, () => true, read)).toBe("/coach-report?orgId=example-school");
  expect(read).toHaveBeenCalledExactlyOnceWith(school);
});

it("preserves the normal staff destination when the school has no eligible reports", async () => {
  for (const teams of [[], [{ organizationId: "another-school", id: "jv" }], [{ organizationId: school, id: "" }]]) {
    expect(await coachReportDestination(school, home, () => true, async () => ({ teams }))).toBe(home);
  }
  expect(await coachReportDestination(school, home, () => true, async () => { throw Error("unavailable"); })).toBe(home);
});

it("cancels navigation when the account, operation or mounted page changed", async () => {
  const read = vi.fn().mockResolvedValue(choices);
  expect(await coachReportDestination(school, home, () => false, read)).toBeNull();
  expect(read).not.toHaveBeenCalled();
  for (const fail of [false, true]) {
    let current = true;
    expect(await coachReportDestination(school, home, () => current, async () => {
      current = false;
      if (fail) throw Error("unavailable");
      return choices;
    })).toBeNull();
  }
});
