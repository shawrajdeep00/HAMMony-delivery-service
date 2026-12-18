import { commerce } from './commerce.mjs';

// Stripe signs the *original bytes*, including all whitespace, not parsed JSON.
// https://docs.stripe.com/webhooks#verify-manually
async function signedStripeEvent(request, secret) {
  const limit = 512 * 1024;
  const header = request.headers.get('Stripe-Signature');
  if (
    !header ||
    header.length > 4096 ||
    !request.body ||
    Number(request.headers.get('content-length')) > limit
  )
    return null;
  const parts = header.split(',').map((p) => p.trim());
  const times = parts.filter((p) => /^t=\d{1,12}$/.test(p));
  const signatures = parts.filter((p) => /^v1=[a-f0-9]{64}$/i.test(p));
  if (times.length !== 1 || !signatures.length) return null;
  const timestamp = times[0].slice(2);
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return null;

  const encoder = new TextEncoder();
  const prefix = encoder.encode(timestamp + '.');
  const bytes = new Uint8Array(limit + prefix.length);
  bytes.set(prefix);
  const reader = request.body.getReader();
  let end = prefix.length;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (end + value.length > bytes.length) {
      await reader.cancel();
      return null;
    }
    bytes.set(value, end);
    end += value.length;
  }
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  let valid = false;
  for (const signature of signatures) {
    const mac = Uint8Array.from(signature.slice(3).match(/../g), (hex) => parseInt(hex, 16));
    if (await crypto.subtle.verify('HMAC', key, mac, bytes.subarray(0, end))) valid = true;
  }
  if (!valid) return null;
  return JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(prefix.length, end)),
  );
}

export async function handleWebhook(request, env) {
  const respond = (status) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (request.method !== 'POST') return respond(405);
  const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret?.startsWith('whsec_') || !['live', 'test'].includes(env.CHECKOUT_MODE))
    return respond(503);
  let event;
  try {
    event = await signedStripeEvent(request, secret);
  } catch {
    return respond(400);
  }
  if (!event || event.object !== 'event') return respond(400);
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type))
    return respond(204);
  if (event.livemode !== (env.CHECKOUT_MODE === 'live')) return respond(204);
  const session = event.data?.object;
  if (
    session?.object !== 'checkout.session' ||
    typeof session.id !== 'string' ||
    !session.id.startsWith('cs_')
  )
    return respond(400);
  if (session.payment_status !== 'paid' || session.mode !== 'payment') return respond(204);
  try {
    // Never take an account ID or order ID from event metadata. Old sessions from
    // the same order cannot finalise a later checkout. Closing the draft is the
    // deduplication boundary; commerce also guards concurrent label purchases.
    const row = await env.DB.prepare(
      `SELECT o.id, o.owner, json_extract(o.payload,'$.status') AS status, c.refund_id
      FROM checkout c JOIN orders o ON o.id = c.order_id AND json_extract(o.payload,'$.checkoutToken') = c.token
      WHERE c.stripe_id = ? AND c.mode = ?`,
    )
      .bind(session.id, env.CHECKOUT_MODE)
      .first();
    if (!row || row.status !== 'draft') return respond(204);
    const result = await commerce(request, env, row.owner, { action: 'fulfil', id: row.id });
    // Do not leak the label, receipt or customer details. Retry if fulfilment is
    // incomplete; the signed event alone is never sufficient proof of payment.
    return respond(result.ok && result.status !== 202 ? 204 : 503);
  } catch {
    return respond(503);
  }
}
