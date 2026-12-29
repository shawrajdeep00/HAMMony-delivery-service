import { quotes } from './dist/rates.js';
import { commerce, commerceMode, newCode, pickupDay } from './commerce.mjs';
import { identity } from './accounts.mjs';
import { locate } from './geocode.mjs';

const hammZip = /^590(?:63|65|67|69|71|73|75|77)$/;
const allowedStates = {
  draft: ['registered', 'pickup', 'cancelled'],
  requested: ['cancelled'],
  pickup: ['collecting'],
  collecting: ['pickedup', 'pickupfailed'],
  pickupfailed: ['collecting'],
  pickedup: ['registered'],
  registered: ['received'],
  received: ['sorted'],
  out: ['delivered', 'failed'],
  failed: ['out'],
  ready: ['collected']
};
const conflict = 'This record has changed. Refresh and try again.';
const response = (data, status = 200) =>
  Response.json(data, { status, headers: { 'cache-control': 'private, no-store' } });

class Invalid extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function field(value, label, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      /[\u0000-\u001f\u007f<>]/.test(value)) {
    throw new Invalid('Enter a valid ' + label + '.');
  }
  return value.trim();
}

function address(input, local, contacts = false) {
  const name = field(input?.name, 'name');
  const street = field(input?.street, 'street and house number', 150);
  const zip = field(input?.zip, 'postcode', 5);
  const city = field(input?.city, 'city', 80);
  if (!/\p{L}/u.test(name) || !/\p{L}/u.test(city)) throw new Invalid('Check the name and city.');
  if (!/\p{L}/u.test(street) || !/\d/.test(street)) throw new Invalid('Include the street and house number.');
  if (!/^\d{5}$/.test(zip) || Number(zip) < 1000) throw new Invalid('Enter a five-digit German postcode.');
  if (local && (!hammZip.test(zip) || city.toLowerCase() !== 'hamm')) {
    throw new Invalid('Choose a street address in Hamm with a valid Hamm postcode.');
  }
  const result = { name, street, zip, city: local ? 'Hamm' : city };
  if (contacts && input.phone) {
    result.phone = field(input.phone, 'phone number', 40).replace(/[\s()-]/g, '');
    if (!/^\+[1-9]\d{6,14}$/.test(result.phone)) throw new Invalid('Use an international phone number starting with +.');
  }
  if (contacts && input.email) {
    result.email = field(input.email, 'email address', 254);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw new Invalid('Enter a valid email address.');
  }
  return result;
}

function number(value) {
  if ((typeof value !== 'number' && typeof value !== 'string') ||
      !Number.isFinite(Number(value)) || Number(value) <= 0) throw new Invalid('Check the parcel measurements and address.');
  return Number(value);
}

const pickupStages = ['pickup','collecting','pickupfailed','pickedup'];
function pickupRequest(value) {
  if (!value || typeof value !== 'object') throw new Invalid('Choose a pickup date and time.');
  const { date, window } = value;
  if (!pickupDay(date)) throw new Invalid('Choose a Monday to Saturday in the next 21 days, starting tomorrow.');
  if (!['09:00–12:00','12:00–15:00','15:00–18:00'].includes(window)) {
    throw new Invalid('Choose a pickup window.');
  }
  const phone = field(value.phone, 'pickup phone', 40).replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) throw new Invalid('Provide a pickup phone number with country code.');
  const lat = number(value.lat), lng = number(value.lng);
  if (lat < 51.55 || lat > 51.77 || lng < 7.65 || lng > 8.04) throw new Invalid('Check the pickup address in Hamm.');
  return { date, window, phone, lat, lng };
}

