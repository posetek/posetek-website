// Add only the unlisted team plan pages to the exact published deploy. Never rebuild or replace the predecessor's
// application, marketing, reports or other files: every one of them is restored byte for byte from a fresh capture.
//
//   node scripts/build-team-plan-release.mjs --evidence <dir> --pages <built-site-dir> --config <config.json> --local <plan-data-dir> [--update]
//
// <dir>/before-inventory.json  Netlify file records of the published deploy (read-only capture)
// <dir>/previous-artifact/     that deploy's exact files
// <dir>/live-netlify.toml      that deploy's stored configuration (optional; enables the upload configuration)
// Output: production-dist/ (the full candidate), <dir>/artifact-manifest.json (private: it names the unlisted
// path), <dir>/build-receipt.json (the path segment redacted) and <dir>/upload/ (configuration for a draft upload).
import { readFile, writeFile, readdir, mkdir, rm, lstat, rename, realpath } from 'node:fs/promises';
import { resolve, join, dirname, relative, isAbsolute, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { NAMESPACE, SEGMENT, TEAMS, readConfig, validatePublicPlan, assertPublicSafe } from './team-plan-pages.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));
const METADATA = '/netlify.toml';
const PAGE_FILES = ['varsity/index.html', 'jv/index.html', 'plan.css', 'plan.js', 'data/varsity.json', 'data/jv.json'];
const BLOCK_START = '# team-plans:start';
const BLOCK_END = '# team-plans:end';
const sha1 = bytes => createHash('sha1').update(bytes).digest('hex');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const collisionKey = name => name.normalize('NFC').toLowerCase();
const fail = message => { throw new Error(message); };
const matches = (bytes, row) => bytes.length === row.size && sha1(bytes) === row.sha;
const overlaps = (a, b) => {
  const rel = relative(a, b);
  return !rel || (!rel.startsWith('..') && !isAbsolute(rel));
};

function artifactPath(directory, name) {
  if (typeof name !== 'string' || !name.startsWith('/') || name.endsWith('/') ||
      /[\\%?#\x00-\x1f\x7f]/.test(name) || name.slice(1).split('/').some(part => !part || part === '.' || part === '..')) {
    fail('Invalid artifact path');
  }
  const target = resolve(directory, '.' + name), rel = relative(directory, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) fail('Path escapes artifact');
  return target;
}

async function noLinks(target, allowMissing = false) {
  const full = resolve(target), base = parse(full).root;
  let current = base;
  for (const part of full.slice(base.length).split('/').filter(Boolean)) {
    current = join(current, part);
    let info;
    try { info = await lstat(current); } catch (error) {
      if (allowMissing && error.code === 'ENOENT') return;
      throw error;
    }
    if (info.isSymbolicLink()) fail('Linked path is not allowed: ' + current);
  }
}

async function regularFile(target) {
  await noLinks(target);
  if (!(await lstat(target)).isFile()) fail('Expected a regular file: ' + target);
  return readFile(target);
}

async function listFiles(directory, allowMissing = false) {
  await noLinks(directory, allowMissing);
  let info;
  try { info = await lstat(directory); } catch (error) {
    if (allowMissing && error.code === 'ENOENT') return [];
    throw error;
  }
  if (!info.isDirectory()) fail('Expected a directory: ' + directory);
  const files = [];
  async function visit(current, prefix) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const name = prefix + '/' + entry.name, target = artifactPath(directory, name);
      if (entry.isSymbolicLink()) fail('Linked artifact path');
      if (entry.isDirectory()) await visit(target, name);
      else if (entry.isFile()) files.push(name);
      else fail('Non-regular artifact path');
    }
  }
  await visit(directory, '');
  return files.sort();
}

function inventoryRows(rows, deploymentId) {
  if (!Array.isArray(rows) || !rows.length) fail('Empty or invalid predecessor inventory');
  const byPath = new Map(), folded = new Set();
  for (const row of rows) {
    artifactPath('/', row.path);
    if (row.deploy_id !== deploymentId || !/^[a-f0-9]{40}$/.test(row.sha) || !Number.isSafeInteger(row.size) || row.size < 0) {
      fail('Invalid or stale predecessor row');
    }
    const key = collisionKey(row.path);
    if (folded.has(key)) fail('Predecessor path collision');
    folded.add(key);
    byPath.set(row.path, row);
  }
  return byPath;
}

// Redact the unlisted segment wherever a path is written to a file that may be shared.
const redact = (name, segment) => name.split(`/${segment}/`).join('/[segment]/');

export function headerBlock(toml) {
  const start = toml.indexOf(BLOCK_START), end = toml.indexOf(BLOCK_END);
  if (start < 0 || end < start || toml.indexOf(BLOCK_START, start + 1) >= 0) fail('netlify.toml must hold exactly one team-plans header block');
  return toml.slice(start, end + BLOCK_END.length) + '\n';
}

