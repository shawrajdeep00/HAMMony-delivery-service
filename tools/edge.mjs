import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const target = '.local/cloud-assets';
rmSync(target, {recursive:true, force:true});
mkdirSync(target, {recursive:true});
cpSync('dist/client', target, {recursive:true, filter: path => !path.endsWith('.mp4')});

// Keep each asset below 5 MiB. No transcoding or modification to either film.
const bytes = 4 * 1024 * 1024;
const videos = {};
for (const name of ['product', 'film']) {
  const path = '/media/' + name + '.mp4';
  const source = readFileSync('dist/client' + path);
  const hash = createHash('sha256').update(source).digest('hex');
  const parts = [];
  for (let start = 0; start < source.length; start += bytes) {
    const file = '/media/' + name + '-' + hash.slice(0,12) + '-' + parts.length + '.bin';
    writeFileSync(target + file, source.subarray(start, start + bytes));
    parts.push(file);
  }
  videos[path] = {parts, bytes, size:source.length, etag:'"' + hash + '"'};
}
writeFileSync('dist/server/videos.js', 'export default ' + JSON.stringify(videos) + ';\n');
