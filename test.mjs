import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from './database.mjs';
import { api } from './api.mjs';
import { account } from './accounts.mjs';
import { pickupDay } from './commerce.mjs';
import { quotes } from './dist/rates.js';
const {DB,sqlite}=openDatabase();
const origin='http://127.0.0.1:4189', operator='operator@localhost.invalid';
const env={DB,OPERATOR_EMAIL:operator}
env.HAMM_DATA=JSON.parse(readFileSync(new URL('./dist/data/hamm.json',import.meta.url),'utf8'))
let n=0
globalThis.fetch=async()=>{throw Error('Network disabled for integration checks')}
const clients={}
function client(id,isOwner=false){
  let cookie=''
  const name='QA '+id
  const email=isOwner?operator:id+'@example.invalid'
  const password='Local-check-'+crypto.randomUUID()
  const send=async(path,body,status=200,extra={})=>{
    const headers={'origin':origin,'content-type':'application/json','sec-fetch-site':'same-origin','cf-connecting-ip':'192.0.2.'+(Object.keys(clients).indexOf(id)+1)}
    if(process.argv.includes('--preview')) delete headers['cf-connecting-ip']
    Object.assign(headers,extra)
    if(cookie)headers.cookie=cookie
    const req=new Request(origin+path,{headers,method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
    const res=await(path==='/api'||path==='/geocode'?api:account)(req,env)
    if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
    const json=await res.json();n++
    const expected=Array.isArray(status)?status:[status]
    assert(expected.includes(res.status),id+' '+path+' '+(body?.action||'GET')+' '+(body?.status||'')+': '+res.status+' '+(json.error||'')+' (expected '+status+')')
    return json
  }
  const auth=(...a)=>send('/account',...a), parcel=(...a)=>send('/api',...a)
  return clients[id]={name,email,auth,parcel,geocode:(...args)=>send('/geocode',...args),
    setup:(token,expected=200)=>auth({action:'reset',token,password},expected),
    register:(token,expected=200)=>auth({action:'register',name,email,password,token},expected),
    login:(token,expected=200)=>auth({action:'login',email,password,token},expected),
    logout:()=>auth({action:'logout'}),
    order:async id=>(await parcel()).orders.find(o=>o.id===id),
    invite:(person,role)=>auth({action:'invite',email:person.email,role}),
    advance:async(id,status,extra={},expected=200)=>{const {revision}=await clients[id]?.order?.(id)||await parcel().then(p=>p.orders.find(o=>o.id===id))||{};return parcel({action:'update',id,status,revision,...extra},expected)},
    action:async(id,action,extra={},expected=200)=>{const {revision}=await parcel().then(p=>p.orders.find(o=>o.id===id))||{};return parcel({action,id,revision,...extra},expected)},
  }
}
const owner=client('boss',true),a=client('sender'),b=client('other'),r=client('rider'),s=client('worker')
if(process.argv.includes('--preview'))for(const c of [a,b,r,s])await c.logout()
assert.equal((await owner.auth()).user,null)
await owner.auth({action:'owner'},400)
await owner.register(undefined,409)
const setupToken=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')
env.OWNER_SETUP_HASH=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(setupToken))).toString('hex')
env.OWNER_SETUP_UNTIL=Date.now()-1
await owner.setup(setupToken,400)
env.OWNER_SETUP_UNTIL=Date.now()+60000
assert.equal((await owner.setup(setupToken)).owner,true)
await owner.setup(setupToken,400)
await owner.login()
assert.equal((await owner.auth()).user.role,'owner')
assert.equal((await a.auth()).user,null)
await a.parcel(undefined,401)
assert.equal((await a.register()).user.role,'customer')
assert.equal((await a.logout()).user,null)
await a.parcel(undefined,401)
await a.auth({action:'login',email:a.email,password:'This is an invalid password.'},[400,401])
assert.equal((await a.login()).user.role,'customer')
assert.equal((await b.register()).user.role,'customer')
await b.auth({action:'invite',role:'staff',email:s.email},403)
for(const person of [s,r]){
  const role=person===s?'staff':'courier'
  const invite=await owner.invite(person,role)
  const token=new URL(invite.inviteUrl,origin).hash.split('=')[1]
  assert(token)
  const onboard=await person.register(token)
  assert.equal(onboard.user.role,role)
  await person.logout()
  assert.equal((await person.login()).user.role,role)
  assert.equal((await person.parcel()).role,role)
  await person.auth({action:'invite',role:'staff',email:a.email},403)
}
assert((await s.parcel()).couriers.includes(r.email))
const hub={name:'Local QA hub',street:'Team Test 1',zip:'59065',city:'Hamm',email:'qa-hub@example.invalid',phone:'+491234567890'}
const destination={name:'QA recipient',street:'Ostenallee 12 A',zip:'59063',city:'Hamm'}
const sender={name:'QA sender',street:'Theodor Heuss Platz 16',zip:'59065',city:'Hamm',email:a.email,phone:'+491234567891'}
const resolvedFrom={street:'Theodor-Heuss-Platz 16',zip:'59065',city:'Hamm',lat:51.677311,lng:7.821631}
const resolvedTo={street:'Ostenallee 12a',zip:'59063',city:'Hamm',lat:51.683697,lng:7.828773}
const wrongPostcode={...sender,zip:'59063'}
const guest=client('anonymous-lookup')
await guest.geocode(destination,401)
await a.geocode(undefined,405)
await a.geocode(destination,403,{origin:'https://example.invalid'})
await a.geocode(destination,403,{'sec-fetch-site':'cross-site'})
await a.geocode(destination,415,{'content-type':'text/plain'})
assert.deepEqual(await a.geocode(sender),resolvedFrom)
assert.deepEqual(await a.geocode(destination),resolvedTo)
const mismatch=await a.geocode(wrongPostcode,404)
assert.deepEqual(mismatch.suggestions,[{street:resolvedFrom.street,zip:resolvedFrom.zip,city:'Hamm'}])
assert(!('lat' in mismatch))
await a.geocode({...destination,street:'Missing street 999'},404)
const dates=Array.from({length:18},(_,i)=>new Date(Date.now()+(i+1)*86400000).toISOString().slice(0,10)).filter(pickupDay)
const pickup={date:dates[1],window:'09:00–12:00',phone:sender.phone}
const input={action:'create',parcel:{length:30,width:20,height:10,weight:2},carrier:'DPD',kind:'send',mode:'home',slot:'Any time',from:sender,to:destination,pickup}
for(const person of [a,s,r])await person.parcel({action:'configure',hub},403)
await a.parcel(input,403,{origin:'https://example.invalid','sec-fetch-site':'cross-site'})
// Client coordinates cannot rescue an unknown address or redirect dispatch.
await a.parcel({...input,from:wrongPostcode,pickup:{...pickup,lat:resolvedFrom.lat,lng:resolvedFrom.lng}},422)
await a.parcel({...input,to:{...destination,street:'Missing street 999',lat:resolvedTo.lat,lng:resolvedTo.lng}},422)
const forged=(await a.parcel({...input,pickup:{...pickup,lat:51.67,lng:7.82},to:{...destination,lat:0,lng:0}})).orders[0]
assert.deepEqual(forged.pickup,{...pickup,lat:resolvedFrom.lat,lng:resolvedFrom.lng})
assert.deepEqual(forged.to,{...resolvedTo,name:destination.name})
await a.advance(forged.id,'cancelled')
// A self drop-off can originate outside Hamm. Only the recipient is geocoded.
const outside={...sender,street:'QA sender road 1',zip:'10115',city:'Berlin'}
await a.parcel({...input,from:outside},400)
const drop=(await a.parcel({...input,from:outside,pickup:null})).orders[0]
assert.deepEqual(drop.from,outside)
assert.equal(drop.pickup,null)
assert.deepEqual(drop.to,{...resolvedTo,name:destination.name})
await a.advance(drop.id,'cancelled')
const draft=(await a.parcel(input)).orders[0]
assert.equal(draft.from.street,resolvedFrom.street)
assert.deepEqual(draft.pickup,{...pickup,lat:resolvedFrom.lat,lng:resolvedFrom.lng})
assert.deepEqual(draft.to,{...resolvedTo,name:destination.name})
const id=draft.id
assert.equal(draft.status,'draft')
assert.equal(await owner.order(id),undefined)
for(const c of [b,r,s])assert.equal(await c.order(id),undefined)
await b.parcel({action:'update',id,revision:draft.revision,status:'cancelled'},[403,404])
await a.advance(id,'registered',{tracking:'LOCAL-QA-001'},409)
await a.action(id,'requestPickup')
assert.equal((await s.order(id)).status,'requested')
assert.equal(await b.order(id),undefined)
await s.action(id,'approvePickup',{},409)
await owner.parcel({action:'configure',hub})
assert.equal((await a.parcel()).hub.phone,undefined)
await s.action(id,'reschedule',{date:dates[2],window:'12:00–15:00'})
await s.action(id,'approvePickup')
assert.equal((await a.order(id)).pickupApproved,true)
await a.advance(id,'registered',{tracking:'LOCAL-QA-001'})
assert.equal((await a.order(id)).status,'pickup')
await b.parcel({action:'assign',id,courier:r.email},403)
await s.action(id,'assign',{courier:r.email})
const task=await r.order(id)
assert.equal(task.from.phone,pickup.phone)
assert.equal(task.from.lat,resolvedFrom.lat)
assert.equal(task.from.lng,resolvedFrom.lng)
for(const k of ['handoffCode','to','labelUrl'])assert.equal(task[k],undefined)
await r.advance(id,'collecting')
await r.advance(id,'pickupfailed',{reason:'No answer'})
await a.action(id,'reschedule',{date:dates[3],window:'15:00–18:00'})
assert.equal(await r.order(id),undefined)
await s.action(id,'assign',{courier:r.email})
await r.advance(id,'collecting')
const pin=(await a.order(id)).handoffCode
assert.match(pin,/^\d{6}$/)
await r.advance(id,'pickedup',{code:pin==='000000'?'111111':'000000'},[400,403])
await r.advance(id,'pickedup',{code:pin})
assert.equal((await a.order(id)).handoffCode,undefined)
await r.advance(id,'registered')
assert.equal(await r.order(id),undefined)
await s.advance(id,'received')
await s.advance(id,'sorted')
await s.action(id,'assign',{courier:r.email})
const stop=await r.order(id)
assert.equal(stop.to.name,destination.name)
assert.deepEqual(stop.to,{...resolvedTo,name:destination.name})
for(const k of ['from','pickup','handoffCode'])assert.equal(stop[k],undefined)
await r.advance(id,'out')
await r.advance(id,'delivered',{code:(await a.order(id)).handoffCode})
assert.equal(await r.order(id),undefined)
assert.equal((await a.order(id)).status,'delivered')
assert.equal((await a.order(id)).handoffCode,undefined)
// Deliver another parcel directly to the hub. A courier may also send
// their own parcels, but cannot be assigned to deliver them.
const own=(await r.parcel({...input,pickup:null})).orders.find(o=>o.mine)
await r.advance(own.id,'registered',{tracking:'LOCAL-QA-002'})
await s.advance(own.id,'received')
await s.advance(own.id,'sorted')
await s.action(own.id,'assign',{courier:r.email},409)
const collect=(await a.parcel({...input,pickup:null,mode:'collect'})).orders[0]
await a.advance(collect.id,'registered',{tracking:'LOCAL-QA-003'})
await s.advance(collect.id,'received')
await s.advance(collect.id,'sorted')
await s.advance(collect.id,'ready')
await s.advance(collect.id,'collected',{code:(await a.order(collect.id)).handoffCode})
assert.equal((await a.order(collect.id)).status,'collected')

