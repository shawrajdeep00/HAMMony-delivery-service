// Paid postage to the receiving hub. No customer-supplied prices or redirect URLs.
// The D1 order revision guards both manual registration and online checkout.
export function newCode() {
  // Reject the uneven tail instead of favouring some six-digit combinations.
  const word = new Uint32Array(1);
  do {
    crypto.getRandomValues(word);
  } while (word[0] >= 4294000000);
  return String(word[0] % 1000000).padStart(6, '0');
}

export function pickupDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const requested = new Date(day + 'T00:00:00Z');
  if (
    !Number.isFinite(requested.getTime()) ||
    requested.toISOString().slice(0, 10) !== day ||
    requested.getUTCDay() === 0
  )
    return false;
  // Compare calendar dates, avoiding DST shifts in local midnights.
  const calendar = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const days = (requested.getTime() - Date.parse(calendar.format(new Date()) + 'T00:00:00Z')) / 86400000;
  return days >= 1 && days <= 21;
}

export function commerceMode(env) {
  const mode = env.CHECKOUT_MODE;
  return ((mode === 'live' && env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')) || mode === 'test') &&
    env.STRIPE_SECRET_KEY?.startsWith('sk_' + mode + '_') &&
    env.SHIPPO_API_KEY?.startsWith('shippo_' + mode + '_')
    ? mode
    : null;
}

export async function commerce(request, env, user, body) {
  const db = env.DB,
    mode = commerceMode(env),
    test = mode === 'test';
  const json = (data, status = 200) =>
    Response.json(data, { status, headers: { 'cache-control': 'private, no-store' } });
  class Problem extends Error {
    constructor(message, status = 409) {
      super(message);
      this.status = status;
    }
  }
  const check = (condition, message, status) => {
    if (!condition) throw new Problem(message, status);
  };
  const id = body.id,
    action = body.action;
  const read = (sql, ...args) =>
    db
      .prepare(sql)
      .bind(...args)
      .first();
  const write = async (sql, ...args) =>
    (
      await db
        .prepare(sql)
        .bind(...args)
        .run()
    ).meta.changes;
  const validId = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
  function safeLink(uri, payment = false) {
    try {
      const url = new URL(uri);
      return url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        (!payment || url.hostname === 'checkout.stripe.com')
        ? url.href
        : null;
    } catch {
      return null;
    }
  }

  async function provider(name, path, payload, key) {
    const stripe = name === 'Stripe';
    const headers = stripe
      ? { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY }
      : { Authorization: 'ShippoToken ' + env.SHIPPO_API_KEY };
    const options = { headers, redirect: 'error', signal: AbortSignal.timeout(24000) };
    if (payload) {
      options.method = 'POST';
      headers['Content-Type'] = stripe ? 'application/x-www-form-urlencoded' : 'application/json';
      if (key && stripe) headers['Idempotency-Key'] = key;
      options.body = stripe ? new URLSearchParams(payload) : JSON.stringify(payload);
    }
    const host = stripe ? 'https://api.stripe.com/v1/' : 'https://api.goshippo.com/';
    let response, result;
    try {
      response = await fetch(host + path, options);
      result = await response.json();
    } catch {
      throw new Problem(name + ' did not respond. Reopen this parcel to check its status.', 502);
    }
    // Never echo provider payloads (they can contain address details or credential fragments).
    check(
      response.ok && result && !result.error,
      name + ' could not process this request. Check the parcel or contact the hub with its reference.',
      502,
    );
    return result;
  }
  function addressForShipping(a, recipient) {
    check(a && a.street && a.zip && a.city && a.name, 'The receiving hub must be configured first.');
    check(
      /^\+[1-9]\d{6,14}$/.test(a.phone || '') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email || ''),
      recipient
        ? 'The hub needs a business phone number and email to accept label purchases.'
        : 'Create a parcel with your international phone number and email to buy a label online.',
    );
    return {
      name: a.name,
      street1: a.street,
      city: a.city,
      zip: a.zip,
      country: 'DE',
      phone: a.phone,
      email: a.email,
      ...(recipient ? { street2: id, is_residential: false } : {}),
    };
  }
  function rateInfo(item) {
    const id = item.object_id,
      price = Number(item.amount);
    const service = item.servicelevel?.name,
      carrier = item.provider;
    if (
      item.currency !== 'EUR' ||
      item.test !== test ||
      !validId(id) ||
      !/^\d+(\.\d{1,2})?$/.test(item.amount) ||
      price < 0.5 ||
      price > 9999 ||
      typeof carrier !== 'string' ||
      typeof service !== 'string' ||
      !service ||
      !carrier ||
      /[<>]|untracked|non.?tracked|letter mail|briefpost/i.test(carrier + ' ' + service)
    )
      return null;
    return {
      id,
      price,
      carrier,
      service,
      days: Number.isInteger(item.estimated_days) ? item.estimated_days : null,
    };
  }
  try {
    check(
      mode,
      'Online postage requires matching Stripe and Shippo credentials and a checkout mode.',
      503,
    );
    check(user && validId(id), 'Parcel not found.', 404);
    const row = await read('SELECT revision, payload FROM orders WHERE id = ? AND owner = ?', id, user);
    check(row, 'Parcel not found.', 404);
    const order = JSON.parse(row.payload);
    check(!order.practice, 'Test parcels are excluded from postage and payment.', 403);
    const pending = order.checkout === 'pending';
    const changed = 'This parcel changed. Refresh your parcels before continuing.';
    const currentRevision = row.revision;
    async function persist(activeTracking = null, code = null) {
      const ok = await write(
        'UPDATE orders SET payload = ?, revision = revision + 1, active_tracking = ?, handoff_code = ? WHERE id = ? AND owner = ? AND revision = ?',
        JSON.stringify(order),
        activeTracking,
        code,
        id,
        user,
        currentRevision,
      );
      check(ok, changed);
    }
    if (order.pickup && !pending && ['liveRates', 'pay'].includes(action)) {
      check(order.pickupApproved, 'Request pickup and wait for confirmation before buying postage.');
      check(pickupDay(order.pickup.date), 'Reschedule the pickup before buying postage.');
    }
    if (action === 'liveRates') {
      check(order.status === 'draft' && !order.checkout, 'Resolve the current checkout first.');
      const current = await read('SELECT address FROM sorting_hub WHERE id = 1');
      check(current, 'The sorting hub address must be configured first.');
      const hub = JSON.parse(current.address);
      check(
        !order.hub || ['name', 'street', 'zip', 'city'].every((k) => order.hub[k] === hub[k]),
        'The hub address has changed. Create a new parcel before buying a label.',
      );
      const now = Date.now();
      const last = await read(
        'SELECT rates,hub,created FROM checkout WHERE order_id = ? AND mode = ? AND order_revision = ? ORDER BY created DESC LIMIT 1',
        id,
        mode,
        currentRevision,
      );
      if (last && last.created > now - 60000 && last.hub === current.address) {
        return json({ rates: JSON.parse(last.rates), mode });
      }
      const parcel = Object.fromEntries(Object.entries(order.parcel).map(([k, v]) => [k, String(v)]));
      const shipment = await provider('Shippo', 'shipments/', {
        address_from: addressForShipping(order.from, false),
        address_to: addressForShipping(hub, true),
        parcels: [{ ...parcel, distance_unit: 'cm', mass_unit: 'kg' }],
        async: false,
        metadata: id,
      });
      const rates = (shipment.rates || [])
        .map(rateInfo)
        .filter(Boolean)
        .sort((a, b) => a.price - b.price);
      check(
        rates.length,
        'No eligible euro rates were returned by the connected carriers. Check the addresses and carrier accounts.',
        422,
      );
      await write(
        'INSERT INTO checkout (token, order_id, mode, order_revision, created, hub, rates) VALUES (?, ?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        id,
        mode,
        currentRevision,
        now,
        current.address,
        JSON.stringify(rates),
      );
      return json({ rates, mode });
    }

    let attempt;
    if (action === 'pay' && !pending) {
      check(
        order.status === 'draft' && !order.checkout && validId(body.rateId),
        'Choose a current shipping rate.',
      );
      attempt = await read(
        'SELECT * FROM checkout WHERE order_id = ? AND mode = ? AND order_revision = ? ORDER BY created DESC LIMIT 1',
        id,
        mode,
        currentRevision,
      );
      check(attempt && attempt.created > Date.now() - 900000, 'Rates expired. Request fresh rates.');
      const offer = JSON.parse(attempt.rates).find((r) => r.id === body.rateId);
      check(offer, 'Choose a rate quoted for this parcel.');
      const current = await read('SELECT address FROM sorting_hub WHERE id = 1');
      check(current?.address === attempt.hub, 'The hub changed. Request fresh rates.');
      order.hub = JSON.parse(attempt.hub);
      order.checkout = 'pending';
      order.checkoutMode = mode;
      order.checkoutToken = attempt.token;
      order.checkoutOffer = offer;
      await persist();
    } else {
      check(order.checkoutToken && order.checkoutMode === mode, 'No matching checkout found.', 404);
      attempt = await read(
        'SELECT * FROM checkout WHERE token = ? AND order_id = ? AND mode = ?',
        order.checkoutToken,
        id,
        mode,
      );
      check(attempt, 'Checkout record unavailable.');
    }
    const token = attempt.token,
      offer = order.checkoutOffer;
    const txPath = () => 'transactions/' + encodeURIComponent(attempt.transaction_id) + '/';
    function verifyLabel(tx) {
      check(
        tx.test === test &&
          tx.metadata === token &&
          (tx.rate?.object_id || tx.rate) === offer.id &&
          validId(tx.object_id) &&
          (!attempt.transaction_id || tx.object_id === attempt.transaction_id),
        'The carrier response did not match this order. Contact the hub.',
        502,
      );
    }
    if (order.checkout === 'paid') {
      check(action === 'track' || action === 'fulfil', 'This label has already been purchased.');
      const tx = await provider('Shippo', txPath());
      verifyLabel(tx);
      check(tx.status === 'SUCCESS', 'This label is no longer available.');
      if (action === 'track') {
        return json({
          status: tx.tracking_status || 'UNKNOWN',
          details: 'Carrier journey to the sorting hub',
          eta: tx.eta || null,
          url: safeLink(tx.tracking_url_provider),
        });
      }
      return json({
        status: 'registered',
        orderStatus: order.status,
        labelUrl: safeLink(tx.label_url),
        tracking: order.tracking,
      });
    }
    check(
      order.status === 'draft' &&
        order.checkout === 'pending' &&
        ['pay', 'fulfil', 'abandon'].includes(action),
      'No payment is in progress.',
    );
    if (action === 'pay')
      check(
        body.rateId === offer.id,
        'Finish or abandon the existing checkout before choosing another rate.',
      );
    const total = Math.round(offer.price * 100);
    const stripePath = 'checkout/sessions';
    let session;
    if (!attempt.stripe_id) {
      // Retry the same creation if a response was lost. Stripe retains keys for at least 24 h.
      check(
        Date.now() - attempt.created < 23 * 3600000,
        'Contact the hub to reconcile the earlier checkout.',
      );
      const origin = new URL(request.url).origin;
      check(test || origin.startsWith('https://'), 'Live checkout requires a secure connection.');
      session = await provider(
        'Stripe',
        stripePath,
        {
          mode: 'payment',
          client_reference_id: id,
          'metadata[attempt]': token,
          'metadata[order]': id,
          'payment_method_types[0]': 'card',
          'line_items[0][price_data][currency]': 'eur',
          'line_items[0][price_data][product_data][name]':
            offer.carrier + ' · ' + offer.service + ' to HAMMony sorting hub',
          'line_items[0][price_data][unit_amount]': String(total),
          'line_items[0][quantity]': '1',
          success_url: origin + '/app?paid=' + encodeURIComponent(id) + '#orders',
          cancel_url: origin + '/app?cancel=' + encodeURIComponent(id) + '#orders',
        },
        'postage-' + token,
      );
      check(validId(session.id) && session.livemode === !test, 'Invalid payment session.', 502);
      await write(
        'UPDATE checkout SET stripe_id = ? WHERE token = ? AND stripe_id IS NULL',
        session.id,
        token,
      );
      attempt.stripe_id = session.id;
    }
    const sessionPath = stripePath + '/' + encodeURIComponent(attempt.stripe_id);
    // Always retrieve current state; an idempotency replay may return an old open response.
    session = await provider('Stripe', sessionPath);
    function verifySession(s) {
      check(
        s.id === attempt.stripe_id &&
          s.livemode === !test &&
          s.mode === 'payment' &&
          s.client_reference_id === id &&
          s.metadata?.attempt === token &&
          s.metadata?.order === id &&
          s.currency === 'eur' &&
          s.amount_total === total,
        'Payment does not match the selected order and amount. Contact the hub.',
        409,
      );
    }
    verifySession(session);
    if (session.status === 'open' && action === 'abandon') {
      session = await provider('Stripe', sessionPath + '/expire', {}, 'expire-' + token);
      verifySession(session);
    }
    async function release(reason) {
      for (const k of ['checkout', 'checkoutToken', 'checkoutMode', 'checkoutOffer']) delete order[k];
      await persist();
      return json({ status: reason });
    }
    if (session.status === 'expired' && session.payment_status === 'unpaid') return release('expired');
    if (session.status === 'open' && session.payment_status === 'unpaid') {
      const url = safeLink(session.url, true);
      check(url, 'Checkout URL unavailable. Reopen this parcel.', 502);
      return json({ status: 'unpaid', url });
    }
    check(
      action === 'fulfil',
      'Payment is already being processed. Check your parcel before continuing.',
    );
    if (session.status !== 'complete' || session.payment_status !== 'paid')
      return json({ status: 'pending' }, 202);

    let tx;
    if (attempt.transaction_id) {
      tx = await provider('Shippo', txPath());
    } else {
      // Shippo purchases are not retried blindly. One writer claims the transaction,
      // and a lost response is reconciled by metadata and rate, never by repurchasing.
      const now = Date.now();
      const won = await write(
        'UPDATE checkout SET submitted = ? WHERE token = ? AND submitted IS NULL',
        now,
        token,
      );
      if (won) {
        tx = await provider('Shippo', 'transactions/', {
          rate: offer.id,
          label_file_type: 'PDF',
          metadata: token,
          async: false,
        });
      } else {
        const claim = await read('SELECT submitted FROM checkout WHERE token = ?', token);
        if (!claim || now - claim.submitted < 30000) return json({ status: 'pending' }, 202);
        const since = encodeURIComponent(new Date(claim.submitted - 60000).toISOString());
        for (let page = 1; page <= 3; page++) {
          const recent = await provider(
            'Shippo',
            'transactions/?object_created_gte=' + since + '&results=100&page=' + page,
          );
          tx = recent.results?.find((record) => record.metadata === token);
          if (tx || !recent.next) break;
        }
        check(tx, 'Payment was confirmed. Ask the hub to reconcile the label before retrying.', 502);
      }
      verifyLabel(tx);
      await write(
        'UPDATE checkout SET transaction_id = ? WHERE token = ? AND transaction_id IS NULL',
        tx.object_id,
        token,
      );
    }
    verifyLabel(tx);
    if (tx.status === 'WAITING' || tx.status === 'QUEUED') return json({ status: 'pending' }, 202);
    if (tx.status === 'ERROR') {
      // Definitive rejection only. Never refund a network timeout that could conceal a valid label.
      check(validId(session.payment_intent), 'Contact the hub about the rejected label.', 502);
      const refund = attempt.refund_id
        ? await provider('Stripe', 'refunds/' + encodeURIComponent(attempt.refund_id))
        : await provider(
            'Stripe',
            'refunds',
            {
              payment_intent: session.payment_intent,
              amount: String(total),
              'metadata[attempt]': token,
            },
            'refund-' + token,
          );
      check(
        validId(refund.id) &&
          refund.payment_intent === session.payment_intent &&
          refund.amount === total &&
          ['pending', 'succeeded'].includes(refund.status),
        'The hub needs to reconcile the payment reversal.',
        502,
      );
      await write('UPDATE checkout SET refund_id = ? WHERE token = ?', refund.id, token);
      if (refund.status === 'pending') return json({ status: 'pending' }, 202);
      return release('refunded');
    }
    const labelUrl = safeLink(tx.label_url);
    check(
      tx.status === 'SUCCESS' && labelUrl && /^[A-Z0-9 -]{5,60}$/i.test(tx.tracking_number || ''),
      'Payment was confirmed but the label needs review. Contact the hub with your parcel reference.',
      502,
    );
    order.checkout = 'paid';
    const pickup = order.pickup && !test;
    order.status = pickup ? (pickupDay(order.pickup.date) ? 'pickup' : 'pickupfailed') : 'registered';
    order.carrier = offer.carrier;
    order.offer = offer;
    order.tracking = tx.tracking_number;
    order.labelUrl = labelUrl;
    const step = { status: order.status, at: Date.now() };
    if (step.status === 'pickupfailed')
      step.reason = 'Reschedule pickup because the original window has expired.';
    order.history.push(step);
    const key =
      (test ? 'test:' + token + ':' : '') +
      order.carrier +
      ':' +
      order.tracking.replace(/[ -]/g, '').toUpperCase();
    await persist(key, pickup ? newCode() : null);
    return json({ status: 'registered', orderStatus: order.status, labelUrl, tracking: order.tracking });
  } catch (error) {
    if (error instanceof Problem) return json({ error: error.message }, error.status);
    return json({ error: 'Checkout is unavailable. Reopen this parcel before retrying payment.' }, 503);
  }
}
