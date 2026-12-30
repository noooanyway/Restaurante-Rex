import { base64url } from 'jose';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { issueManagerSession, issueOwnerKeySession, validOwnerCode, validOwnerPassword, IDLE_SECONDS, sessionLimits } from './admin-auth.mjs';

const encode = text => new TextEncoder().encode(text);
const digest = async token => base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encode(token))));
const managerActions = new Set([
  'POST /admin/walkin', 'POST /admin/extend', 'POST /admin/service', 'POST /admin/search', 'GET /admin/alerts',
  'GET /admin', 'GET /admin/availability', 'GET /admin/history', 'GET /admin/blocks',
  'GET /admin/table-agenda', 'GET /admin/floor', 'POST /admin/manual', 'POST /admin/contacted',
  'POST /admin/blocks', 'POST /admin/unblock', 'POST /admin/position', 'PATCH /admin/edit',
  'PATCH /admin/contact', 'PATCH /admin/assign', 'PATCH /admin/bookings',
  'GET /admin/conversation', 'PATCH /admin/conversation', 'POST /admin/conversation',
]);
export const canManage = (method,path) => managerActions.has(method+' '+path);

async function readData(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) return null;
  try {
    const body = await request.text();
    if (body.length > limit) return null;
    const data = JSON.parse(body || '{}');
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch { return null; }
}

const safeFields = 'id,name,role,state,expires_at,verification,last_login';
export async function manageAccess(request, db, path, send, identity) {
  const technical = identity.role==='admin';
  const forbidden = () => send(403,{error:'Só o administrador técnico pode gerir o acesso do proprietário.'});
  if (!technical && identity.role!=='owner') return forbidden();
  const scope = technical ? '1' : "role='manager'";
  const conflict = () => send(409,{error:'O acesso mudou ou o convite expirou. Atualiza o painel.'});
  if (path==='/admin/access' && request.method==='GET') {
    const rows = await db.prepare(`SELECT ${safeFields} FROM staff_access
      WHERE ${scope} AND (state='active' OR expires_at>unixepoch())
      ORDER BY role DESC, state='active', name COLLATE NOCASE, id`).all();
    return send(200,{accesses:rows.results});
  }
  if (request.method!=='POST') return send(405,{error:'Método inválido.'});
  const data = await readData(request, 1024);
  if (!data) return send(400,{error:'Pedido inválido.'});
  if (path==='/admin/access/invite') {
    if (!['owner','manager'].includes(data.role)) return send(400,{error:'Escolhe o perfil do convite.'});
    if (data.role==='owner' && !technical) return forbidden();
    const name = typeof data.name==='string' && data.name.trim();
    if (!name || name.length>80 || /[\p{Cc}\p{Cf}]/u.test(name))
      return send(400,{error:'Indica um nome com até 80 caracteres.'});
    const token = base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    // The partial unique index serializes competing owner invitations.
    const [,result] = await db.batch([
      db.prepare(`DELETE FROM staff_access WHERE ${scope} AND expires_at<=unixepoch()`),
      db.prepare(`INSERT INTO staff_access (role,id,name,state,invite_hash,expires_at)
        SELECT ?,?,?,'invited',?,unixepoch()+1800
        WHERE NOT EXISTS (SELECT 1 FROM staff_access WHERE name=? COLLATE NOCASE AND role=?)
        ON CONFLICT DO NOTHING RETURNING ${safeFields}`).bind(data.role,id,name,await digest(token),name,data.role),
    ]);
    const access = result.results[0];
    return access ? send(201,{access,token}) : send(409,{error:data.role==='owner'
      ?'Já existe um proprietário ou um convite para esse perfil. Atualiza a lista.'
      :'Já existe um funcionário ou convite com esse nome. Usa o nome e apelido.'});
  }
  if (typeof data.id!=='string') return send(400,{error:'Identificador em falta.'});
  if (path==='/admin/access/approve') {
    if (typeof data.verification!=='string' || !/^\d{6}$/.test(data.verification)) return conflict();
    const access = await db.prepare(`UPDATE staff_access SET state='active',verification=NULL,expires_at=NULL
      WHERE ${scope} AND id=? AND state='pending' AND expires_at>unixepoch() AND verification=?
      RETURNING ${safeFields}`).bind(data.id,data.verification).first();
    return access ? send(200,{access}) : conflict();
  }
  if (path==='/admin/access/revoke' && typeof data.state==='string') {
    const result = await db.prepare(`DELETE FROM staff_access WHERE ${scope} AND id=? AND state=?`).bind(data.id,data.state).run();
    return result.meta.changes ? send(200,{access:null}) : conflict();
  }
  return send(404,{error:'Operação desconhecida.'});
}