async function draft(body, hub, created, env, origin) {
  const from = address(body.from, body.pickup != null, true);
  const to = address(body.to, true);
  // Resolve again on the server. Never dispatch to client-supplied coordinates.
  const destination = await locate(to,env,origin);
  if (destination.error) throw new Invalid('Recipient address: ' + destination.error,422);
  Object.assign(to,destination);
  let pickup = null;
  if (body.pickup != null) {
    const source = await locate(from,env,origin);
    if (source.error) throw new Invalid('Pickup address: ' + source.error,422);
    from.street = source.street;
    pickup = pickupRequest({...body.pickup,lat:source.lat,lng:source.lng});
  }
  const { mode, kind } = body;
  if (!['home', 'collect'].includes(mode) || !['send', 'return'].includes(kind)) {
    throw new Invalid('Choose the parcel and delivery type.');
  }
  const slot = field(body.slot, 'delivery window', 64);
  const parcel = {};
  for (const key of ['weight', 'length', 'width', 'height']) parcel[key] = number(body.parcel?.[key]);
  // Never accept a client-calculated tariff, destination URL or status.
  const offer = quotes(parcel).find(item => item.carrier === body.carrier);
  if (!offer) throw new Invalid('Choose an eligible carrier for this parcel.');
  if (body.price != null && body.price !== offer.price) throw new Invalid('The carrier price changed. Compare rates again.', 409);
  return { from, to, parcel, mode, kind, slot, carrier: offer.carrier, offer, hub, pickup,
    status: 'draft', tracking: '', history: [{ status: 'draft', at: created }] };
}

async function getHub(db) {
  const row = await db.prepare('SELECT address FROM sorting_hub WHERE id = 1').first();
  return row ? JSON.parse(row.address) : null;
}

// Test deliveries share the same state machine, but can never be assigned to
// a real email, occupy a real tracking number or appear in operations.
function driverKey(identity) {
  return identity.practice ? 'practice:' + identity.practiceDriver : identity.email;
}
function sameWorkspace(auth, row) {
  if (!row) return false;
  const practice = JSON.parse(row.payload).practice === true;
  return practice === !!auth.practice && (!practice || row.owner === auth.practiceSender);
}
async function snapshot(env, identity) {
  const {user, operator, email, courier, couriers, name, role} = identity;
  const db = env.DB;
  const columns = 'SELECT id, owner, created, revision, payload, assigned_to, handoff_code FROM orders';
  const sort = ' ORDER BY created DESC, rowid DESC';
  const practice = !!identity.practice;
  const live = columns + " WHERE json_extract(payload,'$.practice') IS NOT 1 AND ";
  const test = columns + " WHERE json_extract(payload,'$.practice') = 1 AND owner = ?";
  const query = practice
    ? courier
      ? db.prepare(test + ' AND assigned_to = ?' + sort).bind(identity.practiceSender || null,driverKey(identity))
      : db.prepare(test + sort).bind(user)
    : operator ? db.prepare(live + "(owner = ? OR json_extract(payload,'$.status') NOT IN ('draft','cancelled'))" + sort).bind(user)
    : courier ? db.prepare(live + '(owner = ? OR assigned_to = ?)' + sort).bind(user, email)
    : db.prepare(live + 'owner = ?' + sort).bind(user);
  const [{ results }, hub] = await Promise.all([query.all(), practice ? null : getHub(db)]);
  const visibleHub = value => {
    if (!value || role === 'owner') return value;
    const { name, street, zip, city } = value;
    return { name, street, zip, city };
  };
  const orders = results.map(({ id, owner, created, revision, payload, assigned_to, handoff_code }) => {
    const data = JSON.parse(payload);
    delete data.checkoutToken;
    if (data.status === 'draft' && !data.hub) data.hub = hub;
    const mine = owner === user;
    const assigned = operator ? Boolean(assigned_to) : courier && !mine && assigned_to === driverKey(identity);
    const base = { id, created, revision, mine, assigned, requiresCode: Boolean(handoff_code) };
    data.hub = visibleHub(data.hub);
    if (!operator) {
      delete data.dispatchLog;
      data.history = data.history.map(({actor, ...step}) => step);
    }
    if (!mine && !operator) {
      // Drivers only need the stops they are actively responsible for.
      const { to, carrier, tracking, mode, slot, kind, history, status } = data;
      const step = { ...base, carrier, tracking, kind, status, offer: { service: data.offer.service } };
      if (pickupStages.includes(status)) {
        const { pickup, from: { name, street, city, zip } } = data;
        const { phone, lat, lng } = pickup;
        return { ...step, pickup, from: { name, street, city, zip, phone, lat, lng },
          history: history.filter(event => pickupStages.includes(event.status)) };
      }
      return { ...step, to, mode, slot, history:history.filter(event=>!pickupStages.includes(event.status)) };
    }
    if (!mine) {
      delete data.labelUrl;
      if (data.status === 'requested' || pickupStages.includes(data.status)) {
        delete data.from.email;
        data.from.phone = data.pickup.phone;
      } else {
        delete data.from;
        delete data.pickup;
      }
    }
    if (mine && handoff_code) base.handoffCode = handoff_code;
    if (operator) base.assignedTo = assigned_to || '';
    return { ...data, ...base };
  });
  return response({ orders, operator, courier, name, role, email, practice, couriers: operator ? couriers : [], hub: visibleHub(hub), checkoutMode: practice ? null : commerceMode(env) });
}

