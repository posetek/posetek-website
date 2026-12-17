import { readFileSync, writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import GuardianWorkoutPage from "../src/pages/guardian-sms/GuardianWorkoutPage";
import { PlayerGuardianInfo } from "../src/pages/guardian-sms/PlayerGuardianInfo";
import { playerNoticeKey } from "../src/pages/guardian-sms/usePlayerGuardianInfo";
import { GuardianWorkoutShell } from "../src/pages/guardian-sms/GuardianWorkoutShell";
import { GuardianWorkoutChoice } from "../src/pages/guardian-sms/GuardianWorkoutChoice";
import { confirmsReminderChange, linkedChildren, reminderChange, usMobile } from "../src/pages/guardian-sms/workoutSms";
import type { ReminderPermission } from "../src/pages/guardian-sms/workoutSms";
vi.mock("../src/lib/firebase", () => ({ auth: { currentUser: { uid: "guardian" } }, cloud: {} }));
const css = readFileSync(new URL("../src/pages/guardian-sms/guardian-workout.css", import.meta.url), "utf8");

const child = { playerId: "sample", firstName: "Sample player", teamName: "U16 Boys ECNL-RL" };
const view: ReminderPermission = {
  status: "available", scopeToken: "test-only", organizationName: "Vacaville United Soccer Club", teamName: child.teamName,
  disclosureVersion: "guardian-workout-sms-v1",
  disclosure: "I am this player’s parent or legal guardian and this is my mobile number. I agree to receive recurring SMS from PoseTek Inc. about team workouts and supplementary training at my coach’s request. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help. Consent is optional and is not a condition of purchase.",
  termsUrl: "https://posetek.net/team-reminders/terms/",
  privacyUrl: "https://posetek.net/team-reminders/privacy/",
};
function render(permission = view) {
  return renderToStaticMarkup(<GuardianWorkoutShell onSignOut={() => {}} busy={false}>
    <GuardianWorkoutChoice child={child} view={permission} busy={false} onChange={() => {}} />
  </GuardianWorkoutShell>);
}

describe("guardian reminders", () => {
  it("requires a choice among multiple children before showing any request", () => {
    const html = renderToStaticMarkup(<GuardianWorkoutPage uid="guardian"
      roster={[child, { playerId: "second", firstName: "Sample sibling", teamName: "Blue" }]}
      onSignOut={() => {}} signOutError="" signingOut={false} />);
    expect(html).toContain("Select your child");
    expect(html).toContain("Sample player");
    expect(html).toContain("Sample sibling");
    expect(html).not.toMatch(/<form|checkbox|type="tel"/);
  });

  it("informs a player without asking for permission and scopes local dismissal per account and player", async () => {
    const html = renderToStaticMarkup(<PlayerGuardianInfo notice={{ setup: { status: "linkedHelp" }, dismissed: false, dismiss: vi.fn(), choose: vi.fn() }} />);
    expect(html).toContain("parent invitation code");
    expect(html).not.toMatch(/<form|<input|Request reminders/);
    const key = await playerNoticeKey("first-account", "first-child");
    expect(key).not.toContain("first-account");
    expect(key).not.toContain("first-child");
    expect(await playerNoticeKey("first-account", "second-child")).not.toBe(key);
    expect(await playerNoticeKey("second-account", "first-child")).not.toBe(key);
  });

  it("shows optional terms, separate empty choices and blank contact fields", () => {
    const html = render();
    expect(html).toContain("only after staff review and once your team’s reminder service is available");
    expect(render({ ...view, status: "pending" })).toContain("only when your team’s reminder service is available");
    expect(html).toContain(view.disclosure);
    expect(html).toContain(view.termsUrl);
    expect(html).toContain(view.privacyUrl);
    expect(html).toContain("I have read the SMS privacy notice.");
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).not.toMatch(/checked|value=|test-only/);
    expect(html).toContain("Skip for now");
    expect(html).toMatch(/disabled="">Request reminders/);
    // Synthetic carrier proof only. Neither the fixture nor a preview route ships in the app.
    if (process.env.GUARDIAN_PREVIEW) writeFileSync(process.env.GUARDIAN_PREVIEW,
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'"><title>PoseTek · Sample guardian</title><style>body{margin:0}' + css + "</style>" + html + "</html>", { flag: "wx", mode: 0o600 });
  });

  it("requires both acknowledgments, the matching disclosure and US mobile", () => {
    const form = new FormData();
    form.set("guardianName", " Example Guardian ");
    form.set("mobile", "(415) 555-0101");
    expect(reminderChange(child.playerId, view, "request", form)).toBeNull();
    form.set("agreed", "on");
    expect(reminderChange(child.playerId, view, "request", form)).toBeNull();
    form.set("privacyAcknowledged", "on");
    expect(reminderChange(child.playerId, view, "request", form)).toEqual({
      playerId: child.playerId, action: "request", scopeToken: view.scopeToken, guardianName: "Example Guardian", mobile: "+14155550101",
      agreed: true, privacyAcknowledged: true, disclosureVersion: view.disclosureVersion,
    });
    expect(reminderChange(child.playerId, { ...view, scopeToken: undefined }, "request", form)).toBeNull();
    expect(reminderChange(child.playerId, { ...view, disclosureVersion: "old" }, "request", form)).toBeNull();
    expect(usMobile("+44 1234567890")).toBeNull();
    expect(usMobile("+1.415.555.0101")).toBe("+14155550101");
    form.delete("agreed");
    expect(reminderChange(child.playerId, view, "request", form)).toBeNull();
  });

  it("scopes skips and withdrawals and never carries contact information into them", () => {
    expect(reminderChange(child.playerId, view, "skip")).toEqual({ playerId: child.playerId, action: "skip", scopeToken: view.scopeToken });
    expect(reminderChange(child.playerId, view, "withdraw")).toBeNull();
    for (const status of ["approved", "pending"] as const) {
      expect(reminderChange(child.playerId, { ...view, status }, "withdraw")).toEqual({ playerId: child.playerId, action: "withdraw", scopeToken: view.scopeToken });
      expect(render({ ...view, status })).toContain(status === "pending" ? "Withdraw request" : "Turn off reminders");
    }
  });

  it.each(["held", "stopped"] as const)("allows withdrawal only with an existing scoped grant while %s", status => {
    const paused = { ...view, status, last4: "0101", canWithdraw: true };
    expect(render(paused)).toContain("Withdraw permission");
    expect(render(paused)).not.toMatch(/0101|Request reminders|<form/);
    expect(reminderChange(child.playerId, paused, "withdraw")).toEqual({ playerId: child.playerId, action: "withdraw", scopeToken: view.scopeToken });
    for (const invalid of [{ ...paused, canWithdraw: false }, { ...paused, scopeToken: "" }, { ...paused, status: "parentRequired" as const }]) {
      expect(render(invalid)).not.toContain("Withdraw permission");
      expect(reminderChange(child.playerId, invalid, "withdraw")).toBeNull();
    }
    expect(reminderChange(child.playerId, paused, "skip")).toBeNull();
    expect(reminderChange(child.playerId, paused, "request")).toBeNull();
  });

  it("accepts only a scoped revocation or a confirmed withdrawal while a hold remains", () => {
    const scopeToken = "confirmed";
    expect(confirmsReminderChange("withdraw", { status: "revoked", scopeToken })).toBe(true);
    for (const status of ["held", "stopped", "revoked"] as const) {
      expect(confirmsReminderChange("withdraw", { status, scopeToken, canWithdraw: false })).toBe(true);
      expect(confirmsReminderChange("withdraw", { status, scopeToken, canWithdraw: true, withdrawn: true })).toBe(false);
      expect(confirmsReminderChange("withdraw", { status, canWithdraw: false, withdrawn: true })).toBe(false);
      expect(confirmsReminderChange("withdraw", { status, scopeToken: "  ", canWithdraw: false })).toBe(false);
      if (status !== "revoked") expect(confirmsReminderChange("withdraw", { status, scopeToken })).toBe(false);
    }
    for (const status of ["approved", "pending", "available"] as const)
      expect(confirmsReminderChange("withdraw", { status, scopeToken, canWithdraw: false, withdrawn: true })).toBe(false);
  });

  it.each(["verifyEmail", "unavailable"] as const)("requires an explicit withdrawal receipt when %s", status => {
    const receipt = { status, withdrawn: true, canWithdraw: false };
    expect(confirmsReminderChange("withdraw", receipt)).toBe(true);
    expect(confirmsReminderChange("withdraw", { status })).toBe(false);
    expect(confirmsReminderChange("withdraw", { status, canWithdraw: false })).toBe(false);
    expect(confirmsReminderChange("withdraw", { ...receipt, canWithdraw: true })).toBe(false);
    expect(confirmsReminderChange("withdraw", { ...receipt, withdrawn: false })).toBe(false);
    expect(confirmsReminderChange("request", receipt)).toBe(false);
    expect(confirmsReminderChange("skip", receipt)).toBe(false);
  });

  it("only lists verified child summaries and never prompts a skipped, stopped or unlinked account", () => {
    expect(linkedChildren({ children: [child, {}, { playerId: "x" }] })).toEqual([child]);
    expect(linkedChildren(null)).toEqual([]);
    for (const status of ["skipped", "revoked", "parentRequired", "stopped", "unavailable", "held", "verifyEmail"] as const) {
      const html = render({ ...view, status });
      expect(html).not.toContain("<form");
      expect(html.includes("Review reminders")).toBe(status === "skipped" || status === "revoked");
    }
    expect(render({ ...view, privacyUrl: "https://example.org/" })).not.toContain("<form");
  });
});
