import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { capture } from './backup.mjs';
import { recoverySql, verifySql } from './backup-recovery.mjs';

const root = resolve(import.meta.dirname,'..');
const archiveDB = 'furna-backups';
function query(name,commands) {
  // Use the existing Wrangler session. The command contains no client data.
  const output = execFileSync(process.execPath,[
    resolve(root,'node_modules/wrangler/bin/wrangler.js'),'d1','execute',name,
    '--remote','--json','--command',commands.join('; '),
  ],{cwd:root,env:{...process.env, WRANGLER_WRITE_LOGS:'false',WRANGLER_SEND_METRICS:'false'},
    windowsHide:true,encoding:'utf8',timeout:120000,maxBuffer:64*1024*1024,
    stdio:['ignore','pipe','pipe']});
  const batch = JSON.parse(output);
  if (batch.length!==commands.length || batch.some(row=>!row.success)) throw Error('Falha D1');
  return batch.map(row=>row.results);
}

async function retrieve(stamp) {
  if (stamp && !/^\d{10}$/.test(stamp)) throw Error('Data inválida');
  const [[entry]] = query(archiveDB,[`SELECT stamp,digest,parts FROM backup_snapshots
    WHERE verified=1 ${stamp?'AND stamp='+stamp:''} ORDER BY stamp DESC LIMIT 1`.replace(/\s+/g,' ')]);
  if (!entry) throw Error('Sem cópia');
  const [rows] = query(archiveDB,['SELECT seq,chunk FROM backup_chunks WHERE stamp='+entry.stamp+' ORDER BY seq']);
  if (rows.length!==entry.parts || rows.some((row,i)=>row.seq!==i)) throw Error('Cópia incompleta');
  return recoverySql({digest:entry.digest,chunks:rows.map(row=>row.chunk)});
}

function privatePipe(sql) {
  if (process.stdout.isTTY || process.env.FURNA_BACKUP_PIPE!=='1') throw Error('Usar o PowerShell');
  process.stdout.write(Buffer.from(sql).toString('base64'));
}

const [mode,stamp] = process.argv.slice(2);
try {
  if (mode==='local') {
    const archive = await capture(commands=>query('furna-reservas',commands));
    privatePipe(await recoverySql(archive));
  } else if (mode==='remote') {
    privatePipe(await retrieve(stamp));
  } else if (mode==='verify-remote') {
    await retrieve(stamp);
    console.log('PASS: cópia remota restaurada e verificada em memória.');
  } else if (mode==='verify-local') {
    verifySql(Buffer.from(readFileSync(0,'ascii'),'base64').toString('utf8'));
    console.log('PASS: cópia local restaurada e verificada em memória.');
  } else if (mode==='list') {
    const [rows] = query(archiveDB,["SELECT stamp,datetime(stamp,'unixepoch') AS UTC FROM backup_snapshots WHERE verified=1 ORDER BY stamp DESC"]);
    console.table(rows);
  } else if (mode==='success' || mode==='failure') {
    const success = mode==='success';
    query(archiveDB,[`INSERT INTO backup_state(kind,last_attempt,last_success,failed)
      VALUES('local',unixepoch(),${success?'unixepoch()':'NULL'},${success?0:1})
      ON CONFLICT(kind) DO UPDATE SET last_attempt=excluded.last_attempt,
      last_success=coalesce(excluded.last_success,backup_state.last_success),
      failed=excluded.failed`.replace(/\s+/g,' ')]);
  } else {
    throw Error('Modo desconhecido');
  }
} catch {
  // Never forward a Wrangler error object. It may include the database contents.
  console.error('Falha na cópia ou verificação. Confirma a sessão Wrangler, o acesso às bases, a ligação e o esquema.');
  process.exitCode=1;
}