const badInvite = send => send(400,{error:'Convite inválido, já usado ou expirado. Pede um novo convite ao proprietário.'});
const denied = send => send(401,{error:'Não foi possível entrar. Confirma se esta chave está autorizada.'});
const expired = send => send(400,{error:'O pedido expirou. Tenta de novo.'});
const limited = send => send(429,{error:'Demasiadas tentativas. Aguarda um minuto.'});

function registrationOptions(rpID, id, name) {
  return generateRegistrationOptions({
    rpID, rpName:'Furna · Gestão', userID:encode(id), userName:name, userDisplayName:name,
    supportedAlgorithmIDs:[-7,-257], timeout:90000,
    authenticatorSelection:{residentKey:'required',userVerification:'required'},
  });
}

function challengeOf(response) {
  try {
    const client = JSON.parse(new TextDecoder().decode(base64url.decode(response.response.clientDataJSON)));
    if (typeof client?.challenge==='string' && !client.crossOrigin && !client.topOrigin) return client.challenge;
  } catch { /* Invalid assertion or attestation */ }
}

function checks(response, origin, challenge) {
  return {response, expectedOrigin:origin, expectedRPID:new URL(origin).hostname,
    expectedChallenge:challenge, requireUserVerification:true};
}

async function register(response, origin, challenge) {
  try {
    const result = await verifyRegistrationResponse({...checks(response,origin,challenge), supportedAlgorithmIDs:[-7,-257]});
    if (result.verified) return result.registrationInfo?.credential;
  } catch { /* Fail closed. */ }
}

async function inviteOptions(db, send, token, origin) {
  if (typeof token!=='string' || !/^[\w-]{43}$/.test(token)) return badInvite(send);
  const user = await db.prepare(`SELECT id,name,role FROM staff_access WHERE state='invited'
    AND invite_hash=? AND expires_at>unixepoch()`).bind(await digest(token)).first();
  if (!user) return badInvite(send);
  const options = await registrationOptions(new URL(origin).hostname,user.id,user.name);
  await db.batch([
    db.prepare('DELETE FROM staff_challenges WHERE expires_at<=unixepoch()'),
    db.prepare(`INSERT INTO staff_challenges (challenge,purpose,access_id,expires_at)
      SELECT ?,'register',id,unixepoch()+300 FROM staff_access WHERE id=? AND state='invited'`)
      .bind(options.challenge,user.id),
  ]);
  return send(200,{options,role:user.role});
}

async function acceptInvite(db, send, response, origin) {
  const challenge = challengeOf(response);
  if (!challenge) return denied(send);
  const attempt = await db.prepare(`DELETE FROM staff_challenges
    WHERE challenge=? AND purpose='register' AND expires_at>unixepoch() RETURNING access_id,challenge`)
    .bind(challenge).first();
  if (!attempt) return expired(send);
  const key = await register(response,origin,attempt.challenge);
  if (!key) return denied(send);
  const verification = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,'0');
  const saved = await db.prepare(`UPDATE staff_access SET state='pending',invite_hash=NULL,
    credential_id=?,public_key=?,counter=?,verification=?
    WHERE id=? AND state='invited' AND expires_at>unixepoch()
    AND NOT EXISTS (SELECT 1 FROM owner_passkey WHERE credential_id=? OR public_key=?)
    AND NOT EXISTS (SELECT 1 FROM staff_access WHERE credential_id=? OR public_key=?)`)
    .bind(key.id,base64url.encode(key.publicKey),key.counter,verification,attempt.access_id,key.id,base64url.encode(key.publicKey),
      key.id,base64url.encode(key.publicKey)).run();
  return saved.meta.changes ? send(200,{verification}) : badInvite(send);
}

