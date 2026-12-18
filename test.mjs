import assert from 'node:assert/strict';
import { openDatabase } from './database.mjs';
import { api } from './api.mjs';
import { account } from './accounts.mjs';
import { pickupDay } from './commerce.mjs';
const { DB, sqlite } = openDatabase();
const origin = 'http://127.0.0.1:4189',
  operator = 'operator@localhost.invalid';
const env = { DB, OPERATOR_EMAIL: operator };
let n = 0;
globalThis.fetch = async () => {
  throw Error('Network disabled for integration checks');
};
const clients = {};
function client(id, isOwner = false) {
  let cookie = '';
  const name = 'QA ' + id;
  const email = id + '@example.invalid';
  const password = 'Local-check-' + crypto.randomUUID();
  const send = async (path, body, status = 200, extra = {}) => {
    const headers = {
      origin: origin,
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
      'cf-connecting-ip': '192.0.2.' + (Object.keys(clients).indexOf(id) + 1),
      ...extra,
    };
    if (isOwner || process.argv.includes('--preview')) {
      headers['oai-authenticated-user-id'] = 'local-operator';
      headers['oai-authenticated-user-email'] = operator;
    }
    if (cookie) headers.cookie = cookie;
    const req = new Request(origin + path, {
      headers,
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    });
    const res = await (path === '/api' ? api : account)(req, env);
    if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const json = await res.json();
    n++;
    const expected = Array.isArray(status) ? status : [status];
    assert(
      expected.includes(res.status),
      id +
        ' ' +
        path +
        ' ' +
        (body?.action || 'GET') +
        ' ' +
        (body?.status || '') +
        ': ' +
        res.status +
        ' ' +
        (json.error || '') +
        ' (expected ' +
        status +
        ')',
    );
    return json;
  };
  const auth = (...a) => send('/account', ...a),
    parcel = (...a) => send('/api', ...a);
  return (clients[id] = {
    name,
    email,
    auth,
    parcel,
    register: (token, expected = 200) =>
      auth({ action: 'register', name, email, password, token }, expected),
    login: (token, expected = 200) => auth({ action: 'login', email, password, token }, expected),
    logout: () => auth({ action: 'logout' }),
    order: async (id) => (await parcel()).orders.find((o) => o.id === id),
    invite: (person, role) => auth({ action: 'invite', email: person.email, role }),
    advance: async (id, status, extra = {}, expected = 200) => {
      const { revision } =
        (await clients[id]?.order?.(id)) ||
        (await parcel().then((p) => p.orders.find((o) => o.id === id))) ||
        {};
      return parcel({ action: 'update', id, status, revision, ...extra }, expected);
    },
    action: async (id, action, extra = {}, expected = 200) => {
      const { revision } = (await parcel().then((p) => p.orders.find((o) => o.id === id))) || {};
      return parcel({ action, id, revision, ...extra }, expected);
    },
  });
}
const owner = client('boss', true),
  a = client('sender'),
  b = client('other'),
  r = client('rider'),
  s = client('worker');
