// Deliberate full-site application release. First run the ordinary live-drift
// guard, then replace only Astro's declared documents. All historical
// assets and public files remain checksum protected.
import { readFile, writeFile, readdir, mkdir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { sha1, containedPath, assertPlainPath, mergeAstroAssets, releasedStaticFiles, SUBSCRIPTION_FILES } from "./astro-assets.mjs";
import { readAstroMarketingSnapshot } from "./astro-marketing-snapshot.mjs";
import { ICON_ASSETS } from "./website-icons.mjs";

const entries = new Map([
  ["/index.html", "<!-- posetek-marketing-entry -->"],
  ["/coaches/index.html", "<!-- posetek-coaches-entry -->"],
  ["/app/index.html", "<!-- posetek-app-entry -->"],
  ["/performance-tests/index.html", "<!-- posetek-performance-tests-entry -->"],
  ["/application.html", "<!-- posetek-astro-application-entry -->"],
  ["/feedback.html", "<!-- posetek-feedback-entry -->"],
  ["/coach-join.html", "<!-- posetek-coach-enrollment-entry -->"],
]);

const isolatedEntries = new Set(["/feedback.html", "/coach-join.html"]);

export async function composeAstroRelease(root, { marketingSnapshot, preserveIsolatedEntries = false, fetchImpl = fetch } = {}) {
  root = resolve(root);
  const source = join(root, "app/astro-dist"), output = join(root, "production-dist");
  const baseline = JSON.parse(await readFile(join(root, "deployment/homepage-baseline.json"), "utf8"));
  const protectedFiles = new Map(), preservedIsolated = new Map();
  for (const file of baseline.files) {
    const key = file.path.toLowerCase(), prior = protectedFiles.get(key);
    if (["/app", "/app/index.html", "/performance-tests", "/performance-tests/index.html"].includes(key)) {
      throw Error("Preservation baseline overlaps the App or Performance Tests page");
    }
    if (prior && (prior.sha !== file.sha || prior.size !== file.size)) throw new Error("Conflicting folded baseline path");
    protectedFiles.set(key, file);
    const target = resolve(output, "." + file.path);
    await assertPlainPath(output, target);
    const bytes = await readFile(target);
    if (sha1(bytes) !== file.sha || bytes.length !== file.size) throw new Error("Baseline not verified: " + file.path);
    if (preserveIsolatedEntries && isolatedEntries.has(file.path)) preservedIsolated.set(file.path, { path: file.path, sha: file.sha, size: file.size, bytes });
  }
  if (preserveIsolatedEntries && preservedIsolated.size !== isolatedEntries.size) throw new Error("Both isolated entries require verified baseline records");
  const marketing = marketingSnapshot ? await readAstroMarketingSnapshot(root, marketingSnapshot, protectedFiles, { fetchImpl }) : null;
  const prepared = [], staticFiles = releasedStaticFiles([...protectedFiles.values()]);
  const pendingStatic = new Set(staticFiles);
  async function inspect(directory, prefix = "") {
    await assertPlainPath(source, directory);
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const path = prefix + "/" + item.name;
      if (path === "/_astro" && item.isDirectory()) continue;
      if (path === "/brand" && item.isDirectory()) { await inspect(join(directory, item.name), path); continue; }
      if (["/coaches", "/app", "/performance-tests"].includes(path) && item.isDirectory()) { await inspect(join(directory, item.name), path); continue; }
      if (item.isDirectory() && [...staticFiles, ...SUBSCRIPTION_FILES].some(file => file.startsWith(path + "/"))) {
        await inspect(join(directory, item.name), path);
        continue;
      }
      if (item.isFile() && (ICON_ASSETS.includes(path) || staticFiles.includes(path))) {
        const expected = await readFile(containedPath(source, path));
        await assertPlainPath(output, containedPath(output, path));
        const actual = await readFile(containedPath(output, path));
        if (sha1(expected) !== sha1(actual) || expected.length !== actual.length) throw Error("Public file not verified: " + path);
        pendingStatic.delete(path);
        continue;
      }
      if (item.isFile() && SUBSCRIPTION_FILES.includes(path)) continue;
      // build-production owns the isolated privacy-policy handoff.
      if (item.isFile() && path === "/privacy.html" && protectedFiles.has(path)) continue;
      if (!item.isFile() || !entries.has(path)) throw new Error("Unexpected Astro release output: " + path);
      const bytes = await readFile(containedPath(source, path)), html = bytes.toString("utf8");
      if (!html.includes(entries.get(path)) || !html.includes('id="root"') || !html.includes("/_astro/") || /(?:src|href)=["']\/src\//.test(html)) throw new Error("Uncompiled Astro document: " + path);
      if (path === "/application.html" && (!html.includes('client="only"') || (html.match(/<astro-island\b/g) || []).length !== 1 || !html.includes("/marketing/home-navigation.js"))) throw new Error("Application must be one client-only root with its navigation bridge");
      if (path === "/feedback.html" && (!html.includes('client="only"') || (html.match(/<astro-island\b/g) || []).length !== 1 || /clarity|googletagmanager|google-analytics|fonts\.googleapis|home-navigation\.js/i.test(html))) throw new Error("Feedback must be an isolated client-only document");
      if (path === "/coach-join.html" && (!html.includes('client="only"') || (html.match(/<astro-island\b/g) || []).length !== 1 || /clarity|googletagmanager|google-analytics|fonts\.googleapis|home-navigation\.js/i.test(html))) throw new Error("Coach enrollment must be an isolated client-only document");
      prepared.push({ path, bytes, sha: sha1(bytes), size: bytes.length });
    }
  }
  await inspect(source);
  if (pendingStatic.size) throw new Error("Missing required public files: " + [...pendingStatic].join(", "));
  if (prepared.length !== entries.size) throw new Error("All declared Astro documents are required");
  // Pre-launch snapshots cannot publish a newly introduced marketing route.
  // Remove only the exact document that build-production staged.
  for (const path of ["/app/index.html", "/performance-tests/index.html"]) {
    if (!marketing || marketing.documents.some(entry => entry.path === path)) continue;
    const [document] = prepared.splice(prepared.findIndex(entry => entry.path === path), 1);
    const target = containedPath(output, document.path);
    await assertPlainPath(output, target);
    try {
      const staged = await readFile(target);
      if (!staged.equals(document.bytes)) {
        throw Error(path === "/app/index.html" ? "Unexpected staged App page" : "Unexpected staged Performance Tests page");
      }
      await unlink(target);
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  if (marketing) for (const entry of marketing.documents) {
    const index = prepared.findIndex(row => row.path === entry.path);
    prepared[index] = entry;
  }
  for (const entry of preservedIsolated.values()) prepared[prepared.findIndex(row => row.path === entry.path)] = entry;
  const added = await mergeAstroAssets(source, output, [...protectedFiles.values()]);
  for (const entry of prepared) {
    const target = containedPath(output, entry.path);
    await assertPlainPath(output, target); await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, entry.bytes);
  }
  let preservedFiles = 0;
  for (const file of protectedFiles.values()) {
    if (file.path === "/application.html" || !preservedIsolated.has(file.path) && (file.path === "/feedback.html" || !marketing && entries.has(file.path))) continue;
    const bytes = await readFile(resolve(output, "." + file.path));
    if (sha1(bytes) !== file.sha || bytes.length !== file.size) throw new Error("Unrelated file changed: " + file.path);
    preservedFiles++;
  }
  const documents = prepared.map(({ bytes, ...record }) => record);
  const receipt = { framework: "astro", baselineDeploymentId: baseline.deploymentId, preservedFiles, documents, added,
    ...(marketing ? { marketingPreserved: true, marketingDeploymentId: marketing.deploymentId, marketingLiveVerification: marketing.served,
      preservedMarketing: marketing.documents.map(({ bytes, ...record }) => record) } : {}),
    ...(preserveIsolatedEntries ? { isolatedEntriesPreserved: true, preservedIsolatedEntries: [...preservedIsolated.values()].map(({ bytes, ...record }) => record) } : {}),
    application: documents.find(entry => entry.path === "/application.html"),
    homepageSha: documents.find(entry => entry.path === "/index.html").sha,
    coachesSha: documents.find(entry => entry.path === "/coaches/index.html").sha };
  await mkdir(join(root, ".netlify"), { recursive: true });
  await writeFile(join(root, ".netlify/application-release-build.json"), JSON.stringify(receipt, null, 2) + "\n");
  return receipt;
}

export function parseAstroReleaseArgs(args) {
  const options = {}, usage = "Usage: node scripts/build-astro-release.mjs [--preserve-marketing <manifest-path>] [--preserve-isolated-entries]";
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--preserve-marketing" && !options.marketingSnapshot) {
      const path = args[++index];
      if (!path || path.startsWith("--")) throw new Error(usage);
      options.marketingSnapshot = resolve(path);
    } else if (args[index] === "--preserve-isolated-entries" && !options.preserveIsolatedEntries) options.preserveIsolatedEntries = true;
    else throw new Error(usage);
  }
  return options;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = parseAstroReleaseArgs(process.argv.slice(2));
  const root = fileURLToPath(new URL("../", import.meta.url));
  const result = spawnSync(process.execPath, [join(root, "scripts/build-production.mjs")], {
    cwd: root, stdio: "inherit", windowsHide: true, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: "1" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Ordinary preservation build failed");
  const receipt = await composeAstroRelease(root, options);
  console.log(JSON.stringify({ framework: receipt.framework, preservedFiles: receipt.preservedFiles, addedAssets: receipt.added.length, documents: receipt.documents }));
}