// Two ordinary local accounts become the isolated practice pair by account ID.
// Keep a real courier signed in and a real parcel sorted while testing isolation.
const shopper=client('practice-sender'),driver=client('practice-driver')
for(const person of [shopper,driver]){
  if(process.argv.includes('--preview'))await person.logout()
  await person.register()
}
env.PRACTICE_CUSTOMER_ID=(await shopper.auth()).user.id
env.PRACTICE_COURIER_ID=(await driver.auth()).user.id
assert.notEqual(env.PRACTICE_CUSTOMER_ID,env.PRACTICE_COURIER_ID)
// Enable checkout for the real workspace only. Network requests remain disabled.
Object.assign(env,{CHECKOUT_MODE:'test',STRIPE_SECRET_KEY:'sk_test_offline',SHIPPO_API_KEY:'shippo_test_offline'})
const realWorkspace=await s.parcel()
assert.equal(realWorkspace.checkoutMode,'test')
assert.equal(realWorkspace.hub.street,hub.street)
assert(!realWorkspace.couriers.includes(driver.email))
assert.equal((await a.auth()).user.practice,false)
const realStop=await r.order(own.id)
assert.equal(realStop.status,'sorted')
for(const [person,role] of [[shopper,'customer'],[driver,'courier']]){
  await person.logout()
  const {user}=await person.login()
  assert.equal(user.role,role)
  assert.equal(user.practice,true)
  const workspace=await person.parcel()
  assert.equal(workspace.role,role)
  assert.equal(workspace.practice,true)
  assert.equal(workspace.hub,null)
  assert.equal(workspace.checkoutMode,null)
  assert.deepEqual(workspace.orders,[])
  await person.auth({action:'invite',email:b.email,role:'staff'},403)
  await owner.auth({action:'invite',email:person.email,role:'courier'},400)
  await person.parcel({action:'configure',hub},403)
  await person.parcel({action:'update',id:own.id,revision:realStop.revision,status:'out'},[403,404])
}
assert.equal((await r.order(own.id)).revision,realStop.revision)
await s.action(own.id,'assign',{courier:driver.email},[400,403,409])

