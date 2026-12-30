// Public routing check only. Never take a team link or use an authenticated session.
const origin = 'https://shorts.posetek.net';

async function matchesDesk(response, shell) {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const cache = response.headers.get('cache-control') ?? '';
  if (response.status !== (shell ? 200 : 401) || type !== (shell ? 'text/html' : 'application/json')
      || !cache.split(',').some(value => value.trim().toLowerCase() === 'no-store')) {
    await response.body?.cancel();
    return false;
  }

  // Bound the body even if a misrouted origin returns a large streamed response.
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > (shell ? 65536 : 512)) return false;
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (shell) {
    return text.includes('<title>Shorts · PoseTek</title>') &&
      text.includes('src="/desk.js"') && text.includes('id="queue-nav"');
  }
  const data = JSON.parse(text);
  return data?.error === 'Sign in with an unused invite code.' && Object.keys(data).length === 1;
}

export async function checkShortsTunnel(request = fetch) {
  for (const path of ['/', '/state', '/library']) {
    let response;
    try {
      response = await request(origin + path, {
        method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (await matchesDesk(response, path === '/')) continue;
    } catch {
      // A transport error or malformed response can include private data.
      throw new Error(`Shorts check failed at ${path}. Could not read the expected response.`);
    }
    const expected = path === '/' ? 'the Shorts shell' : 'the anonymous sign-in error';
    throw new Error(`Shorts check failed at ${path} (HTTP ${response.status}). Expected ${expected} with no-store.`);
  }
}

if (import.meta.main) {
  if (process.argv.length !== 2) {
    console.error('This check takes no arguments. Never supply a team link.');
    process.exitCode = 1;
  } else {
    try {
      await checkShortsTunnel();
      console.log('Shorts shell verified. State and library both denied anonymous access. All responses use no-store.');
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
