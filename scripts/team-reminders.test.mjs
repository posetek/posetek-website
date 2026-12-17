import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { SMS_PUBLIC_FILES, mergeStaticFiles, sha1 } from "./astro-assets.mjs";

const source = fileURLToPath(new URL("../app/astro/public/", import.meta.url));
const guide = "/team-reminders/";
const pages = [guide, guide + "terms/", guide + "privacy/"];
const assets = [...pages.map(path => path + "index.html"), guide + "style.css", guide + "consent.png"];
// During static review the new materials are separate from the pinned, serving
// documents. Move them into app/astro/public/team-reminders with the receipt.
const materials = fileURLToPath(new URL("../deployment/guardian-verification-materials/", import.meta.url));
const page = path => readFile(join(materials, path.slice(guide.length), "index.html"), "utf8");

test("each guardian page identifies the program, sender and support without collecting personal data", async () => {
  for (const path of pages) {
    const html = await page(path);
    for (const phrase of [
      "PoseTek Inc.", "Vacaville United Soccer Club", "Fremont Rush", "James Logan High School",
      "(833) 420-3070", "STOP", "HELP", "mailto:dylank@posetek.net",
      `rel="canonical" href="https://posetek.net${path}"`, 'href="/team-reminders/style.css"',
    ]) assert.ok(html.includes(phrase), path + " missing " + phrase);
    for (const target of pages.filter(item => item !== path)) {
      assert.ok(html.includes(`href="${target}"`), path + " missing link to " + target);
    }
    assert.doesNotMatch(html, /<(?:script|form|iframe)\b|\son\w+\s*=|guardian-sms\//i);
    for (const [control] of html.matchAll(/<(?:input|button)\b[^>]*>/gi)) {
      assert.match(control, /\sdisabled\b/);
      assert.doesNotMatch(control, /\s(?:checked|required|value|formaction)\b/);
    }
  }
});

test("guardian choices are independent, optional and visibly separate from login", async () => {
  const html = await page(guide);
  assert.match(html, /href="\/signin"/);
  assert.match(html, /verified parent account linked to your player/);
  assert.match(html, /Account settings/);
  assert.match(html, /verify your number before sending/);
  assert.match(html, /Example only/);
  assert.ok(html.includes('href="/team-reminders/consent.png"'));
  assert.ok(html.includes("Do not enter your child’s number"));
  const proof = await readFile(join(source, guide, "consent.png"));
  assert.equal(proof.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.match(html, /Skip for now/);
  assert.match(html, /Request reminders/);
  const choices = [...html.split('<h2 id="phone">')[0].matchAll(/<label class="choice">([\s\S]*?)<\/label>/g)].map(match => match[1]);
  assert.equal(choices.length, 2);
  for (const choice of choices) assert.match(choice, /<input type="checkbox" disabled>/);
  assert.ok(choices[0].includes("I am this player’s parent or legal guardian and this is my mobile number. I agree to receive recurring SMS from PoseTek Inc. about team workouts and supplementary training at my coach’s request. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help. Consent is optional and is not a condition of purchase."));
  assert.ok(choices[1].includes("I have read the SMS privacy notice."));
  assert.match(await page(guide + "privacy/"), /does not sell or share mobile information, SMS opt-in data or text messaging consent with third parties or affiliates for marketing or promotional purposes/);
});

test("the phone example separates a requested code from optional recurring reminders", async () => {
  const html = (await page(guide)).split('<figcaption id="phone-title">')[1].split("</figure>")[0];
  const [oneCode, recurring] = html.split("3. Choose workout reminders");
  for (const part of [oneCode, recurring]) {
    assert.ok(part.includes('href="/team-reminders/terms/"'));
    assert.ok(part.includes('href="/team-reminders/privacy/"'));
    assert.ok(part.includes("disabled>Skip</button>"));
  }
  assert.equal(oneCode.match(/type="checkbox" disabled/g).length, 1);
  assert.match(oneCode, /I am the parent or legal guardian. Send one PoseTek verification code to my mobile number. Message and data rates may apply. This does not sign me up for reminders\./);
  assert.doesNotMatch(oneCode, /Request reminders/);
  assert.match(oneCode, /Send code[\s\S]*Six-digit code[\s\S]*Verify code/);
  assert.equal(recurring.match(/type="checkbox" disabled/g).length, 2);
  assert.equal(recurring.match(/type="radio" disabled/g).length, 2);
  const linked = (await page(guide)).split('<h2 id="phone">')[0];
  for (const [, consent] of linked.matchAll(/<label class="choice">([\s\S]*?)<\/label>/g)) {
    assert.ok(recurring.includes(consent));
  }
  const proof = await readFile(join(materials, "parent-verification.png"));
  assert.equal(proof.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.ok(html.includes('href="/team-reminders/parent-verification.png"'));
  for (const path of pages) {
    const document = await page(path);
    assert.match(document, /withdraw/i);
    assert.match(document, /15 minutes/);
    assert.doesNotMatch(document, /https?:\/\/[^" ]*cloudfunctions|#[a-f0-9]{64}/);
  }
});

test("the protected website merge preserves prior SMS files and refuses changes to pinned assets", async t => {
  const baseline = JSON.parse(await readFile(new URL("../deployment/homepage-baseline.json", import.meta.url), "utf8"));
  const folder = await mkdtemp(join(tmpdir(), "posetek-reminder-assets-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  // The two staff pages are built from .astro layouts. Only the guardian pages are public source files.
  const paths = SMS_PUBLIC_FILES.filter(path => path.startsWith(guide) || path.startsWith("/guardian-sms/"));
  const records = await mergeStaticFiles(source, folder, baseline.files, paths, "SMS program file");
  for (const path of assets) {
    assert.equal(records.filter(item => item.path === path).length, 1);
    assert.equal(sha1(await readFile(join(folder, path))), sha1(await readFile(join(source, path))));
  }
  for (const old of baseline.files.filter(item => item.path.startsWith("/guardian-sms/"))) {
    assert.equal(sha1(await readFile(join(folder, old.path))), old.sha);
  }
  await assert.rejects(
    mergeStaticFiles(source, folder, [{ path: assets[0], sha: "different" }], assets, "SMS program file"),
    /SMS program file collision/,
  );
});
