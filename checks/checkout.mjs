// Run with node checks/checkout.mjs. Only the provider boundary is mocked.
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { account } from '../accounts.mjs';
import { api } from '../api.mjs';
import { openDatabase } from '../database.mjs';
import { handleWebhook } from '../webhook.mjs';

const { DB, sqlite } = openDatabase(':memory:');
const origin = 'https://portal.example.invalid';
const setupToken = randomBytes(32).toString('hex');
const password = randomUUID();
const env = {
  DB,
  HAMM_DATA: JSON.parse(readFileSync(new URL('../dist/data/hamm.json', import.meta.url), 'utf8')),
  OPERATOR_EMAIL: 'owner@example.invalid',
  OWNER_SETUP_HASH: createHash('sha256').update(setupToken).digest('hex'),
  OWNER_SETUP_UNTIL: Date.now() + 60_000,
  CHECKOUT_MODE: 'test',
  SHIPPO_API_KEY: ['shippo', 'test', 'fixture'].join('_'),
  STRIPE_SECRET_KEY: ['sk', 'test', 'fixture'].join('_'),
  STRIPE_WEBHOOK_SECRET: 'whsec_' + randomUUID(),
};
const hub = {
  name: 'QA hub',
  street: 'QA-HUB-ONLY 101',
  zip: '59065',
  city: 'Hamm',
  email: 'hub@example.invalid',
  phone: '+12025550123',
};
const sender = {
  ...hub,
  name: 'QA sender',
  street: 'QA-ORIGIN-ONLY 202',
  email: 'sender@example.invalid',
  phone: '+12025550124',
};
const recipient = {
  name: 'QA private recipient',
  street: 'Ostenallee 12a',
  zip: '59063',
  city: 'Hamm',
};

function request(path, headers, body) {
  return new Request(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers },
    body: body && JSON.stringify(body),
  });
}

async function parcel(headers, body, expected = 200) {
  const response = await api(request('/api', headers, body), env);
  const data = await response.json();
  assert.equal(response.status, expected, (body?.action || 'snapshot') + ' ' + (data.error || ''));
  return data;
}

const rate = {
  object_id: 'qa_rate',
  provider: 'QA Carrier',
  servicelevel: { name: 'Express' },
  amount: '7.71',
  currency: 'EUR',
  test: true,
};
const shipments = [];
const sessionKeys = [];
const purchases = [];
const unexpected = [];
let session, label;

async function mockProvider(url, options) {
  const route = (options.method || 'GET') + ' ' + url;
  switch (route) {
    case 'POST https://api.goshippo.com/shipments/':
      shipments.push(JSON.parse(options.body));
      return Response.json({
        rates: [
          rate,
          { ...rate, object_id: 'wrong_mode', test: false },
          { ...rate, object_id: 'wrong_currency', currency: 'USD' },
        ],
      });
    case 'POST https://api.stripe.com/v1/checkout/sessions': {
      const fields = Object.fromEntries(options.body);
      sessionKeys.push(options.headers['Idempotency-Key']);
      session = {
        object: 'checkout.session',
        id: 'cs_test_fixture',
        mode: fields.mode,
        livemode: false,
        client_reference_id: fields.client_reference_id,
        metadata: { order: fields['metadata[order]'], attempt: fields['metadata[attempt]'] },
        amount_total: Number(fields['line_items[0][price_data][unit_amount]']),
        currency: fields['line_items[0][price_data][currency]'],
        url: 'https://checkout.stripe.com/fixture',
        status: 'open',
        payment_status: 'unpaid',
      };
      return Response.json(session);
    }
    case 'GET https://api.stripe.com/v1/checkout/sessions/cs_test_fixture':
      return Response.json(session);
    case 'POST https://api.goshippo.com/transactions/': {
      const purchase = JSON.parse(options.body);
      purchases.push(purchase);
      label = {
        object_id: 'qa_label',
        test: true,
        metadata: purchase.metadata,
        rate: purchase.rate,
        status: 'SUCCESS',
        tracking_status: 'TRANSIT',
        tracking_number: 'QA-TRACK-001',
        label_url: 'https://labels.example.invalid/fixture.pdf',
      };
      return Response.json(label);
    }
    case 'GET https://api.goshippo.com/transactions/qa_label/':
      return Response.json(label);
    default:
      unexpected.push(route);
      throw new Error('Unmocked network request');
  }
}

