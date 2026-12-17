import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { flow, takeToken, post } from "../deployment/parent-verification/verify.mjs";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const html = await read("../deployment/parent-verification/index.html");
const disclosure = html.match(/<span id="disclosure">([^<]+)</)[1];
const token = "a".repeat(64), challenge = "b".repeat(64), proof = "c".repeat(64);
const open = {
  status: "available", organizationName: "Example Club", teamName: "Example Team",
  disclosureVersion: "guardian-phone-sms-v1", disclosure,
  termsUrl: "https://posetek.net/team-reminders/terms/", privacyUrl: "https://posetek.net/team-reminders/privacy/",
};
const phone = { mobile: "(202) 555-0199", codeConsent: "on" };
const request = { guardianName: "Test Parent", relationship: "parent", agreed: "on", privacyAcknowledged: "on" };

test("private flow is separate from the public examples and matches both disclosures", async () => {
  const example = await read("../app/astro/public/team-reminders/index.html");
  assert.ok(example.includes(disclosure));
  assert.ok(example.includes(html.match(/name="codeConsent" required>\s*([^<]+)</)[1]));
  assert.doesNotMatch(example, /verify\.mjs|parentReminderVerification|<script/);
  assert.equal(html.match(/href="\/team-reminders\/terms\/"/g).length, 2);
  assert.equal(html.match(/href="\/team-reminders\/privacy\/"/g).length, 2);
  assert.equal(html.match(/name="(?:codeConsent|agreed|privacyAcknowledged)" required/g).length, 3);
  assert.doesNotMatch(html, /\schecked\b|https?:\/\/(?!us-central1-kickai-69dd0\.cloudfunctions\.net)/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  assert.match(html, /form-action 'none'/);
  const source = await read("../deployment/parent-verification/verify.mjs");
  assert.doesNotMatch(source, /localStorage|sessionStorage|cookie|console\.|innerHTML|sendBeacon|indexedDB/);
});

test("the private fragment is immediately removed, even for malformed, framed and preview links", () => {
  const pathname = "/team-reminders/verify/";
  for (const changes of [{}, { origin: "https://example.org" }, { hash: "#" + token.toUpperCase() },
    { hash: "#" + token + "!" }, { search: "?campaign=test" }, { hash: "" }, { framed: true }]) {
    let replaced;
    const self = {};
    const value = takeToken({ top: changes.framed ? {} : self, self,
      location: { origin: "https://posetek.net", pathname, hash: "#" + token, ...changes },
      history: { replaceState: (...args) => { replaced = args; } } });
    assert.deepEqual(replaced, [null, "", pathname]);
    assert.equal(value, Object.keys(changes).length ? undefined : token);
  }
});

test("only a valid private link can open, and mismatched policy responses fail closed", async () => {
  let calls = 0;
  const session = flow("invalid", disclosure, async () => { calls++; });
  await assert.rejects(session.submit());
  assert.equal(calls, 0);
  for (const change of [{ disclosure: "wrong" }, { termsUrl: "invalid" }, { status: "unavailable" },
    { privacyUrl: undefined }, { disclosureVersion: "other" }, { teamName: "" }]) {
    await assert.rejects(flow(token, disclosure, async () => ({ ...open, ...change })).submit());
  }
});

test("one code is separate from consent, verification and a pending request", async () => {
  const calls = [];
  const session = flow(token, disclosure, async data => {
    calls.push(data);
    return ({ open, sendCode: { status: "codeSent", challenge }, verifyCode: { status: "verified", proof },
      request: { status: "pending" } })[data.action];
  });
  assert.deepEqual(await session.submit(), { step: "sendCode", team: "Example Club · Example Team" });
  for (const bad of [{ mobile: phone.mobile }, { ...phone, codeConsent: "off" }, { ...phone, mobile: "0199" }])
    await assert.rejects(session.submit(bad));
  assert.deepEqual(calls, [{ token, action: "open" }]);
  assert.deepEqual(await session.submit(phone), { step: "verifyCode" });
  assert.deepEqual(calls[1], { token, action: "sendCode", mobile: phone.mobile, codeConsent: true });
  await assert.rejects(session.submit({ code: "12345" }));
  assert.deepEqual(await session.submit({ code: "012345" }), { step: "request" });
  assert.deepEqual(calls[2], { token, action: "verifyCode", challenge, code: "012345" });
  for (const name of Object.keys(request)) await assert.rejects(session.submit({ ...request, [name]: "" }));
  await assert.rejects(session.submit({ ...request, relationship: "player" }));
  assert.equal(calls.length, 3);
  assert.deepEqual(await session.submit({ ...request, playerId: "untrusted" }), { step: "closed" });
  assert.deepEqual(calls[3], { token, action: "request", proof, guardianName: "Test Parent",
    relationship: "parent", agreed: true, privacyAcknowledged: true, disclosureVersion: open.disclosureVersion });
  await assert.rejects(session.submit(request));
  assert.equal(calls.length, 4);
});

test("closing the page discards outstanding results and blocks duplicate code requests", async () => {
  let calls = 0, respond;
  const session = flow(token, disclosure, data => {
    if (data.action === "open") return open;
    calls++;
    return new Promise(resolve => { respond = resolve; });
  });
  await session.submit();
  const first = session.submit(phone);
  await assert.rejects(session.submit(phone));
  session.close();
  respond({ status: "codeSent", challenge });
  await assert.rejects(first);
  await assert.rejects(session.submit(phone));
  assert.equal(calls, 1);
});

test("the callable receives only a POST envelope without credentials, referrer, cache or redirects", async t => {
  const data = { action: "open", token };
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://us-central1-kickai-69dd0.cloudfunctions.net/parentReminderVerification");
    assert.equal(options.method, "POST");
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    assert.deepEqual(JSON.parse(options.body), { data });
    return { ok: true, json: async () => ({ result: open }) };
  });
  assert.deepEqual(await post(data), open);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a management link verifies the number again and cannot be used to grant consent", async () => {
  const calls = [];
  const session = flow(token, disclosure, async data => {
    calls.push(data);
    return ({ open: { ...open, manageOnly: true }, sendCode: { status: "codeSent", challenge },
      verifyCode: { status: "verified", proof }, withdraw: { status: "revoked" } })[data.action];
  });
  await session.submit();
  await assert.rejects(session.submit(request));
  await session.submit(phone);
  assert.deepEqual(await session.submit({ code: "012345" }), { step: "withdraw" });
  await assert.rejects(session.submit(request));
  assert.equal(calls.length, 3);
  assert.deepEqual(await session.submit({ confirmWithdrawal: "on", ...request }), { step: "closed" });
  assert.deepEqual(calls[3], { token, action: "withdraw", proof });
  await assert.rejects(session.submit({ confirmWithdrawal: "on" }));
});
