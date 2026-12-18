// Pickup scheduling uses Hamm's calendar, independently of the visitor's time zone.
const windows = ['09:00–12:00', '12:00–15:00', '15:00–18:00'];
const preferences = ['Any time', '08:00–12:00', '12:00–16:00', '16:00–18:00', '18:00–20:00'];
const berlin = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const displayDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

export function scheduleFields(pickup = {}) {
  const today = Date.parse(berlin.format(new Date()) + 'T00:00:00Z');
  const days = [];
  for (let n = 1; n <= 21; n++) {
    const date = new Date(today + n * 86400000);
    if (!date.getUTCDay()) continue;
    const value = date.toISOString().slice(0, 10);
    days.push(
      `<option value="${value}" ${pickup?.date === value ? 'selected' : ''}>${displayDay.format(date)}</option>`,
    );
  }
  return `<div class="pickup-schedule">
    <label>Pickup date<select name="date" required>
      <option value="">Choose a day</option>${days.join('')}</select></label>
    <label>Pickup window<select name="window" required>
      <option value="">Choose a time</option>
      ${windows.map((w) => `<option ${pickup?.window === w ? 'selected' : ''}>${w}</option>`).join('')}
    </select></label>
  </div>`;
}

function point(a) {
  return a && Number.isFinite(a.lat) && Number.isFinite(a.lng) ? { lat: a.lat, lng: a.lng } : null;
}

