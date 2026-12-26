// Node 22.13+. Synthetic records and an in-memory D1 adapter only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { mock } from 'node:test';
import { Secret, TOTP } from 'otpauth';
import { issueAdminSession } from './admin-auth.mjs';
import worker from './worker.mjs';

const db = new DatabaseSync(':memory:');
for (const file of ['schema.sql', 'migration-002.sql', 'migration-003.sql', 'migration-004.sql', 'migration-005.sql', 'migration-006.sql']) {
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
        all() { return {results:statement.all(...args)}; },
      };
    },
    batch(queries) { return queries.map(query => query.all()); },
  },
  ADMIN_TOTP_SECRET: secret.base32, ADMIN_SESSION_SECRET: crypto.randomUUID(),
};

// In winter the Azores are still on the previous day at 00:30 UTC.
mock.timers.enable({apis:['Date'],now:Date.parse('2031-01-12T00:30:00Z')});
const today = '2031-01-11';
const session = await issueAdminSession(env, new TOTP({secret}).generate());
const request = (suffix='', data) => worker.fetch(new Request('https://example.test/admin'+suffix, {
  method:data ? 'POST' : 'GET',
  headers:{Origin:'https://noooanyway.github.io', Authorization:'Bearer '+session},
  body:data ? JSON.stringify(data) : undefined,
}),env);
const view = async (query='') => {
  const response = await request(query);
  assert.equal(response.status,200);
  return response.json();
};
const byId = async id => {
  const result = await view('?id='+id);
  assert.equal(result.truncated,false);
  assert.equal(result.bookings.length,1);
  return result.bookings[0];
};
const add = (date,status='pending') => {
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO reservations(id,date,time,name,phone,people,status,table_ids)
    VALUES(?,?,'12:00','Teste','900000000',2,?,'[1]')`).run(id,date,status);
  return id;
};
const decide = (id,status) => db.prepare('UPDATE reservations SET status=? WHERE id=?').run(status,id);
const contact = async (id,actor,channel) => {
  assert.equal((await request('/contacted',{id,actor,channel})).status,201);
};

try {
  for (const query of ['?date=', '?date=2031-02-29', '?date=2031-1-1', '?id=', '?id=invalid']) {
    assert.equal((await request(query)).status,400);
  }
  assert.deepEqual((await view('?id='+crypto.randomUUID())).bookings,[]);
  const current = add(today);
  const row = await byId(current);
  assert.deepEqual([row.needs_contact,row.contacted_by,row.contacted_at,row.contact_channel],[0,null,null,null]);
  await contact(current,'Ana','telefone');
  decide(current,'approved');
  assert.equal((await byId(current)).needs_contact,1);
  await contact(current,'Luís','email');
  db.prepare("UPDATE reservations SET table_ids='[2]',message='Nota' WHERE id=?").run(current);
  const reached = await byId(current);
  assert.deepEqual([reached.needs_contact,reached.contacted_by,reached.contact_channel],[0,'Luís','email']);
  assert.ok(Number.isInteger(reached.contacted_at));
  db.prepare("UPDATE reservations SET time='13:15' WHERE id=?").run(current);
  assert.equal((await byId(current)).needs_contact,1);
  await contact(current,'Ana','outro');
  decide(current,'cancelled');
  // Timestamps are only precise to the second. History IDs must break ties.
  db.exec('UPDATE reservation_history SET created_at=100');
  const cancelled = await byId(current.toUpperCase());
  assert.deepEqual([cancelled.needs_contact,cancelled.contacted_by,cancelled.contacted_at],[1,'Ana',100]);
  await contact(current,'Ana','telefone');
  assert.equal((await byId(current)).needs_contact,0);

  const old = add('2030-12-01');
  decide(old,'approved');
  assert.equal((await byId(old)).needs_contact,0);
  const manual = add('2031-01-18','approved');
  assert.equal((await byId(manual)).needs_contact,0);
  db.prepare('UPDATE reservations SET people=3 WHERE id=?').run(manual);
  assert.equal((await byId(manual)).needs_contact,1);
  const rejected = add('2031-01-18');
  decide(rejected,'rejected');
  const pending = add('2031-01-12');
  const expired = add('2031-01-12');
  db.prepare('UPDATE reservations SET expires_at=0 WHERE id=?').run(expired);
  assert.equal((await byId(expired)).status,'expired');

  // The 500 most recent rows fit exactly. The priority set can extend that list.
  for (let i=0;i<494;i++) add('2032-01-10','approved');
  const full = await view();
  assert.equal(full.bookings.length,500);
  assert.equal(full.truncated,false);
  assert.equal(full.tables.length,12);
  assert.deepEqual(full.deliveryFailures,[]);
  for (let i=0;i<6;i++) add('2032-01-10','approved');
  const list = await view();
  assert.equal(list.truncated,true);
  assert.equal(list.bookings.length,504);
  assert.deepEqual(new Set(list.bookings.slice(500).map(r=>r.id)),new Set([current,manual,rejected,pending]));
  assert.equal(list.bookings.find(r=>r.id===rejected).needs_contact,1);
  const day = await view('?date=2030-12-01');
  assert.ok(day.bookings.some(r=>r.id===old));
  assert.ok(day.bookings.some(r=>r.id===pending));
  assert.equal((await byId(old)).id,old);
  assert.equal((await view('?date=2031-01-12')).bookings.find(r=>r.id===expired).status,'expired');
  console.log('PASS: gestão por dia e referência, contactos, decisões, reagendamento e prioridades acima de 500 reservas.');
} finally {
  mock.timers.reset();
  db.close();
}
