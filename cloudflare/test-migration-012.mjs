import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const db = new DatabaseSync(':memory:');
const sql = n=>readFileSync(new URL('migration-'+String(n).padStart(3,'0')+'.sql',import.meta.url),'utf8');
db.exec('PRAGMA foreign_keys=ON');
for (const n of [7,8,11]) db.exec(sql(n));
db.exec(`
 INSERT INTO staff_access(slot,id,name,state,credential_id,public_key) VALUES (1,'s','Pessoa','active','key','pub');
 INSERT INTO staff_challenges VALUES ('nonce','register','s',123);
 INSERT INTO owner_passkey VALUES (1,'admin-key','a','apub',2,1);
 INSERT INTO admin_sessions VALUES ('one',null,'browser',1,2,3,4),('two','s','phone',1,2,3,4);
 INSERT INTO owner_enrolments VALUES ('one','abc','test','https://example.test',123);
`);
db.exec('BEGIN;'+sql(12)+'\nCOMMIT;');
const count = table=>db.prepare('SELECT count(*) AS n FROM '+table).get().n;
assert.equal(db.prepare('SELECT role FROM staff_access').get().role,'manager');
assert.equal(count('admin_sessions'),2);
for(const name of ['staff_challenges','owner_enrolments','owner_passkey']) assert.equal(count(name),1);
db.exec("DELETE FROM staff_access WHERE id='s'");
assert.equal(count('admin_sessions'),1);
assert.equal(count('staff_challenges'),0);
assert.equal(count('owner_enrolments'),1);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
db.close();
console.log('PASS: migração preserva credenciais e sessões, sem promover acessos antigos.');