export function details({
  selected,
  editing,
  data,
  main,
  addr,
  read,
  esc,
  notice,
  render,
  save,
  onCreated,
  registerCleanup,
}) {
  window.scrollTo(0, 0);
  const query = new URLSearchParams(location.search);
  const returning = editing.kind ? editing.kind === 'return' : query.get('return') === '1';
  const collect = editing.mode ? editing.mode === 'collect' : query.get('collect') === '1';
  const wantsPickup =
    editing.pickup !== undefined ? Boolean(editing.pickup) : query.get('pickup') === '1';
  const fields = editing.pickup || editing.lastPickup || {};
  const pins = { from: point(fields), to: point(editing.to) };
  const addresses = { from: [], to: [] };

  function savedAddresses(prefix) {
    const entries = new Map();
    for (const o of data.orders) {
      if (!o.mine || !o[prefix]) continue;
      const a = o[prefix];
      const key = [a.name, a.street, a.zip, a.city].join(', ');
      if (!entries.has(key))
        entries.set(key, { address: a, pin: point(prefix === 'from' ? o.pickup : a) });
    }
    addresses[prefix] = Array.from(entries.values());
    return !entries.size
      ? ''
      : `<label class="address-list">Previous ${prefix === 'to' ? 'recipient' : 'sender'}
      <select id="${prefix}Saved"><option value="">Enter a new address</option>
        ${Array.from(entries.keys(), (label, i) => `<option value="${i}">${esc(label)}</option>`).join('')}
      </select></label>`;
  }
  const pinControl = (prefix) => `<div class="pin-state" id="${prefix}Pin">
    <small role="status"></small><button type="button" class="light"></button>
  </div>`;
  const summary = esc(selected.carrier) + ' · ' + esc(selected.service);
  const phone = fields.phone || editing.from?.phone || '';
  main.innerHTML = `<button class="link" id="back">Change carrier</button>
    <h1>${returning ? 'Return details' : 'Delivery details'}</h1>
    <p>${summary} · €${selected.price.toFixed(2)} postage to the hub</p>
    <form class="layout shipment-form" id="details">
      <div>
        <section class="card">
          <h2>How will you send the parcel?</h2>
          <div class="parcel-method" role="radiogroup" aria-label="Sending method">
            <label><input type="radio" name="method" value="drop" ${wantsPickup ? '' : 'checked'}>Drop off myself</label>
            <label><input type="radio" name="method" value="pickup" ${wantsPickup ? 'checked' : ''}>Pickup in Hamm</label>
          </div>
          <p id="methodHint"></p>
          <div class="pickup-fields" id="schedule">
            ${scheduleFields(fields)}
            ${
              !data.checkoutMode
                ? `<label>Pickup phone with country code
              <input type="tel" autocomplete="tel" required maxlength="40" name="pickupPhone" value="${esc(phone)}"></label>`
                : ''
            }
            <small>Monday to Saturday, local time in Hamm. Pickup requests need confirmation from the hub.</small>
          </div>
          <h2 class="space" id="senderHeading">Sender</h2>
          ${savedAddresses('from')}
          ${addr('from', editing.from || {}, false)}
          ${pinControl('from')}
        </section>
        <section class="card">
          <h2>Recipient in Hamm</h2>
          ${savedAddresses('to')}
          ${addr('to', editing.to || {})}
          <div class="grid handoff-fields">
            <label>Final handoff<select name="mode">
              <option value="home">Home delivery</option><option value="collect" ${collect ? 'selected' : ''}>Hub collection</option>
            </select></label>
            <label>Preferred time<select name="slot">
              ${preferences.map((s) => `<option ${editing.slot === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select></label>
          </div>
          ${pinControl('to')}
        </section>
      </div>
      <section class="card sticky map-card" tabindex="-1">
        <h2 id="pinHeading"></h2>
        <div class="pin-switch" role="group" aria-label="Address to pin">
          <button type="button" data-place="from">Pickup</button>
          <button type="button" data-place="to">Recipient</button>
        </div>
        <p id="mapHint">Zoom in and tap the building. Check the pin against the address.</p>
        <div id="map" class="map"></div>
        <small class="pin-coords" role="status"></small>
        <div class="quote-summary">
          <div><b>${summary}</b><small>Postage to the hub</small></div>
          <strong>€${selected.price.toFixed(2)}</strong>
        </div>
        <button type="submit" class="fill primary">Save and review</button>
        <small id="saveHint"></small>
      </section>
    </form>`;

  const f = main.querySelector('#details');
  const find = (selector) => f.querySelector(selector);
  const input = (name) => f.elements.namedItem(name);
  const card = find('.map-card');
  const pickup = () => input('method').value === 'pickup';
  const placeName = (key) => (key === 'from' ? 'pickup' : 'recipient');
  let active, destroyMap;
  const clear = () => {
    destroyMap?.();
    destroyMap = null;
  };
  registerCleanup(clear);

  function status() {
    for (const k of ['from', 'to']) {
      const row = find('#' + k + 'Pin'),
        hint = row.querySelector('small');
      row.hidden = k === 'from' && !pickup();
      const toggle = find('[data-place="' + k + '"]');
      toggle.setAttribute('aria-pressed', String(k === active));
      toggle.dataset.set = hint.dataset.set = String(Boolean(pins[k]));
      hint.textContent = pins[k] ? 'Location pinned' : 'Pin required';
      row.querySelector('button').textContent =
        (pins[k] ? 'Edit ' : 'Pin ') + placeName(k) + ' location';
    }
    const coords = find('.pin-coords'),
      value = pins[active];
    coords.dataset.set = String(Boolean(value));
    coords.textContent = value
      ? 'Pinned · ' + value.lat.toFixed(5) + ', ' + value.lng.toFixed(5)
      : 'No pin selected';
  }

  function showMap(key, jump = false) {
    clear();
    active = key;
    find('#pinHeading').textContent =
      key === 'from' ? 'Pin the pickup address' : 'Pin the recipient’s address';
    status();
    const map = find('#map');
    if (window.mountMap) {
      destroyMap = window.mountMap(map, {
        points: pins[key] ? [{ ...pins[key], label: placeName(key) }] : [],
        onPick(lat, lng) {
          if (lat < 51.55 || lat > 51.77 || lng < 7.65 || lng > 8.04) {
            pins[key] = null;
            notice('Choose a location in Hamm.');
            showMap(key);
            return;
          }
          pins[key] = { lat, lng };
          status();
        },
      });
    } else map.textContent = 'Map unavailable. Reload the page to try again.';
    if (jump) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'start' });
    }
  }

  function methodChanged() {
    const selectedPickup = pickup();
    find('#schedule').hidden = !selectedPickup;
    find('#schedule')
      .querySelectorAll('input,select')
      .forEach((el) => {
        el.disabled = !selectedPickup;
      });
    find('.pin-switch').hidden = !selectedPickup;
    find('#senderHeading').textContent = selectedPickup ? 'Pickup address in Hamm' : 'Sender in Germany';
    find('#methodHint').textContent = selectedPickup
      ? 'A HAMMony courier collects the labelled parcel and takes it to ' + selected.carrier + '.'
      : 'Take your labelled parcel to a ' + selected.carrier + ' drop-off point in Germany.';
    find('#saveHint').textContent = selectedPickup
      ? 'Review your draft before requesting pickup. Postage excludes local services.'
      : 'Saving a draft does not buy a shipping label. Review postage before payment.';
    const city = input('fromcity'),
      zip = input('fromzip');
    if (selectedPickup && !city.value) city.value = 'Hamm';
    city.readOnly = selectedPickup && city.value.toLowerCase() === 'hamm';
    city.pattern = selectedPickup ? '[Hh][Aa][Mm][Mm]' : '.*';
    city.title = selectedPickup ? 'Pickup is available in Hamm only.' : '';
    zip.pattern = selectedPickup ? '590(63|65|67|69|71|73|75|77)' : '[0-9]{5}';
    zip.title = selectedPickup ? 'Enter a Hamm postcode.' : 'Enter a five-digit German postcode.';
    showMap(selectedPickup ? 'from' : 'to');
  }
  f.querySelectorAll('[name="method"]').forEach((el) => (el.onchange = methodChanged));
  for (const prefix of ['from', 'to']) {
    find('#' + prefix + 'Pin button').onclick = () => showMap(prefix, true);
    find('[data-place="' + prefix + '"]').onclick = () => showMap(prefix);
    for (const field of ['street', 'city', 'zip']) {
      input(prefix + field).addEventListener('input', () => {
        const previous = find('#' + prefix + 'Saved');
        if (previous) previous.value = '';
        if (!pins[prefix]) return;
        pins[prefix] = null;
        if (active === prefix) showMap(prefix);
        else status();
      });
    }
    const previous = find('#' + prefix + 'Saved');
    if (previous)
      previous.onchange = () => {
        const saved = addresses[prefix][previous.value];
        for (const key of ['name', 'street', 'zip', 'city', 'phone', 'email']) {
          const field = input(prefix + key);
          if (field)
            field.value =
              saved?.address[key] || (key === 'city' && (prefix === 'to' || pickup()) ? 'Hamm' : '');
        }
        pins[prefix] = saved?.pin || null;
        if (prefix === 'from') {
          if (input('pickupPhone')) input('pickupPhone').value = saved?.address.phone || '';
          methodChanged();
        } else showMap('to');
      };
  }
  methodChanged();

  function remember() {
    editing.from = read(f, 'from');
    editing.to = { ...read(f, 'to'), ...pins.to };
    editing.kind = returning ? 'return' : 'send';
    editing.mode = input('mode').value;
    editing.slot = input('slot').value;
    editing.lastPickup = {
      date: input('date').value,
      window: input('window').value,
      ...pins.from,
      phone: (input('pickupPhone') || input('fromphone'))?.value.trim(),
    };
    editing.pickup = pickup() ? editing.lastPickup : null;
  }
  main.querySelector('#back').onclick = () => {
    remember();
    render();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    remember();
    const missing = pickup() && !pins.from ? 'from' : !pins.to ? 'to' : null;
    if (missing) {
      showMap(missing, true);
      notice('Pin the ' + placeName(missing) + ' address in Hamm.');
      return;
    }
    const previousIds = new Set(data.orders.map((o) => o.id));
    const { kind, parcel, from, to, mode, slot, pickup: collection } = editing;
    const submit = find('[type="submit"]');
    submit.disabled = true;
    try {
      await save(
        {
          action: 'create',
          kind,
          parcel,
          from,
          to,
          mode,
          slot,
          pickup: collection,
          carrier: selected.carrier,
          price: selected.price,
        },
        () => onCreated(previousIds),
      );
    } finally {
      submit.disabled = false;
    }
  };
}
