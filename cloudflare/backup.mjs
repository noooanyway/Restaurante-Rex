import { base64url } from 'jose';

const retentionDays = 14;
const required = ['reservations','dining_tables','schedule_blocks','reservation_history','table_positions'];
// Never restore a revoked credential, an open challenge, a running session or an old delivery queue.
export const omitted = new Set(['admin_sessions','staff_access','staff_challenges','owner_login','notification_outbox',
  'owner_passkey','owner_enrolments','passkey_logins']);
const schemaSql = `SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL
  AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name NOT GLOB '_d1_*'
  ORDER BY rowid`;
const digest = async bytes => base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
const names = schema => schema.filter(row=>row.type==='table' && !omitted.has(row.name)).map(row=>row.name);
const rowsQuery = table => {
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(table)) throw Error('Tabela não suportada');
  return 'SELECT * FROM "'+table+'"';
};

export async function capture(query) {
  const [schema] = await query([schemaSql]);
  const tables = names(schema);
  // Reread schema and all rows in one D1 transaction. A migration in the
  // meantime must abort the copy, not leave us with a partial database.
  const [actual,...rows] = await query([schemaSql,...tables.map(rowsQuery)]);
  if (JSON.stringify(schema)!==JSON.stringify(actual) || rows.length!==tables.length ||
      !required.every(name=>tables.includes(name)) || !rows.every(Array.isArray))
    throw Error('Esquema em alteração ou incompleto');
  const data = Object.fromEntries(tables.map((name,i)=>[name,rows[i]]));
  for (const visit of data.reservations) {
    if ('notify_expiry' in visit) visit.notify_expiry=0;
  }
  for (const mail of data.gmail_outbox || []) {
    if ('reply_hash' in mail) mail.reply_hash=null;
    if (mail.state==='queued' || mail.state==='sending') mail.state='superseded';
  }
  const text = JSON.stringify({version:1,schema,data});
  if (text.length>8*1024*1024) throw Error('Limite de cópia atingido');
  const compressed = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const bytes = new Uint8Array(compressed);
  return {digest:await digest(bytes),chunks:base64url.encode(bytes).match(/.{1,64000}/g)};
}

export async function verifyArchive(archive) {
  const bytes = base64url.decode(archive.chunks.join(''));
  if (await digest(bytes)!==archive.digest) throw Error('Cópia inválida');
  return bytes;
}

async function copy(db, target, stamp) {
  const archive = await capture(async queries=>{
    const batch = await db.batch(queries.map(q=>db.prepare(q)));
    return batch.map(r=>r.results);
  });
  const store = target.prepare('INSERT INTO backup_chunks (stamp,seq,chunk) VALUES(?,?,?)');
  await target.batch([
    target.prepare('INSERT INTO backup_snapshots(stamp,digest,parts) VALUES(?,?,?)')
      .bind(stamp,archive.digest,archive.chunks.length),
    ...archive.chunks.map((part,i)=>store.bind(stamp,i,part)),
  ]);
  const {results} = await target.prepare('SELECT chunk FROM backup_chunks WHERE stamp=? ORDER BY seq').bind(stamp).all();
  await verifyArchive({digest:archive.digest,chunks:results.map(row=>row.chunk)});
  // Only rotate old snapshots inside the successful promotion transaction.
  await target.batch([
    target.prepare('UPDATE backup_snapshots SET verified=1 WHERE stamp=?').bind(stamp),
    target.prepare("UPDATE backup_state SET last_success=?,failed=0 WHERE kind='remote' AND last_attempt=?").bind(stamp,stamp),
    target.prepare('DELETE FROM backup_snapshots WHERE stamp<=? OR (verified=0 AND stamp<?)')
      .bind(stamp-retentionDays*86400,stamp),
  ]);
}

export async function scheduledBackup(env, scheduledTime=Date.now()) {
  if (!env.BACKUPS) return;
  const db = env.BACKUPS;
  const stamp = Math.floor(scheduledTime/1000);
  // The first cron after setup starts immediately. Further copies at 03:00 UTC.
  // A lease prevents overlap and allows retries after a crashed Worker.
  const cutoff = Math.floor((stamp-10800)/86400)*86400+10800;
  const lease = await db.prepare(`INSERT INTO backup_state(kind,last_attempt) VALUES('remote',?)
    ON CONFLICT(kind) DO UPDATE SET last_attempt=excluded.last_attempt
    WHERE coalesce(backup_state.last_success,0)<? AND backup_state.last_attempt<=?
    RETURNING last_attempt`).bind(stamp,cutoff,stamp-1800).first();
  if (!lease) return;
  try {
    await copy(env.DB,db,stamp);
  } catch {
    await db.prepare("UPDATE backup_state SET failed=1 WHERE kind='remote' AND last_attempt=?").bind(stamp).run();
    throw Error('Falha na cópia remota da Furna.');
  }
}

export async function backupStatus(env) {
  let rows;
  try {
    rows = (await env.BACKUPS.prepare(`SELECT kind,last_attempt,last_success,failed,
      (SELECT max(stamp) FROM backup_snapshots WHERE verified=1) AS latest FROM backup_state`).all()).results;
  } catch { /* Handle a missing binding or a provider outage without exposing details. */ }
  const now = Math.floor(Date.now()/1000);
  const describe = kind=>{
    const found = rows?.find(r=>r.kind===kind);
    const lastAttempt = found?.last_attempt ?? null;
    const lastSuccess = (kind==='remote'?found?.latest:found?.last_success) ?? null;
    const failed = found?.failed || (lastAttempt && lastAttempt>(lastSuccess||0) && now-lastAttempt>900);
    const state = !rows?'unavailable':failed?'failed':!lastSuccess?'missing':now-lastSuccess>30*3600?'late':'ok';
    return {state,lastSuccess,lastAttempt};
  };
  return {local:describe('local'),remote:describe('remote'),retentionDays};
}
