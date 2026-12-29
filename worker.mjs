import app from './dist/server/index.js';
import videos from './dist/server/videos.js';

function byteRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end ? [start, end] : null;
}

async function serveVideo(request, env, ctx, { parts, bytes, size, etag }) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, {status:405, headers:{Allow:'GET, HEAD'}});
  }
  const headers = new Headers({'Content-Type':'video/mp4', 'Accept-Ranges':'bytes',
    'Cache-Control':'public, max-age=86400', ETag:etag});
  if (request.headers.get('If-None-Match') === etag) return new Response(null, {status:304, headers});
  const validator = request.headers.get('If-Range');
  const range = (!validator || validator === etag) && request.headers.get('Range');
  const bounds = range ? byteRange(range, size) : [0, size - 1];
  if (!bounds) {
    headers.set('Content-Range', 'bytes */' + size);
    return new Response(null, {status:416, headers});
  }
  const [start, end] = bounds;
  const length = end - start + 1;
  headers.set('Content-Length', String(length));
  if (range) headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  const init = {headers, status:range ? 206 : 200};
  if (request.method === 'HEAD') return new Response(null, init);

  // Forward whole parts as streams. Buffer at most one part to trim a seek.
  const stream = typeof FixedLengthStream === 'function' ? new FixedLengthStream(length) : new TransformStream();
  async function pump() {
    for (let i = Math.floor(start / bytes); i <= Math.floor(end / bytes); i++) {
      const part = await env.ASSETS.fetch(new Request(new URL(parts[i], request.url)));
      if (!part.ok) throw new Error('Film chunk unavailable');
      const from = Math.max(0, start - i * bytes);
      const to = Math.min(bytes, end + 1 - i * bytes);
      if (from === 0 && to === Math.min(bytes, size - i * bytes)) {
        await part.body.pipeTo(stream.writable, {preventClose:true});
      } else {
        const writer = stream.writable.getWriter();
        try {
          await writer.write(new Uint8Array(await part.arrayBuffer()).subarray(from, to));
        } finally { writer.releaseLock(); }
      }
    }
    await stream.writable.close();
  }
  ctx.waitUntil(pump().catch(() => stream.writable.abort().catch(() => {})));
  return new Response(stream.readable, init);
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (Object.hasOwn(videos, path)) return serveVideo(request, env, ctx, videos[path]);
    return app.fetch(request, env, ctx);
  }
};
