import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, copyFile, rm } from 'node:fs/promises';
import { dirname, resolve, join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { SMS_PUBLIC_FILES, SUBSCRIPTION_FILES } from './astro-assets.mjs';
import { ICON_ASSETS, mergeWebsiteIcons } from './website-icons.mjs';

const source = fileURLToPath(new URL('./', import.meta.url));
const billingPage = '/billing/return/index.html';
const billingHTML = await readFile(join(source, '../app/astro/public', billingPage), 'utf8');
const staticContent = path => SUBSCRIPTION_FILES.includes(path)
  ? readFile(join(source, '../app/astro/public', path), 'utf8') : 'Static public file ' + path;
const app = '<!doctype html><html><head><script type="module" crossorigin src="/assets/current.js"></script></head><body>Current application</body></html>';
const bridgeBlock = '\n<!-- homepage-navigation:start -->\n<script src="/marketing/home-navigation.js" defer></script>\n<!-- homepage-navigation:end -->\n';
const applicationWithBridge = app.replace('</body>', bridgeBlock + '</body>');
const marketing = '<!doctype html><!-- posetek-marketing-entry --><script type="module" src="/_astro/new.12345678.js"></script>';
const coaches = '<!doctype html><!-- posetek-coaches-entry --><title>PoseTek for coaches</title><meta name="description" content="Team-by-team support"><link rel="canonical" href="https://posetek.net/coaches"><script type="module" src="/_astro/coaches.12345678.js"></script>';
const tour = '<!doctype html><!-- posetek-app-entry --><link rel="canonical" href="https://posetek.net/app"><script type="module" src="/_astro/app.12345678.js"></script>';
const websitePrivacy = '<!doctype html><!-- posetek-public-privacy-entry --><title>Privacy Policy</title>';
const initialConfig = { token: 'phc_public_fixture', host: 'https://us.i.posthog.com' };
const sha = bytes => createHash('sha1').update(bytes).digest('hex');

async function fixture(mode, options, run) {
  const directory = await mkdtemp(join(resolve(tmpdir()), 'posetek-production-baseline-'));
  const put = async (file, value) => { const target = join(directory, file); await mkdir(dirname(target), { recursive: true }); await writeFile(target, value); };
  try {
    const modern = mode === 'modern';
    const files = new Map([
      [modern ? '/application.html' : '/index.html', modern ? applicationWithBridge : app],
      ['/assets/current.js', '/* unchanged current application bundle */'],
      ['/bookperformancetest.html', '<!doctype html><form id="bookingForm"></form>'],
    ]);
    if (options.preserveAnalytics) {
      files.set('/privacy.html', websitePrivacy);
      files.set('/marketing/posthog-config.json', JSON.stringify(initialConfig) + '\n');
    }
    if (modern) {
      files.set('/marketing/home-navigation.js', '// current published bridge\n');
      files.set('/player-signin.html', options.signInFallback ? applicationWithBridge :
        '<!-- posetek-player-signin-entry --><astro-island component-url="/_astro/PlayerSignInRoot.12345678.js"></astro-island>');
      files.set('/_astro/PlayerSignInRoot.12345678.js', '/* preserved sign-in */');
    }
    if (options.publishedSubscriptions) for (const path of SUBSCRIPTION_FILES) files.set(path, await staticContent(path));
    if (options.lineEndings) files.set('/bookperformancetest.html', '<!doctype html>\n<form id="bookingForm"></form>\n'.replace(/\n/g, options.lineEndings.pinned));
    if (options.localAlias) files.set('/booking-copy.html', files.get('/bookperformancetest.html'));
    if (options.marketingAlias) {
      files.set('/index 2.html', '<html><noscript><a href="/bookPerformanceTest.html">Book</a></noscript></html>');
      await put('index.html', '<noscript><a href="/bookPerformanceTest.html">Book</a></noscript>');
    }
    if (options.overlap) files.set(options.overlap, '// do not preserve this marketing file');
    const manifest = {
      deploymentId: 'test-pinned-deployment', url: 'https://pinned.example',
      ...(modern ? { applicationPath: '/application.html' } : {}),
      files: [...files].map(([path, bytes]) => ({ path, sha: sha(bytes), size: Buffer.byteLength(bytes) })),
    };
    if (options.localAlias) {
      manifest.files.find(file => file.path === '/bookperformancetest.html').localPath = 'booking-source.html';
      const original = files.get('/bookperformancetest.html');
      const local = options.lineEndings ? original.replace(/\r\n|\n/g, options.lineEndings.checkout) : original;
      await put('booking-source.html', options.badLocal ? 'incorrect original source' : local);
    }
    await put('deployment/homepage-baseline.json', JSON.stringify(manifest));
    await put('deployment/home-navigation.js', '// local legacy-only bridge\n');
    await put('app/astro-dist/index.html', marketing);
    await put('app/astro-dist/coaches/index.html', options.missingMarker ? coaches.replace('<!-- posetek-coaches-entry -->', '') : coaches);
    await put('app/astro-dist/app/index.html', options.missingAppMarker ? marketing : tour);
    if (options.seedAnalytics) await put('app/astro-dist/privacy.html', websitePrivacy);
    await put('app/astro-dist/_astro/app.12345678.js', '/* isolated App tour */');
    await put('app/astro-dist/performance-tests/index.html',
      '<!doctype html><!-- posetek-performance-tests-entry --><script type="module" src="/_astro/new.12345678.js"></script>');
    await put('app/astro-dist/_astro/new.12345678.js', '/* new isolated homepage */');
    await put('app/astro-dist/_astro/coaches.12345678.js', '/* new isolated coaches page */');
    for (const path of [...SMS_PUBLIC_FILES, ...SUBSCRIPTION_FILES]) await put('app/astro-dist' + path, await staticContent(path));
    for (const path of ICON_ASSETS) {
      const bytes = 'fixture icon bytes ' + path;
      await put('app/astro/public' + path, bytes);
      await put('app/astro-dist' + path, bytes);
    }
    await put('app/node_modules/typescript/bin/tsc', '// build tool fixture\n');
    await put('app/node_modules/astro/bin/astro.mjs', '// build tool fixture\n');
    await copyFile(join(source, '../netlify.toml'), join(directory, 'netlify.toml'));
    await put('production-dist/guard-sentinel.txt', 'unchanged until guard passes');
    await mkdir(join(directory, 'scripts'), { recursive: true });
    await copyFile(join(source, 'build-production.mjs'), join(directory, 'scripts/build-production.mjs'));
    await copyFile(join(source, 'astro-assets.mjs'), join(directory, 'scripts/astro-assets.mjs'));
    await copyFile(join(source, 'website-icons.mjs'), join(directory, 'scripts/website-icons.mjs'));
    await copyFile(join(source, 'test-production-entry.cjs'), join(directory, 'scripts/test-production-entry.cjs'));

    const responses = Object.fromEntries([...files].map(([path, bytes]) => [new URL(path, 'https://pinned.example').href, bytes]));
    responses['https://posetek.net/'] = marketing;
    responses['https://posetek.net/application.html'] = options.drift ? applicationWithBridge + '\nchanged' : applicationWithBridge;
    if (options.corrupt) responses['https://pinned.example/assets/current.js'] = 'corrupted bytes';
    if (options.localAlias) for (const path of ['/bookperformancetest.html', '/booking-copy.html']) responses['https://pinned.example' + path] = '<html>pretty URL rewrite</html>';
    if (options.marketingAlias) responses['https://pinned.example/index%202.html'] = `<html>${options.aliasDrift ? 'changed' : ''}<noscript><a href='/bookperformancetest'>Book</a></noscript></html>`;
    await put('mock-fetch.mjs', `const responses = ${JSON.stringify(responses)};
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('http://127.0.0.1:')) return originalFetch(input, init);
  if (!Object.hasOwn(responses, url)) throw new Error('Unexpected external request: ' + url);
  return new Response(responses[url], { status: 200 });
};\n`);
    const environment = { ...process.env, NODE_OPTIONS: '--import=' + pathToFileURL(join(directory, 'mock-fetch.mjs')).href };
    environment.PUBLIC_POSTHOG_KEY = options.seedAnalytics ? initialConfig.token : '';
    environment.PUBLIC_POSTHOG_HOST = options.seedAnalytics ? initialConfig.host : '';
    const execute = (script, args = []) => spawnSync(process.execPath, [join(directory, 'scripts', script), ...args], { cwd: directory, env: environment, encoding: 'utf8', windowsHide: true, timeout: 30000 });
    await run({ directory, files, execute, build: execute('build-production.mjs') });
  } finally {
    // Only remove the exact temporary fixture allocated above.
    assert.equal(dirname(directory), resolve(tmpdir()));
    assert.ok(basename(directory).startsWith('posetek-production-baseline-'));
    await rm(directory, { recursive: true, force: true });
  }
}

test('modern baseline preserves the complete app and bridge without reinjection', async () => {
  await fixture('modern', {}, async ({ directory, files, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    for (const [path, bytes] of files) assert.equal(await readFile(join(directory, 'production-dist', path.slice(1)), 'utf8'), bytes);
    assert.equal(await readFile(join(directory, 'production-dist/index.html'), 'utf8'), marketing);
    assert.equal(await readFile(join(directory, 'production-dist/app/index.html'), 'utf8'), tour);
    assert.equal(await readFile(join(directory, 'production-dist/coaches/index.html'), 'utf8'), coaches);
    for (const path of SUBSCRIPTION_FILES) await assert.rejects(readFile(join(directory, 'production-dist' + path)), { code: 'ENOENT' });
    for (const path of SMS_PUBLIC_FILES) assert.equal(await readFile(join(directory, 'production-dist' + path), 'utf8'), await staticContent(path));
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.equal(checks.status, 0, checks.stderr);
  });
});

test('the release check rejects a preserved sign-in document that renders the app instead', async () => {
  await fixture('modern', { signInFallback: true }, async ({ execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.notEqual(checks.status, 0);
    assert.match(checks.stderr, /Isolated player sign-in missing/);
  });
});

async function stageSubscriptionPages(directory, paths) {
  for (const path of paths) {
    const target = join(directory, 'production-dist', path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, await staticContent(path));
  }
}

test('release check rejects outdated manual refresh instructions even with a valid app link', async () => {
  await fixture('modern', {}, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    await stageSubscriptionPages(directory, SUBSCRIPTION_FILES);
    const stale = billingHTML.replace(/<p class="help">.*?<\/p>/, '<p class="help">Tap <strong>Refresh access</strong>.</p>');
    await writeFile(join(directory, 'production-dist', billingPage), stale);
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.notEqual(checks.status, 0);
    assert.match(checks.stderr, /Outdated billing instructions/);
  });
});

test('release check rejects a billing URL served by the SPA or shadowed by its fallback', async () => {
  await fixture('modern', {}, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    await stageSubscriptionPages(directory, SUBSCRIPTION_FILES);
    const landing = join(directory, 'production-dist', billingPage);
    await writeFile(landing, app);
    const fallback = execute('test-production-entry.cjs', ['--http-only']);
    assert.notEqual(fallback.status, 0);
    assert.match(fallback.stderr, /Subscription page missing: \/billing\/return/);
    await writeFile(landing, billingHTML);
    const config = join(directory, 'netlify.toml');
    const toml = await readFile(config, 'utf8');
    await writeFile(config, toml.replace('from = "/billing/return/"', 'from = "/missing/"'));
    const missing = execute('test-production-entry.cjs', ['--http-only']);
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Billing rewrite/);
    await writeFile(config, toml.replace('for = "/billing/return*"', 'for = "/missing*"'));
    const unprotected = execute('test-production-entry.cjs', ['--http-only']);
    assert.notEqual(unprotected.status, 0);
    assert.match(unprotected.stderr, /Missing billing protection/);
  });
});

