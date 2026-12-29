// Check the isolated marketing pages, preserved application, deep links, and assets.
// Authenticated editing/activation requires a separate authorized account pass.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const httpOnly = process.argv.includes('--http-only');
const applicationRelease = process.argv.includes('--application-release');
const root = path.resolve(__dirname, '..'), dist = path.join(root, 'production-dist');
const out = path.join(root, 'app/node_modules/.cache/planner-entry-tests');
const statsReport = '/athlete?userType=player&view=stats&screen=report';
const cases = [statsReport, '/privacy', '/support', '/profile.html', '/insights', '/insights?orgId=club&teamId=team&weeks=12', '/dashboard', '/admin', '/admin/', '/admin/programs', '/admin/programs/personalized?orgId=club&players=p',
  '/admin/organizations', '/admin/accounts', '/admin/accounts/coach/c', '/admin/accounts/player/p',
  '/admin/accounts/player/p/plan/a/workout/w', '/admin/drills', '/admin/drills/d/edit',
  '/admin/analysis', '/admin/analysis/', '/admin/accounts/player/p/results',
  '/admin/accounts/player/p/results/kick', '/admin/accounts/player/p/results/kick/r',
  '/organization', '/athlete', '/administrator'];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const config = fs.readFileSync(path.join(root, 'netlify.toml'), 'utf8').replace(/\r\n/g, '\n');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'deployment/homepage-baseline.json'), 'utf8'));
  const isolatedSignIn = manifest.files.some(file => file.path === '/player-signin.html');
  if (isolatedSignIn) {
    const rewrite = config.indexOf('from = "/signin"\n  to = "/player-signin.html"\n  status = 200');
    assert.ok(rewrite >= 0 && rewrite < config.indexOf('from = "/*"'), 'Isolated sign-in rewrite must precede app fallback');
  } else cases.push('/signin'); // Historical baselines used the application shell.
  assert.match(config, /publish = "production-dist"/);
  assert.match(config, /to = "\/application.html"/);
  for (const page of ['/coaches', '/app']) for (const route of [page, page + '/']) {
    const rule = `from = "${route}"\n  to = "${page}/index.html"\n  status = 200`;
    assert.ok(config.includes(rule), 'Marketing rewrite missing: ' + route);
    assert.ok(config.indexOf(`from = "${route}"`) < config.indexOf('from = "/*"'), 'Marketing rewrite must precede app fallback: ' + route);
  }
  const billingRoutes = ['/billing/return', '/billing/return/'];
  const billingPage = '/billing/return/index.html';
  for (const route of billingRoutes) {
    const rule = 'from = "' + route + '"\n  to = "' + billingPage + '"\n  status = 200';
    const offset = config.indexOf(rule);
    assert.ok(offset >= 0 && offset < config.indexOf('from = "/*"'), 'Billing rewrite must precede app fallback: ' + route);
  }
  const billingHeaders = config.split('[[headers]]').find(block => block.trimStart().startsWith('for = "/billing/return*"')) || '';
  for (const header of ['Cache-Control = "no-store"', 'Referrer-Policy = "no-referrer"', 'X-Frame-Options = "DENY"']) {
    assert.ok(billingHeaders.includes(header), 'Missing billing protection: ' + header);
  }
  assert.ok(!config.includes('/personalized-app/'), 'Obsolete split-entry rewrite remains');
  const privacyPath = path.join(dist, 'privacy.html');
  const privacyMarker = '<!-- posetek-public-privacy-entry -->';
  const isolatedPrivacy = fs.existsSync(privacyPath) && fs.readFileSync(privacyPath, 'utf8').includes(privacyMarker);
  const privacyRoutes = isolatedPrivacy ? ['/privacy', '/privacy.html'] : [];
  let server, browser, base = process.argv.slice(2).find(arg => !arg.startsWith('--'));
  const results = [];
  try {
    if (!base) {
      server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://local').pathname;
        const route = isolatedSignIn && pathname === '/signin' ? '/player-signin.html' :
          privacyRoutes.includes(pathname) ? '/privacy.html' : /^\/(coaches|app|performance-tests|billing\/return|terms|refunds)\/?$/.test(pathname) ? pathname.replace(/\/?$/, '/index.html') : pathname === '/' ? '/index.html' : pathname;
        let file = path.resolve(dist, '.' + route);
        if (!file.startsWith(dist + path.sep) && file !== dist) { res.writeHead(400); res.end(); return; }
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(dist, 'application.html');
        res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' }[path.extname(file)] || 'application/octet-stream');
        res.end(fs.readFileSync(file));
      });
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      base = 'http://127.0.0.1:' + server.address().port;
    }
    const hash = bytes => require('node:crypto').createHash('sha1').update(bytes).digest('hex');
    let reviewedApplication, expectTour = true;
    if (applicationRelease) {
      const receipt = JSON.parse(fs.readFileSync(path.join(root, '.netlify/application-release-build.json'), 'utf8'));
      assert.equal(receipt.baselineDeploymentId, manifest.deploymentId, 'Release receipt belongs to another baseline');
      if (receipt.marketingDeploymentId || receipt.marketingPreserved) {
        // Historical Vite snapshots never included an App tour. Only a
        // reviewed three-page Astro snapshot can supply one during a freeze.
        const approved = receipt.preservedMarketing?.find(file => file.path === '/app/index.html');
        const target = path.join(dist, 'app/index.html');
        expectTour = Boolean(approved);
        if (!approved) assert.ok(!fs.existsSync(target), 'An unreleased App tour was staged during marketing preservation');
        else {
          const bytes = fs.readFileSync(target);
          assert.equal(bytes.length, approved.size, 'Preserved App tour size changed');
          assert.equal(hash(bytes), approved.sha, 'Preserved App tour changed');
        }
      }
      reviewedApplication = receipt.application;
      assert.equal(reviewedApplication?.path, '/application.html', 'Release receipt must name the application document');
      assert.match(reviewedApplication.sha, /^[a-f0-9]{40}$/, 'Release receipt needs a SHA-1');
      assert.ok(Number.isSafeInteger(reviewedApplication.size) && reviewedApplication.size > 0, 'Release receipt needs an exact positive size');
    }
    const applicationPath = manifest.applicationPath ?? '/index.html';
    const preserveApplicationEntry = applicationPath === '/application.html';
    assert.ok(applicationPath === '/index.html' || preserveApplicationEntry, 'Unsupported baseline application path');
    assert.ok(manifest.files.some(file => file.path === applicationPath), 'Baseline application entry missing');
    if (preserveApplicationEntry) assert.ok(!manifest.files.some(file => file.path === '/index.html' || file.path.startsWith('/marketing/assets/')), 'Preservation baseline overlaps marketing output');
    assert.ok(!manifest.files.some(file => file.path === '/coaches' || file.path.startsWith('/coaches/')), 'Preservation baseline overlaps coaches output');
    assert.ok(!manifest.files.some(file => ['/app', '/app/index.html'].includes(file.path.toLowerCase())), 'Preservation baseline overlaps App output');
    for (const file of manifest.files) {
      const expected = reviewedApplication && file.path === '/application.html' ? reviewedApplication : file;
      let bytes = fs.readFileSync(path.join(dist, !preserveApplicationEntry && file.path === '/index.html' ? 'application.html' : file.path.slice(1)));
      if (!preserveApplicationEntry && file.path === '/index.html') bytes = bytes.toString('utf8').replace(/\n<!-- homepage-navigation:start -->[\s\S]*?<!-- homepage-navigation:end -->\n/g, '');
      assert.equal(typeof bytes === 'string' ? Buffer.byteLength(bytes) : bytes.length, expected.size, 'Verified file size changed: ' + file.path);
      assert.equal(hash(bytes), expected.sha, 'Verified file changed: ' + file.path);
    }
    // A 200 alone proves nothing: the application shell answers every unknown address.
    const subscriptionsReleased = manifest.files.some(file => file.path === '/terms/index.html') || fs.existsSync(path.join(dist, 'terms/index.html'));
    if (subscriptionsReleased) for (const [route, title] of [['/billing/return', 'Return to PoseTek'], ['/terms', 'Subscription terms'], ['/refunds', 'Cancellations and refunds']]) {
      for (const address of [route, route + '/']) {
        const response = await fetch(base + address), html = await response.text();
        assert.equal(response.status, 200, address);
        assert.ok(html.includes('<title>' + title), 'Subscription page missing: ' + address);
      }
    }
    if (subscriptionsReleased) for (const route of [...billingRoutes, billingPage, '/billing/return/?status=cancel&session_id=untrusted']) {
      const response = await fetch(base + route);
      const html = await response.text();
      assert.equal(response.status, 200, route);
      assert.equal(new URL(response.url).origin, new URL(base).origin, 'Unexpected billing redirect');
      if (!server) {
        assert.match(response.headers.get('cache-control') || '', /\bno-store\b/i, route);
        assert.equal(response.headers.get('referrer-policy'), 'no-referrer', route);
      }
      assert.match(response.headers.get('content-type') || '', /^text\/html\b/i, route);
      assert.deepEqual([...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)].map(m => m[1]),
        ['posetek://billing/return'], 'Missing or incorrect billing handoff: ' + route);
      assert.doesNotMatch(html, /Refresh access/i, 'Outdated billing instructions: ' + route);
      assert.match(html, /automatically checks your subscription/i, 'Missing automatic access check: ' + route);
      assert.doesNotMatch(html, /<(?:script|form|iframe|base)\b|http-equiv=["']refresh|\son\w+=|untrusted|session_id|status=cancel/i, route);
      assert.match(html, /name="referrer" content="no-referrer"/, route);
    }
    const marketingPages = [
      { routes: ['/', '/index.html'], marker: '<!-- posetek-marketing-entry -->' },
      { routes: ['/coaches', '/coaches/', '/coaches/index.html'], marker: '<!-- posetek-coaches-entry -->' },
    ];
    const performanceTestsRoutes = fs.existsSync(path.join(dist, 'performance-tests/index.html'))
      ? ['/performance-tests/', '/performance-tests/index.html'] : [];
    if (performanceTestsRoutes.length) marketingPages.push({ routes: performanceTestsRoutes, marker: '<!-- posetek-performance-tests-entry -->' });
    if (expectTour) marketingPages.push({ routes: ['/app', '/app/', '/app/index.html'], marker: '<!-- posetek-app-entry -->' });
    for (const { routes, marker } of marketingPages) for (const route of routes) {
      const response = await fetch(base + route), html = await response.text();
      assert.equal(response.status, 200, route);
      assert.ok(html.includes(marker), 'Marketing page missing: ' + route);
      if (marker.includes('app-entry')) {
        assert.match(html, /<link\s+rel="canonical"\s+href="https:\/\/posetek\.net\/app"/, 'App canonical missing');
        assert.ok(!html.includes('<!-- posetek-astro-application-entry -->'), 'Authenticated shell rendered at App route');
      }
      if (marker.includes('coaches')) {
        assert.match(html, /<title>[^<]*coach[^<]*<\/title>/i, 'Coaches title missing');
        assert.match(html, /<meta\s+name="description"\s+content="[^"]+"/, 'Coaches description missing');
        assert.match(html, /<link\s+rel="canonical"\s+href="https:\/\/posetek\.net\/coaches"/, 'Coaches canonical missing');
        assert.ok(!html.includes('<!-- posetek-marketing-entry -->'), 'Player entry rendered at coaches route');
      }
      const scripts = [...new Set([...html.matchAll(/(?:src|component-url|renderer-url)="(\/(?:marketing\/assets|_astro)\/[^"]+\.js)"/g)].map(match => match[1]))];
      assert.ok(scripts.length, 'Marketing bundle missing');
      for (const src of scripts) {
        const asset = await fetch(base + src);
        assert.equal(asset.status, 200, src);
        assert.match(asset.headers.get('content-type'), /javascript/, src);
      }
    }
    if (isolatedSignIn) for (const route of ['/signin', '/signin?returnTo=' + encodeURIComponent(statsReport)]) {
      const response = await fetch(base + route, { redirect: 'error' });
      const html = await response.text();
      assert.equal(response.status, 200, route);
      assert.match(html, /<!-- posetek-player-signin-entry -->/, 'Isolated player sign-in missing: ' + route);
      assert.doesNotMatch(html, /home-navigation\.js|posetek-astro-application-entry|googletagmanager|google-analytics|clarity\.ms/i, route);
      const script = html.match(/component-url="(\/_astro\/[^"]+\.js)"/)?.[1];
      assert.ok(script && manifest.files.some(file => file.path.toLowerCase() === script.toLowerCase()), 'Missing preserved sign-in dependency');
    }
    for (const route of privacyRoutes) {
      const response = await fetch(base + route), policy = await response.text();
      assert.equal(response.status, 200, route);
      assert.ok(policy.includes(privacyMarker), 'Standalone public policy missing: ' + route);
      assert.ok(!policy.includes('data-website-analytics'), 'Public policy must not initialize website analytics');
    }
    const applicationRoutes = cases.filter(route => !privacyRoutes.includes(route));
    let entry;
    for (const route of applicationRoutes) {
      const response = await fetch(base + route), html = await response.text();
      assert.equal(response.status, 200, route);
      const script = html.includes('<!-- posetek-astro-application-entry -->')
        ? html.match(/component-url="([^\"]+)"/)?.[1]
        : html.match(/<script type="module" crossorigin src="([^"]+)"/)?.[1];
      assert.ok(script?.startsWith('/assets/') || (script?.startsWith('/_astro/') && html.includes('client="only"')), 'Unified entry missing: ' + route);
      entry ??= script;
      assert.equal(script, entry, 'Different app served: ' + route);
      assert.ok(!html.includes('personalized-planner-entry:start'));
      assert.ok(html.includes('/marketing/home-navigation.js'), 'Home navigation bridge missing: ' + route);
    }
    let assets = 0;
    for (const directory of ['assets', '_astro'].filter(directory => fs.existsSync(path.join(dist, directory))))
    for (const file of fs.readdirSync(path.join(dist, directory)).filter(file => /\.(js|css)$/.test(file))) {
      const response = await fetch(base + '/' + directory + '/' + file);
      assert.equal(response.status, 200, file);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(dist, directory, file)), 'Asset mismatch: ' + file);
      assets++;
    }
    if (!httpOnly) {
    const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', { paths: [path.resolve(__dirname, '../app')] }));
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    for (const width of [1440, 820, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const errors = [], failures = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => { if (response.url().startsWith(base) && response.status() >= 400) failures.push(response.url()); });
      for (const route of ['/admin/programs/personalized', '/admin/analysis', '/admin/accounts/player/p/results/kick/r']) {
        await page.goto(base + route, { waitUntil: 'networkidle' });
        await page.getByText('Sign in with your PoseTek account', { exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Overflow: ' + width + route);
        await page.locator('.portal-brand').click();
        await page.waitForURL('**/admin');
        await page.goBack({ waitUntil: 'networkidle' });
        assert.equal(new URL(page.url()).pathname, route);
      }
      await page.screenshot({ path: path.join(out, 'unified-admin-' + width + '.png'), fullPage: true });
      if (applicationRelease && isolatedSignIn) {
        await page.goto(base + statsReport);
        await page.waitForURL(url => url.pathname === '/signin' && url.searchParams.get('returnTo') === statsReport);
        await page.locator('#getStartedBtn').waitFor();
        assert.ok((await page.content()).includes('<!-- posetek-player-signin-entry -->'), 'Stats must open isolated sign-in');
        await page.goto(base + statsReport + '&preview=1');
        await page.getByRole('heading', { name: 'Stats', exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Stats overflow: ' + width);
      }
      assert.deepEqual(errors, []); assert.deepEqual(failures, []);
      results.push({ width, signInGates: 3, statsHandoff: applicationRelease && isolatedSignIn, history: true, overflow: false, errors, failures });
      await page.close();
    }
    }
    const report = { base, homepageRoutes: 2, coachesRoutes: 3, appTourRoutes: expectTour ? 3 : 0, preservedFiles: manifest.files.length - (reviewedApplication ? 1 : 0), ...(reviewedApplication ? { reviewedApplication } : {}), privacyRoutes: privacyRoutes.length, performanceTestsRoutes: performanceTestsRoutes.length, applicationRoutes: applicationRoutes.length, assets, results, browserChecks: httpOnly ? 'not exercised by this invocation' : 'passed', authenticatedWorkflows: 'not exercised' };
    fs.writeFileSync(path.join(out, 'production-entry-test-report.json'), JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify(report, null, 2));
  } finally { await browser?.close(); server?.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
