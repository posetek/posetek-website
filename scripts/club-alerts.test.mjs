import assert from "node:assert/strict";
import test from "node:test";
import { configureClubAlerts } from "./club-alerts.mjs";

const published = '<form hidden id="club-interest"><input type="hidden" name="form-name" value="club-interest" /></form>';
function fixture({ html = published, forms = [{ name: "club-interest", id: "clubs" }] } = {}) {
  const created = [];
  const hooks = [];
  function call(operation, params) {
    if (operation === "listSiteForms") return forms;
    if (operation === "listHooksBySiteId") {
      assert.equal(params.form_id, "clubs");
      return hooks.filter(entry => entry.form_id === params.form_id);
    }
    assert.equal(operation, "createHookBySiteId");
    const { body } = params;
    assert.equal(body.site_id, params.site_id);
    assert.equal(body.form_id, "clubs");
    assert.equal(body.event, "submission_created");
    assert.equal(body.type, "email");
    created.push(body.data.email);
    hooks.push(body);
  }
  const request = async url => ({ ok: true, url, text: async () => html });
  return { hooks, created, run: apply => configureClubAlerts({ call, request, apply }) };
}

test("Coaches alerts wait for production form detection, even with a registered preview", async () => {
  const preview = fixture({ html: '<form hidden id="club-interest" data-netlify="true"></form>' });
  assert.match((await preview.run(true))[0], /Waiting/);
  assert.deepEqual(preview.created, []);
  for (const forms of [[], [{name:"club-interest"}], [{name:"other",id:"other"}]]) {
    const f = fixture({ forms });
    await assert.rejects(f.run(true), /valid ID/);
    assert.deepEqual(f.created, []);
  }
});

test("Coaches alerts are scoped, opt in to writes, and can resume a partial setup", async () => {
  const f = fixture();
  await f.run();
  assert.deepEqual(f.created, []);
  await f.run(true);
  await f.run(true);
  assert.deepEqual(f.created, ["nolanj@posetek.net", "dylank@posetek.net"]);
  f.hooks.pop();
  await f.run(true);
  assert.deepEqual(f.created.slice(2), ["dylank@posetek.net"]);
  f.hooks[0].disabled = true;
  f.hooks.pop();
  await assert.rejects(f.run(true), /confirmation/);
  assert.equal(f.created.length, 4);
  assert.equal(f.created.at(-1), "dylank@posetek.net");
});

test("Coaches alerts recognize the Netlify rewrite but require the field inside the matching form", async () => {
  const field = "<input type='hidden' name='form-name' value='club-interest' />";
  const tag = "<form hidden id='club-interest' method='post' name='club-interest'>";
  const hosted = fixture({ html: tag + field + "</form>" });
  assert.equal((await hosted.run(false)).length, 2);
  assert.deepEqual(hosted.created, []);
  for (const html of [
    tag + "</form><form>" + field + "</form>",
    tag + field.replace("club-interest", "other") + "</form>",
    tag.replace(" id=", " data-id=") + field + "</form>",
  ]) {
    const f = fixture({ html });
    assert.match((await f.run(true))[0], /Waiting/);
    assert.deepEqual(f.created, []);
  }
});
