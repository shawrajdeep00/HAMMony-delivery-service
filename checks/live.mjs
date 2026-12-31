import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {readFileSync} from 'node:fs';

const origin = 'https://hammony.quaint-squid.workers.dev';
const sha = process.env.GITHUB_SHA ?? '';
assert.match(sha, /^[a-f0-9]{40}$/);

async function get(path, status = 200, headers = {}) {
  const res = await fetch(origin + path + '?release=' + sha + '&t=' + Date.now(), {
    headers, redirect:'error', signal:AbortSignal.timeout(10000)
  });
  if (res.status !== status) throw new Error(path + ' returned HTTP ' + res.status);
  return res;
}

async function verify() {
  const live = (await (await get('/release.txt')).text()).trim();
  if (live !== sha) throw new Error('Waiting for Cloudflare to serve this commit.');
  for (const [path, file] of [['/', 'index'], ['/app', 'app'], ['/team', 'team']]) {
    const body = await (await get(path)).text();
    if (body !== readFileSync('dist/client/' + file + '.html', 'utf8')) {
      throw new Error(path + ' differs from the built page.');
    }
  }
  const account = await (await get('/account')).json();
  assert.equal(account.user, null);
  await (await get('/api', 401)).body?.cancel();
  for (const film of ['product', 'film']) {
    const res = await get('/media/' + film + '.mp4', 206, {Range:'bytes=0-1'});
    assert.match(res.headers.get('content-range') || '', /^bytes 0-1\/\d+$/);
    assert.equal((await res.arrayBuffer()).byteLength, 2);
  }
}

for (let attempt = 1; ; attempt++) {
  try {
    await verify();
    console.log('Verified ' + sha + ' on ' + origin + ' including portals, session privacy and films.');
    break;
  } catch (error) {
    if (attempt === 10) throw error;
    console.warn(error.message);
    await delay(5000);
  }
}
