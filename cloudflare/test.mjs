import assert from 'node:assert/strict';
import { TOTP, Secret } from 'otpauth';
import { createTestD1 } from './test-d1.mjs';
import worker from './worker.mjs';

const { db, DB } = createTestD1();
db.exec('DELETE FROM dining_tables WHERE id<>1');
const origin = 'https://noooanyway.github.io';
const secret = new Secret();
let limited = false;
let queries = 0;
const env = {
  ENABLE_PUBLIC_BOOKINGS:'true',
  ADMIN_TOKEN:crypto.randomUUID(), ADMIN_TOTP_SECRET:secret.base32, ADMIN_SESSION_SECRET:crypto.randomUUID(),
  ADMIN_LIMIT:{limit:async () => ({success:!limited})}, BOOKING_LIMIT:{limit:async () => ({success:true})},
  DB:{ ...DB, prepare(sql) { queries++; return DB.prepare(sql); } },
};
const login = () => worker.fetch(new Request('https://example.test/admin/login',{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({password:env.ADMIN_TOKEN,code:new TOTP({secret}).generate()}),
}),env);

try {
  const anonymous = await worker.fetch(new Request('https://example.test/admin'),env);
  assert.equal(anonymous.status,401);
  assert.equal(queries,0);
  const {session,expiresIn} = await (await login()).json();
  assert.equal(expiresIn,28800);
  const dashboard = await worker.fetch(new Request('https://example.test/admin',{
    headers:{Authorization:'Bearer '+session,Origin:origin},
  }),env);
  assert.equal(dashboard.status,200);
  assert.equal((await dashboard.json()).tables.length,1);
  assert.equal(dashboard.headers.get('Access-Control-Allow-Origin'),origin);
  limited = true;
  assert.equal((await login()).status,429);
  const publicRequest = await worker.fetch(new Request('https://example.test/bookings',{method:'POST'}),env);
  assert.equal(publicRequest.status,403);
  console.log('PASS: autenticação, limite, origem e origem não autorizada bloqueada.');
} finally {
  db.close();
}