async function loginOptions(db, send, origin) {
  // Snapshot eligible accounts. The public options disclose neither which
  // accounts exist nor any credential identifiers, even with no key registered.
  const options = await generateAuthenticationOptions({rpID:new URL(origin).hostname,userVerification:'required',timeout:90000});
  await db.batch([
    db.prepare('DELETE FROM passkey_logins WHERE expires_at<=unixepoch()'),
    db.prepare(`INSERT INTO passkey_logins(challenge,owner_id,staff_ids,origin,expires_at)
      VALUES (?,(SELECT id FROM owner_passkey),(SELECT json_group_array(id) FROM staff_access WHERE state='active'),?,unixepoch()+300)`)
      .bind(options.challenge,origin),
  ]);
  return send(200,{options});
}

async function login(env, send, response, origin, agent) {
  const db = env.DB;
  const challenge = challengeOf(response);
  if (!challenge) return denied(send);
  const attempt = await db.prepare(`DELETE FROM passkey_logins WHERE challenge=? AND origin=?
    AND expires_at>unixepoch() RETURNING challenge,owner_id,staff_ids`).bind(challenge,origin).first();
  if (!attempt) return expired(send);
  const handle = response.response.userHandle;
  // Match a discoverable credential to the challenge snapshot, then recheck
  // its account and public key. Identity and role never come from the client.
  const technical = attempt.owner_id && handle===base64url.encode(encode(attempt.owner_id));
  const staffId = !technical && JSON.parse(attempt.staff_ids || '[]').find(id=>handle===base64url.encode(encode(id)));
  if (!technical && !staffId) return denied(send);
  const user = technical
    ? await db.prepare('SELECT * FROM owner_passkey WHERE id=?').bind(attempt.owner_id).first()
    : await db.prepare("SELECT * FROM staff_access WHERE state='active' AND id=?").bind(staffId).first();
  if (!user || response.id!==user.credential_id) return denied(send);
  let result;
  try {
    result = await verifyAuthenticationResponse({...checks(response,origin,attempt.challenge),credential:{
      id:user.credential_id, publicKey:base64url.decode(user.public_key), counter:user.counter,
    }});
  } catch { return denied(send); }
  if (!result.verified) return denied(send);
  const update = technical
    ? 'UPDATE owner_passkey SET counter=? WHERE id=? AND counter=?'
    : "UPDATE staff_access SET counter=? WHERE id=? AND state='active' AND counter=?";
  const saved = await db.prepare(update).bind(result.authenticationInfo.newCounter,user.id,user.counter).run();
  if (!saved.meta.changes) return denied(send);
  const session = technical ? await issueOwnerKeySession(env,user.id,agent) : await issueManagerSession(env,user.id,agent);
  if (!session) return denied(send);
  return send(200,{session,...sessionLimits,role:technical?'admin':user.role,name:technical?null:user.name});
}

export async function passkey(request, env, path, send, origin, ip) {
  const action = path.slice('/admin/passkey/'.length);
  if (request.method!=='POST' || !['register-options','register','login-options','login'].includes(action))
    return send(404,{error:'Operação desconhecida.'});
  if (!(await env.ADMIN_LIMIT.limit({key:'passkey:'+ip})).success) return limited(send);
  const data = await readData(request,32768);
  if (!data) return send(400,{error:'Pedido inválido.'});
  if (action==='register-options') return inviteOptions(env.DB,send,data.token,origin);
  if (action==='register') return acceptInvite(env.DB,send,data.response,origin);
  if (action==='login-options') return loginOptions(env.DB,send,origin);
  return login(env,send,data.response,origin,request.headers.get('User-Agent')||'');
}

// The legacy owner_passkey table holds the technical administrator's key.
// Activation and removal require the administrator's existing session AND a fresh
// password + TOTP check. A failed check does not sign the current session out.
const liveOwner = `EXISTS (SELECT 1 FROM admin_sessions WHERE id=? AND staff_id IS NULL
  AND expires_at>unixepoch() AND last_activity>unixepoch()-${IDLE_SECONDS})`;
