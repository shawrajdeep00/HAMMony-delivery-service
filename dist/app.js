import {gate,teamPage} from './portals.js';
import {details,scheduleFields} from './pickup.js';
const isTeam=document.body.dataset.portal==='team';
const pickups=['pickup','collecting','pickupfailed','pickedup'];
const picking=o=>['requested',...pickups].includes(o.status);
const place=o=>picking(o)?{...o.from,...o.pickup}:o.to;
const schedule=o=>o.pickup?new Date(o.pickup.date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'})+' · '+o.pickup.window:'';
import {quotes, explainLimits} from './rates.js';
const $=s=>document.querySelector(s), main=$('main'), dialog=$('#workspaceDialog');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`), money=n=>'€'+n.toFixed(2), address=a=>[a.name,a.street,a.zip+' '+a.city].map(esc).join(', ');
const labels={requested:'Pickup requested',pickup:'Awaiting pickup',collecting:'Courier on the way',pickedup:'Picked up',pickupfailed:'Pickup attempted',draft:'Awaiting label',registered:'Expected at hub',received:'At the hub',sorted:'Sorted',ready:'Ready for collection',collected:'Collected',out:'Out for delivery',delivered:'Delivered',cancelled:'Cancelled',failed:'Delivery attempted'};
let data={orders:[]},cleanup, timer, selected, editing={kind:new URLSearchParams(location.search).has('return')?'return':'send'}, busy=false;
const prefs=JSON.parse(localStorage.getItem('hamm-access')||'{}');if(prefs.large)document.documentElement.style.fontSize='120%';if(prefs.contrast)document.body.classList.add('contrast');
function notice(text){const t=$('#toast');t.hidden=false;t.textContent=text;clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,5500)}
async function request(payload){const r=await fetch('/api',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});if(!r.headers.get('content-type')?.includes('application/json'))throw Error('Could not load parcel records. Please refresh.');const result=await r.json();if(r.status===401){location.replace(location.pathname+location.search+'#login');throw Error('Sign in again.')}if(!r.ok)throw Error(result.error);if(Array.isArray(result.orders))data=result;return result}
async function save(payload,after){if(busy)return;busy=true;try{await request(payload);dialog.close();after?after():render()}catch(e){if(dialog.open)$('#problem').textContent=e.message;else notice(e.message)}finally{busy=false}}
const title=(t,p)=>`<h1>${t}</h1><p>${p}</p>`, empty=(t,p)=>`<div class="empty"><svg viewBox="0 0 130 106" fill="none" stroke="#242527" stroke-width="2.5" stroke-linejoin="round"><ellipse cx="65" cy="92" rx="56" ry="8" fill="#eeefea" stroke="none"/><path d="M22 28 65 7l43 21v44L65 95 22 72Z" fill="#fff"/><path d="m22 28 43 23 43-23M65 51v44"/><path fill="#ff723e" d="m39 20 43 22v16l10-6V36L49 15Z"/></svg><h2>${t}</h2><p>${p}</p></div>`;
const input=(key,label,val='',extra='',cls='')=>`<label class="${cls}">${label}<input required name="${key}" value="${esc(val)}" ${extra}></label>`;
function addr(prefix,a={},local=true){return `<div class="grid">${input(prefix+'name',prefix==='hub'?'Hub / receiving company':'Full name or company',a.name,'maxlength="100"','wide')}${input(prefix+'street','Street and house number',a.street,'maxlength="150"','wide')}${input(prefix+'zip','Postcode',a.zip,`inputmode="numeric" maxlength="5" pattern="${local?'590(63|65|67|69|71|73|75|77)':'[0-9]{5}'}" title="${local?'Enter a Hamm postcode':'Enter five digits'}"`)}${input(prefix+'city','City',local?'Hamm':a.city,local?'readonly':'maxlength="80"')}${prefix!=='to'&&(data.checkoutMode||prefix==='hub')?contacts(prefix,a):''}</div>`}
function read(f,prefix){return Object.fromEntries(['name','street','zip','city','email','phone'].filter(k=>f.elements[prefix+k]).map(k=>[k,f.elements[prefix+k].value.trim()]))}
function mount(opts){cleanup?.();if(window.mountMap)cleanup=window.mountMap($('#map'),opts);else $('#map').textContent='Map unavailable. Reload to try again.'}
// Measurements stay in the customer's chosen units until comparison. The API
// expects centimetres and kilograms, independent of the displayed units.
const parcelSides = ['length', 'width', 'height'];
const measurementFormat = new Intl.NumberFormat('en-GB', {maximumSignificantDigits: 12});
const measured = value => measurementFormat.format(value);
function scaleMeasurement(raw, power) {
  const clean = String(raw ?? '').trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(clean)) return null;
  const number = Number(clean + 'e' + power);
  return Number.isFinite(number) && number > 0 ? number : null;
}
function parcelDescription(parcel) {
  if (!parcel) return '';
  const sides = parcelSides.map(key => measured(parcel[key])).join(' × ');
  return `${sides} cm · ${measured(parcel.weight)} kg packed`;
}
function send() {
  const draft = editing.measurements || {};
  const dimensionUnit = draft.dimensionUnit || 'cm';
  const weightUnit = draft.weightUnit || 'kg';
  const measure = (key, label) => `<label class="measurement">${label}
    <span class="measure-input">
      <input type="text" name="${key}" required inputmode="decimal" autocomplete="off"
        value="${esc(draft[key] ?? editing.parcel?.[key])}">
      <span id="${key}Unit">${key === 'weight' ? weightUnit : dimensionUnit}</span>
    </span></label>`;
  main.innerHTML = title('Compare parcel prices', 'Check tracked postage from Germany to our sorting hub in Hamm.') +
    `<div class="layout comparison">
      <form id="size" class="card">
        <div class="between"><h2>Your parcel</h2>
          <select aria-label="Shipment type" name="kind">
            <option value="send">Send</option><option value="return" ${editing.kind === 'return' ? 'selected' : ''}>Return</option>
          </select>
        </div>
        <div class="measure-title between">
          <h3>Outside dimensions</h3>
          <select name="dimensionUnit" aria-label="Dimension unit">
            <option value="cm">cm</option><option value="mm" ${dimensionUnit === 'mm' ? 'selected' : ''}>mm</option>
          </select>
        </div>
        <div class="measurements">${parcelSides.map(k=>measure(k, k[0].toUpperCase()+k.slice(1))).join('')}</div>
        <button type="button" class="link" id="photo">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path d="M4 6.5h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z"/>
            <circle cx="12" cy="13" r="4"/>
          </svg>Measure from a photo
        </button>
        <div class="weigh">
          ${measure('weight','Packed weight')}
          <select name="weightUnit" aria-label="Weight unit">
            <option value="kg">kg</option><option value="g" ${weightUnit === 'g' ? 'selected' : ''}>g</option>
          </select>
        </div>
        <div class="parcel-totals" role="status" aria-atomic="true">
          <div>Volume<strong id="parcelVolume">—</strong></div>
          <div>Actual weight<strong id="parcelMass">—</strong></div>
        </div>
        <button class="primary fill">Compare prices</button>
        <small>Include the packaging. Each courier sets its own size and weight limits.</small>
      </form>
      <section id="offers" class="card" aria-label="Courier comparison" tabindex="-1"></section>
    </div>`;
  const f = $('#size'), panel = $('#offers');
  const field = name => f.elements.namedItem(name);
  const keys = [...parcelSides, 'weight'];
  const cmPower = () => field('dimensionUnit').value === 'mm' ? -1 : 0;
  const kgPower = () => field('weightUnit').value === 'g' ? -3 : 0;
  function measurements() {
    return Object.fromEntries(keys.map(k => [k, scaleMeasurement(field(k).value, k === 'weight' ? kgPower() : cmPower())]));
  }
  function update() {
    const parcel = measurements();
    for (const k of keys) {
      const unit = field(k === 'weight' ? 'weightUnit' : 'dimensionUnit').value;
      $('#' + k + 'Unit').textContent = unit;
      field(k).setCustomValidity(!parcel[k] && field(k).value ? 'Enter a positive number. You can use a decimal point or comma.' : '');
    }
    const litres = parcel.length * parcel.width * parcel.height / 1000;
    $('#parcelVolume').textContent = litres > 0 && Number.isFinite(litres) ? measured(litres) + ' L' : '—';
    $('#parcelMass').textContent = parcel.weight ? measured(parcel.weight) + ' kg' : '—';
    editing.measurements = Object.fromEntries(new FormData(f));
    editing.kind = field('kind').value;
    if (!panel.querySelector('.empty')) {
      panel.innerHTML = empty('Find the right courier', 'Enter the outside dimensions and packed weight, then compare prices and delivery times.');
    }
  }
  // Switching units preserves the physical measurement, including decimal values.
  f.oninput = e => {
    const unit = e.target.name;
    if (unit === 'weightUnit' || unit === 'dimensionUnit') {
      const prior = editing.measurements[unit];
      const next = e.target.value;
      if (next !== prior) {
        const shift = unit === 'dimensionUnit' ? -1 : -3;
        const power = next === 'mm' || next === 'g' ? -shift : shift;
        for (const k of unit === 'weightUnit' ? ['weight'] : parcelSides) {
          const value = scaleMeasurement(field(k).value, power);
          if (value) field(k).value = value.toLocaleString('en-US', {useGrouping:false,maximumSignificantDigits:15});
        }
      }
    }
    update();
  };
  // Some browsers only emit change for selects. A delayed change on a text
  // field must not clear results after the customer submits with Enter.
  f.onchange = e => {
    if (e.target.tagName === 'SELECT' && editing.measurements[e.target.name] !== e.target.value) f.oninput(e);
  };
  $('#photo').onclick = () => window.measureBox((l,w) => {
    field('length').value = scaleMeasurement(l, -cmPower()) ?? '';
    field('width').value = scaleMeasurement(w, -cmPower()) ?? '';
    update();
    field('height').focus();
  });
  update();
  f.onsubmit = e => {
    e.preventDefault();
    update();
    if (!f.reportValidity()) return;
    const parcel = measurements();
    editing.parcel = parcel;
    const list = quotes(parcel);
    const excluded = explainLimits(parcel);
    const exclusions = excluded.length ? `<details class="excluded" ${list.length ? '' : 'open'}>
      <summary>Why ${excluded.length === 1 ? 'one courier is' : excluded.length + ' couriers are'} unavailable</summary>
      ${excluded.map(({carrier,reason,source})=>`<p><strong>${esc(carrier)}</strong> · ${esc(reason)}
        ${safeLink(source) ? `<a href="${safeLink(source)}" target="_blank" rel="noreferrer">Service limits</a>` : ''}</p>`).join('')}
      </details>` : '';
    panel.innerHTML = `<h2>${list.length ? list.length + ' eligible ' + (list.length === 1 ? 'courier' : 'couriers') : 'No matching service'}</h2>
      <p class="quoted-parcel">${parcelDescription(parcel)}</p>` +
      (list.length ? `<p>Transit starts at carrier acceptance. Pickup and local delivery take additional time.</p>
      ${list.map((o,i)=>`<article class="offer">
        <div class="between"><h3>${esc(o.carrier)}</h3>${i===0?'<span class="tag">Lowest price</span>':''}<strong class="price">${money(o.price)}</strong></div>
        <p><strong>${esc(o.service)}</strong>${o.maxWeight && !/up to .*kg/i.test(o.service) ? ' · Up to ' + measured(o.maxWeight) + ' kg' : ''}</p>
        <small>${esc(o.details)}</small>
        <a class="transit" target="_blank" rel="noreferrer" href="${esc(o.timingSource)}">${esc(o.transit)} to the hub</a>
        <div class="between space"><a target="_blank" rel="noreferrer" href="${esc(o.source)}">Price details</a>
          <button type="button" data-pick="${i}" class="btn ${i ? '' : 'primary'}">Choose ${esc(o.carrier)}</button>
        </div>
      </article>`).join('')}
      <small>Prices are estimates for standard postage to the hub. Confirm the price and conditions at checkout.</small>`
      : '<p>Check your measurements and units. Large or heavy items may need a specialist service.</p>') + exclusions;
    panel.querySelectorAll('[data-pick]').forEach(button => button.onclick = () => {
      selected = list[button.dataset.pick];
      details({selected,editing,data,main,addr,read,esc,notice,render,save,review,onCreated,registerCleanup:fn=>{cleanup=fn}});
      const heading = main.querySelector('h1');
      if (heading) {
        const summary = document.createElement('p');
        summary.className = 'quoted-parcel';
        summary.textContent = parcelDescription(parcel);
        heading.nextElementSibling?.after(summary);
      }
    });
    panel.focus({preventScroll:true});
    if (innerWidth < 901) panel.scrollIntoView({block:'start'});
  };
}
function onCreated(prior){
  editing={};history.replaceState(null,'','/app#orders');render();
  const created=data.orders.find(o=>o.mine&&!prior.has(o.id));
  if(created)review(created);
}
function modal(heading,body){dialog.innerHTML=`<div class="between"><h2>${heading}</h2><button class="light" id="close">Close</button></div>${body}<p id="problem" class="warn" role="alert"></p>`;$('#close').onclick=()=>dialog.close();dialog.showModal()}
function change(o,status,tracking,extra={}){save({action:'update',id:o.id,revision:o.revision,status,tracking,...extra},()=>{render();notice(labels[data.orders.find(r=>r.id===o.id)?.status]||labels[status])})}
function externalReview(o){
 if(o.pickup&&!o.pickupApproved){
   modal(esc(o.carrier)+' · '+money(o.offer.price),`<p>${esc(o.offer.service)} · ${esc(o.kind)}</p><p class="quoted-parcel">${parcelDescription(o.parcel)}</p><div class="tile"><h3>Final recipient</h3><p>${address(o.to)}</p><small>${o.mode==='home'?'Home delivery':'Hub collection'} · ${esc(o.slot)}</small></div>`);
   return;
 }
 const h=o.hub||data.hub;modal(esc(o.carrier)+' · '+money(o.offer.price),`<p>${esc(o.offer.service)} · ${esc(o.kind)}</p><p class="quoted-parcel">${parcelDescription(o.parcel)}</p><div class="tile"><h3>Final recipient</h3><p>${address(o.to)}</p><small>${o.mode==='home'?'Home delivery':'Hub collection'} · ${esc(o.slot)}</small></div>${o.status==='draft'?h?`<div class="tile"><h3>Use this destination at checkout</h3><p>${address(h)}</p><small>Include ${esc(o.id)} in the address supplement. The hub handles the final handoff.</small><button class="link" id="copy">Copy label address</button></div><a class="btn primary fill" href="${esc(o.offer.url)}" target="_blank" rel="noreferrer">Buy label at ${o.carrier}</a><small>Enter the sender and hub details on the carrier site. Confirm their final price, then return here.</small><form id="register" class="space">${input('tracking','Carrier tracking number','','maxlength="50"')}<button class="fill">${o.pickup?'Register label for pickup':'Register parcel for sorting'}</button></form>`:`<div class="tile"><h3>Awaiting hub address</h3><p>Label checkout opens once the operator confirms the receiving address.</p>${data.role==='owner'?'<button id="setup" class="link">Set up sorting hub</button>':''}</div>`:`<p class="space">${esc(o.tracking)}</p>`}${o.history.map(a=>`<div class="line between"><strong>${labels[a.status]}</strong><small>${new Date(a.at).toLocaleString('en-GB')}</small></div>`).join('')}`);if($('#setup'))$('#setup').onclick=()=>{dialog.close();configure()};if($('#copy'))$('#copy').onclick=async()=>{try{await navigator.clipboard.writeText([h.name,o.id,h.street,h.zip+' '+h.city].join('\n'));$('#copy').textContent='Copied'}catch{$('#problem').textContent='Select the address above to copy it.'}};if($('#register'))$('#register').onsubmit=e=>{e.preventDefault();change(o,'registered',e.target.elements.tracking.value)}}
function configure(){modal('Sorting hub',`<p>Enter the authorised receiving address that senders should put on their labels.</p><form id="config">${addr('hub',data.hub||{})}<button class="fill primary">Save hub address</button></form>`);$('#config').onsubmit=e=>{e.preventDefault();save({action:'configure',hub:read(e.target,'hub')},()=>{render();notice('Hub saved. Open your draft to continue.')})}}

function board(page){
 const my=page==='orders',heat=page==='heat',hub=page==='hub',collect=page==='pickups';
 const list=data.orders.filter(o=>{
   if(my)return o.mine;
   if(o.checkoutMode==='test')return false;
   if(collect)return picking(o)&&(data.operator||o.assigned);
   if(hub)return ['registered','received','sorted','ready'].includes(o.status)&&!(o.status==='sorted'&&o.mode==='home');
   if(heat)return ['received','sorted','out','failed','delivered'].includes(o.status)&&o.mode==='home';
   return ['sorted','out','failed'].includes(o.status)&&o.mode==='home'&&(data.operator||o.assigned);
 });
 if(collect)list.sort((a,b)=>(a.pickup.date+a.pickup.window).localeCompare(b.pickup.date+b.pickup.window));
 const heads={pickups:['Sender pickups',data.operator?'Review requests and assign labelled parcels to your couriers.':'Collect assigned parcels and confirm handover to the carrier.'],orders:['My parcels','Review labels, register tracking numbers and follow each handoff.'],hub:['Sorting hub','Match the carrier reference on each parcel before confirming arrival.'],courier:['Courier route','Group parcels by destination and confirm each handoff.'],heat:['Delivery density','Home deliveries received at the hub, grouped into local areas.']};main.innerHTML=title(...heads[page])+`${hub?`<div class="card space between"><div><h3>Receiving address</h3><p>${data.hub?address(data.hub):'Set the hub address to enable carrier checkout.'}</p></div>${data.role==='owner'?`<button id="configure">${data.hub?'Edit address':'Set up hub'}</button>`:''}</div>`:''}<div class="${my||hub?'space':'layout'}"><section class="card"><div class="between"><h2 id="count"></h2>${my?'<a class="btn primary" href="#send">Send a parcel</a>':''}</div>${heat?'<select id="range" aria-label="Time period"><option value="0">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select>':'<input id="filter" type="search" placeholder="Search carrier, postcode or tracking number" aria-label="Search parcels">'}<div id="rows"></div></section>${my||hub?'':`<section class="card sticky"><h2>${heat?'Hamm delivery heatmap':collect?'Pickup stops':'Delivery stops'}</h2><div id="map" class="map bigmap"></div><small>${heat?'Warmer areas indicate more parcels. Exact addresses are hidden.':'Each marker shows the number of parcels at that stop.'}</small></section>`}</div>`;
if($('#configure'))$('#configure').onclick=configure;
function update(){const q=$('#filter')?.value.toLowerCase()||'',days=Number($('#range')?.value);const visible=list.filter(o=>days?o.history.find(x=>x.status==='received')?.at>=Date.now()-days*86400000:[o.id,o.tracking,o.carrier,place(o).name,place(o).street,place(o).zip,labels[o.status]].join(' ').toLowerCase().includes(q));$('#count').textContent=`${visible.length} parcel${visible.length===1?'':'s'}`;const rows=$('#rows');rows.replaceChildren();if(!visible.length)rows.innerHTML=empty(q?'No matches':my?'No parcels yet':hub?'The queue is clear':collect?'No pickups scheduled':heat?'No deliveries in this period':'No stops assigned',q?'Try a different search.':my?'Choose a carrier to save your first parcel.':hub?'Parcels appear after carrier handoff.':collect?'Upcoming collections will appear here.':heat?'The map fills as home deliveries arrive at the hub.':'Home deliveries appear after sorting.');
const groups=new Map();for(const o of visible){const a=place(o),key=heat?`${Math.floor(a.lat*200)},${Math.floor(a.lng*125)}`:`${a.zip} ${a.street.trim().toLowerCase()}`;if(!groups.has(key))groups.set(key,{lat:heat?(Math.floor(a.lat*200)+.5)/200:a.lat,lng:heat?(Math.floor(a.lng*125)+.5)/125:a.lng,label:heat?a.zip:a.street,count:0,items:[]});const g=groups.get(key);g.items.push(o);g.count++}
if(!my&&!hub)mount({points:[...groups.values()],heat});if(heat){const counts={};for(const o of visible)counts[o.to.zip]=(counts[o.to.zip]||0)+1;for(const [zip,n] of Object.entries(counts).sort((a,b)=>b[1]-a[1]))rows.insertAdjacentHTML('beforeend',`<div class="line between"><strong>${zip} · Hamm</strong><span>${n} parcel${n===1?'':'s'}</span></div>`);return}
for(const o of (my||hub?visible:[...groups.values()].flatMap(g=>g.items)))rows.append(orderRow(o,my,hub))}
($('#range')||$('#filter')).oninput=update;update()}

let authorised=false;
function render(){
 cleanup?.();cleanup=null;
 const pages=isTeam?(data.operator?{pickups:'Pickups',hub:'Sorting',courier:'Deliveries',heat:'Heatmap',...(data.role==='owner'?{people:'Team'}:{})}:{pickups:'Pickups',courier:'Deliveries'}):{send:'Compare prices',orders:'My parcels'};
 let page=location.hash.slice(1);
 if(!Object.hasOwn(pages,page))page=Object.keys(pages)[0];
 $('nav').innerHTML=Object.entries(pages).map(([k,v])=>`<a class="${page===k?'active':''}" href="#${k}">${v}</a>`).join('')+
   (isTeam?'':data.role!=='customer'?'<a href="/team">Team portal</a>':'');
 if(page==='send')send();else if(page==='people')teamPage();else board(page);
 if(data.practice)main.insertAdjacentHTML('afterbegin','<div class="practice-note"><strong>Test account</strong> · '+(isTeam?'Only simulated stops appear here. Refresh after the test customer sends a parcel.':'Use fictional details. No payments, postage or real pickups.')+'</div>');
 scrollTo(0,0);
}
async function load(){
 authorised=false;
 try{
   if(!await gate(load))return;
   await request();authorised=true;render();handleReturn()
 }catch(e){main.innerHTML=title('Parcel workspace',esc(e.message))+'<button class="space" id="retry">Try again</button>';$('#retry').onclick=load}
}
$('#refresh').onclick=load;
window.onhashchange=()=>{dialog.close();if(!authorised||['#login','#register','#forgot','#people'].includes(location.hash)||/^#(invite|setup|reset)=/.test(location.hash))load();else render()};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
load();
// The owner, dispatch desk and assigned rider receive different order fields.
function contacts(prefix,a) {
  const req=data.checkoutMode?'required':'';
  return `<label class="wide">Contact email${req?'':' (optional)'}<input type="email" name="${prefix}email" value="${esc(a.email)}" ${req}></label>
          <label class="wide">Phone with country code${req?'':' (optional)'}<input type="tel" name="${prefix}phone" value="${esc(a.phone)}" ${req}></label>`;
}
function orderRow(o,my,hub){
  const target=place(o),isPickup=picking(o);
  const next={pickup:['collecting','Start pickup'],pickupfailed:['collecting','Retry pickup'],collecting:['pickedup','Confirm pickup'],pickedup:['registered','Handed to carrier'],registered:['received','Confirm arrival'],received:['sorted','Finish sorting'],
    sorted:o.mode==='collect'?['ready','Ready for collection']:['out','Start delivery'],
    failed:['out','Retry delivery'],out:['delivered','Confirm delivery'],ready:['collected','Confirm collection']}[o.status];
  const div=document.createElement('article');
  div.className='line';
  const assignable=data.operator&&!my&&(['pickup','pickupfailed'].includes(o.status)||(o.mode==='home'&&['sorted','failed'].includes(o.status)))&&data.couriers.length;
  const price=Number.isFinite(o.offer.price)?' · '+money(o.offer.price):'';
  const driver=assignable?`<label class="space">Assigned courier<select data-assign><option value="">Hub operator</option>${data.couriers.map(c=>`<option value="${esc(c)}" ${o.assignedTo===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label>`:'';
  div.innerHTML=`<div class="between"><strong>${esc(o.carrier)} · ${esc(o.offer.service)}</strong>
   <span class="tag">${o.checkout==='pending'?'Checkout in progress':o.status==='draft'&&o.pickup&&!o.pickupApproved?'Pickup draft':labels[o.status]}</span></div>
   <p>${address(target)}</p><small>${isPickup?'Pickup · '+esc(schedule(o)):(o.mode==='collect'?'Hub collection':'Home delivery')+' · '+esc(o.slot)}${price}</small>
   <small>${esc(o.tracking||o.id)}</small>${o.checkoutMode==='test'?'<strong class="warn">Test only · No valid postage</strong>':''}
   ${['failed','pickupfailed'].includes(o.status)?`<p class="warn">${esc(o.history.at(-1)?.reason)}</p>`:''}
   ${isPickup&&!my&&!data.practice?`<a class="order-ref" href="tel:${esc(o.pickup.phone)}">Call sender · ${esc(o.pickup.phone)}</a>`:''}
   ${o.pickupApproved&&o.status==='draft'?'<p class="kicker">Pickup approved. Register your label to schedule collection.</p>':''}
   ${driver}<div class="row space"><button class="${o.status==='draft'?'primary':'light'}" data-view>
   ${o.status==='draft'?(data.practice?'Review test shipment':o.checkout?'Review checkout':o.pickup&&!o.pickupApproved?'Review pickup':'Review & buy label'):o.handoffCode&&my?'View handoff code':'Parcel details'}</button>
   ${!my&&next?`<button data-next>${next[1]}</button>`:o.status==='draft'&&!o.checkout?'<button class="link" data-cancel>Cancel draft</button>':''}
   ${o.status==='requested'&&!my?'<button data-approve>Approve pickup</button>':''}
   ${o.status==='requested'?'<button class="link" data-reject>Cancel request</button>':''}
   ${o.pickup&&!o.checkout?.includes('pending')&&['requested','draft','pickup','pickupfailed'].includes(o.status)&&(my||data.operator)?'<button class="link" data-reschedule>Reschedule</button>':''}
   ${!my&&['out','collecting'].includes(o.status)?'<button class="link" data-fail>Report an issue</button>':''}
   ${!my&&!hub&&!data.practice?`<a href="https://www.google.com/maps/dir/?api=1&destination=${target.lat},${target.lng}&travelmode=bicycling" target="_blank" rel="noreferrer">Directions</a>`:''}</div>`;
  div.querySelector('[data-view]').onclick=()=>review(o);
  const approval=div.querySelector('[data-approve]');
  if(approval)approval.onclick=()=>save({action:'approvePickup',id:o.id,revision:o.revision});
  const reschedule=div.querySelector('[data-reschedule]');
  if(reschedule)reschedule.onclick=()=>changeDate(o);
  const select=div.querySelector('[data-assign]');
  if(select)select.onchange=()=>{
    const courier=select.value;select.value=o.assignedTo||'';
    modal('Assign this parcel?',`<p>${address(target)}</p><p>${esc(courier||'Hub operator')}</p><button class="fill primary" id="assign">Confirm assignment</button>`);
    $('#assign').onclick=()=>save({action:'assign',id:o.id,revision:o.revision,courier});
  };
  const act=div.querySelector('[data-next], [data-cancel], [data-reject]');
  if(act)act.onclick=()=>{
    const code=o.requiresCode&&['delivered','collected','pickedup'].includes(next?.[0]);
    modal(act.textContent,`<p class="space">${address(target)}</p><p>${esc(o.tracking||o.id)}</p>
      <form id="handoff" class="space">${code?input('code',isPickup?'Six-digit code from the sender':'Six-digit code from the recipient','','autocomplete="off" inputmode="numeric" pattern="[0-9]{6}" maxlength="6"'):''}
      <button class="primary fill">${act.textContent}</button></form>`);
    $('#handoff').onsubmit=e=>{e.preventDefault();change(o,next?.[0]||'cancelled',undefined,{code:e.target.elements.code?.value})};
  };
  const report=div.querySelector('[data-fail]');
  if(report)report.onclick=()=>{
    modal(isPickup?'Pickup attempt':'Delivery attempt',`<p>${address(target)}</p><form id="issue" class="space"><label>What happened?<select name="reason">
      <option>${isPickup?'Sender':'Recipient'} unavailable</option><option>Unable to access the building</option><option>Address needs confirmation</option>
      <option>Handoff code unavailable</option><option>Parcel damaged</option></select></label>
      <button class="fill primary">Record attempt</button></form>`);
    $('#issue').onsubmit=e=>{e.preventDefault();change(o,isPickup?'pickupfailed':'failed',undefined,{reason:e.target.elements.reason.value})};
  };
  return div;
}
function safeLink(url) {
  try{const parsed=new URL(url);return parsed.protocol==='https:'?esc(parsed.href):''}catch{return ''}
}
function review(o){
  if(data.practice && o.mine && o.status==='draft'){
    const target=o.pickup?'The pickup will appear in the test courier’s Pickups tab. Open My parcels to see your pickup code.':
      o.mode==='home'?'The test hub will sort this parcel and send it to the test courier’s Deliveries tab.':'This parcel will be ready for collection at the test hub.';
    modal('Review test shipment',`
      <p>${esc(o.carrier)} · ${esc(o.offer.service)} · ${money(o.offer.price)} estimated postage</p>
      <p class="quoted-parcel">${parcelDescription(o.parcel)}</p>
      ${o.pickup?`<div class="tile"><h3>Pickup</h3><p>${address(o.from)}</p><small>${esc(schedule(o))}</small></div>`:''}
      <div class="tile"><h3>${o.mode==='home'?'Home delivery':'Hub collection'}</h3><p>${address(o.to)}</p><small>${esc(o.slot)}</small></div>
      <p>${target} No charge or real shipment.</p>
      <button id="simulate" class="primary fill">${o.pickup?'Request test pickup':'Simulate drop-off'}</button>`);
    $('#simulate').onclick=()=>save({action:o.pickup?'requestPickup':'simulateDropoff',id:o.id,revision:o.revision},()=>{
      render();notice(o.pickup?'Test pickup assigned.':'Test parcel sorted.');
    });
    return;
  }
  if(o.status==='draft'&&!o.checkout){
    externalReview(o);
    if(o.pickup){
      const summary=document.createElement('section');summary.className='tile';
      summary.innerHTML=`<h3>${o.pickupApproved?'Pickup approved':'Sender pickup'}</h3><p>${address(o.from)}</p><small>${esc(schedule(o))}</small>
       ${!o.pickupApproved?`<p>Send your preferred window to the team. Once approved, add your label to release the pickup for dispatch.</p><button id="askPickup" class="primary fill">Request pickup</button>`:'<small>Attach your label before collection.</small>'}`;
      dialog.querySelector('.tile').after(summary);
      if($('#askPickup'))$('#askPickup').onclick=()=>save({action:'requestPickup',id:o.id,revision:o.revision},()=>{render();notice('Request sent. Check My parcels for approval.')});
    }
    if((!o.pickup||o.pickupApproved)&&data.checkoutMode&&(o.hub||data.hub)&&o.from.email&&o.from.phone){
      const ext=$('#copy')?.parentElement;
      if(!ext)return;
      const area=document.createElement('div');area.className='tile';
      area.innerHTML=`<h3>${data.checkoutMode==='test'?'Test checkout · no real postage':'Buy postage with HAMMony'}</h3>
        <p>Request available rates from Shippo using your sender details, the hub address and parcel measurements. Review the price before paying.</p>
        <button id="rates" class="primary fill">Check available rates</button><div id="options"></div>`;
      ext.before(area);
      const other=document.createElement('details');
      other.innerHTML='<summary>Buy directly from the carrier instead</summary>';
      const buy=ext.nextElementSibling,note=buy.nextElementSibling,form=$('#register');
      ext.before(other);other.append(ext,buy,note,form);
      $('#rates').onclick=()=>onlineRates(o);
    }
    return;
  }
  const offer=o.checkoutOffer||o.offer;
  const check=o.handoffCode?`<div class="tile"><h3>${picking(o)?'Pickup code':'Handoff code'}</h3><strong class="price">${esc(o.handoffCode)}</strong>
    <p>${picking(o)?'Give this code to the courier when handing over the parcel.':'Share with the recipient. Give this code to the courier or hub staff only when receiving the parcel.'}</p></div>`:'';
  modal(esc(offer.carrier||o.carrier)+' · '+esc(offer.service),`
    ${o.checkoutMode==='test'?'<p class="warn">Test checkout. No usable shipping label.</p>':''}
    <p>${esc(o.tracking||o.id)}</p>
    ${o.parcel ? `<p class="quoted-parcel">${parcelDescription(o.parcel)}</p>` : ''}
    ${picking(o)?`<div class="tile"><h3>Sender pickup</h3><p>${address(o.from)}</p><small>${esc(schedule(o))}</small></div>`:''}
    ${o.to?`<div class="tile"><h3>Recipient</h3><p>${address(o.to)}</p><small>${o.mode==='home'?'Home delivery':'Hub collection'} · ${esc(o.slot)}</small></div>`:''}
    ${check}${data.practice&&o.mine&&o.status==='ready'?'<button id="simulateCollection" class="primary fill">Simulate hub collection</button>':''}<section id="payment"></section>
    ${o.mine&&o.checkout==='paid'?'<button class="fill primary" id="label">Get shipping label</button><button class="link space" id="track">Check carrier tracking</button><div id="tracking"></div>':''}
    ${o.history.map(a=>`<div class="line"><div class="between"><strong>${labels[a.status]||esc(a.status)}</strong><small>${new Date(a.at).toLocaleString('en-GB')}</small></div>
    ${a.reason?`<small>${esc(a.reason)}</small>`:''}${a.proof==='code'?'<small>Handoff code verified</small>':''}</div>`).join('')}`);
  if($('#simulateCollection'))$('#simulateCollection').onclick=()=>change(o,'collected',undefined,{code:o.handoffCode});
  if(o.checkout==='pending'&&o.mine)resolveCheckout(o);
  if($('#label'))$('#label').onclick=()=>resolveCheckout(o);
  if($('#track'))$('#track').onclick=()=>runTask($('#track'),async()=>{
    const result=await request({action:'track',id:o.id});
    $('#tracking').innerHTML=`<p>${esc(result.status)} · ${esc(result.details||'No further details yet.')}</p>
      ${result.eta?`<small>Estimated arrival: ${esc(result.eta)}</small>`:''}
      ${safeLink(result.url)?`<a target="_blank" rel="noreferrer" href="${safeLink(result.url)}">View carrier updates</a>`:''}`;
  });
}


async function runTask(button,action){
  if(button.disabled)return;
  button.disabled=true;
  const label=button.textContent;
  button.textContent='Checking…';
  const problem=$('#problem');
  if(problem)problem.textContent='';
  try {await action()}catch(error){if(problem?.isConnected)problem.textContent=error.message;else notice(error.message)}
  finally{button.disabled=false;button.textContent=label}
}
function stripeCheckout(url){
  if(!url||new URL(url).origin!=='https://checkout.stripe.com')throw Error('Checkout is unavailable. Reopen this parcel.');
  location.assign(url);
}
async function onlineRates(o){
  const area=$('#options');
  await runTask($('#rates'),async()=>{
    const result=await request({action:'liveRates',id:o.id});
    if(!area.isConnected)return;
    area.innerHTML=`<small>Choose the service to buy. This replaces the earlier estimate. Prices cover postage to the hub.</small>`+
      result.rates.map((item,i)=>`<div class="line"><strong>${esc(item.carrier)} · ${esc(item.service)}</strong>
        <small>${item.days!=null?esc(item.days)+' estimated days to the hub':'Delivery date unavailable'}</small>
        <button class="fill" data-online="${i}">${result.mode==='test'?'Test payment':'Continue to Stripe'} · ${money(item.price)}</button></div>`).join('');
    area.querySelectorAll('button').forEach(button=>button.onclick=()=>runTask(button,async()=>{
      const offer=result.rates[Number(button.dataset.online)];
      const checkout=await request({action:'pay',id:o.id,rateId:offer.id}).catch(async error=>{await request();const saved=data.orders.find(item=>item.id===o.id);if(saved?.checkout==='pending'){dialog.close();render();review(saved)}throw error});
      stripeCheckout(checkout.url);
    }));
  });
}
async function resolveCheckout(o,action='fulfil',n=0){
  const area=$('#payment');
  if(!area||!dialog.open)return;
  const marker=document.createElement('p');marker.className='space';marker.textContent='Checking payment and label…';
  area.replaceChildren(marker);
  try{
    const result=await request({action,id:o.id});
    if(!marker.isConnected||!dialog.open)return;
    if(result.status==='registered'){
      if(o.checkout!=='paid'){await request();render()}
      if(!marker.isConnected)return;
      area.innerHTML=`<div class="tile"><h3>${o.checkoutMode==='test'?'Test label':'Postage purchased'}</h3>
        <p>Tracking: ${esc(result.tracking)}</p>
        ${safeLink(result.labelUrl)?`<a class="btn primary fill" href="${safeLink(result.labelUrl)}" rel="noreferrer" target="_blank">Open shipping label</a>`:'<p>Label unavailable. Reopen this parcel.</p>'}
        <small>${o.checkoutMode==='test'?'Test label only. Do not send this parcel.':o.pickup?'Attach the label and have your pickup code ready for the courier.':'Attach the label and drop off your parcel with '+esc(o.checkoutOffer?.carrier||o.carrier)+'.'}</small></div>`;
    }else if(result.status==='unpaid'){
      area.innerHTML=`<div class="tile"><h3>Payment incomplete</h3><p>${esc(o.checkoutOffer.carrier)} · ${money(o.checkoutOffer.price)} to the hub</p><button class="primary fill" id="resume">Return to Stripe</button><button class="link space" id="abandon">Close unpaid checkout</button></div>`;
      $('#resume').onclick=()=>stripeCheckout(result.url);
      $('#abandon').onclick=()=>resolveCheckout(o,'abandon');
    }else if(['expired','refunded'].includes(result.status)){
      dialog.close();await request();render();notice(result.status==='expired'?'Checkout closed. Reopen the draft to choose postage.':'Label purchase failed. Your refund has been requested.');
    }else{
      marker.textContent='Processing your order. You can reopen this parcel to check progress.';
      if(n<5)setTimeout(()=>{if(marker.isConnected&&dialog.open)resolveCheckout(o,'fulfil',n+1)},6000);
    }
  }catch(error){if(marker.isConnected)marker.textContent=error.message}
}
function handleReturn(){
  const url=new URL(location.href);
  const id=url.searchParams.get('paid')||url.searchParams.get('cancel');
  if(!id)return;
  history.replaceState(null,'',location.pathname+'#orders');
  const order=data.orders.find(o=>o.id===id&&o.mine);
  if(order)review(order);
}

function changeDate(o){
 modal('Reschedule pickup',`<p>${address(o.from)}</p><form id="reschedule">${scheduleFields(o.pickup)}<small>Changing the time sends the pickup back to dispatch.</small><button class="fill primary">Save pickup time</button></form>`);
 $('#reschedule').onsubmit=e=>{e.preventDefault();save({action:'reschedule',id:o.id,revision:o.revision,...Object.fromEntries(new FormData(e.target))})};
}
