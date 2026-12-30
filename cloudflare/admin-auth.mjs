import { TOTP, Secret } from 'otpauth';
import { SignJWT, jwtVerify } from 'jose';

const encoder = new TextEncoder();
export const SHIFT_SECONDS = 8 * 3600;
export const IDLE_SECONDS = 30 * 60;
export const sessionLimits = {expiresIn:SHIFT_SECONDS,idleSeconds:IDLE_SECONDS};
const configured = env => env.ADMIN_TOTP_SECRET && env.ADMIN_SESSION_SECRET?.length >= 32;
const live = 'expires_at>unixepoch() AND last_activity>unixepoch()-'+IDLE_SECONDS;

// Keep coarse, recognisable labels only. The UA never establishes identity.
function deviceLabel(agent='') {
  const platform = /iPhone/i.test(agent) ? 'iPhone' : /iPad/i.test(agent) ? 'iPad' :
    /Android/i.test(agent) ? 'Android' : /Windows/i.test(agent) ? 'Windows' :
    /Macintosh/i.test(agent) ? 'Mac' : /Linux/i.test(agent) ? 'Linux' : '';
  const browser = /Edg(e|A|iOS)?\//.test(agent) ? 'Edge' : /Firefox|FxiOS/.test(agent) ? 'Firefox' :
    /Chrome|CriOS/.test(agent) ? 'Chrome' : /Safari/.test(agent) ? 'Safari' : 'Navegador';
  return [browser,platform].filter(Boolean).join(' · ');
}

async function start(env, staffId, agent, ownerKeyId) {
  const id = crypto.randomUUID();
  const issued = Math.floor(Date.now()/1000);
  const expires = issued+SHIFT_SECONDS;
  const token = await new SignJWT(staffId ? {scope:'manager',sub:staffId} : {scope:'admin'})
    .setProtectedHeader({alg:'HS256'}).setIssuer('furna-admin').setAudience('furna-admin')
    .setJti(id).setIssuedAt(issued).setExpirationTime(expires).sign(encoder.encode(env.ADMIN_SESSION_SECRET));
  const db = env.DB;
  // A credential can be revoked while WebAuthn is verifying the assertion.
  // Recheck the eligible account atomically with issuing the session.
  const eligible = ownerKeyId
    ? 'EXISTS (SELECT 1 FROM owner_passkey WHERE id=?)'
    : staffId ? "EXISTS (SELECT 1 FROM staff_access WHERE id=? AND state='active')" : '1';
  const guard = ownerKeyId || staffId;
  const [,created] = await db.batch([
    db.prepare('DELETE FROM admin_sessions WHERE NOT ('+live+')'),
    db.prepare(`INSERT INTO admin_sessions (id,staff_id,device,started_at,expires_at,last_activity,seen_at)
      SELECT ?,?,?,?,?,?,? WHERE ${eligible}`)
      .bind(id,staffId,deviceLabel(agent),issued,expires,issued,issued,...(guard ? [guard] : [])),
    staffId
      ? db.prepare("UPDATE staff_access SET last_login=? WHERE id=? AND state='active'").bind(issued,staffId)
      : db.prepare(`INSERT INTO owner_login(slot,last_login)
          SELECT 1,? WHERE EXISTS (SELECT 1 FROM admin_sessions WHERE id=?)
          ON CONFLICT(slot) DO UPDATE SET last_login=excluded.last_login`).bind(issued,id),
  ]);
  return created.meta.changes ? token : null;
}

export function issueManagerSession(env, id, agent) {
  if (!id || !configured(env)) throw Error('Acesso indisponível.');
  return start(env,id,agent);
}

export function issueOwnerKeySession(env, id, agent) {
  if (!id || !configured(env)) throw Error('Acesso indisponível.');
  return start(env,null,agent,id);
}

export async function validOwnerPassword(env, password) {
  if (!env.ADMIN_TOKEN || typeof password!=='string' || !password || password.length>512) return false;
  const [submitted,expected] = await Promise.all([password,env.ADMIN_TOKEN]
    .map(value=>crypto.subtle.digest('SHA-256',encoder.encode(value))));
  const a = new Uint8Array(submitted), b = new Uint8Array(expected);
  let difference=0;
  for (let i=0;i<a.length;i++) difference|=a[i]^b[i];
  return difference===0;
}

export function validOwnerCode(env, code) {
  if (!configured(env) || typeof code!=='string' || !/^\d{6}$/.test(code)) return false;
  try {
    const totp = new TOTP({secret:Secret.fromBase32(env.ADMIN_TOTP_SECRET),algorithm:'SHA1',digits:6,period:30});
    return totp.validate({token:code,window:1})!==null;
  } catch { return false; }
}

