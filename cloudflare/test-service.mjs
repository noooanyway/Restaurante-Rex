// Synthetic requests only, against an isolated D1-compatible SQLite database.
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
mock.timers.enable({apis:['Date'],now:Date.parse('2031-01-11T13:15:00Z')}); // 12:15 Atlantic/Azores
const owner=await issueAdminSession(env,new TOTP({secret}).generate());
const staffId=crypto.randomUUID();
db.prepare("INSERT INTO staff_access(slot,id,name,state,credential_id,public_key) VALUES(1,?,'Marta','active','test','test')").run(staffId);
const manager=await issueManagerSession(env,staffId);
async function call(path,data,status=200,token=owner,method=data?'POST':'GET') {
  const response=await worker.fetch(new Request('https://local.test'+path,{
    headers:{Origin:'https://noooanyway.github.io',Authorization:'Bearer '+token,'Content-Type':'application/json'},
    method,body:data?JSON.stringify(data):undefined,
  }),env);
  const result=await response.json();
  assert.equal(response.status,status,path+' '+(result.error||''));
  return result;
}
const date='2031-01-11';
const sample={name:'Inês Pontes',date,time:'12:00',people:2,children:0,babies:0,chair:false,
  email:'local@example.test',phone:'+351 900 111 222',message:''};
const manual=(visit,status=201)=>call('/admin/manual',{...sample,...visit},status,manager);
const progress=(id,state,previous=null,status=200)=>call('/admin/service',{id,state,previous},status,manager);
const bookings=async id=>(await call('/admin?id='+id)).bookings[0];
const search=(q,filters={})=>call('/admin/search',{q,...filters},200,manager);
const available=async time=>(await call('/admin/availability?date='+date)).slots.find(s=>s.time===time)?.tables;
const config=(settings,status=200,who=owner)=>call('/admin/settings',settings,status,who,'PATCH');
try {
  db.exec('UPDATE dining_tables SET active=0 WHERE id<>1');
  const initial=(await call('/settings')).settings;
  assert.equal(initial.duration,60);
  assert.equal(await available('12:15'),1);
  const requestId=crypto.randomUUID();
  const [{id},duplicate]=await Promise.all([manual({requestId}),manual({requestId})]);
  assert.equal(id,duplicate.id);
  await manual({requestId,people:4},409);
  assert.equal((await search('ines')).total,1);
  assert.equal((await search('900111222')).total,1);
  assert.equal((await search(id.substring(0,8).toUpperCase())).total,1);
  assert.equal((await search('ines',{service:'dinner'})).total,0);
  assert.equal(await available('12:15'),0);
  assert.equal(await available('13:00'),1);
  await progress(id,'completed',null,400);
  await progress(id,'arrived');
  await progress(id,'seated',null,409);
  await progress(id,'seated','arrived');
  assert.equal((await search('',{status:'seated'})).total,1);
  assert.equal((await call('/admin/floor?date='+date+'&time=12:15')).bookings[0].service_state,'seated');
  await call('/admin/bookings',{id,status:'cancelled'},409,manager,'PATCH');
  await progress(id,'completed','seated');
  assert.equal(await available('12:15'),1);
  const second=await manual({time:'12:15'});
  await progress(id,'seated','completed',409);
  await progress(second.id,'no_show',null,409); // Initial 15-minute grace period.
  db.exec('UPDATE service_settings SET grace=0,changed_by=\'Teste\'');
  await progress(second.id,'no_show');
  assert.equal(await available('12:15'),1);
  await progress(second.id,null,'no_show');
  await progress(second.id,'no_show');
  assert.equal((await call('/admin/table-agenda?date='+date)).bookings.length,2);
  assert.equal((await call('/admin/history?id='+id)).history.every(h=>h.actor==='Marta'),true);

  const publicData={...sample,time:'13:15',requestId:crypto.randomUUID()};
  const pending=await call('/bookings',publicData,201,'');
  assert.equal((await call('/bookings',publicData,201,'')).id,pending.id);
  assert.equal((await call('/admin/alerts',undefined,200,manager)).pending.length,1);
  await call('/admin/bookings',{id:pending.id,status:'approved'},200,manager,'PATCH');
  assert.equal((await call('/admin/alerts')).pending.length,0);
  assert.equal((await call('/admin/history?id='+pending.id)).history[0].actor,'Marta');
  await progress(pending.id,'no_show',null,409);
  const modified={...initial,duration:90,closedDays:[0]};
  await config(modified,403,manager);
  await config({...modified,closedDays:[6]},409);
  await config({...modified,duration:70},400);
  await config({...modified,lunchEnd:'14:00'},409);
  const saved=(await config(modified)).settings;
  assert.equal(saved.version,2);
  await config(modified,409);
  assert.equal((await call('/admin/settings')).history[0].settings.duration,90);
  assert.equal((await bookings(pending.id)).duration,60);
  assert.equal((await call('/availability?date=2031-01-12')).slots.length,0);
  assert.ok((await call('/availability?date=2031-01-13')).slots.length>0);
  await manual({date:'2031-01-13',settingsVersion:1},409);
  const other=await manual({date:'2031-01-13'});
  assert.equal((await bookings(other.id)).duration,90);
  await manual({date:'2031-01-13',time:'13:15'},409);
  await manual({date:'2031-01-13',time:'13:30'});
  await call('/admin/blocks',{date:'2031-01-13',start:'13:00',end:'13:30',reason:'Teste'},409);
  await call('/admin/assign',{id:other.id,tableIds:[1]},200,manager,'PATCH');
  await call('/admin/edit',{id:other.id,date:'2031-01-13',time:'19:00',people:3},200,manager,'PATCH');
  await call('/admin/contact',{...sample,id:other.id,name:'Ana'},200,manager,'PATCH');
  assert.ok((await call('/admin/history?id='+other.id)).history.every(h=>h.actor==='Marta'));
  await progress(other.id,'seated',null,409);
  await call('/admin/bookings',{id:pending.id,status:'cancelled'},200,manager,'PATCH');
  db.prepare("UPDATE reservations SET service_state='seated', service_start=600, time='10:00' WHERE id=?").run(id);
  assert.equal(await available('12:15'),0,'overrun remains occupied');
  await progress(id,'completed','seated');
  assert.equal(await available('12:15'),1);
  for(let i=0;i<510;i++) db.prepare("INSERT INTO reservations(id,date,time,people,name,phone,status,table_ids) VALUES(?,?,'12:00',1,'Grupo','900000000','cancelled','[1]')").run(crypto.randomUUID(),'2033-02-03');
  assert.equal((await search('ines')).total,4);
  assert.equal((await search('grupo',{offset:500})).bookings.length,10);
  console.log('PASS: configuração, histórico, pesquisa integral, reenvio, grupos, disponibilidade, transições e conflitos.');
} finally {mock.timers.reset();db.close();}
