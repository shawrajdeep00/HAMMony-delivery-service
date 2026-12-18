// Run after node build.mjs. No credential, provider or private hosting project needed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import worker from '../dist/server/index.js';
import { openDatabase } from '../database.mjs';
import { quotes } from '../dist/rates.js';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const text = path => readFileSync(path, 'utf8');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const client = resolve('dist/client');
const asset = path => join(client, path);
const browserFiles = readdirSync(client, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name));
for (const path of browserFiles) {
  const name = relative(client, path);
  assert(!name.split(sep).some(part => part.startsWith('.')), 'Hidden client file: ' + name);
  assert.match(name, /\.(css|js|html|ttf|svg|txt|mp4|webp)$/);
  assert.equal(hash(path), hash(join('dist', name)), 'Build drift: ' + name);
  if (name.endsWith('.js')) {
    const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
  if (!/\.(js|css|html)$/.test(path)) continue;
  const patterns = path.endsWith('.html') ? /\b(?:src|poster|href)="([^"]+)"/g :
    path.endsWith('.css') ? /url\(['"]?([^'")]+)['"]?\)/g : /\bfrom ['"](\.\/.+?)['"]/g;
  for (const [, ref] of text(path).matchAll(patterns)) {
    const target = ref.split(/[?#]/)[0];
    if (!target || target.includes(':') || ['/', '/app', '/team'].includes(target)) continue;
    const dest = target.startsWith('/') ? asset(target) : resolve(dirname(path), target);
    assert(dest.startsWith(client + sep) && existsSync(dest), name + ' references a missing asset: ' + ref);
  }
}
assert(!/\b(DHL|DPD|GLS|Hermes)\b/i.test(text(asset('index.html'))), 'Keep carrier names off the homepage');
for (const [file, digest] of Object.entries({
  'film.mp4': 'd87ef11e10df71c930acd575e7cff9369ec8867446de7c69c87a23ad3dc82d52',
  'product.mp4': 'cc39943eb5212545ab60e3d9334004b6a0d555307bf8d1e5b338565cc6f81967'
})) {
  assert.equal(hash(asset('media/' + file)), digest, 'Check the approved master for ' + file);
}
const box = { length: 30, width: 20, height: 10, weight: 2 };
const services = quotes(box);
assert.equal(services.length, 4);
assert(services.every((q,i) => q.transit && q.price > 0 && (!i || q.price >= services[i-1].price)));
assert.deepEqual(quotes({ ...box, length: 10, height: 30 }), services);
assert.deepEqual(quotes({ ...box, weight: 0 }), []);
assert.deepEqual(quotes({ ...box, length: 300 }), []);

const { DB, sqlite } = openDatabase();
const env = { DB, OPERATOR_EMAIL: 'owner@example.invalid',
  ASSETS: { fetch: async request => new Response(new URL(request.url).pathname) } };
const call = (path, headers = {}, method = 'GET') =>
  worker.fetch(new Request('https://local.invalid' + path, { method, headers }), env);
const owner = { 'oai-authenticated-user-id': 'local-owner', 'oai-authenticated-user-email': env.OPERATOR_EMAIL };
try {
  for (const route of ['/app','/team']) assert.equal(await (await call(route)).text(), route + '.html');
  assert.equal((await call('/api')).status, 401);
  assert.equal((await (await call('/account')).json()).user, null);
  assert.equal((await (await call('/account', owner)).json()).user.role, 'owner');
  const snapshot = await (await call('/api', owner)).json();
  assert.equal(snapshot.role, 'owner');
  assert.equal(snapshot.checkoutMode, null);
  assert.deepEqual(snapshot.orders, []);
  assert.equal((await call('/stripe/webhook', {}, 'POST')).status, 503);
} finally { sqlite.close(); }

const docs = ['README.md', ...readdirSync('docs').filter(f => f.endsWith('.md')).map(f => join('docs', f)),
  'film-source/README.md'];
let checked = 0;
for (const file of docs) {
  for(const [, href] of text(file).matchAll(/\]\(([^)]+)\)/g)) {
    if (/^[a-z]+:/i.test(href)) continue;
    const [target, section] = href.split('#');
    const dest = target ? resolve(dirname(file), decodeURIComponent(target)) : resolve(file);
    assert(existsSync(dest), file + ': broken link to ' + href);
    if (section && dest.endsWith('.md')) {
      const ids = [...text(dest).matchAll(/^#+\s+(.+)$/gm)].map(([,h]) =>
        h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-'));
      assert(ids.includes(section), file + ': missing heading ' + href);
    }
    checked++;
  }
}
console.log('Verified ' + browserFiles.length + ' client files, both films, rates, Worker routes and ' + checked + ' documentation links.');
