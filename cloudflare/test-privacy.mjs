import assert from 'node:assert/strict';
import { createTestD1 } from './test-d1.mjs';
import { cleanExpiredReservations, privacyStatus } from './privacy.mjs';

const {db,DB}=createTestD1();
try {
  assert.equal(await privacyStatus(DB),null);
  const stamp=Date.parse('2027-01-15T02:00:00Z');
  const cutoff=new Date(stamp-90*86400000).toISOString().slice(0,10);
  const insert=db.prepare(`INSERT INTO reservations(id,date,time,name,phone,people,status,table_ids,email,message)
    VALUES(?,?,'12:00','Teste','900000000',2,'pending','[1]','teste@example.invalid','Nota')`);
  for(let i=0;i<271;i++) insert.run('old'+i,'2026-01-15');
  insert.run('keep',cutoff);
  insert.run('future','2027-05-01');
  db.exec("INSERT INTO notification_outbox(reservation_id,event) VALUES('old0','pending')");
  db.exec("CREATE TRIGGER reject_cleanup BEFORE DELETE ON reservations BEGIN SELECT RAISE(ABORT,'rollback'); END");
  await assert.rejects(cleanExpiredReservations(DB,stamp),/rollback/);
  assert.equal(db.prepare('SELECT count(*) n FROM notification_outbox').get().n,1);
  assert.equal(await privacyStatus(DB),null);
  db.exec('DROP TRIGGER reject_cleanup');
  await cleanExpiredReservations(DB,stamp);
  assert.equal((await privacyStatus(DB)).removed,271);
  for (const table of ['reservations','reservation_history','gmail_outbox','notification_outbox']) {
    const id=table==='reservations'?'id':'reservation_id';
    assert.equal(db.prepare(`SELECT count(*) n FROM ${table} WHERE ${id} LIKE 'old%'`).get().n,0);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM reservations").get().n,2);
  assert.equal(db.prepare("SELECT count(*) n FROM gmail_outbox").get().n,4);
  await cleanExpiredReservations(DB,stamp+3600000);
  assert.equal((await privacyStatus(DB)).removed,271);
  await cleanExpiredReservations(DB,stamp+86400000);
  assert.equal((await privacyStatus(DB)).removed,1);
  assert.equal(db.prepare('SELECT id FROM reservations').get().id,'future');
  console.log('PASS: prazo nos Açores, preservação de reservas recentes, limpeza atómica, histórico, filas e repetição.');
} finally {db.close();}