export async function issueAdminSession(env, code, agent) {
  return validOwnerCode(env,code) ? start(env,null,agent) : null;
}

export async function adminIdentity(env, token) {
  if (!configured(env) || !token) return null;
  let claims;
  try {
    const verified = await jwtVerify(token,encoder.encode(env.ADMIN_SESSION_SECRET),{
      algorithms:['HS256'],issuer:'furna-admin',audience:'furna-admin',maxTokenAge:SHIFT_SECONDS,
      requiredClaims:['jti','iat','exp'],
    });
    claims = verified.payload;
  } catch { return null; }
  const technical = claims.scope==='admin';
  if (!claims.jti || (!technical && (claims.scope!=='manager' || !claims.sub))) return null;
  const current = await env.DB.prepare(`SELECT s.id,s.staff_id,a.name,a.role FROM admin_sessions s
    LEFT JOIN staff_access a ON s.staff_id=a.id AND a.state='active'
    WHERE s.id=? AND s.staff_id IS ? AND (s.staff_id IS NULL OR a.id IS NOT NULL)
      AND s.expires_at>unixepoch() AND s.last_activity>unixepoch()-?`)
    .bind(claims.jti,technical ? null : claims.sub,IDLE_SECONDS).first();
  if (!current) return null;
  return {role:technical?'admin':current.role,id:current.id,userId:current.staff_id ?? 'admin',name:current.name};
}

export async function sessionRequest(request, db, path, identity, send) {
  if (request.method==='POST' && path==='/admin/session/logout') {
    await db.prepare('DELETE FROM admin_sessions WHERE id=?').bind(identity.id).run();
    return send(200,{ok:true});
  }
  if (request.method==='POST' && path==='/admin/session/check') {
    // Presence polling never counts as interaction. Age is elapsed time since
    // input, not a client clock or a proposed new deadline.
    const data = await request.json().catch(()=>null);
    const age = data?.activityAge;
    if (age!==null && (!Number.isInteger(age) || age<0 || age>=IDLE_SECONDS))
      return send(400,{error:'Atividade inválida.'});
    const result = await db.prepare(`UPDATE admin_sessions SET seen_at=unixepoch(),
      last_activity=CASE WHEN ? IS NULL THEN last_activity ELSE max(last_activity,unixepoch()-?) END
      WHERE id=? AND ${live}
      RETURNING expires_at-unixepoch() AS remaining,last_activity+?-unixepoch() AS idleRemaining`)
      .bind(age,age,identity.id,IDLE_SECONDS).first();
    // A reload reuses this session. The client must recover the role from
    // the authenticated row, never from a saved flag in the browser.
    return result ? send(200,{...result,role:identity.role,name:identity.name,...sessionLimits})
      : send(401,{error:'Sessão terminada.'});
  }
  const technical = identity.role==='admin';
  if (!technical && identity.role!=='owner') return send(403,{error:'Função reservada ao proprietário.'});
  if (request.method==='GET' && path==='/admin/sessions') {
    const [users,rows] = await db.batch([
      db.prepare(`SELECT 'admin' AS id,'admin' AS role,'Administrador técnico' AS name,last_login FROM owner_login WHERE ?=1
        UNION ALL SELECT id,role,name,last_login FROM staff_access WHERE state='active' ORDER BY role,id`).bind(Number(technical)),
      db.prepare(`SELECT id,coalesce(staff_id,'admin') AS userId,
        device,started_at,expires_at,last_activity,seen_at FROM admin_sessions
        WHERE ${live} AND (?=1 OR staff_id IS NOT NULL) ORDER BY started_at DESC,id`).bind(Number(technical)),
    ]);
    const roles = new Map(users.results.map(user=>[user.id,user.role]));
    return send(200,{users:users.results,sessions:rows.results.map(row=>({...row,role:roles.get(row.userId),current:row.id===identity.id})),
      now:Math.floor(Date.now()/1000)});
  }
  if (request.method==='POST' && path==='/admin/sessions/end') {
    const target = (await request.json().catch(()=>null))?.id;
    if (typeof target!=='string' || !target || target===identity.id)
      return send(400,{error:'Para terminar a sessão deste dispositivo, escolhe Sair.'});
    const result = await db.prepare(`DELETE FROM admin_sessions WHERE id=? AND id<>?
      AND (?=1 OR staff_id IS NOT NULL)`).bind(target,identity.id,Number(technical)).run();
    return result.meta.changes ? send(200,{ok:true}) : send(404,{error:'Esta sessão já não existe. Atualiza a lista.'});
  }
  return send(404,{error:'Operação desconhecida.'});
}