// A stale price for a light parcel must not buy the heavier parcel's label.
const sampleInput={...input,carrier:'DHL',from:{...sender,email:shopper.email},
  parcel:{length:41.5,width:25,height:12.5,weight:8.5}}
const samplePrice=parcel=>quotes(parcel).find(o=>o.carrier===sampleInput.carrier).price
const stalePrice=samplePrice({...sampleInput.parcel,weight:1.75})
await shopper.parcel({...sampleInput,price:stalePrice},409)
await shopper.parcel({...sampleInput,parcel:{...sampleInput.parcel,weight:31.51}},400)
await shopper.parcel({...sampleInput,parcel:{...sampleInput.parcel,length:120.1}},400)
const price=samplePrice(sampleInput.parcel)
const created=await shopper.parcel({...sampleInput,price})
assert.equal(created.orders.length,1)
const sample=created.orders[0],sampleId=sample.id
assert.equal(sample.status,'draft')
assert.deepEqual(sample.parcel,sampleInput.parcel)
assert.equal(sample.offer.price,price)
assert.equal(sample.offer.maxWeight,10)
assert.equal(await driver.order(sampleId),undefined)
for(const person of [shopper,driver]){
  for(const action of ['liveRates','pay','fulfil','track','abandon']){
    await person.parcel({action,id:sampleId,revision:sample.revision},403)
  }
}
async function assertPracticeIsolation(status,next){
  const parcel=await shopper.order(sampleId)
  assert.equal(parcel.status,status)
  for(const person of [owner,s,r,a]){
    assert.equal(await person.order(sampleId),undefined)
    if(next)await person.parcel({action:'update',id:sampleId,revision:parcel.revision,status:next},[403,404])
  }
  if(next)await s.parcel({action:'assign',id:sampleId,revision:parcel.revision,courier:r.email},[403,404])
  assert.equal((await shopper.order(sampleId)).revision,parcel.revision)
}
await shopper.action(sampleId,'requestPickup')
await assertPracticeIsolation('pickup','collecting')
const samplePickup=await driver.order(sampleId)
assert.equal(samplePickup.assigned,true)
assert.equal(samplePickup.from.phone,pickup.phone)
for(const key of ['to','handoffCode','labelUrl'])assert.equal(samplePickup[key],undefined)
const pickupCode=(await shopper.order(sampleId)).handoffCode
assert.match(pickupCode,/^\d{6}$/)
await driver.advance(sampleId,'collecting')
await driver.advance(sampleId,'pickedup',{code:pickupCode==='000000'?'111111':'000000'},[400,403])
await driver.advance(sampleId,'pickedup',{code:pickupCode})
assert.equal((await shopper.order(sampleId)).handoffCode,undefined)
await driver.advance(sampleId,'registered')
await assertPracticeIsolation('sorted','out')
const sampleStop=await driver.order(sampleId)
assert.equal(sampleStop.assigned,true)
assert.equal(sampleStop.to.name,destination.name)
for(const key of ['from','pickup','handoffCode'])assert.equal(sampleStop[key],undefined)
await driver.advance(sampleId,'out')
const deliveryCode=(await shopper.order(sampleId)).handoffCode
assert.match(deliveryCode,/^\d{6}$/)
// Random codes may coincide, so only check replay when the two strings differ.
if(pickupCode!==deliveryCode)await driver.advance(sampleId,'delivered',{code:pickupCode},[400,403])
await driver.advance(sampleId,'delivered',{code:deliveryCode})
await assertPracticeIsolation('delivered')
assert.equal((await shopper.order(sampleId)).handoffCode,undefined)
assert.equal(await driver.order(sampleId),undefined)
assert.equal((await r.order(own.id)).revision,realStop.revision)

