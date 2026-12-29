// Local development only. No implicit login or built-in owner password.
import { createServer } from 'node:http';
import { openDatabase } from './database.mjs';
import { createReadStream, mkdirSync, readFileSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { api } from './api.mjs';
import { account } from './accounts.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const root = await realpath(join(directory, 'dist'));
const host = '127.0.0.1:4189';
const origin = 'http://' + host;
const operator = 'operator@localhost.invalid';

mkdirSync(join(directory, '.local'), { recursive: true });
const {DB} = openDatabase(join(directory, '.local', process.env.HAMMONY_QA==='1'?'qa-accounts.sqlite':'parcels.sqlite'));
const env = {
  DB,
  OPERATOR_EMAIL:operator,
  OWNER_SETUP_HASH:process.env.OWNER_SETUP_HASH,
  OWNER_BACKUP_HASH:process.env.OWNER_BACKUP_HASH,
  OWNER_SETUP_UNTIL:process.env.OWNER_SETUP_UNTIL,
  HAMM_DATA:JSON.parse(readFileSync(join(root,'data','hamm.json'),'utf8'))
};

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.geojson': 'application/geo+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.mp4': 'video/mp4', '.ico': 'image/x-icon'
};

async function serveFile(req, res, path) {
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
  const name = path === '/' ? 'index.html' : ['/team','/team/'].includes(path) ? 'team.html' : /^\/app\/?$/.test(path) ? 'app.html' : path.slice(1);
  const mime = types[extname(name)];
  if (!mime || /[\\:\0]/.test(name) || name.split('/').some(part => part.startsWith('.'))) {
    return res.writeHead(404).end();
  }
  const file = await realpath(join(root, name));
  const rel = relative(root, file);
  if (!rel || rel.startsWith('..') || rel.includes(':') || rel.split(sep)[0].toLowerCase() === 'server') {
    return res.writeHead(404).end();
  }
  const info = await stat(file);
  if (!info.isFile()) return res.writeHead(404).end();
  const size = info.size;
  let start = 0, end = size - 1;
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end();
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  res.writeHead(range ? 206 : 200, {
    'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1
  });
  if (req.method === 'HEAD' || !size) return res.end();
  await pipeline(createReadStream(file, { start, end }), res);
}

createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.headers.host !== host || !req.url.startsWith('/') || req.url.startsWith('//')) {
    return res.writeHead(403).end();
  }
  try {
    const url = new URL(origin + req.url);
    const path = decodeURIComponent(url.pathname);
    if (path === '/account' || path === '/api' || path === '/geocode' || path.startsWith('/api/')) {
      if ((req.headers.origin && req.headers.origin !== origin) || req.headers['sec-fetch-site'] === 'cross-site') {
        return res.writeHead(403).end();
      }
      const headers = new Headers(req.headers);
      headers.delete('cf-connecting-ip');
      const request = new Request(url, { method: req.method, headers,
        ...(req.method === 'POST' && { body: req, duplex: 'half' }) });
      const result = await (path === '/account' ? account : api)(request, env);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      res.end(Buffer.from(await result.arrayBuffer()));
    } else {
      await serveFile(req, res, path);
    }
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (error instanceof URIError) return res.writeHead(400).end();
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return res.writeHead(404).end();
    res.writeHead(500).end('Preview unavailable.');
  }
}).listen(4189, '127.0.0.1', () => console.log('HAMMony local preview: ' + origin + '/'));
