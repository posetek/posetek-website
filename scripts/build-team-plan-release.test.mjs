import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, stat, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTeamPlanRelease, headerBlock } from './build-team-plan-release.mjs';
import { buildPages } from './team-plan-pages.mjs';
import { KEY, catalog, local } from './fixtures/team-plans.mjs';

const repository = fileURLToPath(new URL('../', import.meta.url));
const DEPLOY = 'abcdefabcdefabcdefabcdef';
const SEGMENT = 'Zx9Yw8Vu7Ts6Rq5P';
const sha1 = text => createHash('sha1').update(text).digest('hex');
const LIVE_TOML = '[build]\n  publish = "/somewhere/production-dist"\n\n[[redirects]]\n  from = "/*"\n  to = "/application.html"\n  status = 200\n';
const PREDECESSOR = {
  '/application.html': '<!doctype html><title>app</title>',
  '/index.html': '<!doctype html><!-- posetek-marketing-entry -->',
  '/report/data/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.bin': '\u0001ciphertext',
  '/assets/app.js': 'console.log(1)',
};

async function put(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}

// A fixture website root (reviewed page source, netlify.toml block, a pinned baseline), a captured predecessor,
// built pages and the local plan data, all outside this repository.
async function fixture({ predecessor = PREDECESSOR } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'team-plan-release-'));
  const root = join(dir, 'site-repo'), evidence = join(dir, 'evidence'), data = join(dir, 'data'), out = join(dir, 'out');
  for (const name of ['index.html', 'plan.css', 'plan.js']) {
    await put(join(root, 'app/team-plans', name), await readFile(join(repository, 'app/team-plans', name)));
  }
  await copyFile(join(repository, 'netlify.toml'), join(root, 'netlify.toml'));
  const rows = Object.entries({ ...predecessor, '/netlify.toml': LIVE_TOML })
    .map(([path, text]) => ({ path, sha: sha1(text), size: Buffer.byteLength(text), deploy_id: DEPLOY, site_id: 'site' }));
  const baselineFiles = rows.filter(row => row.path === '/application.html' || row.path.startsWith('/report/'));
  await put(join(root, 'deployment/homepage-baseline.json'), JSON.stringify({
    deploymentId: DEPLOY, applicationPath: '/application.html',
    platformConfig: { path: '/netlify.toml', sha: sha1(LIVE_TOML), size: Buffer.byteLength(LIVE_TOML) },
    files: baselineFiles.map(({ path, sha, size }) => ({ path, sha, size })),
  }));
  await put(join(evidence, 'before-inventory.json'), JSON.stringify(rows));
  for (const [path, text] of Object.entries(predecessor)) await put(join(evidence, 'previous-artifact', path), text);
  await put(join(evidence, 'live-netlify.toml'), LIVE_TOML);
  const plans = local();
  await put(join(data, 'varsity.json'), JSON.stringify(plans.varsity));
  await put(join(data, 'jv.json'), JSON.stringify(plans.jv));
  await put(join(data, 'catalog.json'), JSON.stringify(catalog()));
  const config = join(dir, 'config.json');
  await put(config, JSON.stringify({ version: 1, segment: SEGMENT, idKey: KEY }));
  await buildPages({ root, configPath: config, localDir: data, outDir: out });
  const options = { root, evidenceDirectory: evidence, pagesDirectory: join(out, 'site'), configPath: config, localDirectory: data };
  return { dir, root, evidence, out, data, config, options };
}

async function listAll(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
    const name = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await listAll(directory, name));
    else files.push(name);
  }
  return files.sort();
}