async function verifyHandoff(db, row, id, code, operator) {
  if (!row.handoff_code) {
    if (!operator) throw new Invalid('Ask the hub operator to confirm this legacy handoff.', 403);
    return;
  }
  const now = Date.now();
  const locked = 'Too many incorrect codes. Try again in 15 minutes.';
  if (row.code_locked_until > now) throw new Invalid(locked, 429);
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) throw new Invalid('Enter the six-digit handoff code.');
  if (code.trim() === row.handoff_code) return;
  // Count failed attempts in SQL; concurrent submissions cannot bypass the lockout.
  const result = await db.prepare(`UPDATE orders SET
    code_attempts = CASE WHEN code_attempts >= 4 THEN 0 ELSE code_attempts + 1 END,
    code_locked_until = CASE WHEN code_attempts >= 4 THEN ? ELSE 0 END
    WHERE id = ? AND revision = ? AND code_locked_until <= ? RETURNING code_locked_until`)
    .bind(now + 900000, id, row.revision, now).first();
  if (!result || result.code_locked_until > now) throw new Invalid(locked, 429);
  throw new Invalid('Incorrect code. Check it with the person handing over or receiving the parcel.');
}

async function assign(db, identity, body) {
  if (!identity.operator) throw new Invalid('Only the sorting team can assign a courier.', 403);
  const id = field(body.id, 'parcel reference', 64);
  const courier = body.courier === '' ? null : field(body.courier, 'courier', 254).toLowerCase();
  if (courier && !identity.couriers.includes(courier)) throw new Invalid('Choose an approved courier.');
  const row = await db.prepare('SELECT owner, payload, revision FROM orders WHERE id = ?').bind(id).first();
  if (!sameWorkspace(identity,row)) throw new Invalid('Parcel not found.',404);
  if (row && courier) {
    const member = await db.prepare("SELECT accepted_by FROM app_team WHERE role='courier' AND email=?").bind(courier).first();
    if (!member?.accepted_by || member.accepted_by === row.owner) throw new Invalid('Choose another courier for this parcel.',409);
  }
  if (row.revision !== body.revision) throw new Invalid(conflict, 409);
  const data = JSON.parse(row.payload);
  if (data.checkoutMode === 'test') throw new Invalid('Test labels cannot be dispatched.', 409);
  if (!['pickup', 'pickupfailed'].includes(data.status) &&
      (data.mode !== 'home' || !['sorted', 'failed'].includes(data.status))) {
    throw new Invalid('Assign a courier for a pickup, sorted parcel or retry.', 409);
  }
  data.dispatchLog ??= [];
  data.dispatchLog.push({ actor: identity.user, at: Date.now(), courier });
  const updated = await db.prepare('UPDATE orders SET payload = ?, assigned_to = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
    .bind(JSON.stringify(data), courier, id, row.revision).run();
  if (!updated.meta.changes) throw new Invalid(conflict, 409);
}

async function schedulePickup(db, auth, body) {
  const id = field(body.id, 'parcel reference', 64);
  const row = await db.prepare('SELECT owner, revision, payload FROM orders WHERE id = ?').bind(id).first();
  if (!sameWorkspace(auth,row) || (row.owner !== auth.user && !auth.operator)) throw new Invalid('Parcel not found.', 404);
  if (row.revision !== body.revision) throw new Invalid(conflict, 409);
  const data = JSON.parse(row.payload);
  if (!data.pickup || data.checkout === 'pending' || data.checkoutMode === 'test') {
    throw new Invalid('This parcel is not available for pickup scheduling.', 409);
  }
  const event = { at: Date.now(), actor: auth.user };
  if (body.action === 'requestPickup') {
    if (row.owner !== auth.user) throw new Invalid('Only the sender can request pickup.', 403);
    if (data.status !== 'draft' || data.checkout || data.pickupApproved) {
      throw new Invalid('Pickup is already requested or confirmed.', 409);
    }
    pickupRequest(data.pickup);
    data.status = 'requested';
  } else if (body.action === 'approvePickup') {
    if (!auth.operator) throw new Invalid('Only the hub team can approve pickup.', 403);
    if (data.status !== 'requested' || data.checkout) throw new Invalid('No pending pickup request.', 409);
    pickupRequest(data.pickup);
    data.hub = await getHub(db);
    if (!data.hub) throw new Invalid('Set up the hub address before approving pickup.', 409);
    data.status = 'draft';
    data.pickupApproved = true;
    event.reason = 'Pickup approved. Register your shipping label to arrange collection.';
  } else {
    if (!['draft', 'requested', 'pickup', 'pickupfailed'].includes(data.status)) {
      throw new Invalid('Contact the hub to change a pickup already in progress.', 409);
    }
    data.pickup = pickupRequest({ ...data.pickup, date: body.date, window: body.window });
    if (data.status === 'pickupfailed') data.status = 'pickup';
    if (data.status === 'draft' && data.pickupApproved) {
      data.status = 'requested';
      data.pickupApproved = false;
    }
    event.reason = 'Pickup rescheduled: ' + data.pickup.date + ', ' + data.pickup.window;
  }
  data.history.push({ ...event, status: data.status });
  const result = await db.prepare('UPDATE orders SET payload = ?, assigned_to = CASE WHEN ? THEN assigned_to ELSE NULL END, revision = revision + 1 WHERE id = ? AND revision = ?')
    .bind(JSON.stringify(data), auth.practice ? 1 : 0, id, row.revision).run();
  if (!result.meta.changes) throw new Invalid(conflict, 409);
}

async function transition(db, identity, body) {
  const {user, operator, courier, practice} = identity;
  const id = field(body.id, 'parcel reference', 64);
  const row = await db.prepare('SELECT owner, revision, payload, assigned_to, handoff_code, code_locked_until FROM orders WHERE id = ?').bind(id).first();
  const driver = courier && row?.owner !== user && row?.assigned_to === driverKey(identity);
  if (!sameWorkspace(identity,row) || (row.owner !== user && !operator && !driver)) throw new Invalid('Parcel not found.', 404);
  if (body.revision != null && body.revision !== row.revision) throw new Invalid(conflict, 409);
  const data = JSON.parse(row.payload);
  const firstLabel = data.status === 'draft' && ['registered','pickup'].includes(body.status);
  if (firstLabel && practice) throw new Invalid('Use the simulated dispatch option for test parcels.',403);
  const status = firstLabel && data.pickup ? 'pickup' : body.status;
  if (status === 'pickup' && !data.pickup) throw new Invalid('Pickup requires a sender address and schedule.', 409);
  if (data.checkoutMode === 'test' && data.status !== 'draft') {
    throw new Invalid('Test labels cannot enter the physical delivery queue.', 409);
  }
  if (data.status === 'draft' && data.checkout) throw new Invalid('Resolve the pending checkout first.', 409);
  const canDrive = driver && (
    (pickupStages.includes(data.status) && ['collecting','pickedup','pickupfailed','registered'].includes(status)) ||
    (data.mode === 'home' && ['out','delivered','failed'].includes(status)));
  const senderAction = row.owner === user && (data.status === 'draft' || (data.status === 'requested' && status === 'cancelled') ||
    (practice && data.status === 'ready' && status === 'collected'));
  if (!operator && !canDrive && !senderAction) {
    throw new Invalid('Only the sorting team or assigned courier can update this parcel.', 403);
  }
  const next = data.status === 'sorted' ? [data.mode === 'collect' ? 'ready' : 'out'] : allowedStates[data.status];
  if (!next?.includes(status)) throw new Invalid('This change is not available at the current stage.', 409);
  if (firstLabel) {
    if (data.pickup && !data.pickupApproved) throw new Invalid('Request pickup and wait for confirmation before registering a label.',409);
    if (data.pickup) pickupRequest(data.pickup);
    data.hub ??= await getHub(db);
    if (!data.hub) throw new Invalid('The sorting hub address must be confirmed before registration.', 409);
    const tracking = field(body.tracking, 'carrier tracking number', 50).toUpperCase();
    if (!/^[A-Z0-9 -]+$/.test(tracking) || tracking.replace(/[ -]/g, '').length < 5) {
      throw new Invalid('Enter the tracking number printed on the carrier label.');
    }
    data.tracking = tracking;
  }
  const handoff = ['delivered','collected','pickedup'].includes(status);
  if (handoff) await verifyHandoff(db, row, id, body.code, operator);
  const event = { status, at: Date.now(), actor: user };
  if (['failed','pickupfailed'].includes(status)) event.reason = field(body.reason, 'handoff issue', 160);
  if (handoff) event.proof = row.handoff_code ? 'code' : 'operator';
  data.history.push(event);
  data.status = status;
  const active = !['collected', 'delivered', 'cancelled'].includes(status);
  const key = active && !practice ? data.carrier + ':' + data.tracking.replace(/[ -]/g, '') : null;
  if (practice && status === 'registered') return simulateSorting(db,identity,id,row.revision,data);
  // Compare-and-swap prevents two simultaneous scans from overwriting one another.
  try {
    const code = ['received','pickup'].includes(status) ? newCode() : handoff ? null : row.handoff_code;
    const assignedTo = active && status !== 'registered' ? row.assigned_to : null;
    const write = await db.prepare(`UPDATE orders SET payload = ?, active_tracking = ?, assigned_to = ?, handoff_code = ?,
      code_attempts = CASE WHEN ? THEN 0 ELSE code_attempts END,
      code_locked_until = CASE WHEN ? THEN 0 ELSE code_locked_until END,
      revision = revision + 1 WHERE id = ? AND revision = ? AND (? = 0 OR code_locked_until <= ?)`)
      .bind(JSON.stringify(data), key, assignedTo, code, handoff ? 1 : 0, handoff ? 1 : 0, id, row.revision, handoff ? 1 : 0, Date.now()).run();
    if (!write.meta.changes) throw new Invalid(conflict, 409);
  } catch (error) {
    if (/UNIQUE constraint failed: orders\.active_tracking/i.test(error.message)) {
      throw new Invalid('This carrier reference is already registered.', 409);
    }
    throw error;
  }
}

// Simulate the hub handoff for the paired test accounts without creating
// postage, involving live dispatch, or exposing the code to the driver.
async function simulateSorting(db,auth,id,revision,data) {
  const steps = data.mode === 'home' ? ['received','sorted'] : ['received','sorted','ready'];
  for (const status of steps) data.history.push({status,at:Date.now(),reason:'Simulated at the test hub.'});
  data.status = steps.at(-1);
  await saveSimulation(db,auth,id,revision,data);
}

async function saveSimulation(db,auth,id,revision,data) {
  if (!auth.practice || !auth.practiceDriver || !data.practice) throw new Invalid('Test dispatch unavailable.',409);
  const assigned = data.status === 'ready' ? null : driverKey(auth);
  const write = await db.prepare(`UPDATE orders SET payload=?, assigned_to=?, handoff_code=?, code_attempts=0,
    code_locked_until=0, revision=revision+1 WHERE id=? AND revision=? AND owner=?`)
    .bind(JSON.stringify(data),assigned,newCode(),id,revision,auth.practiceSender).run();
  if (!write.meta.changes) throw new Invalid(conflict,409);
}

async function simulateDispatch(db,auth,body) {
  if (!auth.practice || auth.courier) throw new Invalid('Only the test sender can simulate dispatch.',403);
  const id = field(body.id,'parcel reference',64);
  const row = await db.prepare('SELECT owner, revision, payload FROM orders WHERE id=?').bind(id).first();
  if (!sameWorkspace(auth,row)) throw new Invalid('Parcel not found.',404);
  const data = JSON.parse(row.payload);
  if (row.revision !== body.revision || data.status !== 'draft') throw new Invalid(conflict,409);
  if (Boolean(data.pickup) !== (body.action === 'requestPickup')) throw new Invalid('Choose the matching handoff method.');
  if (data.pickup) pickupRequest(data.pickup);
  data.tracking = 'TEST-' + id.slice(3);
  data.status = data.pickup ? 'pickup' : 'registered';
  data.history.push({status:data.status,at:Date.now(),reason:'Simulated dispatch. No postage purchased.'});
  if (data.pickup) return saveSimulation(db,auth,id,row.revision,data);
  return simulateSorting(db,auth,id,row.revision,data);
}

async function readBody(request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new Invalid('Use JSON to submit this request.', 415);
  }
  const max = 16384;
  if (Number(request.headers.get('content-length')) > max) throw new Invalid('Request too large.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new Invalid('Missing request.');
  let total = 0, text = '';
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new Invalid('Request too large.', 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw new Invalid('Invalid JSON.');
  }
}

export async function api(request, env) {
  const db = env.DB;
  try {
    const auth = await identity(request, env);
    if (!auth) return response({ error: 'Sign in to manage parcels.' }, 401);
    const { user } = auth;
    const url = new URL(request.url);
    if (url.pathname === '/geocode') {
      if (request.method !== 'POST') throw new Invalid('Use POST for address lookup.',405);
      if (request.headers.get('origin') !== url.origin || request.headers.get('sec-fetch-site') === 'cross-site')
        throw new Invalid('Submit from HAMMony.',403);
      const {street,zip,city} = await readBody(request) || {};
      const result = await locate({street,zip,city},env,url.origin);
      return response(result,result.error ? 404 : 200);
    }
    if (request.method === 'GET') return await snapshot(env, auth);
    if (request.method !== 'POST') throw new Invalid('Method not allowed.', 405);
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new Invalid('Submit from HAMMony.', 403);
    }
    const body = await readBody(request);
    if (['liveRates','pay','fulfil','track','abandon'].includes(body?.action)) {
      if (auth.practice) throw new Invalid('Test accounts cannot use carrier or payment services.',403);
      return await commerce(request, env, user, body);
    }
    switch (body?.action) {
      case 'create': {
        const created = Date.now();
        if (auth.practice && auth.courier) throw new Invalid('Use the test customer account to send parcels.',403);
        const data = await draft(body, auth.practice ? null : await getHub(db), created,env,url.origin);
        if (auth.practice) data.practice = true;
        const id = 'HM-' + crypto.randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase();
        await db.prepare('INSERT INTO orders (id, owner, created, payload) VALUES (?, ?, ?, ?)')
          .bind(id, user, created, JSON.stringify(data)).run();
        break;
      }
      case 'configure': {
        if (auth.role !== 'owner') throw new Invalid('Only the account owner can configure the hub.', 403);
        const hub = address(body.hub, true, true);
        await db.prepare('INSERT INTO sorting_hub (id, address) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET address = excluded.address, revision = sorting_hub.revision + 1')
          .bind(JSON.stringify(hub)).run();
        break;
      }
      case 'simulateDropoff':
        await simulateDispatch(db, auth, body);
        break;
      case 'requestPickup':
        if (auth.practice) await simulateDispatch(db, auth, body);
        else await schedulePickup(db, auth, body);
        break;
      case 'approvePickup':
      case 'reschedule':
        await schedulePickup(db, auth, body);
        break;
      case 'assign':
        await assign(db, auth, body);
        break;
      case 'update':
        await transition(db, auth, body);
        break;
      default:
        throw new Invalid('Unknown parcel action.');
    }
    return await snapshot(env, auth);
  } catch (error) {
    if (error instanceof Invalid) return response({ error: error.message }, error.status);
    return response({ error: 'Parcel records are unavailable. Refresh before retrying.' }, 503);
  }
}