test('published subscription pages are preserved and pass the release check', async () => {
  await fixture('modern', { publishedSubscriptions: true }, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    for (const path of SUBSCRIPTION_FILES) assert.equal(await readFile(join(directory, 'production-dist' + path), 'utf8'), await staticContent(path));
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.equal(checks.status, 0, checks.stderr);
  });
});

test('release check rejects a subscription release whose return address shows the app', async () => {
  await fixture('modern', {}, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    await stageSubscriptionPages(directory, ['/terms/index.html', '/refunds/index.html']);
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.notEqual(checks.status, 0);
    assert.match(checks.stderr, /Subscription page missing: \/billing\/return/);
  });
});

test('first website analytics release ships its policy and public browser configuration', async () => {
  await fixture('modern', { seedAnalytics: true }, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    assert.equal(await readFile(join(directory, 'production-dist/privacy.html'), 'utf8'), websitePrivacy);
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'production-dist/marketing/posthog-config.json'), 'utf8')), initialConfig);
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.equal(checks.status, 0, checks.stderr);
    assert.equal(JSON.parse(checks.stdout).privacyRoutes, 2);
  });
});

test('later builds retain the published website analytics configuration and policy bytes', async () => {
  await fixture('modern', { preserveAnalytics: true }, async ({ directory, files, build }) => {
    assert.equal(build.status, 0, build.stderr);
    for (const path of ['/privacy.html', '/marketing/posthog-config.json']) {
      assert.equal(await readFile(join(directory, 'production-dist' + path), 'utf8'), files.get(path));
    }
  });
});

