import { describe, expect, it } from "vitest";
import { accountDestination, accountError, athleteSignInUrl } from "./account-entry";
import type { AccountRole } from "./account-entry";
import { getSafeReturnToUrl } from "./landing-helpers";

const origin = "https://posetek.example";
const base = origin + "/signin";
const route = (role: AccountRole, target = "", player = "canonical-player") => accountDestination(role, player, target ? "?returnTo=" + encodeURIComponent(target) : "", base, origin);

describe("account entry destinations", () => {
  it("keeps the app's Stats selection through sign-in without putting it in the query", () => {
    for (const key of ["review", "test"]) {
      const hash = "#" + key + "=" + "a2".repeat(32);
      const result = new URL("/athlete?view=stats" + hash, origin);
      const signIn = new URL(athleteSignInUrl(result), origin);
      expect(signIn.searchParams.get("returnTo")).toBe("/athlete?view=stats");
      expect(signIn.hash).toBe(hash);
      expect(accountDestination("player", "player", signIn.search, signIn.href, origin)).toBe(result.href);
      expect(accountDestination("coach", null, signIn.search, signIn.href, origin)).not.toContain(hash);
      expect(athleteSignInUrl(new URL("/athlete?view=workouts" + hash, origin))).not.toContain("#");
    }
    expect(athleteSignInUrl(new URL("/athlete?view=stats#review=other", origin))).not.toContain("#");
  });

  it("returns only signed-in club coaches to their selected report", () => {
    const target = "/coach-report?orgId=school&teamId=varsity";
    expect(route("coach", target)).toBe(origin + target);
    expect(route("coach", "/coach-report?orgId=school")).toBe(origin + "/coach-report?orgId=school");
    expect(route("coach", "https://elsewhere.example" + target)).toBe(route("coach"));
    for (const role of ["admin", "leader", "manager", "independent", "player", "pending"] as const) {
      expect(route(role, target)).toBe(route(role));
    }
  });
  it.each(["/join", "/organization?orgId=club&teamId=team", "/programs?player=athlete&orgId=club", "/insights?orgId=club"]) ("accepts the explicit same-origin destination %s", target => {
    expect(getSafeReturnToUrl("?returnTo=" + encodeURIComponent(target), base, origin)).toBe(origin + target);
  });
  it.each(["https://elsewhere.example/join", "//elsewhere.example/programs", "javascript:alert(1)", "https://person:secret@posetek.example/join", "/signin", "/admin/unknown", "/join/unknown"]) ("rejects unsafe or unsupported return target %s", target => {
    expect(getSafeReturnToUrl("?returnTo=" + encodeURIComponent(target), base, origin)).toBeNull();
  });
  it.each(["admin", "manager", "coach"] as const)("honors staff return intent for %s", role => {
    expect(route(role, "/programs?player=p&orgId=o&teamId=t")).toBe(origin + "/programs?player=p&orgId=o&teamId=t");
    expect(route(role, "/insights?orgId=o")).toBe(origin + "/insights?orgId=o");
    expect(route(role, "/join")).toBe(origin + "/join");
  });
  it("uses current role homes without a return request", () => {
    expect(route("admin")).toBe("/admin");
    expect(route("manager")).toBe("/organization");
    expect(route("leader")).toBe("/organization/leader");
    expect(route("leader", "/admin/accounts")).toBe("/organization/leader");
    expect(route("manager", "/organization/leader")).toBe("/organization");
    expect(route("coach")).toBe("/insights");
    expect(route("independent")).toBe("/insights");
    expect(route("player")).toBe("/athlete?player=canonical-player&userType=player&view=stats");
    expect(route("pending")).toBe("/join");
  });
  it("returns only an admin to the exact synthetic staff test", () => {
    const test = "/coach-report?staffTest=niall";
    expect(route("admin", test)).toBe(origin + test);
    for (const role of ["coach", "manager", "leader", "player", "pending", "independent"] as const) {
      expect(route(role, test)).toBe(route(role));
    }
    for (const target of [test + "&teamId=real", test + "&staffTest=niall", test + "#player", "https://elsewhere.example" + test]) {
      expect(route("admin", target)).toBe("/admin");
    }
  });
  it("restores a selected dashboard preview after administrator sign-in", () => {
    const preview = "/organization/leader?organizationId=club-a";
    expect(route("admin", preview + "&irrelevant=x")).toBe(origin + preview);
    const schedule = "&view=schedule&teamId=green&week=2026-12-14";
    expect(route("admin", preview + schedule + "&day=wed&irrelevant=x")).toBe(origin + preview + schedule);
    for (const role of ["leader", "manager", "coach", "player", "pending", "independent"] as const) {
      expect(route(role, preview)).toBe(route(role));
    }
    for (const target of ["/organization/leader", preview + "&organizationId=b", "/organization/leader?organizationId=a%2Fb"]) {
      expect(route("admin", target)).toBe("/admin");
    }
  });
  it.each(["/admin", "/admin/access", "/admin/user-issues?issue=" + "a".repeat(64), "/admin/accounts/player/example?workoutSource=personalWorkoutLogs&workoutLog=log-1"])("preserves the admin destination only for administrators: %s", target => {
    expect(route("admin", target)).toBe(origin + target);
    for (const role of ["coach", "manager", "independent", "player", "pending"] as const) expect(route(role, target)).toBe(route(role));
  });
  it("returns a signed-out player to the app's full test results link", () => {
    const report = "/athlete?userType=player&view=stats&screen=report";
    expect(route("player", report)).toBe(origin + report);
  });
  it("returns players to Training and preserves canonical player parameters", () => {
    expect(route("player", "/programs?player=canonical-player")).toBe(origin + "/programs?player=canonical-player");
    const training = "/athlete?player=canonical-player&userType=player&view=training";
    expect(route("player", training)).toBe(origin + training);
    expect(route("player", "/feed.html?activity=123")).toBe("/athlete?player=canonical-player&userType=player&view=stats");
  });
  it.each(["/admin/accounts?orgId=club&directoryTab=staff&search=Ana&page=2", "/admin/organizations?orgId=club&teamId=u15", "/admin/programs?players=ana&orgId=club&teamId=u15", "/admin/programs/personalized?players=ana", "/admin/accounts/coach/coach-1?directoryTab=staff", "/admin/accounts/player/ana/results/sprint?orgId=club", "/admin/accounts/player/ana/results/sprint/rep-1?session=s"]) ("restores workspace/evidence sign-in intent only for admins: %s", target => {
    expect(route("admin", target)).toBe(origin + target);
    for (const role of ["coach", "manager", "independent", "player", "pending"] as const) expect(route(role, target)).toBe(route(role));
  });
  it.each(["/admin/accounts/coach/%00", "/admin/accounts/coach/a%2Fb", "/admin/accounts/player/ana/results/sprint/%7f", "/admin/accounts/player/ana/results/%E0%A4%A", "/admin/programs/unknown"]) ("rejects malformed admin return IDs/routes: %s", target => {
    expect(getSafeReturnToUrl("?returnTo=" + encodeURIComponent(target), base, origin)).toBeNull();
  });
  it.each(["/organization", "/insights", "/roster", "/coachesview.html"]) ("does not route a player to staff-only surface %s", target => {
    expect(route("player", target)).toBe("/athlete?player=canonical-player&userType=player&view=stats");
  });
  it("does not confuse independent coaches with managed staff", () => {
    expect(route("independent", "/insights")).toBe(origin + "/insights");
    expect(route("independent", "/organization")).toBe(origin + "/organization");
    expect(route("independent", "/join")).toBe(origin + "/join");
  });
  it("sends unlinked accounts to activation, not arbitrary authenticated surfaces", () => {
    expect(route("pending", "/programs?player=other")).toBe("/join");
    expect(route("pending", "/insights")).toBe("/join");
    expect(route("pending", "/join")).toBe(origin + "/join");
  });
});

describe("recoverable account errors", () => {
  it("offers sign-in/reset for an existing address", () => {
    expect(accountError({ code: "auth/email-already-in-use" })).toMatch(/Sign in.*reset your password/);
  });
  it("does not echo provider errors containing user input", () => {
    expect(accountError({ code: "auth/invalid-credential", message: "secret@example.com password raw" })).not.toMatch(/secret|raw/);
    expect(accountError(new Error("secret"), "Try again.")).toBe("Try again.");
  });
});
