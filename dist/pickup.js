// Pickup scheduling uses Hamm's calendar, independently of the visitor's time zone.
const windows = ['09:00–12:00', '12:00–15:00', '15:00–18:00'];
const preferences = ['Any time', '08:00–12:00', '12:00–16:00', '16:00–18:00', '18:00–20:00'];
const berlin = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit'
});
const displayDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short'
});

export function scheduleFields(pickup = {}) {
  const today = Date.parse(berlin.format(new Date()) + 'T00:00:00Z');
  const days = [];
  for (let n = 1; n <= 21; n++) {
    const date = new Date(today + n * 86400000);
    if (!date.getUTCDay()) continue;
    const value = date.toISOString().slice(0, 10);
    days.push(`<option value="${value}" ${pickup?.date === value ? 'selected' : ''}>${displayDay.format(date)}</option>`);
  }
  return `<div class="pickup-schedule">
    <label>Pickup date<select name="date" required>
      <option value="">Choose a day</option>${days.join('')}</select></label>
    <label>Pickup window<select name="window" required>
      <option value="">Choose a time</option>
      ${windows.map(w=>`<option ${pickup?.window === w ? 'selected' : ''}>${w}</option>`).join('')}
    </select></label>
  </div>`;
}

export function details({selected,editing,data,main,addr,read,esc,notice,render,save,onCreated,registerCleanup}) {
  window.scrollTo(0, 0);
  const query = new URLSearchParams(location.search);
  const returning = editing.kind ? editing.kind === 'return' : query.get('return') === '1';
  const collect = editing.mode ? editing.mode === 'collect' : query.get('collect') === '1';
  const wantsPickup = editing.pickup !== undefined ? Boolean(editing.pickup) : query.get('pickup') === '1';
  const fields = editing.pickup || editing.lastPickup || {};
  const addresses = {from:[], to:[]};

  function savedAddresses(prefix) {
    const entries = new Map();
    for (const o of data.orders) {
      if (!o.mine || !o[prefix]) continue;
      const a = o[prefix];
      const key = [a.name, a.street, a.zip, a.city].join(', ');
      if (!entries.has(key)) entries.set(key, {...a,phone:a.phone || (prefix === 'from' && o.pickup?.phone) || ''});
    }
    addresses[prefix] = Array.from(entries.values());
    return !entries.size ? '' : `<label class="address-list">Previous ${prefix === 'to' ? 'recipient' : 'sender'}
      <select id="${prefix}Saved"><option value="">Enter a new address</option>
        ${Array.from(entries.keys(), (label,i)=>`<option value="${i}">${esc(label)}</option>`).join('')}
      </select></label>`;
  }
  const addressStatus = prefix => `<div class="address-status" id="${prefix}Status">
    <small role="status" id="${prefix}Message"></small><div class="address-actions"></div>
  </div>`;
  const summary = esc(selected.carrier) + ' · ' + esc(selected.service);
  const phone = fields.phone || editing.from?.phone || '';
  main.innerHTML = `<button class="link" id="back">Change carrier</button>
    <h1>${returning ? 'Return details' : 'Delivery details'}</h1>
    <p>${summary} · €${selected.price.toFixed(2)} postage to the hub</p>
    ${data.practice ? '<p class="tile"><strong>Test shipment</strong> · Use fictional contact details and real public addresses in Hamm. Select pickup and home delivery to try both courier stops.</p>' :
      !data.hub ? '<p class="tile" role="status"><strong>Booking is not open yet.</strong> You can compare prices and save a draft. Postage and collection need a confirmed receiving hub.</p>' : ''}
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
            ${!data.checkoutMode ? `<label>Pickup phone with country code
              <input type="tel" autocomplete="tel" required maxlength="40" name="pickupPhone" value="${esc(phone)}"></label>` : ''}
            <small>Monday to Saturday, local time in Hamm. ${data.practice ? 'The test courier receives the request automatically.' : 'Pickup requests need confirmation from the hub.'}</small>
          </div>
          <h2 class="space" id="senderHeading">Sender</h2>
          ${savedAddresses('from')}
          ${addr('from', editing.from || {}, false)}
          ${addressStatus('from')}
        </section>
        <section class="card">
          <h2>Recipient in Hamm</h2>
          ${savedAddresses('to')}
          ${addr('to', editing.to || {})}
          ${addressStatus('to')}
          <div class="grid handoff-fields">
            <label>Final handoff<select name="mode">
              <option value="home">Home delivery</option><option value="collect" ${collect ? 'selected' : ''}>Hub collection</option>
            </select></label>
            <label>Preferred time<select name="slot">
              ${preferences.map(s=>`<option ${editing.slot === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select></label>
          </div>
        </section>
      </div>
      <section class="card sticky map-card" tabindex="-1">
        <h2 id="mapHeading">Delivery map</h2>
        <div class="map-switch" role="group" aria-label="Address shown on map">
          <button type="button" data-place="from">Pickup</button>
          <button type="button" data-place="to">Recipient</button>
        </div>
        <p id="mapHint"></p>
        <div id="map" class="map"></div>
        <div class="quote-summary">
          <div><b>${summary}</b><small>Postage to the hub</small></div>
          <strong>€${selected.price.toFixed(2)}</strong>
        </div>
        <button type="submit" class="fill primary">Save and review</button>
        <small id="saveHint"></small>
      </section>
    </form>`;

  const f = main.querySelector('#details');
  const find = selector => f.querySelector(selector);
  const input = name => f.elements.namedItem(name);
  const card = find('.map-card');
  const pickup = () => input('method').value === 'pickup';
  const placeName = key => key === 'from' ? 'pickup' : 'recipient';
  const places = ['from','to'];
  const addressFields = ['street','zip','city'];
  const localAddress = key => key === 'to' || pickup();
  const address = key => Object.fromEntries(addressFields.map(field => [field, input(key+field).value.trim()]));
  const label = a => a.street + ', ' + a.zip + ' ' + a.city;
  const lookups = {};
  let active, displayed, destroyMap, disposed = false;

  function cancel(key) {
    const state = lookups[key];
    if (!state) return;
    clearTimeout(state.timer);
    state.controller?.abort();
    delete lookups[key];
  }
  registerCleanup(() => {
    disposed = true;
    places.forEach(cancel);
    destroyMap?.();
  });

  function showMap(key, jump = false) {
    active = key;
    const state = lookups[key], match = state?.match || null;
    find('#mapHeading').textContent = key === 'from' ? 'Pickup location' : 'Recipient location';
    for (const k of places) {
      const toggle = find('[data-place="'+k+'"]');
      toggle.setAttribute('aria-pressed', String(k === key));
      toggle.dataset.set = String(!!lookups[k]?.match);
    }
    find('#mapHint').textContent = match ? label(match) : state?.message || 'Your address will appear here automatically.';
    if (displayed !== match || jump) {
      destroyMap?.();
      displayed = match;
      const map = find('#map');
      if (window.mountMap) destroyMap = window.mountMap(map, {
        points: match ? [{lat:match.lat, lng:match.lng, label:label(match)}] : []
      });
      else map.textContent = 'The map preview is unavailable. You can still check your address.';
    }
    if (jump) {
      card.focus({preventScroll:true});
      card.scrollIntoView({block:'start'});
    }
  }

  function update(key, status, message, suggestions = []) {
    const row = find('#'+key+'Status'), actions = row.querySelector('.address-actions');
    const state = lookups[key];
    state.message = message;
    row.dataset.state = status;
    row.querySelector('small').textContent = message;
    actions.replaceChildren();
    function action(text, click) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'light';
      button.textContent = text;
      button.onclick = click;
      actions.append(button);
    }
    if (status === 'found') action('View on map', () => showMap(key,true));
    if (status === 'offline') action('Retry', () => lookup(key,true));
    for (const a of suggestions.slice(0,3)) {
      action(label(a), () => {
        for (const k of addressFields) input(key+k).value = a[k];
        const previous = find('#'+key+'Saved');
        if (previous) previous.value = '';
        active = key;
        lookup(key,true);
      });
    }
    showMap(active);
  }

  // Only the three address fields go to HAMMony. Ignore responses superseded
  // by new input, browser autofill, a change of method or navigation away.
  async function resolveAddress(key, state) {
    const current = () => !disposed && state === lookups[key] && localAddress(key) &&
      state.id === JSON.stringify(address(key));
    const controller = state.controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch('/geocode', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:state.id,
        signal:controller.signal, cache:'no-store'
      });
      const result = await response.json();
      if (!current()) return;
      if (response.status === 401) {
        update(key,'error','Your session expired. Sign in again to check this address.');
        return;
      }
      if ([400,404,422].includes(response.status)) {
        const suggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
        update(key,'error',suggestions.length ? 'Address not found. Did you mean one of these?' :
          result.error || 'Check the street, house number and postcode in Hamm.', suggestions);
        return;
      }
      const {lat,lng,street,zip,city} = result;
      if (!response.ok || !Number.isFinite(lat) || !Number.isFinite(lng) || !street ||
          zip !== address(key).zip || city?.toLowerCase() !== 'hamm') throw Error('Lookup failed');
      state.match = {lat,lng,street,zip,city};
      update(key,'found','Address found · '+label(state.match));
    } catch {
      if (current()) update(key,'offline','Address lookup is temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timeout);
      state.pending = null;
    }
  }

  function lookup(key, immediate = false) {
    if (!localAddress(key)) {cancel(key);return}
    const a = address(key), id = JSON.stringify(a);
    let state = lookups[key];
    if (state?.id === id && (state.match || state.pending)) return state.pending;
    cancel(key);
    state = lookups[key] = {id};
    if (!a.street || !a.zip || !a.city || !/\d/.test(a.street) || a.zip.length < 5) {
      update(key,'idle','Enter the street, house number and postcode to locate this address automatically.');
      return;
    }
    if (!/^590(?:63|65|67|69|71|73|75|77)$/.test(a.zip) || a.city.toLowerCase() !== 'hamm') {
      update(key,'error','Enter a street address in Hamm with its five-digit postcode.');
      return;
    }
    update(key,'checking','Looking up the '+placeName(key)+' address…');
    const start = () => state.pending = resolveAddress(key,state);
    if (immediate) return start();
    state.timer = setTimeout(start,400);
  }

  function methodChanged() {
    const selectedPickup = pickup();
    find('#schedule').hidden = !selectedPickup;
    find('#schedule').querySelectorAll('input,select').forEach(el => {el.disabled = !selectedPickup;});
    find('.map-switch').hidden = !selectedPickup;
    find('#fromStatus').hidden = !selectedPickup;
    find('#senderHeading').textContent = selectedPickup ? 'Pickup address in Hamm' : 'Sender in Germany';
    find('#methodHint').textContent = selectedPickup ?
      'A HAMMony courier collects the labelled parcel and takes it to '+selected.carrier+'.' :
      'Take your labelled parcel to a '+selected.carrier+' drop-off point in Germany.';
    find('#saveHint').textContent = data.practice ? 'Review your test shipment before simulating dispatch.' : selectedPickup ?
      'Review your draft before requesting pickup. Postage excludes local services.' :
      'Saving a draft does not buy a shipping label. Review postage before payment.';
    const city = input('fromcity'), zip = input('fromzip');
    if (selectedPickup && !city.value) city.value = 'Hamm';
    city.readOnly = selectedPickup && city.value.toLowerCase() === 'hamm';
    city.pattern = selectedPickup ? '[Hh][Aa][Mm][Mm]' : '.*';
    city.title = selectedPickup ? 'Pickup is available in Hamm only.' : '';
    zip.pattern = selectedPickup ? '590(63|65|67|69|71|73|75|77)' : '[0-9]{5}';
    zip.title = selectedPickup ? 'Enter a Hamm postcode.' : 'Enter a five-digit German postcode.';
    active = selectedPickup ? 'from' : 'to';
    for (const k of places) lookup(k);
    showMap(active);
  }
  f.querySelectorAll('[name="method"]').forEach(el => el.onchange = methodChanged);
  for (const prefix of places) {
    find('[data-place="'+prefix+'"]').onclick = () => showMap(prefix);
    for (const field of addressFields) {
      const el = input(prefix+field);
      el.setAttribute('aria-describedby',prefix+'Message');
      el.addEventListener('input', () => {
        const previous = find('#'+prefix+'Saved');
        if (previous) previous.value = '';
        if (!localAddress(prefix)) return;
        active = prefix;
        lookup(prefix);
        showMap(active);
      });
      el.addEventListener('change', () => {
        if (localAddress(prefix) && lookups[prefix]?.id !== JSON.stringify(address(prefix))) {
          active = prefix;
          lookup(prefix);
        }
      });
    }
    const previous = find('#'+prefix+'Saved');
    if (previous) previous.onchange = () => {
      const saved = addresses[prefix][previous.value];
      for (const key of ['name','street','zip','city','phone','email']) {
        const field = input(prefix+key);
        if (field) field.value = saved?.[key] || (key === 'city' && localAddress(prefix) ? 'Hamm' : '');
      }
      if (prefix === 'from') {
        if (input('pickupPhone')) input('pickupPhone').value = saved?.phone || '';
        methodChanged();
      } else {
        active = 'to';
        lookup('to',true);
        showMap('to');
      }
    };
  }
  methodChanged();

  function remember(matched = false) {
    editing.from = read(f,'from');
    editing.to = read(f,'to');
    editing.kind = returning ? 'return' : 'send';
    editing.mode = input('mode').value;
    editing.slot = input('slot').value;
    editing.lastPickup = {
      date:input('date').value, window:input('window').value,
      phone:(input('pickupPhone') || input('fromphone'))?.value.trim()
    };
    editing.pickup = pickup() ? editing.lastPickup : null;
    if (matched) {
      Object.assign(editing.to,lookups.to.match);
      if (editing.pickup) {
        const {lat,lng,...canonical} = lookups.from.match;
        Object.assign(editing.from,canonical);
        Object.assign(editing.pickup,{lat,lng});
      }
    }
  }
  main.querySelector('#back').onclick = () => {remember();render();};
  f.onsubmit = async e => {
    e.preventDefault();
    const submit = find('[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    submit.textContent = 'Checking addresses…';
    try {
      const required = places.filter(localAddress);
      const expected = required.map(k=>JSON.stringify(address(k)));
      await Promise.all(required.map(k=>lookup(k,true)));
      if (disposed || !f.isConnected) return;
      if (pickup() !== required.includes('from') || required.some((k,i)=>expected[i] !== JSON.stringify(address(k)))) {
        notice('The address changed. Review it and save again.');
        return;
      }
      const missing = required.find(k=>!lookups[k]?.match);
      if (missing) {
        showMap(missing);
        input(missing+'street').focus();
        notice('Check the '+placeName(missing)+' address before continuing.');
        return;
      }
      if (!f.reportValidity()) return;
      remember(true);
      const previousIds = new Set(data.orders.map(o=>o.id));
      const {kind, parcel, from, to, mode, slot, pickup:collection} = editing;
      submit.textContent = 'Saving…';
      await save({action:'create', kind, parcel, from, to, mode, slot, pickup:collection,
        carrier:selected.carrier, price:selected.price}, () => onCreated(previousIds));
    } finally {submit.disabled = false;submit.textContent = 'Save and review';}
  };
}
