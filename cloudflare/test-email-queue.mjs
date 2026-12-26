// Node 22.13+. In-memory D1 adapter and synthetic messages only.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { TOTP, Secret } from 'otpauth';
import { issueAdminSession } from './admin-auth.mjs';
import worker, { processOutbox } from './worker.mjs';

const db = new DatabaseSync(':memory:');
for (const file of ['schema.sql', 'migration-002.sql', 'migration-003.sql', 'migration-005.sql', 'migration-006.sql']) {
  db.exec(readFileSync(new URL(file, import.meta.url), 'utf8'));
}
const secret = new Secret();
const env = {
  DB: {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...params) { args = params; return this; },
        run() { return {meta:statement.run(...args)}; },
        first() { return statement.get(...args) ?? null; },
        all() { return {results:statement.all(...args)}; },
      };
    },
    batch(queries) { return queries.map(query => query.all()); },
  },
  ADMIN_LIMIT:{limit:async () => ({success:true})},
  ADMIN_TOTP_SECRET:secret.base32, ADMIN_SESSION_SECRET:crypto.randomUUID(),
  ENABLE_EMAILS:'true', EMAIL_PROVIDER:'gmail', RESTAURANT_EMAIL:'furna.restaurante00@gmail.com',
  GMAIL_CLIENT_ID:'test', GMAIL_CLIENT_SECRET:'test', GMAIL_REFRESH_TOKEN:'test',
};
const session = await issueAdminSession(env, new TOTP({secret}).generate());
const request = (method, token=session, path='/admin/email-queue-test', origin='https://noooanyway.github.io') =>
  worker.fetch(new Request('https://example.test'+path, {
    method, headers:{Origin:origin, Authorization:'Bearer '+token},
    body:method==='POST' ? JSON.stringify({email:'ignored@example.test'}) : undefined,
  }), env);
const status = async () => (await (await request('GET')).json()).test;
const failures = async () => (await (await request('GET',session,'/admin')).json()).deliveryFailures;
assert.equal((await request('POST','wrong')).status,401);
assert.equal((await request('POST',session,undefined,'https://invalid.test')).status,403);
env.ENABLE_EMAILS='false';
assert.equal((await request('POST')).status,503);
env.ENABLE_EMAILS='true';
assert.equal(await status(),null);
assert.equal((await request('POST')).status,202);
assert.equal((await request('POST')).status,409);
assert.equal((await status()).state,'queued');

const originalFetch=globalThis.fetch;
try {
  globalThis.fetch=async () => Response.json({error:'invalid_grant',error_description:'PRIVATE'},{status:400});
  await processOutbox(env);
  const failure=await status();
  assert.equal(failure.state,'failed');
  assert.match(failure.last_error,/autoriza/);
  assert.doesNotMatch(failure.last_error,/PRIVATE/);
  assert.equal((await failures()).length,1);
  db.exec('UPDATE gmail_outbox SET created_at=created_at-61');
  assert.equal((await request('POST')).status,202);
  let sends=0;
  globalThis.fetch=async (url,options) => {
    if (url.endsWith('/token')) return Response.json({access_token:'test'});
    const mime=Buffer.from(JSON.parse(options.body).raw,'base64url').toString();
    assert.ok(mime.includes('To: '+env.RESTAURANT_EMAIL));
    assert.ok(!mime.includes('ignored@example.test'));
    sends++;
    return Response.json({id:'ok'});
  };
  await processOutbox(env);
  assert.equal((await status()).state,'sent');
  assert.equal(sends,1);
  assert.equal((await failures()).length,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM reservations').get().n,0);
  db.exec("INSERT INTO gmail_outbox(reservation_id,event,payload) VALUES('example','pending','{}')");
  globalThis.fetch=async () => Response.json({error:'invalid_grant'},{status:400});
  await processOutbox(env);
  assert.equal((await failures())[0].state,'queued');
  db.exec("UPDATE gmail_outbox SET next_attempt_at=0 WHERE state='queued'");
  globalThis.fetch=async url => url.endsWith('/token') ? Response.json({access_token:'test'}) : new Response('',{status:503});
  await processOutbox(env);
  assert.equal((await failures())[0].state,'uncertain');
  console.log('PASS: teste privado da fila Gmail, autorização, destino, recuperação e entrega incerta.');
} finally {
  globalThis.fetch=originalFetch;
  db.close();
}
