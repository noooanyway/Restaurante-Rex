// Recovery runs in a disposable in-memory SQLite database. Never replay triggers
// while loading rows, and never restore old sessions, staff passkeys or pending mail.
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import { verifyArchive } from './backup.mjs';

function identifier(value) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw Error('Identificador inesperado');
  return '"'+value+'"';
}

function literal(value) {
  if (value===null) return 'NULL';
  if (typeof value==='number' && Number.isSafeInteger(value)) return String(value);
  if (typeof value==='string') return "CAST(X'"+Buffer.from(value).toString('hex')+"' AS TEXT)";
  throw Error('Tipo não suportado');
}

export function verifySql(sql, expected={}) {
  const db = new DatabaseSync(':memory:',{allowExtension:false});
  try {
    db.exec('PRAGMA temp_store=MEMORY; BEGIN; PRAGMA defer_foreign_keys=ON;');
    db.exec(sql);
    db.exec('COMMIT;');
    if (db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok' ||
        db.prepare('PRAGMA foreign_key_check').get()) throw Error('Falha de integridade');
    db.prepare('SELECT id,date,time,status FROM reservations LIMIT 0').all();
    for (const [name,count] of Object.entries(expected)) {
      if (db.prepare('SELECT count(*) AS n FROM '+identifier(name)).get().n!==count)
        throw Error('Contagem incorreta');
    }
    for (const table of ['admin_sessions','staff_access','staff_challenges','owner_login','notification_outbox']) {
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table) &&
          db.prepare('SELECT 1 FROM '+identifier(table)+' LIMIT 1').get()) throw Error('Acessos antigos na cópia');
    }
    if (db.prepare("SELECT 1 FROM gmail_outbox WHERE state IN ('queued','sending') LIMIT 1").get())
      throw Error('Fila de mensagens não neutralizada');
  } finally { db.close(); }
}

export async function recoverySql(archive) {
  const bytes = await verifyArchive(archive);
  const {version,schema,data} = JSON.parse(gunzipSync(bytes,{maxOutputLength:32*1024*1024}).toString('utf8'));
  if (version!==1) throw Error('Formato desconhecido');
  const statements = ['PRAGMA defer_foreign_keys=ON'];
  const expected = {};
  for (const row of schema) {
    if (row.type==='table') statements.push(row.sql);
  }
  for (const [table,rows] of Object.entries(data)) {
    expected[table] = rows.length;
    for (const row of rows) {
      const columns = Object.keys(row).map(identifier).join(',');
      const values = Object.values(row).map(literal).join(',');
      statements.push('INSERT INTO '+identifier(table)+' ('+columns+') VALUES ('+values+')');
    }
  }
  for (const row of schema) {
    if (row.type!=='table') statements.push(row.sql);
  }
  const sql = statements.join(';\n')+';\n';
  verifySql(sql,expected);
  return sql;
}