export async function buildTeamPlanRelease({ root = repository, evidenceDirectory, pagesDirectory, configPath, localDirectory, update = false }) {
  if (typeof update !== 'boolean') fail('update must be true or false');
  if (!evidenceDirectory || !pagesDirectory || !configPath || !localDirectory) fail('Evidence, pages, config and plan data are all required');
  // The named folders are taken at their real location; below them no link is accepted.
  root = await realpath(resolve(root));
  const config = await readConfig(configPath, root);
  const evidence = await realpath(resolve(evidenceDirectory)), pagesRoot = await realpath(resolve(pagesDirectory));
  const localDir = await realpath(resolve(localDirectory));
  const output = join(root, 'production-dist'), stage = join(root, '.team-plan-release-stage');
  const predecessor = join(evidence, 'previous-artifact'), source = join(root, 'app/team-plans');
  for (const [a, b] of [[output, evidence], [evidence, output], [stage, evidence], [evidence, stage], [output, pagesRoot],
    [pagesRoot, output], [root, pagesRoot], [root, evidence]]) {
    if (overlaps(a, b)) fail('Evidence and built pages must be separate from each other, from generated output and from the repository');
  }
  await noLinks(evidence);
  await listFiles(output, true);
  await noLinks(stage, true);
  try { await lstat(stage); fail('Release staging directory already exists'); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  // 1. The built pages: exactly the reviewed files under one unlisted segment.
  const pageFiles = await listFiles(pagesRoot);
  const prefix = `/${NAMESPACE}/${config.segment}/`;
  if (!SEGMENT.test(config.segment)) fail('Bad segment');
  const expected = PAGE_FILES.map(name => prefix + name).sort();
  if (pageFiles.length !== expected.length || pageFiles.some((name, i) => name !== expected[i])) {
    fail('Built pages must be exactly the six team plan files under the configured segment');
  }
  const template = await regularFile(join(source, 'index.html'));
  const html = Buffer.from(template.toString('utf8').split('{{BASE}}').join(prefix));
  const additions = new Map();
  for (const name of PAGE_FILES) {
    const bytes = await regularFile(artifactPath(pagesRoot, prefix + name));
    if (name.endsWith('index.html') && !bytes.equals(html)) fail(`${name} differs from the reviewed template`);
    if ((name === 'plan.css' || name === 'plan.js') && !bytes.equals(await regularFile(join(source, name)))) fail(`${name} differs from the reviewed source`);
    additions.set(prefix + name, bytes);
  }
  const catalog = JSON.parse(await regularFile(join(localDir, 'catalog.json')));
  for (const team of TEAMS) {
    const plan = JSON.parse(additions.get(`${prefix}data/${team}.json`));
    validatePublicPlan(plan);
    const local = JSON.parse(await regularFile(join(localDir, `${team}.json`)));
    assertPublicSafe(plan, local, catalog, { forbiddenTerms: config.forbiddenTerms });
  }

  // 2. The predecessor: a fresh, complete capture of the published deploy that the pinned baseline describes.
  const inventoryBytes = await regularFile(join(evidence, 'before-inventory.json'));
  const baselineBytes = await regularFile(join(root, 'deployment/homepage-baseline.json'));
  const baseline = JSON.parse(baselineBytes), before = JSON.parse(inventoryBytes);
  if (typeof baseline.deploymentId !== 'string' || !/^[a-f0-9]{24}$/.test(baseline.deploymentId) || !Array.isArray(baseline.files) || !baseline.files.length) {
    fail('Invalid preservation baseline');
  }
  const prior = inventoryRows(before, baseline.deploymentId);
  for (const row of [...baseline.files, ...(baseline.platformConfig ? [baseline.platformConfig] : [])]) {
    const found = prior.get(row.path);
    if (!found || found.sha !== row.sha || found.size !== row.size) fail('Baseline differs from the predecessor inventory: reconcile with the published deploy first');
  }
  const captured = await listFiles(predecessor);
  for (const name of captured) {
    const row = prior.get(name);
    if (!row || !matches(await regularFile(artifactPath(predecessor, name)), row)) fail('Predecessor artifact differs from its inventory');
  }
  const capturedSet = new Set(captured);
  for (const name of prior.keys()) if (name !== METADATA && !capturedSet.has(name)) fail('Predecessor artifact is incomplete');

  // 3. The namespace: a first release adds it; a plan update replaces exactly the same six files.
  const namespaceKey = collisionKey(`/${NAMESPACE}`);
  const existing = [...prior.keys()].filter(name => collisionKey(name) === namespaceKey || collisionKey(name).startsWith(namespaceKey + '/'));
  const replacements = new Map();
  if (existing.length) {
    if (!update) fail('The team plan namespace is already published; pass --update to replace its files');
    const same = existing.slice().sort();
    if (same.length !== expected.length || same.some((name, i) => name !== expected[i])) fail('An update must replace exactly the published team plan files');
    for (const name of expected) replacements.set(name, additions.get(name));
    additions.clear();
  } else if (update) {
    fail('Nothing to update: the team plan namespace is not published');
  }
  const priorKeys = [...prior.keys()].map(collisionKey);
  for (const name of additions.keys()) {
    const key = collisionKey(name);
    if (priorKeys.some(path => path === key || key.startsWith(path + '/') || path.startsWith(key + '/'))) fail('Team plan path collides with a published file');
  }

  // 4. Assemble: every predecessor file restored, then only the plan files added or replaced.
  const preserved = [...prior.values()].filter(row => row.path !== METADATA);
  await mkdir(stage, { mode: 0o700 });
  try {
    for (const row of preserved) {
      const bytes = await regularFile(artifactPath(predecessor, row.path));
      if (!matches(bytes, row)) fail('Predecessor changed during assembly');
      const target = artifactPath(stage, row.path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, replacements.get(row.path) || bytes, { flag: 'wx' });
    }
    for (const [name, bytes] of additions) {
      const target = artifactPath(stage, name);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, bytes, { flag: 'wx' });
    }
    const manifest = [];
    for (const name of await listFiles(stage)) {
      const bytes = await regularFile(artifactPath(stage, name)), row = prior.get(name), replacement = replacements.get(name);
      if (replacement ? !bytes.equals(replacement) : row ? !matches(bytes, row) : !additions.has(name)) fail('Unexpected assembled file');
      manifest.push({ path: name, sha: sha1(bytes), size: bytes.length });
    }
    if (manifest.length !== preserved.length + additions.size) fail('Assembled file count differs');

    // 5. Upload configuration: the published deploy's stored configuration plus the reviewed header block.
    let configuration = null;
    const liveConfigPath = join(evidence, 'live-netlify.toml');
    if (await lstat(liveConfigPath).catch(() => null)) {
      const live = await regularFile(liveConfigPath), row = prior.get(METADATA);
      if (!row || !matches(live, row)) fail('live-netlify.toml is not the published deploy\'s stored configuration');
      const block = headerBlock(await readFile(join(root, 'netlify.toml'), 'utf8'));
      const liveText = live.toString('utf8');
      const candidate = liveText.includes(block.trim()) ? liveText : liveText.replace(/\n*$/, '\n\n') + block;
      const upload = join(evidence, 'upload');
      await rm(upload, { recursive: true, force: true });
      await mkdir(join(upload, 'functions-empty'), { recursive: true, mode: 0o700 });
      await writeFile(join(upload, 'netlify.toml'), candidate, { mode: 0o600 });
      configuration = {
        liveSha1: row.sha, candidateSha256: sha256(Buffer.from(candidate)), headerBlockSha256: sha256(Buffer.from(block)),
        onlyAddsHeaderBlock: candidate === liveText || candidate === liveText.replace(/\n*$/, '\n\n') + block,
      };
    }

    const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
    const receipt = {
      mode: replacements.size ? 'update-team-plan-pages' : 'add-team-plan-pages',
      previousDeploymentId: baseline.deploymentId,
      inventorySha256: sha256(inventoryBytes),
      baselineSha256: sha256(baselineBytes),
      artifactManifestSha256: sha256(manifestBytes),
      predecessorFiles: preserved.length,
      preservedFiles: preserved.length - replacements.size,
      artifactFiles: manifest.length,
      addedFiles: [...additions.keys()].map(name => redact(name, config.segment)).sort(),
      changedFiles: [...replacements.keys()].map(name => redact(name, config.segment)).sort(),
      allOtherPredecessorFilesUnchanged: true,
      configuration,
      pathSegmentRecorded: false,
    };
    await listFiles(output, true);
    await rm(output, { recursive: true, force: true });
    await rename(stage, output);
    await writeFile(join(evidence, 'artifact-manifest.json'), manifestBytes, { mode: 0o600 });
    await writeFile(join(evidence, 'build-receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { mode: 0o600 });
    return receipt;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), options = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--update') options.update = true;
    else if (['--evidence', '--pages', '--config', '--local'].includes(args[i]) && args[i + 1]) options[args[i].slice(2)] = args[++i];
    else fail('Use: build-team-plan-release.mjs --evidence <dir> --pages <built-site-dir> --config <config.json> --local <plan-data-dir> [--update]');
  }
  const receipt = await buildTeamPlanRelease({
    evidenceDirectory: options.evidence, pagesDirectory: options.pages, configPath: options.config,
    localDirectory: options.local, update: options.update === true,
  });
  console.log(`[team-plans] Preserved ${receipt.preservedFiles} predecessor files; ${receipt.addedFiles.length} added, ` +
    `${receipt.changedFiles.length} replaced. production-dist is ready; no upload performed.`);
}
