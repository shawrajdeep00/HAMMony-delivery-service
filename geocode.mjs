// Local, house-level lookup. Only an unambiguous exact match can be used
// for dispatch. Suggested corrections always need an explicit selection.
const hammPostal = /^590(?:63|65|67|69|71|73|75|77)$/;
const testIndexes = new WeakMap();
let assetIndex;

function streetKey(text) {
  return text.normalize('NFC').toLowerCase()
    .replace(/ß/g,'ss').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')
    .normalize('NFD').replace(/[\p{M}\s.'’\p{Pd}]/gu,'').replace(/str$/,'strasse');
}

function makeIndex(data) {
  const index = new Map();
  for (const [zip,streets] of Object.entries(data)) {
    if (!hammPostal.test(zip) || typeof streets !== 'object') throw Error('Invalid Hamm street data');
    for (const [street,houses] of Object.entries(streets)) {
      if (!houses || typeof houses !== 'object' || Array.isArray(houses)) throw Error('Invalid Hamm building data');
      const key = streetKey(street);
      if (!index.has(key)) index.set(key,[]);
      index.get(key).push({zip,street,houses});
    }
  }
  if (!index.size) throw Error('Empty Hamm address index');
  return index;
}

async function loadIndex(env,origin) {
  if (env.HAMM_DATA) {
    if (!testIndexes.has(env.HAMM_DATA)) testIndexes.set(env.HAMM_DATA,makeIndex(env.HAMM_DATA));
    return testIndexes.get(env.HAMM_DATA);
  }
  // Keep the parsed street index in this isolate, never a request, a pending
  // promise or an error. A failed asset read can be retried on the next call.
  if (!assetIndex) {
    const response = await env.ASSETS.fetch(new Request(new URL('/data/hamm.json',origin)));
    if (!response.ok) throw Error('Hamm address file unavailable');
    assetIndex = makeIndex(await response.json());
  }
  return assetIndex;
}

// Small, bounded edit distances are for typo suggestions only. Compare stems
// so the very common "straße" suffix cannot dominate a short street name.
function distance(a,b,limit) {
  if (Math.abs(a.length-b.length)>limit) return Infinity;
  const costs = Array.from({length:b.length+1},(_,i)=>i);
  for (let i=1;i<=a.length;i++) {
    let diagonal = costs[0], best = i;
    costs[0] = i;
    for (let j=1;j<=b.length;j++) {
      const above = costs[j];
      costs[j] = Math.min(above+1,costs[j-1]+1,diagonal+(a[i-1]===b[j-1]?0:1));
      diagonal = above;
      best = Math.min(best,costs[j]);
    }
    if (best>limit) return Infinity;
  }
  return costs[b.length];
}

function addressOf(row,number) {
  return {street:row.street+' '+number,zip:row.zip,city:'Hamm'};
}

function corrections(index,key,number,zip) {
  const entries = index.get(key) || [];
  const sameHouse = entries.filter(row=>Object.hasOwn(row.houses,number));
  if (sameHouse.length) return sameHouse.slice(0,3).map(row=>addressOf(row,number));

  const choices = [];
  const base = parseInt(number,10);
  for (const row of entries) {
    for (const candidate of Object.keys(row.houses)) {
      const diff = Math.abs(parseInt(candidate,10)-base);
      if (diff === 0 || (row.zip === zip && diff <= 4)) {
        choices.push({score:diff+(row.zip===zip?0:0.5),address:addressOf(row,candidate)});
      }
    }
  }
  if (!entries.length) {
    const stem = key.replace(/strasse$/,'');
    const limit = stem.length >= 7 ? 2 : stem.length >= 3 ? 1 : 0;
    for (const [name,rows] of index) {
      if (!limit || name.endsWith('strasse') !== key.endsWith('strasse')) continue;
      const matching = rows.filter(row=>row.zip===zip && Object.hasOwn(row.houses,number));
      if (!matching.length) continue;
      const score = distance(stem,name.replace(/strasse$/,''),limit);
      if (score<=limit) for (const row of matching) choices.push({score,address:addressOf(row,number)});
    }
  }
  return choices.sort((a,b)=>a.score-b.score).slice(0,3).map(c=>c.address);
}

export async function locate(address,env,origin) {
  const {street,zip,city} = address || {};
  const miss = (error,suggestions=[])=>({error,suggestions});
  if (typeof city!=='string' || city.trim().toLowerCase()!=='hamm' ||
      typeof zip!=='string' || !hammPostal.test(zip.trim())) {
    return miss('Enter a Hamm address with a five-digit Hamm postcode.');
  }
  if (typeof street!=='string' || street.length>150 || /[\u0000-\u001f\u007f]/.test(street)) {
    return miss('Enter the street name and house number.');
  }
  const parts = street.trim().match(/^([\p{L}][\p{L}\p{M}\p{Zs}.'’\p{Pd}]*),?\s*(\d{1,4})\s*([a-zA-Z]?)$/u);
  if (!parts || !Number(parts[2])) return miss('Enter one street name and house number, including any letter.');
  const key = streetKey(parts[1]);
  const number = String(Number(parts[2])) + parts[3].toLowerCase();
  const postal = zip.trim();
  const index = await loadIndex(env,origin);
  const matches = (index.get(key) || []).filter(row=>row.zip===postal && Object.hasOwn(row.houses,number));
  if (matches.length!==1) {
    return miss('Address not found. Check the street, house number and postcode in Hamm.',
      corrections(index,key,number,postal));
  }
  const row = matches[0], [lat,lng] = row.houses[number];
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat<51.55 || lat>51.77 || lng<7.65 || lng>8.04) {
    throw Error('Invalid Hamm coordinates');
  }
  return {...addressOf(row,number),lat,lng};
}
