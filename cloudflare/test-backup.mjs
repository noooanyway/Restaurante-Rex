import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { backupStatus, scheduledBackup } from './backup.mjs';
import { recoverySql } from './backup-recovery.mjs';
import { createTestD1 } from './test-d1.mjs';

const source = createTestD1();
const archive = createTestD1();
const env = { DB:source.DB, BACKUPS:archive.DB };
const millis = Date.now();
const day = 86400000;
const count = ()=>archive.db.prepare('SELECT count(*) AS n FROM backup_snapshots WHERE verified=1').get().n;
try {
  archive.db.exec(readFileSync(new URL('./backup-schema.sql',import.meta.url),'utf8'));
  assert.equal((await backupStatus(env)).remote.state,'missing');
  assert.equal((await backupStatus({})).local.state,'unavailable');
  source.db.exec(`INSERT INTO reservations(id,name,phone,date,time,status,people,table_ids,email)
    VALUES('test','Nome de teste','900000000','2030-01-11','12:15','pending',2,'[1]','teste@example.test');
    INSERT INTO admin_sessions VALUES('revogada',NULL,'PC',1,2,1,1);
    INSERT INTO owner_passkey VALUES(1,'dono','chave','publica',1,1);
    INSERT INTO owner_enrolments VALUES('revogada','desafio','dono','local',1);
    INSERT INTO passkey_logins VALUES('entrada','dono',NULL,'local',1,'[]');
    INSERT INTO staff_access(slot,id,name,state,credential_id,public_key)
    VALUES (1,'conta','Teste','active','chave','chave');
    INSERT INTO schedule_blocks(id,date,start,end,reason) VALUES('a','2030-02-02','12:00','13:00','Férias');`);
  await Promise.all([scheduledBackup(env,millis),scheduledBackup(env,millis)]);
  assert.equal(count(),1);
  assert.equal((await backupStatus(env)).remote.state,'ok');
  const snapshot = archive.db.prepare('SELECT * FROM backup_snapshots WHERE verified=1').get();
  const chunks = archive.db.prepare('SELECT chunk FROM backup_chunks ORDER BY seq').all().map(r=>r.chunk);
  const sql = await recoverySql({...snapshot,chunks});
  await assert.rejects(recoverySql({...snapshot,chunks:['AAAA']}));
  const restored = new DatabaseSync(':memory:');
  try {
    restored.exec(sql);
    assert.equal(restored.prepare('SELECT reason FROM schedule_blocks').get().reason,'Férias');
    assert.equal(restored.prepare('SELECT count(*) AS n FROM reservations').get().n,1);
    assert.equal(restored.prepare('SELECT count(*) AS n FROM reservation_history').get().n,1);
    assert.equal(restored.prepare('SELECT count(*) AS n FROM admin_sessions').get().n,0);
    assert.equal(restored.prepare('SELECT count(*) AS n FROM staff_access').get().n,0);
    for (const table of ['owner_passkey','owner_enrolments','passkey_logins'])
      assert.equal(restored.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
    assert.equal(restored.prepare("SELECT count(*) AS n FROM gmail_outbox WHERE state='queued'").get().n,0);
    restored.exec("UPDATE reservations SET status='approved' WHERE id='test'");
    assert.equal(restored.prepare('SELECT count(*) AS n FROM reservation_history').get().n,2);
  } finally { restored.close(); }
  await assert.rejects(scheduledBackup({...env,DB:null},millis+day));
  assert.equal((await backupStatus(env)).remote.state,'failed');
  await scheduledBackup(env,millis+day+60000);
  assert.equal(count(),1);
  await scheduledBackup(env,millis+day+1800000);
  assert.equal(count(),2);
  for (let d=2;d<=16;d++) await scheduledBackup(env,millis+day*d);
  assert.equal(count(),14);
  assert.equal(archive.db.prepare('PRAGMA foreign_key_check').get(),undefined);
  archive.db.exec("INSERT INTO backup_state(kind,last_attempt,last_success) VALUES('local',unixepoch()-172800,unixepoch()-172800)");
  assert.equal((await backupStatus(env)).local.state,'late');
  console.log('PASS: cópia diária, integridade, restauro, permissões anuladas, filas neutralizadas, falhas, repetição e retenção.');
} finally {
  archive.db.close();
  source.db.close();
}
