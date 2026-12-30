// Real signed sessions, in-memory D1 and synthetic users. No remote services.
import assert from 'node:assert/strict';
import { Secret,TOTP } from 'otpauth';
import { decodeJwt } from 'jose';
import { createTestD1 } from './test-d1.mjs';
import { issueManagerSession } from './admin-auth.mjs';
import worker from './worker.mjs';

const {db,DB} = createTestD1();
const secret = new Secret();
const env = {
  DB, ADMIN_TOKEN:crypto.randomUUID(), ADMIN_SESSION_SECRET:crypto.randomUUID(),
  ADMIN_TOTP_SECRET:secret.base32, ADMIN_LIMIT:{limit:async()=>({success:true})},
};
const origin = 'https://noooanyway.github.io';
async function call(token,path,body,expected=200,site=origin) {
  const headers = {Origin:site,'Content-Type':'application/json','User-Agent':'Test Windows Chrome/130'};
  if (token) headers.Authorization = 'Bearer '+token;
  const result = await worker.fetch(new Request('https://local.test/admin/'+path,{
    method:body?'POST':'GET',headers,body:body ? JSON.stringify(body) : undefined,
  }),env);
  assert.equal(result.status,expected,path);
  return result.json();
}
const login = ()=>call(null,'login',{password:env.ADMIN_TOKEN,code:new TOTP({secret}).generate()});
const check = (token,age,status)=>call(token,'session/check',{activityAge:age},status);
const key = token=>decodeJwt(token).jti;
const read = token=>db.prepare('SELECT * FROM admin_sessions WHERE id=?').get(key(token));
const idle = (token,seconds)=>db.prepare('UPDATE admin_sessions SET last_activity=unixepoch()-? WHERE id=?').run(seconds,key(token));

try {
  const first = await login();
  const owner = first.session;
  assert.equal(first.expiresIn,28800);
  assert.equal(first.idleSeconds,1800);
  const staff = crypto.randomUUID();
  db.prepare(`INSERT INTO staff_access (slot,id,name,state,credential_id,public_key)
    VALUES(1,?,'Gestora','active','credential','public')`).run(staff);
  const phone = await issueManagerSession(env,staff,'Android Chrome/128');
  const pc = await issueManagerSession(env,staff,'Windows Edg/133');
  for (const token of [owner,phone,pc]) {
    const row = read(token);
    const {exp,iat} = decodeJwt(token);
    assert.equal(exp-iat,28800);
    assert.equal(row.expires_at,exp);
  }
  const status = await call(owner,'sessions');
  assert.equal(status.sessions.length,3);
  assert.equal(status.sessions.filter(s=>s.current).length,1);
  assert.ok(status.sessions.find(s=>s.current).device.includes('Windows'));
  assert.ok(status.users.every(u=>u.last_login>0));
  assert.ok(!JSON.stringify(status).includes(phone));
  await call(null,'sessions',null,401);
  await call(pc,'sessions',null,403);
  await call(pc,'sessions/end',{id:key(owner)},403);
  await call(owner,'sessions/end',{id:key(owner)},400);
  await call(owner,'sessions/end',{id:key(pc)},403,'https://untrusted.invalid');

  // Passive refresh must never extend the idle timeout. Real activity must
  // never extend the shift, or revive a session that is already locked.
  idle(phone,1710);
  const prior = read(phone);
  const ownerResume = await check(owner,null);
  assert.equal(ownerResume.role,'admin');
  assert.equal(ownerResume.name,null);
  const poll = await check(phone,null);
  assert.equal(poll.role,'manager');
  assert.equal(poll.name,'Gestora');
  assert.equal(poll.idleSeconds,1800);
  assert.ok(poll.remaining>0 && poll.remaining<=28800);
  assert.equal(poll.session,undefined);
  assert.equal(read(phone).started_at,prior.started_at);
  assert.equal(read(phone).expires_at,prior.expires_at);
  const afterRefresh = await call(owner,'sessions');
  assert.deepEqual(afterRefresh.users,status.users);
  assert.equal(afterRefresh.sessions.length,3);
  assert.ok(poll.idleRemaining<=90 && poll.idleRemaining>0);
  await call(phone,'blocks?date=2027-02-02');
  assert.equal(read(phone).last_activity,prior.last_activity);
  await check(phone,-1,400);
  await check(phone,1800,400);
  await check(phone,4);
  assert.ok(read(phone).last_activity>prior.last_activity);
  assert.equal(read(phone).expires_at,prior.expires_at);
  idle(phone,1800);
  await check(phone,null,401);
  await check(phone,0,401);
  await call(phone,'blocks?date=2027-02-02',null,401);
  assert.equal((await call(owner,'sessions')).sessions.length,2);

  // Absolute deadline is independently enforced by D1 even with a fresh JWT.
  const second = (await login()).session;
  db.prepare('UPDATE admin_sessions SET expires_at=unixepoch() WHERE id=?').run(key(second));
  await check(second,0,401);
  await call(second,'sessions',null,401);

  const tablet = await issueManagerSession(env,staff,'iPad Safari/12');
  await call(owner,'sessions/end',{id:key(pc)});
  await check(pc,null,401);
  await check(pc,0,401);
  await call(pc,'blocks?date=2027-02-02',null,401);
  await check(tablet,null);
  await call(tablet,'session/logout',{});
  await check(tablet,null,401);
  await check(tablet,0,401);
  const closed = await call(owner,'sessions');
  assert.equal(closed.sessions.length,1);
  assert.equal(closed.users.length,2);
  assert.ok(closed.users.find(u=>u.role==='manager').last_login);
  const again = await issueManagerSession(env,staff);
  await check(again,null);
  await call(owner,'access/revoke',{id:staff,state:'active'});
  assert.equal(read(again),undefined);
  await check(again,null,401);
  await call(owner,'session/logout',{});
  await check(owner,0,401);
  console.log('PASS: 8h, bloqueio aos 30 minutos, presença, permissões, saída local e fim remoto por dispositivo.');
} finally {
  db.close();
}
