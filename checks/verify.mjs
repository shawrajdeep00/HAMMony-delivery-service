// Run after node build.mjs. No credential, provider or private hosting project needed.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
  if (name !== join('data', 'hamm.json')) assert.match(name, /\.(css|js|html|ttf|svg|txt|mp4|webp)$/);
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
const origin = 'https://local.invalid';
const token = randomBytes(32).toString('hex');
const password = randomUUID();
const env = {
  DB,
  OPERATOR_EMAIL: 'owner@example.invalid',
  OWNER_SETUP_HASH: createHash('sha256').update(token).digest('hex'),
  OWNER_SETUP_UNTIL: Date.now() + 60_000,
  ASSETS: {
    async fetch(request) {
      const {pathname} = new URL(request.url);
      if (pathname === '/data/hamm.json') return new Response(text(asset('data/hamm.json')));
      return new Response(pathname);
    },
  },
};
const call = (path, headers = {}, method = 'GET', body) =>
  worker.fetch(new Request(origin + path, {
    method, headers: { origin, 'content-type':'application/json', ...headers },
    body: body && JSON.stringify(body),
  }), env);
try {
  assert.equal(await (await call('/')).text(), '/index.html');
  for (const route of ['/app','/team']) assert.equal(await (await call(route)).text(), route + '.html');
  assert.equal((await call('/api')).status, 401);
  assert.equal((await call('/geocode')).status, 401);
  assert.equal((await (await call('/account')).json()).user, null);
  assert.equal((await call('/account', {}, 'POST', {action:'reset',token,password})).status,200);
  const login = await call('/account', {}, 'POST', {
    action:'login',email:env.OPERATOR_EMAIL,password,owner:true,
  });
  assert.equal(login.status,200);
  const owner = {cookie:login.headers.get('set-cookie').split(';')[0]};
  assert.equal((await (await call('/account', owner)).json()).user.role, 'owner');
  const address = {street:'Theodor-Heuss-Platz 16', zip:'59065', city:'Hamm'};
  const location = await call('/geocode', owner, 'POST', address);
  assert.equal(location.status,200);
  assert.deepEqual(await location.json(),{...address,lat:51.677311,lng:7.821631});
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
