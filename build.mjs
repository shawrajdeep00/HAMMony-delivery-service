import {
  readFileSync as read,
  writeFileSync as write,
  cpSync as copy,
  mkdirSync as mkdir,
  readdirSync as ls,
  existsSync as exists,
  rmSync as remove,
} from 'node:fs';
// The preview and CI build are independent of any private hosting project.
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const manifest = '.openai/hosting.json';
const hosting = exists(manifest) ? JSON.parse(read(manifest, 'utf8').replace(/^\uFEFF/, '')) : null;
if (hosting && (!/^appgprj_[a-zA-Z0-9_-]+$/.test(hosting.project_id) || hosting.d1 !== 'DB')) {
  throw Error('Set your own Sites project_id and the DB binding in .openai/hosting.json.');
}
if (process.argv.includes('--hosting') && !hosting) {
  throw Error(
    'Copy .openai/hosting.example.json to .openai/hosting.json and configure your own project first.',
  );
}
// Clean only these fixed, generated paths. The other files under dist/ are source.
for (const dir of ['dist/client', 'dist/server', 'dist/.openai'])
  remove(dir, { recursive: true, force: true });
for (const dir of ['dist/client', 'dist/server']) mkdir(dir, { recursive: true });
if (hosting) {
  mkdir('dist/.openai', { recursive: true });
  copy(manifest, 'dist/.openai/hosting.json');
  copy('drizzle', 'dist/.openai/drizzle', { recursive: true });
}
for (const name of ls('dist'))
  if (!['server', 'client', '.openai'].includes(name))
    copy('dist/' + name, 'dist/client/' + name, { recursive: true });

// Scope local helpers to their modules. Runtime bindings are supplied by Sites.
function bundle(file) {
  const source = read(file, 'utf8');
  const names = [...source.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]).join(',');
  const body = source
    .replace(
      /^import \{[^}]+\} from ['"]\.\/(?:dist\/rates\.js|commerce\.mjs|accounts\.mjs)['"];\s*$/gm,
      '',
    )
    .replace(/^export (?=(?:async )?function )/gm, '');
  return 'const {' + names + '}=(()=>{\n' + body + '\nreturn {' + names + '};})();\n';
}
const parts = ['dist/rates.js', 'accounts.mjs', 'commerce.mjs', 'webhook.mjs', 'api.mjs'].map(bundle);
write(
  'dist/server/index.js',
  parts.join('\n') +
    `
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname==='/stripe/webhook')return handleWebhook(request,env);
    if(url.pathname==='/account')return account(request,env);
    if(url.pathname==='/api')return api(request,env);
    if(url.pathname==='/app'||url.pathname==='/team')url.pathname+='.html';
    if(env.ASSETS)return env.ASSETS.fetch(new Request(url,request));
    return new Response('Not found',{status:404});
  }
};`,
);
console.log(
  'Built client and Worker' + (hosting ? ' with Sites metadata.' : ' for local verification.'),
);