if (process.argv.includes('--preview')) for (const c of [a, b, r, s]) await c.logout();
assert.equal((await owner.auth()).user.role, 'owner');
assert.equal((await a.auth()).user, null);
await a.parcel(undefined, 401);
assert.equal((await a.register()).user.role, 'customer');
assert.equal((await a.logout()).user, null);
await a.parcel(undefined, 401);
await a.auth({ action: 'login', email: a.email, password: 'This is an invalid password.' }, [400, 401]);
assert.equal((await a.login()).user.role, 'customer');
assert.equal((await b.register()).user.role, 'customer');
await b.auth({ action: 'invite', role: 'staff', email: s.email }, 403);
for (const person of [s, r]) {
  const role = person === s ? 'staff' : 'courier';
  const invite = await owner.invite(person, role);
  const token = new URL(invite.inviteUrl, origin).hash.split('=')[1];
  assert(token);
  const onboard = await person.register(token);
  assert.equal(onboard.user.role, role);
  await person.logout();
  assert.equal((await person.login()).user.role, role);
  assert.equal((await person.parcel()).role, role);
  await person.auth({ action: 'invite', role: 'staff', email: a.email }, 403);
}
assert((await s.parcel()).couriers.includes(r.email));
const hub = {
  name: 'Local QA hub',
  street: 'Team Test 1',
  zip: '59065',
  city: 'Hamm',
  email: 'qa-hub@example.invalid',
  phone: '+491234567890',
};
const destination = {
  name: 'QA recipient',
  street: 'Team Test 2',
  zip: '59065',
  city: 'Hamm',
  lat: 51.678,
  lng: 7.82,
};
const sender = {
  name: 'QA sender',
  street: 'Team Test 3',
  zip: '59065',
  city: 'Hamm',
  email: a.email,
  phone: '+491234567891',
};
const dates = Array.from({ length: 18 }, (_, i) =>
  new Date(Date.now() + (i + 1) * 86400000).toISOString().slice(0, 10),
).filter(pickupDay);
const pickup = { date: dates[1], window: '09:00–12:00', phone: sender.phone, lat: 51.68, lng: 7.81 };
const input = {
  action: 'create',
  parcel: { length: 30, width: 20, height: 10, weight: 2 },
  carrier: 'DPD',
  kind: 'send',
  mode: 'home',
  slot: 'Any time',
  from: sender,
  to: destination,
  pickup,
};
for (const person of [a, s, r]) await person.parcel({ action: 'configure', hub }, 403);
await a.parcel(input, 403, { origin: 'https://example.invalid', 'sec-fetch-site': 'cross-site' });
const draft = (await a.parcel(input)).orders[0];
const id = draft.id;
assert.equal(draft.status, 'draft');
assert.equal(await owner.order(id), undefined);
for (const c of [b, r, s]) assert.equal(await c.order(id), undefined);
await b.parcel({ action: 'update', id, revision: draft.revision, status: 'cancelled' }, [403, 404]);
await a.advance(id, 'registered', { tracking: 'LOCAL-QA-001' }, 409);
await a.action(id, 'requestPickup');
assert.equal((await s.order(id)).status, 'requested');
assert.equal(await b.order(id), undefined);
await s.action(id, 'approvePickup', {}, 409);
await owner.parcel({ action: 'configure', hub });
assert.equal((await a.parcel()).hub.phone, undefined);
await s.action(id, 'reschedule', { date: dates[2], window: '12:00–15:00' });
await s.action(id, 'approvePickup');
assert.equal((await a.order(id)).pickupApproved, true);
await a.advance(id, 'registered', { tracking: 'LOCAL-QA-001' });
assert.equal((await a.order(id)).status, 'pickup');
await b.parcel({ action: 'assign', id, courier: r.email }, 403);
await s.action(id, 'assign', { courier: r.email });
const task = await r.order(id);
assert.equal(task.from.phone, pickup.phone);
for (const k of ['handoffCode', 'to', 'labelUrl']) assert.equal(task[k], undefined);
await r.advance(id, 'collecting');
await r.advance(id, 'pickupfailed', { reason: 'No answer' });
await a.action(id, 'reschedule', { date: dates[3], window: '15:00–18:00' });
assert.equal(await r.order(id), undefined);
await s.action(id, 'assign', { courier: r.email });
await r.advance(id, 'collecting');
const pin = (await a.order(id)).handoffCode;
assert.match(pin, /^\d{6}$/);
await r.advance(id, 'pickedup', { code: pin === '000000' ? '111111' : '000000' }, [400, 403]);
await r.advance(id, 'pickedup', { code: pin });
assert.equal((await a.order(id)).handoffCode, undefined);
await r.advance(id, 'registered');
assert.equal(await r.order(id), undefined);
await s.advance(id, 'received');
await s.advance(id, 'sorted');
await s.action(id, 'assign', { courier: r.email });
const stop = await r.order(id);
assert.equal(stop.to.name, destination.name);
for (const k of ['from', 'pickup', 'handoffCode']) assert.equal(stop[k], undefined);
await r.advance(id, 'out');
await r.advance(id, 'delivered', { code: (await a.order(id)).handoffCode });
assert.equal(await r.order(id), undefined);
assert.equal((await a.order(id)).status, 'delivered');
assert.equal((await a.order(id)).handoffCode, undefined);
// Deliver another parcel directly to the hub. A courier may also send
// their own parcels, but cannot be assigned to deliver them.
const own = (await r.parcel({ ...input, pickup: null })).orders.find((o) => o.mine);
await r.advance(own.id, 'registered', { tracking: 'LOCAL-QA-002' });
await s.advance(own.id, 'received');
await s.advance(own.id, 'sorted');
await s.action(own.id, 'assign', { courier: r.email }, 409);
const collect = (await a.parcel({ ...input, pickup: null, mode: 'collect' })).orders[0];
await a.advance(collect.id, 'registered', { tracking: 'LOCAL-QA-003' });
await s.advance(collect.id, 'received');
await s.advance(collect.id, 'sorted');
await s.advance(collect.id, 'ready');
await s.advance(collect.id, 'collected', { code: (await a.order(collect.id)).handoffCode });
assert.equal((await a.order(collect.id)).status, 'collected');
const active = (await owner.auth()).team.find((t) => t.email === r.email);
assert(active);
await owner.auth({ action: 'revoke', id: active.id });
const revoked = (await r.auth()).user;
assert(
  !revoked ||
    revoked.role === 'customer' ||
    (process.argv.includes('--preview') && revoked.role === 'owner'),
);
assert.equal((await b.parcel()).orders.length, 0);
console.log(
  n,
  'requests passed. Client mode:',
  process.argv.includes('--preview') ? 'shared local owner header' : 'isolated users',
  'revoked session:',
  revoked?.role || 'signed out',
);
sqlite.close();
