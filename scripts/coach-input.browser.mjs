import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, webkit } from "../app/node_modules/playwright/index.mjs";

const app = fileURLToPath(new URL("../app/", import.meta.url));
const directory = await mkdtemp(join(tmpdir(), "coach-note-choices-"));
const url = "http://127.0.0.1/coach-demo/";
let html;
before(async () => {
  await promisify(execFile)(process.execPath, ["scripts/build-coach-demo.mjs", directory], { cwd: app });
  html = await readFile(join(directory, "index.html"), "utf8");
});
after(() => rm(directory, { recursive: true, force: true }));

async function demoPage(t, engine, width, reducedMotion) {
  const browser = await engine.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion });
  await page.route("**/*", route => route.request().url() === url
    ? route.fulfill({ contentType: "text/html", body: html }) : route.abort());
  return page;
}

async function openCoachesInput(page) {
  await page.getByRole("button", { name: "Close Team Results" }).click();
  await page.getByRole("button", { name: "Coaches Input", exact: true }).click();
}

for (const [engine, width] of [[chromium, 1320], [webkit, 320]]) {
  test(`Switching a report team keeps the active dialog open in ${engine.name()}`, async t => {
    const page = await demoPage(t, engine, width, "no-preference");
    await page.goto(url);
    for (const section of ["Team Results", "Coaches Input", "Schedule", "Athlete Follow Up"]) {
      if (section !== "Team Results")
        await page.getByRole("button", { name: section, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: section });
      await dialog.waitFor();
      const original = await dialog.elementHandle();
      for (const name of ["JV", "Varsity"]) {
        await dialog.getByRole("tab", { selected: true }).press("ArrowRight");
        await dialog.getByRole("tab", { name, exact: true, selected: true }).waitFor();
        assert(await original.evaluate(node => node.open && node.isConnected && node.dataset.motion === "open"));
        assert.equal(await page.evaluate(() => document.activeElement?.textContent), name);
      }
      await dialog.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await page.getByRole("dialog").count(), 0);
      const card = page.getByRole("button", { name: section, exact: true });
      assert(await card.evaluate(element => document.activeElement === element));
    }
  });

  test(`Schedule uses the selected team's month or phone week in ${engine.name()}`, async t => {
    const page = await demoPage(t, engine, width, "reduce");
    await page.goto(url);
    await page.getByRole("dialog", { name: "Team Results" }).press("Escape");
    const card = page.getByRole("button", { name: "Schedule", exact: true });
    await card.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Schedule" });
    const selector = dialog.getByRole("combobox", { name: "Player" });
    assert.equal(await selector.inputValue(), "");
    const mobile = width <= 720;
    const view = dialog.locator(mobile ? ".leader-calendar-week" : ".leader-calendar-grid");
    assert.equal(await view.count(), 1);
    assert.equal(await dialog.getByRole("combobox", { name: "Team", exact: true }).count(), 0);
    const previous = dialog.getByRole("button", { name: mobile ? "Previous week" : "Previous month" });
    if (mobile) {
      await previous.click();
      assert(await previous.isDisabled());
      await dialog.getByRole("button", { name: "Report", exact: true }).click();
    } else {
      assert(await previous.isDisabled());
      assert(await dialog.getByRole("button", { name: "Next month" }).isDisabled());
    }
    const chip = view.getByRole("button", { name: /First touch on the turn.*April 15/ });
    await chip.press("Enter");
    const varsity = page.getByRole("dialog", { name: "First touch on the turn", exact: true });
    assert.match(await varsity.locator(".cr-schedule-assignment h3").innerText(), /1 of 12 done.*1 unconfirmed/);
    for (const [name, state] of [["Player 01", "Due"], ["Player 03", "Done"], ["Player 05", "Completion unconfirmed"]]) {
      const row = varsity.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
      assert((await row.innerText()).includes(state));
    }
    await varsity.press("Escape");
    await varsity.waitFor({ state: "hidden" });
    assert(await chip.evaluate(element => document.activeElement === element));
    await selector.selectOption({ label: "Player 01" });
    await chip.click();
    assert.equal(await varsity.locator(".cr-schedule-work").count(), 1);
    await varsity.getByRole("button", { name: "Close", exact: true }).click();
    await dialog.getByRole("tab", { name: "JV", exact: true }).click();
    assert.equal(await selector.inputValue(), "");
    assert.equal(await dialog.getByText("First touch on the turn").count(), 0);
    await view.getByRole("button", { name: /Receiving with the back foot.*April 15/ }).press("Enter");
    const junior = page.getByRole("dialog", { name: "Receiving with the back foot", exact: true });
    assert.match(await junior.locator(".cr-schedule-assignment h3").innerText(), /1 of 9 done.*1 unconfirmed/);
    await junior.getByText("Player 25", { exact: true }).waitFor({ state: "visible" });
    await junior.press("Escape");
    await junior.waitFor({ state: "hidden" });
    await dialog.press("Escape");
    assert(await card.evaluate(element => document.activeElement === element));
  });
  test(`coach report develops once and stamps a chosen focus in ${engine.name()}`, async t => {
    const page = await demoPage(t, engine, width, "no-preference");
    await page.addInitScript(() => {
      window.coachAnimationStarts = [];
      document.addEventListener("animationstart", event => {
        window.coachAnimationStarts.push({
          name: event.animationName,
          target: event.target.id,
          heading: event.target.closest("h2")?.id,
          pseudo: event.pseudoElement,
        });
      }, true);
    });
    await page.goto(url);
    const dialog = page.getByRole("dialog", { name: "Coaches Input" });
    await page.waitForFunction(() => window.coachAnimationStarts.some(event => event.name === "tn-coach-develop"));
    await openCoachesInput(page);
    const tabs = dialog.getByRole("tab");
    const otherTeam = await tabs.nth(1).innerText();
    await tabs.first().press("End");
    await dialog.getByRole("tab", { name: otherTeam, selected: true }).waitFor();
    await dialog.locator(".coach-input__player").first().press("Enter");
    await dialog.getByRole("button", { name: /^A / }).press("Enter");
    await page.waitForFunction(() => window.coachAnimationStarts.some(event =>
      event.name === "tn-coach-ink-press" && event.target === "coach-focus-A-letter"));
    const openings = await page.evaluate(() => window.coachAnimationStarts.filter(event => event.name === "tn-coach-develop"));
    assert.deepEqual(openings.map(({ heading, pseudo }) => [heading, pseudo]), [["cr-dialog-heading", "::after"]]);
  });
  test(`blank coaching notes and custom focus in ${engine.name()} at ${width}px`, async t => {
    const page = await demoPage(t, engine, width, "reduce");
    await page.goto(url);
    const dialog = page.getByRole("dialog", { name: "Coaches Input" });
    const player = dialog.getByRole("button", { name: /Player 01 .*input/i });
    const openingRule = page.getByRole("dialog", { name: "Team Results" }).locator(".tn-coach-rule");
    assert.equal(await openingRule.evaluate(rule => getComputedStyle(rule, "::after").animationName), "none");
    await openCoachesInput(page);
    await player.waitFor();
    // Embedded type must load even when the browser blocks every asset request.
    const fonts = await page.evaluate(async () => {
      const faces = await Promise.all([
        document.fonts.load('700 16px "Montagu Slab"'),
        document.fonts.load('600 16px Manrope'),
      ]);
      return faces.map(group => group.length > 0 && group.every(face => face.status === "loaded"));
    });
    assert.deepEqual(fonts, [true, true]);
    await player.click();
    const choices = dialog.getByRole("group", { name: "Choose a training focus" });
    const [a, b, custom] = await choices.getByRole("button").all();
    assert.equal(await choices.getByRole("button").count(), 3);
    assert.equal(await choices.getByRole("button", { name: "C Custom focus" }).count(), 1);
    const field = dialog.getByRole("textbox", { name: "Coaching note" });
    const save = dialog.getByRole("button", { name: "Save note" });
    for (const option of [a, b, custom]) {
      await option.focus();
      await option.press("Enter");
      assert.equal(await option.getAttribute("aria-pressed"), "true");
      assert.equal(await choices.locator('[aria-pressed="true"]').count(), 1);
      assert.equal(await option.locator(".coach-input__letter").evaluate(letter => getComputedStyle(letter).animationName), "none");
      assert.equal(await field.inputValue(), "");
      assert.equal(await field.getAttribute("placeholder"), null);
      assert(await save.isDisabled());
      assert((await option.boundingBox()).height >= 44);
    }
    assert.equal(await custom.getAttribute("aria-expanded"), "true");
    const categories = dialog.getByRole("group", { name: "Custom focus category" });
    assert.deepEqual(await categories.getByRole("button").allTextContents(), ["Technique", "Speed", "Strength", "Fitness"]);
    const authored = "Follow the pass and offer a second option.";
    await field.fill(authored);
    assert(await save.isDisabled());
    const fitness = categories.getByRole("button", { name: "Fitness" });
    await fitness.click();
    assert(await save.isEnabled());
    for (const option of [a, b, custom]) {
      await option.click();
      assert.equal(await field.inputValue(), authored);
    }
    assert.equal(await fitness.getAttribute("aria-pressed"), "true");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await save.click();
    const savedPlayer = dialog.getByRole("button", { name: /Player 01 Up to date/i });
    await savedPlayer.click();
    const edit = dialog.getByRole("textbox", { name: "Edit coaching note" });
    assert.equal(await edit.inputValue(), authored);
    await a.click();
    assert.equal(await edit.inputValue(), authored);
    await edit.fill("An unsaved revision.");
    await custom.click();
    await categories.getByRole("button", { name: "Strength" }).click();
    assert.equal(await edit.inputValue(), "An unsaved revision.");
    await dialog.getByRole("button", { name: "Change player" }).click();
    await dialog.getByRole("button", { name: "Discard note" }).click();
    await savedPlayer.click();
    assert.equal(await edit.inputValue(), authored);
    assert.equal(await fitness.getAttribute("aria-pressed"), "true");

    // The same authored sentence can belong to A, B, or a custom focus.
    for (const option of [a, b]) {
      await option.click();
      const title = await option.textContent();
      const saveChanges = dialog.getByRole("button", { name: "Save changes" });
      assert(await saveChanges.isEnabled());
      assert.equal(await edit.inputValue(), authored);
      await saveChanges.click();
      await savedPlayer.waitFor();
      await page.reload();
      await openCoachesInput(page);
      await savedPlayer.click();
      assert.equal(await option.getAttribute("aria-pressed"), "true");
      assert.equal(await option.textContent(), title);
      assert.equal(await custom.getAttribute("aria-pressed"), "false");
      assert.equal(await edit.inputValue(), authored);
      assert(await saveChanges.isDisabled());
    }
    await dialog.getByRole("button", { name: "Change player" }).click();
    await dialog.locator(".coach-input__history summary").click();
    const [category, focus] = (await dialog.locator(".coach-input__history li span").first().innerText()).split(" · ");
    assert(focus);
    await savedPlayer.click();
    await custom.click();
    await categories.getByRole("button", { name: category, exact: true }).click();
    const saveChanges = dialog.getByRole("button", { name: "Save changes" });
    assert(await saveChanges.isEnabled(), "changing only the focus is a new edit");
    await saveChanges.click();
    await savedPlayer.waitFor();
    await page.reload();
    await openCoachesInput(page);
    await savedPlayer.click();
    assert.equal(await custom.getAttribute("aria-pressed"), "true");
    assert.equal(await categories.getByRole("button", { name: category, exact: true }).getAttribute("aria-pressed"), "true");
    assert.equal(await edit.inputValue(), authored);
  });
}