test('a first release restores every published file byte for byte and adds only the six plan files', async () => {
  const f = await fixture();
  try {
    const receipt = await buildTeamPlanRelease(f.options);
    const dist = join(f.root, 'production-dist');
    const files = await listAll(dist);
    const plans = ['varsity/index.html', 'jv/index.html', 'plan.css', 'plan.js', 'data/varsity.json', 'data/jv.json'].map(name => `/plans/${SEGMENT}/${name}`);
    assert.deepEqual(files, [...Object.keys(PREDECESSOR), ...plans].sort());
    for (const [path, text] of Object.entries(PREDECESSOR)) assert.equal(await readFile(join(dist, path), 'utf8'), text, path);
    assert.equal(receipt.mode, 'add-team-plan-pages');
    assert.equal(receipt.previousDeploymentId, DEPLOY);
    assert.equal(receipt.preservedFiles, 4);
    assert.equal(receipt.artifactFiles, 10);
    assert.deepEqual(receipt.changedFiles, []);
    assert.ok(receipt.addedFiles.every(name => name.startsWith('/plans/[segment]/')));
    const receiptText = await readFile(join(f.evidence, 'build-receipt.json'), 'utf8');
    assert.ok(!receiptText.includes(SEGMENT), 'the shareable receipt never names the segment');
    assert.ok((await readFile(join(f.evidence, 'artifact-manifest.json'), 'utf8')).includes(SEGMENT), 'the private manifest does');
    assert.equal((await stat(join(f.evidence, 'artifact-manifest.json'))).mode & 0o777, 0o600);
    const upload = await readFile(join(f.evidence, 'upload/netlify.toml'), 'utf8');
    const block = headerBlock(await readFile(join(repository, 'netlify.toml'), 'utf8'));
    assert.equal(upload, LIVE_TOML + '\n' + block, 'the published configuration plus the reviewed header block, nothing else');
    assert.ok(block.includes('for = "/plans/*"') && block.includes('X-Robots-Tag = "noindex, nofollow, noarchive, nosnippet"'));
    assert.deepEqual(await readdir(join(f.evidence, 'upload/functions-empty')), []);
    assert.equal(receipt.configuration.liveSha1, sha1(LIVE_TOML));
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
});

test('a plan update replaces exactly the published plan files and needs the explicit flag', async () => {
  const first = await fixture();
  let published;
  try {
    await buildTeamPlanRelease(first.options);
    published = {};
    for (const path of await listAll(join(first.root, 'production-dist'))) published[path] = await readFile(join(first.root, 'production-dist', path), 'utf8');
  } finally {
    await rm(first.dir, { recursive: true, force: true });
  }
  const stale = { ...published, [`/plans/${SEGMENT}/data/jv.json`]: '{"old":true}\n' };
  const f = await fixture({ predecessor: stale });
  try {
    await assert.rejects(buildTeamPlanRelease(f.options), /already published; pass --update/);
    const receipt = await buildTeamPlanRelease({ ...f.options, update: true });
    assert.equal(receipt.mode, 'update-team-plan-pages');
    assert.equal(receipt.changedFiles.length, 6);
    assert.deepEqual(receipt.addedFiles, []);
    const dist = join(f.root, 'production-dist');
    assert.notEqual(await readFile(join(dist, `plans/${SEGMENT}/data/jv.json`), 'utf8'), '{"old":true}\n');
    for (const path of Object.keys(PREDECESSOR)) assert.equal(await readFile(join(dist, path), 'utf8'), PREDECESSOR[path]);
    const odd = { ...stale, [`/plans/${SEGMENT}/extra.json`]: '{}' };
    const g = await fixture({ predecessor: odd });
    try {
      await assert.rejects(buildTeamPlanRelease({ ...g.options, update: true }), /exactly the published team plan files/);
    } finally {
      await rm(g.dir, { recursive: true, force: true });
    }
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
  const fresh = await fixture();
  try {
    await assert.rejects(buildTeamPlanRelease({ ...fresh.options, update: true }), /Nothing to update/);
  } finally {
    await rm(fresh.dir, { recursive: true, force: true });
  }
});

test('the assembler refuses a stale, tampered or incomplete predecessor and unreviewed or unsafe pages', async () => {
  const cases = [
    [async f => put(join(f.evidence, 'previous-artifact/assets/app.js'), 'tampered'), /differs from its inventory/],
    [async f => rm(join(f.evidence, 'previous-artifact/index.html')), /incomplete/],
    [async f => put(join(f.evidence, 'live-netlify.toml'), LIVE_TOML + '# edited\n'), /stored configuration/],
    [async f => {
      const baseline = JSON.parse(await readFile(join(f.root, 'deployment/homepage-baseline.json'), 'utf8'));
      baseline.files[0].sha = '0'.repeat(40);
      await put(join(f.root, 'deployment/homepage-baseline.json'), JSON.stringify(baseline));
    }, /reconcile with the published deploy/],
    [async f => {
      const rows = JSON.parse(await readFile(join(f.evidence, 'before-inventory.json'), 'utf8'));
      rows[0].deploy_id = 'ffffffffffffffffffffffff';
      await put(join(f.evidence, 'before-inventory.json'), JSON.stringify(rows));
    }, /stale predecessor row/],
    [async f => put(join(f.out, `site/plans/${SEGMENT}/plan.js`), '/* changed */'), /differs from the reviewed source/],
    [async f => put(join(f.out, `site/plans/${SEGMENT}/extra.html`), '<p>x</p>'), /exactly the six team plan files/],
    [async f => {
      const path = join(f.out, `site/plans/${SEGMENT}/data/varsity.json`);
      const plan = JSON.parse(await readFile(path, 'utf8'));
      plan.players[0].coach.push('Call Quinlan');
      await put(path, JSON.stringify(plan));
    }, /last name survived/],
    [async f => {
      const path = join(f.out, `site/plans/${SEGMENT}/data/jv.json`);
      const plan = JSON.parse(await readFile(path, 'utf8'));
      plan.players[0].grade = 10;
      await put(path, JSON.stringify(plan));
    }, /forbidden field/],
    [async f => put(join(f.evidence, 'previous-artifact/PLANS/other.html'), 'x'), /differs from its inventory/],
  ];
  for (const [change, error] of cases) {
    const f = await fixture();
    try {
      await change(f);
      await assert.rejects(buildTeamPlanRelease(f.options), error);
      await assert.rejects(stat(join(f.root, 'production-dist')), /ENOENT/, 'nothing assembled');
    } finally {
      await rm(f.dir, { recursive: true, force: true });
    }
  }
});

test('the assembler refuses a predecessor whose paths would collide with the plan pages', async () => {
  const f = await fixture({ predecessor: { ...PREDECESSOR, '/Plans/readme.txt': 'x' } });
  try {
    await assert.rejects(buildTeamPlanRelease(f.options), /already published|collides/);
  } finally {
    await rm(f.dir, { recursive: true, force: true });
  }
  const g = await fixture();
  try {
    await mkdir(join(g.root, 'evidence'));
    await assert.rejects(buildTeamPlanRelease({ ...g.options, evidenceDirectory: join(g.root, 'evidence') }), /separate/);
  } finally {
    await rm(g.dir, { recursive: true, force: true });
  }
});
