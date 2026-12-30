import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TOTP,Secret} from 'otpauth';
import worker from './worker.mjs';
import {createTestD1} from './test-d1.mjs';

// Use a real owner login against an isolated DB. No local dev server or live accounts.
const {db,DB}=createTestD1();
db.exec(readFileSync(new URL('./test-fixtures.sql',import.meta.url),'utf8'));
const secret=new Secret();
const env={DB,ADMIN_TOKEN:crypto.randomUUID(),ADMIN_TOTP_SECRET:secret.base32,
  ADMIN_SESSION_SECRET:crypto.randomUUID(),ADMIN_LIMIT:{limit:async()=>({success:true})}};
let session;
async function request(path,method='GET',data,token=session) {
  const response=await worker.fetch(new Request('https://local.test'+path,{
    method,headers:{Origin:'https://noooanyway.github.io','Content-Type':'application/json',
      ...(token?{Authorization:'Bearer '+token}:{})},body:data?JSON.stringify(data):undefined,
  }),env);
  return {status:response.status,body:await response.json()};
}
const signedIn=await request('/admin/login','POST',{password:env.ADMIN_TOKEN,code:new TOTP({secret}).generate()});
assert.equal(signedIn.status,200);
session=signedIn.body.session;
const date='2030-01-08';const availability=async()=>{const r=await request('/admin/availability?date='+date);assert.equal(r.status,200);return r.body.slots};
assert.equal((await request('/admin','GET',null,'senha-errada')).status,401);
assert.equal((await request('/admin/availability?date='+date,'GET',null,'errada')).status,401);
assert.equal((await request('/admin/availability?date=2030-02-30')).status,400);
assert.equal((await request('/admin/availability?date=2030-01-07')).body.slots.length,0);
let slots=await availability();assert.equal(slots.find(s=>s.time==='12:00').tables,9);assert.equal(slots.find(s=>s.time==='12:30').tables,9);assert.equal(slots.find(s=>s.time==='13:00').tables,12);
assert.equal((await request('/admin/bookings','PATCH',{id:'teste-aprovar',status:'approved'})).status,200);
assert.equal((await request('/admin/bookings','PATCH',{id:'teste-recusar',status:'rejected'})).status,200);
assert.equal((await request('/admin/bookings','PATCH',{id:'teste-cancelar',status:'cancelled'})).status,200);
slots=await availability();assert.deepEqual(slots.find(s=>s.time==='12:00').availableIds,[2,3,4,5,6,7,8,9,10,11,12]);assert.equal(slots.find(s=>s.time==='12:30').tables,11);assert.equal(slots.find(s=>s.time==='13:00').tables,12);
assert.equal((await request('/admin/bookings','PATCH',{id:'teste-recusar',status:'approved'})).status,409);
assert.equal((await request('/admin/tables','POST',{seats:2})).status,201);
slots=await availability();assert.equal(slots.find(s=>s.time==='12:00').tables,12);assert.equal(slots.find(s=>s.time==='12:00').seats,46);
assert.equal((await request('/bookings','POST',{})).status,503); // Public bookings disabled in this fixture.
assert.equal((await request('/admin/session/logout','POST',{})).status,200);
assert.equal((await request('/admin/availability?date='+date)).status,401);
db.close();
console.log('PASS: D1 local isolada; ocupacao, sobreposicao, libertacao, acesso, mesa extra e segunda-feira.');