// Drop-off and collection also work without any live hub or external call.
const counter=(await shopper.parcel({...sampleInput,mode:'collect',pickup:null})).orders[0]
await a.action(id,'simulateDropoff',{},403)
await shopper.action(counter.id,'simulateDropoff')
assert.equal((await shopper.order(counter.id)).status,'ready')
assert.equal(await driver.order(counter.id),undefined)
await shopper.advance(counter.id,'collected',{code:(await shopper.order(counter.id)).handoffCode})
assert.equal((await shopper.order(counter.id)).status,'collected')
assert.equal(await owner.order(counter.id),undefined)
const home=(await shopper.parcel({...sampleInput,pickup:null})).orders[0]
await shopper.action(home.id,'simulateDropoff')
assert.equal((await driver.order(home.id)).status,'sorted')
assert.equal(await s.order(home.id),undefined)

const active=(await owner.auth()).team.find(t=>t.email===r.email)
assert(active)
await owner.auth({action:'revoke',id:active.id})
const revoked=(await r.auth()).user
assert(!revoked||revoked.role==='customer')
assert.equal((await b.parcel()).orders.length,0)
console.log(n,'requests passed. Client mode:',process.argv.includes('--preview')?'local preview':'isolated users', 'revoked session:',revoked?.role||'signed out')
sqlite.close()
