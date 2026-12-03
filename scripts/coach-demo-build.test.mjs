import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { coachDemoVersion, createCoachDemoSnapshot } from "../app/scripts/coach-demo-snapshot.mjs";

const execute = promisify(execFile);
const app = fileURLToPath(new URL("../app/", import.meta.url));

test("builds one offline-capable public page using only the generated roster", async t => {
  const output = await mkdtemp(join(tmpdir(), "test-public-coach-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  await execute(process.execPath, ["scripts/build-coach-demo.mjs", output], {
    cwd: app, env: { ...process.env, VITE_COACH_NOTES: "1", VITE_COACH_DEMO_USAGE: "1" },
  });
  assert.deepEqual(await readdir(output), ["index.html"]);
  const page = await readFile(join(output, "index.html"), "utf8");
  const data = page.match(/<script type="application\/json" id="coach-demo-data">([\s\S]*?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(data), { version: coachDemoVersion, snapshot: createCoachDemoSnapshot() });
  assert.match(page, /<meta name="posetek-report-kind" content="synthetic-coach-demo">/);
  const script = page.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  const hash = createHash("sha256").update(script).digest("base64");
  assert.ok(page.includes("script-src 'sha256-" + hash + "'"));
  assert.ok(page.includes("connect-src 'none'"));
  assert.doesNotMatch(page, /<script[^>]*\ssrc=|<(?:iframe|link)[^>]+https?:|offline-report|\/\.netlify\/functions\/|view\.bin/);
});

test("keeps private data outside the public build entry point and preserves existing output", async t => {
  const output = await mkdtemp(join(tmpdir(), "test-public-coach-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const input = join(output, "sample.json");
  await writeFile(input, "{}");
  await assert.rejects(execute(process.execPath, ["scripts/build-coach-demo.mjs", output, input], { cwd: app }), /Usage:/);
  await assert.rejects(execute(process.execPath, ["scripts/build-coach-demo.mjs", output], { cwd: app }), /empty output directory/);
  await assert.rejects(execute(process.execPath, ["scripts/build-coach-share.mjs", input], {
    cwd: app, env: { ...process.env, VITE_COACH_NOTES: "demo" },
  }), /synthetic coach demo/);
  assert.deepEqual(await readdir(output), ["sample.json"]);
});

test("ships the complete vendored font notices in hosted, offline and demo documents", async t => {
  const folder = await mkdtemp(join(tmpdir(), "test-coach-font-notices-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const input = join(folder, "team.json");
  const demo = join(folder, "demo");
  await writeFile(input, JSON.stringify({ team: "Test team", club: "Example club", asOf: "2026-11-23", athletes: [] }));
  const env = { ...process.env, TMPDIR: folder, TMP: folder, TEMP: folder, VITE_COACH_NOTES: "local", POSETEK_STAFF_HANDSET_ROSTER: "0" };
  await Promise.all([
    execute(process.execPath, ["scripts/build-coach-share.mjs", input], { cwd: app, env }),
    execute(process.execPath, ["scripts/build-coach-demo.mjs", demo], { cwd: app, env }),
  ]);

  const share = (await readdir(folder)).find(name => name.startsWith("coach-share-"));
  const names = ["MANROPE-OFL.txt", "MONTAGU-SLAB-OFL.txt"];
  const source = await Promise.all(names.map(name => readFile(join(app, "fieldkit/assets", name), "utf8")));
  for (const path of [join(folder, share, "publish/index.html"), join(folder, share, "offline.html"), join(demo, "index.html")]) {
    const html = await readFile(path, "utf8");
    const templates = [...html.matchAll(/<template id="coach-font-notices">([\s\S]*?)<\/template>/g)];
    assert.equal(templates.length, 1, path);
    const entries = [...templates[0][1].matchAll(/<pre data-license="([^"]+)">([\s\S]*?)<\/pre>/g)];
    assert.deepEqual(entries.map(entry => entry[1]), names);
    assert.deepEqual(entries.map(entry => entry[2].replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")), source);
  }
});
