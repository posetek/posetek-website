// Read and freshly verify the current marketing documents. Assets must
// already belong to the verified protected application baseline; nothing is copied
// from an arbitrary snapshot directory except these exact compiled HTML entries.
import { readFile } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { sha1, containedPath, assertPlainPath } from "./astro-assets.mjs";
const markers = new Map([
  ["/index.html", "<!-- posetek-marketing-entry -->"],
  ["/coaches/index.html", "<!-- posetek-coaches-entry -->"],
  ["/app/index.html", "<!-- posetek-app-entry -->"],
  ["/performance-tests/index.html", "<!-- posetek-performance-tests-entry -->"],
]);
function marketingPath(path) {
  if (path === "/" || path === "/index.html") return "/index.html";
  if (["/coaches", "/coaches/", "/coaches/index.html"].includes(path)) return "/coaches/index.html";
  if (["/app", "/app/", "/app/index.html"].includes(path)) return "/app/index.html";
  if (["/performance-tests", "/performance-tests/", "/performance-tests/index.html"].includes(path)) return "/performance-tests/index.html";
  return null;
}
const sha = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
function matchesAppDocument(original, delivered) {
  if (original.equals(delivered)) return true;
  // Netlify rewrites these two booking anchors on delivery. Everything else
  // must match the provider file byte for byte, including the app bundle URL.
  const html = original.toString("utf8");
  if (!Buffer.from(html).equals(original)) return false;
  const pretty = html
    .replaceAll('<a class="marketing-footer-cta" href="/bookPerformanceTest.html">', "<a class='marketing-footer-cta' href='/bookperformancetest'>")
    .replaceAll('<a href="/bookPerformanceTest.html">', "<a href='/bookperformancetest'>");
  return Buffer.from(pretty).equals(delivered);
}
function runtimeAssets(html, pagePath) {
  // Retain verified compiled marketing regardless of which framework produced
  // it. Every direct same-origin runtime asset must already be checksum pinned;
  // the snapshot never supplies replacement scripts or styles.
  const assets = [];
  for (const match of html.matchAll(/\b(src|href|component-url|renderer-url)=["']([^"']+)["']/g)) {
    const attribute = match[1], value = match[2].replaceAll("&amp;", "&");
    if (!/\.(?:[cm]?js|css|wasm)(?:[?#]|$)/i.test(value) && !["component-url", "renderer-url"].includes(attribute)) continue;
    if (/\\|%(?:2e|2f|5c)/i.test(value) || value.split(/[?#]/)[0].split("/").includes("..")) throw Error("Marketing snapshot runtime asset has an unsafe path");
    const url = new URL(value, "https://posetek.net" + pagePath);
    if (url.origin !== "https://posetek.net") continue;
    if (!/^\/[A-Za-z0-9_./-]+$/.test(url.pathname)) throw Error("Marketing snapshot runtime asset has an unsafe path");
    assets.push(url.pathname);
  }
  return [...new Set(assets)];
}
function overlap(first, second) {
  const within = (parent, child) => { const rel = relative(parent, child); return !rel || !isAbsolute(rel) && rel !== ".." && !rel.startsWith("..\\") && !rel.startsWith("../"); };
  return within(first, second) || within(second, first);
}
export async function readAstroMarketingSnapshot(root, manifestPath, protectedFiles, { fetchImpl = fetch } = {}) {
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  if (!manifest || typeof manifest.deploymentId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(manifest.deploymentId) ||
      typeof manifest.sourceDirectory !== "string" || !isAbsolute(manifest.sourceDirectory) || !Array.isArray(manifest.files) || ![2, 3, 4].includes(manifest.files.length) ||
      !Array.isArray(manifest.served) || !manifest.served.length) throw Error("Invalid marketing snapshot manifest for Astro application release");
  const source = resolve(manifest.sourceDirectory), output = resolve(root, "production-dist"), records = new Map(), documents = [];
  if (overlap(source, output)) throw Error("Marketing snapshot source overlaps output");
  for (const record of manifest.files) {
    if (!markers.has(record?.path) || records.has(record.path) || !sha(record.sha) || !Number.isSafeInteger(record.size) || record.size < 1) throw Error("Unexpected marketing snapshot document");
    const path = containedPath(source, record.path);
    await assertPlainPath(source, path);
    const bytes = await readFile(path), html = bytes.toString("utf8");
    if (sha1(bytes) !== record.sha || bytes.length !== record.size) throw Error("Marketing snapshot checksum mismatch: " + record.path);
    if (!html.includes(markers.get(record.path)) || !/\bid=["']root["']/.test(html) || /(?:src|href|component-url|renderer-url)=["'][^"']*(?:\/src\/|\/@vite\/|\.(?:jsx|tsx?)(?:[?#]|["']))/i.test(html)) throw Error("Marketing snapshot is not a compiled document: " + record.path);
    const assets = runtimeAssets(html, record.path);
    if (!assets.some(asset => /\.[cm]?js$/i.test(asset)) || assets.some(asset => !protectedFiles.has(asset.toLowerCase()))) throw Error("Marketing snapshot asset is not in the protected baseline");
    records.set(record.path, bytes);
    documents.push({ path: record.path, sha: record.sha, size: record.size, bytes });
  }
  if (!records.has("/index.html") || !records.has("/coaches/index.html")) throw Error("Marketing snapshot must include Players and Coaches");
  const covered = new Set(), served = [];
  for (const entry of manifest.served) {
    const sourcePath = marketingPath(entry?.path);
    if (!records.has(sourcePath) || !sha(entry.sha) || served.some(row => row.path === entry.path)) throw Error("Invalid marketing live verification entry");
    const response = await fetchImpl("https://posetek.net" + entry.path, { cache: "no-store", headers: { "Cache-Control": "no-cache" }, signal: AbortSignal.timeout(30000) });
    if (response.url) {
      const final = new URL(response.url);
      const finalSource = marketingPath(final.pathname);
      if (final.origin !== "https://posetek.net" || finalSource !== sourcePath) throw Error("Live marketing redirected outside its approved page");
    }
    const bytes = response.ok && Buffer.from(await response.arrayBuffer());
    if (!bytes || sha1(bytes) !== entry.sha || (sourcePath === "/app/index.html" && !matchesAppDocument(records.get(sourcePath), bytes))) {
      throw Error("Live marketing changed: " + entry.path);
    }
    covered.add(sourcePath); served.push({ path: entry.path, sha: entry.sha });
  }
  if (covered.size !== records.size) throw Error("Marketing snapshot requires fresh live verification for every document");
  // A two-page snapshot predates the tour. Accept it only while /app is still
  // absent or serves the exact pinned application via the catch-all rewrite.
  if (!records.has("/app/index.html")) {
    const response = await fetchImpl("https://posetek.net/app", { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000) });
    if (response.status !== 404 && (!response.ok || sha1(Buffer.from(await response.arrayBuffer())) !== protectedFiles.get("/application.html")?.sha)) {
      throw Error("Marketing snapshot requires a freshly verified App page");
    }
  }
  if (!records.has("/performance-tests/index.html")) {
    const response = await fetchImpl("https://posetek.net/performance-tests/", { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000) });
    if (response.status !== 404 && (!response.ok || sha1(Buffer.from(await response.arrayBuffer())) !== protectedFiles.get("/application.html")?.sha)) {
      throw Error("Marketing snapshot requires a freshly verified Performance Tests page");
    }
  }
  return { deploymentId: manifest.deploymentId, documents, served };
}
