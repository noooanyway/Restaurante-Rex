// Node 22.13+. Local Worker, temporary secrets and an in-memory D1 adapter only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { Secret, TOTP } from 'otpauth';
import { issueManagerSession } from './admin-auth.mjs';
import worker from './worker.mjs';

const db = new DatabaseSync(':memory:');
for (const file of ['schema.sql', ...[2,3,4,5,6,7].map(n => `migration-00${n}.sql`)]) {
  db.exec(readFileSync(new URL(file, import.meta.url), 'utf8'));
}
const secret = new Secret();
const env = {
  ADMIN_TOKEN: crypto.randomUUID(), ADMIN_TOTP_SECRET: secret.base32,
  ADMIN_SESSION_SECRET: crypto.randomUUID(), ADMIN_LIMIT: { limit: async () => ({success:true}) },
  DB: {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first(key) { const row = statement.get(...args); return (key ? row?.[key] : row) ?? null; },
        run() { return {success:true, meta:statement.run(...args)}; },
        all() {
          if (!statement.columns().length) return {...this.run(), results:[]};
          return {success:true, results:statement.all(...args)};
        },
      };
    },
    batch(queries) {
      db.exec('BEGIN');
      try {
        const results = queries.map(query => query.all());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  },
};

const origin = 'https://noooanyway.github.io';
function request(session, path, body, method = body ? 'POST' : 'GET') {
  const headers = {Origin:origin, 'Content-Type':'application/json'};
  if (session) headers.Authorization = 'Bearer ' + session;
  return worker.fetch(new Request('https://example.test/admin' + path, {
    method, headers, body:JSON.stringify(body),
  }), env);
}
async function check(status, session, path, body, method) {
  const response = await request(session, path, body, method);
  assert.equal(response.status, status, path);
  return response.json();
}

try {
  const {session:owner} = await check(200, null, '/login', {
    password:env.ADMIN_TOKEN, code:new TOTP({secret}).generate(),
  });
  const view = async () => (await check(200, owner, '/access')).access;
  const register = (status, token) => check(status, null, '/passkey/register-options', {token});
  const blocks = '/blocks?date=2027-02-02';
  await check(401, null, '/access');
  assert.equal(await view(), null);

  // Only one invitation can occupy the slot, even when two tabs submit at once.
  const attempts = await Promise.all(['Ana','Joana'].map(name => request(owner, '/access/invite', {name})));
  assert.deepEqual(attempts.map(r => r.status).sort(), [201,409]);
  const first = await attempts.find(r => r.status === 201).json();
  assert.equal(first.access.state, 'invited');
  assert.equal((await view()).id, first.access.id);
  assert.ok(first.token && !JSON.stringify(await view()).includes(first.token));
  await check(409, owner, '/access/approve', {id:first.access.id, verification:'123456'});
  await register(400, crypto.randomUUID());
  db.exec('UPDATE staff_access SET expires_at=unixepoch()-1 WHERE slot=1');
  await register(400, first.token);
  assert.equal(await view(), null);

  const {access:{id}, token} = await check(201, owner, '/access/invite', {name:'Ana Teste'});
  assert.notEqual(id, first.access.id);
  await check(409, owner, '/access/revoke', {id:first.access.id, state:'invited'});
  const enrollment = await register(200, token);
  assert.ok(enrollment.options.challenge);

  // Emulate only the completed device registration. Approval and revocation use the HTTP API.
  db.prepare(`UPDATE staff_access SET state='pending', verification=?, invite_hash=NULL,
    credential_id=?, public_key=? WHERE slot=1`).run('123456', crypto.randomUUID(), crypto.randomUUID());
  const pending = await view();
  assert.equal(pending.state, 'pending');
  assert.equal(pending.verification, '123456');
  await register(400, token);
  await check(401, await issueManagerSession(env, id), blocks);
  await check(409, owner, '/access/revoke', {id, state:'invited'});
  await check(409, owner, '/access/approve', {id, verification:'654321'});
  await check(200, owner, '/access/approve', {id, verification:pending.verification});
  assert.equal((await view()).state, 'active');
  await check(409, owner, '/access/approve', {id, verification:pending.verification});
  await check(409, owner, '/access/invite', {name:'Outra pessoa'});
  const login = await check(200, null, '/passkey/login-options', {});
  assert.ok(login.options.challenge);
  assert.notEqual(login.options.challenge, enrollment.options.challenge);

  const manager = await issueManagerSession(env, id);
  assert.deepEqual((await check(200, manager, blocks)).blocks, []);
  const booking = crypto.randomUUID();
  db.prepare(`INSERT INTO reservations(id,date,time,name,phone,people,status,table_ids)
    VALUES(?,'2027-02-02','12:00','Teste','900000000',2,'approved','[1]')`).run(booking);
  await check(201, manager, '/contacted', {id:booking,channel:'telefone',actor:'Outra pessoa'});
  const {history} = await check(200, owner, '/history?id='+booking);
  assert.equal(history.find(row => row.action==='Cliente contactado por telefone').actor,'Ana Teste');
  await check(403, manager, '/access');
  await check(403, manager, '/access/invite', {name:'Outra pessoa'});
  await check(403, manager, '/access/approve', {id, verification:pending.verification});
  await check(403, manager, '/access/revoke', {id, state:'active'});
  await check(403, manager, '/tables', {seats:4});
  await check(403, manager, '/tables', {id:1,seats:6,active:true}, 'PATCH');
  await check(403, manager, '/email-test', {});
  await check(200, owner, '/access/revoke', {id, state:'active'});
  await check(401, manager, blocks);
  assert.equal(await view(), null);
  assert.equal(db.prepare('SELECT count(*) AS total FROM staff_challenges').get().total,0);
  const afterRevoke = await check(200, null, '/passkey/login-options', {});
  assert.ok(afterRevoke.options.challenge);
  await check(200, owner, blocks);
  console.log('PASS: convite único, expiração, aprovação, permissões e revogação imediata da sessão de gestão.');
} finally {
  db.close();
}