const ownerConflict = send => send(409,{error:'O acesso mudou ou já existe uma chave do administrador técnico. Atualiza o painel.'});

async function enrolOwner(db, send, session, response, origin) {
  const challenge = challengeOf(response);
  if (!challenge) return expired(send);
  const attempt = await db.prepare(`DELETE FROM owner_enrolments WHERE session_id=? AND challenge=?
    AND origin=? AND expires_at>unixepoch() RETURNING challenge,user_id`).bind(session,challenge,origin).first();
  if (!attempt) return expired(send);
  const key = await register(response,origin,attempt.challenge);
  if (!key) return send(403,{error:'Não foi possível validar a chave do dispositivo.'});
  const publicKey = base64url.encode(key.publicKey);
  const [created] = await db.batch([
    db.prepare(`INSERT INTO owner_passkey(slot,id,credential_id,public_key,counter,created_at)
      SELECT 1,?,?,?,?,unixepoch() WHERE ${liveOwner}
      AND NOT EXISTS (SELECT 1 FROM staff_access WHERE credential_id=? OR public_key=?)
      ON CONFLICT(slot) DO NOTHING RETURNING created_at`)
      .bind(attempt.user_id,key.id,publicKey,key.counter,session,key.id,publicKey),
    db.prepare('DELETE FROM owner_enrolments WHERE EXISTS (SELECT 1 FROM owner_passkey)'),
  ]);
  if (!created.results.length) return ownerConflict(send);
  return send(200,{active:true,createdAt:created.results[0].created_at});
}

export async function ownerKey(request,env,path,send,identity,origin,ip) {
  if (identity.role!=='admin') return send(403,{error:'Função reservada ao administrador técnico.'});
  const db = env.DB;
  if (request.method==='GET' && path==='/admin/owner-key') {
    const row = await db.prepare('SELECT created_at FROM owner_passkey').first();
    return send(200,row ? {active:true,createdAt:row.created_at} : {active:false});
  }
  if (request.method!=='POST' || !['/admin/owner-key/options','/admin/owner-key/register','/admin/owner-key/revoke'].includes(path))
    return send(404,{error:'Operação desconhecida.'});
  if (!(await env.ADMIN_LIMIT.limit({key:ip})).success) return limited(send);
  const registering = path==='/admin/owner-key/register';
  const data = await readData(request,registering ? 32768 : 1024);
  if (!data) return send(400,{error:'Pedido inválido.'});
  if (registering) return enrolOwner(db,send,identity.id,data.response,origin);
  if (!await validOwnerPassword(env,data.password) || !validOwnerCode(env,data.code))
    return send(403,{error:'A chave de acesso ou o código da aplicação não são válidos.'});
  if (path==='/admin/owner-key/revoke') {
    await db.batch([
      db.prepare(`DELETE FROM owner_passkey WHERE ${liveOwner}`).bind(identity.id),
      db.prepare(`DELETE FROM owner_enrolments WHERE ${liveOwner}`).bind(identity.id),
      db.prepare(`DELETE FROM admin_sessions WHERE staff_id IS NULL AND id<>? AND ${liveOwner}`).bind(identity.id,identity.id),
    ]);
    return send(200,{active:false});
  }
  const id = crypto.randomUUID();
  const options = await registrationOptions(new URL(origin).hostname,id,'Administrador técnico · Furna');
  const result = await db.prepare(`INSERT INTO owner_enrolments(session_id,challenge,user_id,origin,expires_at)
    SELECT ?,?,?,?,unixepoch()+180 WHERE ${liveOwner} AND NOT EXISTS (SELECT 1 FROM owner_passkey)
    ON CONFLICT(session_id) DO UPDATE SET challenge=excluded.challenge,user_id=excluded.user_id,
      origin=excluded.origin,expires_at=excluded.expires_at`).bind(identity.id,options.challenge,id,origin,identity.id).run();
  return result.meta.changes ? send(200,{options}) : ownerConflict(send);
}
