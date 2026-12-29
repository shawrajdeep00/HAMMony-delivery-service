import { copyFileSync, cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));

// Only clean generated output. The other files under dist/ are editable source.
for (const dir of ['dist/client', 'dist/server']) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

// Assemble the browser files. tools/edge.mjs packages these for the ASSETS binding.
for (const name of readdirSync('dist')) {
  if (name.startsWith('.') || name === 'server' || name === 'client') continue;
  cpSync('dist/' + name, 'dist/client/' + name, {
    recursive: true,
    filter: path => !path.split(/[\\/]/).some(part => part.startsWith('.')),
  });
}

// Keep the original module boundaries and relative imports in the Worker.
// SQLite preview code, migration files and local settings are never bundled.
mkdirSync('dist/server/dist');
for (const file of ['dist/rates.js', 'geocode.mjs', 'accounts.mjs', 'commerce.mjs', 'webhook.mjs', 'api.mjs']) {
  copyFileSync(file, 'dist/server/' + file);
}
writeFileSync('dist/server/index.js', `import { account } from './accounts.mjs';
import { api } from './api.mjs';
import { handleWebhook } from './webhook.mjs';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/stripe/webhook') return handleWebhook(request, env);
    if (url.pathname === '/account') return account(request, env, ctx);
    if (url.pathname === '/api' || url.pathname === '/geocode') return api(request, env);
    if (url.pathname === '/') url.pathname = '/index.html';
    if (url.pathname === '/app' || url.pathname === '/app/') url.pathname = '/app.html';
    if (url.pathname === '/team' || url.pathname === '/team/') url.pathname = '/team.html';
    return env.ASSETS.fetch(new Request(url, request));
  }
};
`);
console.log('Built the Cloudflare Worker in dist/server and its public assets in dist/client.');
