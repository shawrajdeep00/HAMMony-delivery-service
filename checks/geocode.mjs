import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {locate} from '../geocode.mjs';

const data = JSON.parse(readFileSync(new URL('../dist/data/hamm.json',import.meta.url),'utf8'));
const env = {HAMM_DATA:data};
const query = (street,zip='59065',city='Hamm')=>({street,zip,city});
const find = (...args)=>locate(query(...args),env);
const civic = query('Theodor-Heuss-Platz 16');

test('matches house numbers with equivalent punctuation, spaces and casing', async()=>{
  const expected = {...civic,lat:51.677311,lng:7.821631};
  for (const s of [civic.street,'  theodor heuss  platz 16  ','THEODOR‑HEUSS‑PLATZ, 16','Theodor-Heuss-Platz16']) {
    assert.deepEqual(await find(s,'59065',' HAMM '),expected);
  }
  assert.deepEqual(await find('Ostenallee 12 A','59063'),{
    ...query('Ostenallee 12a','59063'),lat:51.683697,lng:7.828773
  });
});

test('matches German umlauts, accents and street abbreviations',async()=>{
  for (const street of ['Münsterstr. 1','MÜNSTERSTRASSE 1','Muenster Str 1','Mu\u0308nsterstraße 1']) {
    assert.equal((await find(street)).street,'Münsterstraße 1');
  }
  assert.equal((await find('Welliestr. 1','59077')).street,'Welliéstraße 1');
  assert.equal((await find('Op’de Wohrt 2','59077')).street,"Op'de Wohrt 2");
});

test('offers corrections without accepting an incorrect house number, street or postcode',async()=>{
  const first = await find('Theodor-Heuss-Platz 16','59063');
  assert.deepEqual(first.suggestions,[civic]);
  const typo = await find('Theodor-Hess-Platz 16');
  assert.deepEqual(typo.suggestions[0],civic);
  const suffix = await find('Am Feuerwehrhaus 1','59077');
  assert.deepEqual(suffix.suggestions.map(a=>a.street),['Am Feuerwehrhaus 1a','Am Feuerwehrhaus 1b','Am Feuerwehrhaus 1c']);
  const cross = await find('Münsterstr. 183','59065');
  assert.deepEqual(cross.suggestions,[query('Münsterstraße 183','59073')]);
  for (const result of [first,typo,suffix,cross]) {
    assert(result.error);
    assert(!Object.hasOwn(result,'lat'));
    for (const suggestion of result.suggestions) {
      assert(!Object.hasOwn(suggestion,'lat'));
      assert(Number.isFinite((await locate(suggestion,env)).lat));
    }
  }
});

test('never fabricates coordinates or silently chooses an ambiguous street',async()=>{
  for (const address of [null,{},query('Musterstraße 12'),query('Beispielweg 47','59063'),
    {...civic,city:'Berlin'},{...civic,zip:'12345'},query('Theodor-Heuss-Platz 16-18'),
    query('Theodor-Heuss-Platz'),query('Theodor-Heuss-Platz 16?'),query('Theodor-Heuss-Platz 16 59065'),
    query('Constructor 1'),query('X'.repeat(160)+' 1')]) {
    const result = await locate(address,env);
    assert(result.error);
    assert(!Object.hasOwn(result,'lng'));
  }
  const ambiguous = {HAMM_DATA:{59065:{'A-B':{1:[51.67,7.83]},'A B':{1:[51.66,7.82]}}}};
  const match = await locate(query('A B 1'),ambiguous);
  assert(match.error);
  assert.equal(match.suggestions.length,2);
  assert(!Object.hasOwn(match,'lat'));
});

test('retries failed static reads and caches only a valid index',async()=>{
  const origin = 'https://hammony.example.invalid';
  let count=0;
  const assets = {ASSETS:{async fetch(req){
    count++;
    assert.equal(req.url,origin+'/data/hamm.json');
    assert.equal(req.method,'GET');
    if (count===1) return new Response('Retry',{status:503});
    if (count===2) return Response.json({});
    return Response.json(data);
  }}};
  await assert.rejects(locate(civic,assets,origin),/unavailable/);
  await assert.rejects(locate(civic,assets,origin),/Empty/);
  for (let i=0;i<2;i++) assert.equal((await locate(civic,assets,origin)).street,civic.street);
  assert.equal(count,3);
});

test('every official address resolves to its exact source coordinates',async()=>{
  let count=0;
  for (const [zip,streets] of Object.entries(data)) {
    for (const [street,houses] of Object.entries(streets)) {
      for (const [number,[lat,lng]] of Object.entries(houses)) {
        const address = query(street+' '+number,zip);
        assert.deepEqual(await locate(address,env),{...address,lat,lng});
        count++;
      }
    }
  }
  assert(count>43000);
  console.log(count+' official Hamm addresses checked');
});