test('legacy baseline still remaps the app index and adds one navigation bridge', async () => {
  await fixture('legacy', {}, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    assert.equal(await readFile(join(directory, 'production-dist/application.html'), 'utf8'), applicationWithBridge);
    assert.equal(await readFile(join(directory, 'production-dist/marketing/home-navigation.js'), 'utf8'), '// local legacy-only bridge\n');
    const checks = execute('test-production-entry.cjs', ['--http-only']);
    assert.equal(checks.status, 0, checks.stderr);
  });
});

test('candidate verification accepts only the exact built entry from the current baseline', async () => {
  await fixture('modern', {}, async ({ directory, execute, build }) => {
    assert.equal(build.status, 0, build.stderr);
    const next = applicationWithBridge.replace('Current application', 'Reviewed new application');
    await writeFile(join(directory, 'production-dist/application.html'), next);
    await mkdir(join(directory, '.netlify'), { recursive: true });
    const receipt = { baselineDeploymentId: 'test-pinned-deployment', application: { path: '/application.html', sha: sha(next), size: Buffer.byteLength(next) } };
    const save = () => writeFile(join(directory, '.netlify/application-release-build.json'), JSON.stringify(receipt));
    await save();
    assert.notEqual(execute('test-production-entry.cjs', ['--http-only']).status, 0, 'Ordinary preservation must still fail');
    let result = execute('test-production-entry.cjs', ['--http-only', '--application-release']);
    assert.equal(result.status, 0, result.stderr);
    receipt.baselineDeploymentId = 'different-production'; await save();
    result = execute('test-production-entry.cjs', ['--http-only', '--application-release']);
    assert.notEqual(result.status, 0); assert.match(result.stderr, /another baseline/);
    receipt.baselineDeploymentId = 'test-pinned-deployment'; await save();
    await writeFile(join(directory, 'production-dist/application.html'), next + ' changed after build');
    result = execute('test-production-entry.cjs', ['--http-only', '--application-release']);
    assert.notEqual(result.status, 0); assert.match(result.stderr, /Verified file size changed/);
  });
});