// Keep the event bytes fixed across retries, even when the provider read changes.
function signedEvent() {
  const body = JSON.stringify({
    object: 'event',
    type: 'checkout.session.completed',
    livemode: false,
    data: { object: session },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET)
    .update(timestamp + '.' + body)
    .digest('hex');
  return async (expected, suffix = '') => {
    const response = await handleWebhook(
      new Request(origin + '/stripe/webhook', {
        method: 'POST',
        headers: { 'Stripe-Signature': 't=' + timestamp + ',v1=' + digest },
        body: body + suffix,
      }),
      env,
    );
    assert.equal(response.status, expected);
    assert.equal(await response.text(), '');
  };
}

const originalFetch = globalThis.fetch;
globalThis.fetch = mockProvider;
try {
  const setup = await account(request('/account', {}, {
    action: 'reset', token: setupToken, password,
  }), env);
  assert.equal(setup.status, 200);
  const login = await account(request('/account', {}, {
    action: 'login', email: env.OPERATOR_EMAIL, password, owner: true,
  }), env);
  assert.equal((await login.json()).user.role, 'owner');
  const owner = { cookie: login.headers.get('set-cookie').split(';')[0] };
  await parcel(owner, { action: 'configure', hub });
  const signup = await account(
    request('/account', {}, {
      action: 'register',
      name: sender.name,
      email: sender.email,
      password: randomUUID(),
    }),
    env,
  );
  assert.equal(signup.status, 200);
  const customer = { cookie: signup.headers.get('set-cookie').split(';')[0] };
  const draft = await parcel(customer, {
    action: 'create',
    kind: 'send',
    mode: 'home',
    slot: 'Any time',
    from: sender,
    to: recipient,
    carrier: 'DPD',
    parcel: { length: 41.5, width: 20, height: 10, weight: 8.5 },
  });
  const { id } = draft.orders[0];
  assert.deepEqual(draft.orders[0].to, { ...recipient, lat: 51.683697, lng: 7.828773 });
  const send = (action, fields, status) => parcel(customer, { action, id, ...fields }, status);
  const current = async () => (await parcel(customer)).orders[0];
  assert.equal(draft.checkoutMode, 'test');
  await parcel(owner, { action: 'liveRates', id }, 404);
  assert.equal(shipments.length, 0);
  const { rates } = await send('liveRates');
  assert.deepEqual(rates.map((item) => item.id), [rate.object_id]);
  assert.deepEqual((await send('liveRates')).rates, rates);
  assert.equal(shipments.length, 1);
  assert.equal(shipments[0].parcels[0].weight, '8.5');
  assert.equal(shipments[0].parcels[0].length, '41.5');
  assert.equal(shipments[0].address_from.street1, sender.street);
  assert.equal(shipments[0].address_to.street1, hub.street);
  assert.equal(shipments[0].address_to.street2, id);
  assert(!JSON.stringify(shipments).includes(recipient.street));

  await send('pay', { rateId: 'wrong_mode' }, 409);
  const payment = await send('pay', { rateId: rate.object_id, amount: 1 });
  assert.equal(payment.url, session.url);
  assert.equal(session.amount_total, 771);
  assert.equal(session.currency, 'eur');
  assert.equal(session.client_reference_id, id);
  assert.deepEqual(await send('pay', { rateId: rate.object_id }), payment);
  assert.equal(sessionKeys.length, 1);
  assert(sessionKeys[0]);
  assert.equal((await send('fulfil')).status, 'unpaid');
  assert.equal(purchases.length, 0);

  session.status = 'complete';
  session.payment_status = 'paid';
  const deliver = signedEvent();
  await deliver(400, ' '); // Identical JSON, different signed bytes.
  session.amount_total = 1;
  await deliver(503);
  assert.equal(purchases.length, 0);
  assert.equal((await current()).checkout, 'pending');

  session.amount_total = 771;
  await deliver(204);
  const paid = await current();
  assert.equal(paid.checkout, 'paid');
  assert.equal(paid.status, 'registered');
  assert.equal(paid.carrier, rate.provider);
  assert.equal(paid.offer.price, 7.71);
  assert.equal(paid.labelUrl, label.label_url);
  assert.equal(paid.tracking, label.tracking_number);
  assert.equal(paid.checkoutToken, undefined);

  await deliver(204);
  assert.equal((await send('fulfil')).labelUrl, paid.labelUrl);
  assert.equal((await send('track')).status, 'TRANSIT');
  assert.equal(purchases.length, 1);
  assert.equal(purchases[0].rate, rate.object_id);
  assert.equal(purchases[0].metadata, session.metadata.attempt);
  assert.equal((await parcel(owner)).orders[0].labelUrl, undefined);
  await parcel(owner, { action: 'track', id }, 404);
  const blocked = await parcel(
    owner,
    { action: 'update', id, revision: paid.revision, status: 'received' },
    409,
  );
  assert.match(blocked.error, /test labels/i);
  assert.deepEqual(await current(), paid);
  assert.deepEqual(unexpected, []);
  console.log('Passed offline checkout, webhook retries, tracking and test-label dispatch protection.');
} finally {
  globalThis.fetch = originalFetch;
  sqlite.close();
}
