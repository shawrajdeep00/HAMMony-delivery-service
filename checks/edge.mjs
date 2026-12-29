import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import worker from '../worker.mjs';

const root = '.local/cloud-assets/';
for (const path of readdirSync(root,{recursive:true})) {
  assert.ok(statSync(root + path).size <= 5 * 1024 * 1024, 'Oversized asset ' + path);
}
const env = {ASSETS:{fetch: req => new Response(readFileSync(root + new URL(req.url).pathname))}};
const ctx = {waitUntil(promise) {promise.catch(error => assert.fail(error.message));}};
for (const name of ['product','film']) {
  const path = '/media/' + name + '.mp4';
  const master = readFileSync('dist' + path);
  const fetchVideo = (headers={},method='GET') =>
    worker.fetch(new Request('https://localhost' + path,{headers,method}),env,ctx);
  const head = await fetchVideo({}, 'HEAD');
  assert.equal(head.status,200);
  assert.equal(head.body,null);
  assert.equal(Number(head.headers.get('content-length')),master.length);
  assert.equal(head.headers.get('content-type'),'video/mp4');
  const etag = head.headers.get('etag');
  assert.equal((await fetchVideo({'If-None-Match':etag})).status,304);
  assert.equal((await fetchVideo({Range:'bytes=' + master.length + '-'})).status,416);
  assert.equal((await fetchVideo({Range:'bytes=-0'})).status,416);
  assert.equal((await fetchVideo({},'POST')).status,405);
  for (const [range, start, end] of [
    [null, 0, master.length], ['0-1',0,2], ['4194298-4194321',4194298,4194322],
    ['-32',master.length-32,master.length], ['5242880-',5242880,master.length],
  ]) {
    const res = await fetchVideo(range ? {Range:'bytes=' + range} : {});
    assert.equal(res.status,range ? 206 : 200);
    if (range) assert.equal(res.headers.get('content-range'),'bytes '+start+'-'+(end-1)+'/'+master.length);
    assert.equal(Number(res.headers.get('content-length')),end-start);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),master.subarray(start,end));
  }
}
console.log('Verified both films byte for byte, including seeking across chunks and conditional requests.');