test('a marketing freeze cannot accidentally include the local App tour', async () => {
  await fixture('modern', {}, async ({ directory, execute, build, files }) => {
    assert.equal(build.status, 0, build.stderr);
    const bytes = files.get('/application.html');
    const receipt = { baselineDeploymentId: 'test-pinned-deployment', marketingDeploymentId: 'approved-marketing',
      application: { path: '/application.html', sha: sha(bytes), size: Buffer.byteLength(bytes) } };
    await mkdir(join(directory, '.netlify'), { recursive: true });
    const verify = async () => {
      await writeFile(join(directory, '.netlify/application-release-build.json'), JSON.stringify(receipt));
      return execute('test-production-entry.cjs', ['--http-only', '--application-release']);
    };
    assert.match((await verify()).stderr, /unreleased App tour/);
    receipt.preservedMarketing = [{ path: '/index.html' }, { path: '/coaches/index.html' }];
    assert.match((await verify()).stderr, /unreleased App tour/);
    receipt.preservedMarketing.push({ path: '/app/index.html', size: Buffer.byteLength(tour), sha: sha(tour) });
    assert.equal((await verify()).status, 0);
    await writeFile(join(directory, 'production-dist/app/index.html'), tour.replace('canonical', 'different'));
    assert.match((await verify()).stderr, /Preserved App tour changed/);
  });
});

test('modern live-app drift stops before modifying the output', async () => {
  await fixture('modern', { drift: true }, async ({ directory, build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Production application changed/);
    assert.equal(await readFile(join(directory, 'production-dist/guard-sentinel.txt'), 'utf8'), 'unchanged until guard passes');
  });
});

test('preserved download hash mismatches remain fatal', async () => {
  await fixture('modern', { corrupt: true }, async ({ build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Baseline checksum mismatch: \/assets\/current.js/);
  });
});

test('pinned aliases preserve identical original source bytes despite served HTML rewrites', async () => {
  await fixture('modern', { localAlias: true }, async ({ directory, files, build }) => {
    assert.equal(build.status, 0, build.stderr);
    assert.equal(await readFile(join(directory, 'production-dist/booking-copy.html'), 'utf8'), files.get('/bookperformancetest.html'));
  });
});

test('an alias never accepts a declared source with different bytes', async () => {
  await fixture('modern', { localAlias: true, badLocal: true }, async ({ build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Baseline checksum mismatch/);
  });
});

