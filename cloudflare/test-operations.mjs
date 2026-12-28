// Local only. Exercise the deployed paths with synthetic admin identities and data.
import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {TOTP,Secret} from 'otpauth';
import {createTestD1} from './test-d1.mjs';
import {issueAdminSession,issueManagerSession} from './admin-auth.mjs';
import worker from './worker.mjs';

const {db,DB}=createTestD1();
const secret=new Secret();
const allow={limit:async()=>({success:true})};
const env={DB,ADMIN_TOTP_SECRET:secret.base32,ADMIN_SESSION_SECRET:crypto.randomUUID(),ENABLE_PUBLIC_BOOKINGS:'true',
  BOOKING_LIMIT:allow,ADMIN_LIMIT:allow};
const date='2031-01-11';
const at=iso=>mock.timers.setTime(Date.parse(iso));
const start='2031-01-11T13:15:00Z'; // 12:15 on Pico.
mock.timers.enable({apis:['Date'],now:Date.parse(start)});
const owner=await issueAdminSession(env,new TOTP({secret}).generate());
const staffId=crypto.randomUUID();
db.prepare("INSERT INTO staff_access(slot,id,name,state,credential_id,public_key) VALUES(1,?,'Ana','active','key','test')").run(staffId);
let manager=await issueManagerSession(env,staffId);
async function call(path,data,status=200,token=manager,method=data?'POST':'GET') {
  const request = new Request('https://local.test'+path,{
    headers:{Origin:'https://noooanyway.github.io',Authorization:'Bearer '+token,'Content-Type':'application/json'},
    method,body:data?JSON.stringify(data):undefined,
  });
  const response=await worker.fetch(request,env);
  const result=await response.json();
  assert.equal(response.status,status,path+' '+response.status+' '+(result.error||''));
  return result;
}
const sample={name:'Teste',date,time:'13:15',people:2,children:0,babies:0,email:'local@example.test',phone:'900000000',message:''};
const submit=(data={},status=201)=>call('/bookings',{...sample,...data},status,'');
const configure=async (patch,status=200)=>call('/admin/settings',{version:(await call('/settings')).settings.version,...patch},status,owner,'PATCH');
const byId=async id=>(await call('/admin?id='+id)).bookings[0];
const available=async (time='12:15',duration=60)=>(await call('/admin/floor?date='+date+'&time='+time+'&duration='+duration)).availableIds;
const seat=(data={},status=201)=>call('/admin/walkin',{people:2,duration:60,requestId:crypto.randomUUID(),tableIds:[1],...data},status);
const service=(id,state,previous,status=200)=>call('/admin/service',{id,state,previous},status);
const stamp=s=>Date.parse(s)/1000;
const extend=(id,duration,status=200)=>call('/admin/extend',{id,duration},status);
try {
  assert.equal((await call('/settings')).settings.pendingHours,24);
  await configure({maxDays:0},400);
  await configure({urgentAfter:5},400);
  await configure({buffer:-1},400);
  await configure({retentionDays:0},400);
  await configure({warnAfter:12});
  await configure({grace:20});
  const settings=(await call('/admin/settings',undefined,200,owner)).history[0].settings;
  assert.equal(settings.warnAfter,12);
  assert.equal(settings.grace,20);
  assert.equal(settings.retentionDays,90);
  assert.equal((await call('/availability?date='+date)).slots[0].time,'13:15');
  assert.equal((await call('/availability?date=2031-03-13')).slots.length,0);
  assert((await call('/availability?date=2031-03-12')).slots.length>0);
  await submit({date:'2031-03-13'},400);
  await submit({time:'13:00'},400);
  await call('/admin/walkin',{},401,'');
  await call('/admin/extend',{},401,'');
  await seat({tableIds:[1,1]},400);
  await seat({tableIds:[1],people:5},409);
  await seat({tableIds:[999]},409);
  await seat({duration:180},409);
  const requestId=crypto.randomUUID();
  const data={requestId,tableIds:[2,1],people:5};
  const [walkIn,copy]=await Promise.all([seat(data),seat(data)]);
  const {id}=walkIn;
  assert.equal(copy.id,id);
  await seat({...data,people:3},409);
  const record=await byId(id);
  assert.equal(record.walk_in,1);
  assert.equal(record.name,'Sem reserva');
  assert.equal(record.email,null);
  assert.equal(record.phone,'');
  assert.equal(record.created_at,stamp(start));
  assert.equal(record.time,'12:15');
  assert.equal(record.service_state,'seated');
  assert.equal(record.needs_contact,0);
  assert.equal(db.prepare('SELECT count(*) n FROM gmail_outbox').get().n,0);
  assert.deepEqual((await available()).slice(0,2),[3,4]);
  await seat({tableIds:[1]},409);
  await service(id,'arrived','seated',409);
  await call('/admin/contact',{...sample,id},409,manager,'PATCH');
  await call('/admin/assign',{id,tableIds:[3]},409,manager,'PATCH');
  await call('/admin/assign',{id,tableIds:[1,3]},200,manager,'PATCH');
  assert((await available()).includes(2));
  await configure({buffer:15});
  assert(!(await available('13:15')).includes(1));
  assert((await available('13:30')).includes(1));
  assert.equal((await extend(id,60)).duration,75);
  await extend(id,60,409);
  const later=await submit({time:'13:45',requestId:crypto.randomUUID()});
  assert.equal((await byId(later.id)).table_ids,'[1]');
  await extend(id,75,409);
  await configure({buffer:30},409);
  await service(id,'completed','seated');
  assert(!(await available('12:29')).includes(1));
  assert((await available('12:30')).includes(1));
  await seat({tableIds:[1]},409);
  await extend(id,75,409);
  assert.equal((await byId(id)).service_end,735);
  assert((await call('/admin/history?id='+id)).history.every(h=>h.actor==='Ana'));
  assert.equal(db.prepare('SELECT count(*) n FROM gmail_outbox WHERE reservation_id=?').get(id).n,0);
  const close=await seat({tableIds:[6],duration:165});
  await extend(close.id,165,409);
  const block={date,start:'13:00',end:'13:15',reason:'Teste'};
  await call('/admin/blocks',block,409);
  await service(close.id,'completed','seated');
  await call('/admin/blocks',block,201);
  assert.equal((await available()).length,0);
  await seat({tableIds:[7]},409);
  assert.equal(later.expires_at,stamp('2031-01-11T14:45:00Z'));
  const key=crypto.randomUUID();
  const next=await submit({date:'2031-01-16',requestId:key});
  assert.equal(next.expires_at,stamp('2031-01-12T13:30:00Z')); // First half-hour protected.
  db.prepare('UPDATE reservations SET expires_at=1 WHERE id=?').run(next.id);
  await submit({date:'2031-01-16',requestId:key},409);
  await call('/admin/bookings',{id:next.id,status:'approved'},409,manager,'PATCH');
  assert.equal((await byId(next.id)).status,'expired');
  // An early arrival must wait for the full cleanup interval. Once it ends,
  // the previous group's historical occupancy must not prevent seating.
  await call('/admin/bookings',{id:later.id,status:'approved'},200,manager,'PATCH');
  await service(later.id,'arrived',null);
  await service(later.id,'seated','arrived',409);
  at('2031-01-11T14:15:00Z'); // 13:15 local, after the temporary closure.
  await service(later.id,'seated','arrived');
  at('2031-01-12T03:00:00Z'); // Sunday night + 24 hours lands on closed Monday.
  manager=await issueManagerSession(env,staffId);
  await seat({tableIds:[1]},409);
  const tuesday=await submit({date:'2031-01-16'});
  assert.equal(tuesday.expires_at,stamp('2031-01-14T13:30:00Z'));
  await call('/admin/blocks',{date:'2031-01-14',start:'12:00',end:'15:00',reason:''},201);
  assert.equal((await submit({date:'2031-01-16'})).expires_at,stamp('2031-01-14T20:30:00Z'));
  at('2031-07-12T12:15:00Z'); // Summer time UTC+0.
  assert.equal((await submit({date:'2031-07-12'})).expires_at,stamp('2031-07-12T13:15:00Z'));
  console.log('PASS: regras, fuso dos Açores, expiração, entradas sem reserva, conflitos, prolongamento e limpeza.');
} finally {mock.timers.reset();db.close();}