test('marketing filename alias restores a rewritten noscript only when the whole original hash matches', async () => {
  await fixture('modern', { marketingAlias: true }, async ({ directory, files, build }) => {
    assert.equal(build.status, 0, build.stderr);
    assert.equal(await readFile(join(directory, 'production-dist/index 2.html'), 'utf8'), files.get('/index 2.html'));
  });
  await fixture('modern', { marketingAlias: true, aliasDrift: true }, async ({ build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Baseline checksum mismatch/);
  });
});

for (const overlap of ['/marketing/assets/stale.js', '/coaches', '/coaches/index.html', '/app', '/app/index.html']) test(`modern preservation cannot overlap ${overlap}`, async () => {
  await fixture('modern', { overlap }, async ({ directory, build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Preservation baseline overlaps the marketing output/);
    assert.equal(await readFile(join(directory, 'production-dist/guard-sentinel.txt'), 'utf8'), 'unchanged until guard passes');
  });
});

test('the App tour cannot be replaced by the Players entry', async () => {
  await fixture('modern', { missingAppMarker: true }, async ({ build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Missing app entry marker/);
  });
});

test('coaches output requires its isolated entry marker', async () => {
  await fixture('modern', { missingMarker: true }, async ({ build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Missing coaches entry marker/);
  });
});

test('website icon merging retains exact pinned bytes and rejects collisions before copying any asset', async () => {
  for (const state of ['unchanged', 'pinned-collision', 'output-collision']) await fixture('modern', {}, async ({ directory, files, build }) => {
    assert.equal(build.status, 0, build.stderr);
    const sourceDirectory = join(directory, 'app/astro-dist'), outputDirectory = join(directory, 'production-dist');
    const pinned = ICON_ASSETS.map(path => ({ path, sha: sha('fixture icon bytes ' + path), size: Buffer.byteLength('fixture icon bytes ' + path) }));
    if (state === 'unchanged') {
      const merged = await mergeWebsiteIcons(sourceDirectory, outputDirectory, pinned);
      assert.deepEqual(merged, pinned);
      for (const path of ICON_ASSETS) assert.equal(await readFile(join(outputDirectory, path.slice(1)), 'utf8'), 'fixture icon bytes ' + path);
    } else {
      // A missing first target proves validation of a later collision completes
      // before the helper begins copying otherwise valid earlier assets.
      const first = join(outputDirectory, ICON_ASSETS[0].slice(1));
      const lastPath = ICON_ASSETS.at(-1), last = join(outputDirectory, lastPath.slice(1));
      await rm(first);
      if (state === 'pinned-collision') await writeFile(join(sourceDirectory, lastPath.slice(1)), 'changed source icon');
      else await writeFile(last, 'unrelated existing output icon');
      await assert.rejects(mergeWebsiteIcons(sourceDirectory, outputDirectory, pinned), state === 'pinned-collision' ? /Website icon collision/ : /Website icon output collision/);
      await assert.rejects(readFile(first), /ENOENT/);
      assert.equal(await readFile(last, 'utf8'), state === 'pinned-collision' ? 'fixture icon bytes ' + lastPath : 'unrelated existing output icon');
    }
    for (const [path, bytes] of files) assert.equal(await readFile(join(outputDirectory, path.slice(1)), 'utf8'), bytes);
  });
});

for (const [label, pinned, checkout] of [['Windows release / Unix checkout', '\r\n', '\n'], ['Unix release / Windows checkout', '\n', '\r\n']]) {
  test(`line-ending recovery preserves exact pinned bytes: ${label}`, async () => {
    await fixture('modern', { localAlias: true, lineEndings: { pinned, checkout } }, async ({ directory, files, build }) => {
      assert.equal(build.status, 0, build.stderr);
      for (const path of ['/bookperformancetest.html', '/booking-copy.html']) {
        const bytes = await readFile(join(directory, 'production-dist', path.slice(1)));
        assert.equal(sha(bytes), sha(files.get(path)));
        assert.equal(bytes.length, Buffer.byteLength(files.get(path)));
      }
    });
  });
}

test('line-ending recovery still rejects changed source content', async () => {
  await fixture('modern', { localAlias: true, badLocal: true, lineEndings: { pinned: '\r\n', checkout: '\n' } }, async ({ build }) => {
    assert.notEqual(build.status, 0);
    assert.match(build.stderr, /Baseline checksum mismatch/);
  });
});
