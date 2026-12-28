import { base64url } from 'jose';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { issueManagerSession, sessionLimits } from './admin-auth.mjs';

const encode = text => new TextEncoder().encode(text);
const digest = async token => base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256', encode(token))));
const managerActions = new Set([
  'POST /admin/walkin', 'POST /admin/extend', 'POST /admin/service', 'POST /admin/search', 'GET /admin/alerts',
  'GET /admin', 'GET /admin/availability', 'GET /admin/history', 'GET /admin/blocks',
  'GET /admin/table-agenda', 'GET /admin/floor', 'POST /admin/manual', 'POST /admin/contacted',
  'POST /admin/blocks', 'POST /admin/unblock', 'POST /admin/position', 'PATCH /admin/edit',
  'PATCH /admin/contact', 'PATCH /admin/assign', 'PATCH /admin/bookings',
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

const safeFields = 'id,name,state,expires_at,verification,last_login';
export async function manageAccess(request, db, path, send) {
  const conflict = () => send(409,{error:'O acesso mudou ou o convite expirou. Atualiza o painel.'});
  if (path==='/admin/access' && request.method==='GET') {
    const access = await db.prepare(`SELECT ${safeFields} FROM staff_access
      WHERE state='active' OR expires_at>unixepoch()`).first();
    return send(200,{access});
  }
  if (request.method!=='POST') return send(405,{error:'Método inválido.'});
  const data = await readData(request, 1024);
  if (!data) return send(400,{error:'Pedido inválido.'});
  if (path==='/admin/access/invite') {
    const name = typeof data.name==='string' && data.name.trim();
    if (!name || name.length>80 || /[\p{Cc}\p{Cf}]/u.test(name))
      return send(400,{error:'Indica um nome com até 80 caracteres.'});
    const token = base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    // One transaction. Even a second owner tab cannot overwrite a live invitation.
    const [,result] = await db.batch([
      db.prepare('DELETE FROM staff_access WHERE expires_at<=unixepoch()'),
      db.prepare(`INSERT INTO staff_access (slot,id,name,state,invite_hash,expires_at)
        VALUES (1,?,?,'invited',?,unixepoch()+1800) ON CONFLICT(slot) DO NOTHING
        RETURNING ${safeFields}`).bind(id,name,await digest(token)),
    ]);
    const access = result.results[0];
    return access ? send(201,{access,token}) : conflict();
  }
  if (typeof data.id!=='string') return send(400,{error:'Identificador em falta.'});
  if (path==='/admin/access/approve') {
    if (typeof data.verification!=='string' || !/^\d{6}$/.test(data.verification)) return conflict();
    const access = await db.prepare(`UPDATE staff_access SET state='active',verification=NULL,expires_at=NULL
      WHERE id=? AND state='pending' AND expires_at>unixepoch() AND verification=?
      RETURNING ${safeFields}`).bind(data.id,data.verification).first();
    return access ? send(200,{access}) : conflict();
  }
  if (path==='/admin/access/revoke' && typeof data.state==='string') {
    const result = await db.prepare('DELETE FROM staff_access WHERE id=? AND state=?').bind(data.id,data.state).run();
    return result.meta.changes ? send(200,{access:null}) : conflict();
  }
  return send(404,{error:'Operação desconhecida.'});
}

const badInvite = send => send(400,{error:'Convite inválido, já usado ou expirado. Pede um novo convite ao proprietário.'});
const denied = send => send(401,{error:'Não foi possível entrar. Confirma se o proprietário já autorizou esta chave.'});

async function options(db, send, register, data, rpID) {
  let user, options;
  if (register) {
    if (typeof data.token!=='string' || !/^[\w-]{43}$/.test(data.token)) return badInvite(send);
    user = await db.prepare(`SELECT id,name FROM staff_access WHERE state='invited'
      AND invite_hash=? AND expires_at>unixepoch()`).bind(await digest(data.token)).first();
    if (!user) return badInvite(send);
    options = await generateRegistrationOptions({
      rpID, rpName:'Furna · Gestão', userID:encode(user.id), userName:user.name,
      userDisplayName:user.name, supportedAlgorithmIDs:[-7,-257], timeout:90000,
      authenticatorSelection:{residentKey:'required',userVerification:'required'},
    });
  } else {
    // Discoverable credential. Never publish a name, id or credential allow-list.
    options = await generateAuthenticationOptions({rpID,userVerification:'required',timeout:90000});
    user = await db.prepare("SELECT id FROM staff_access WHERE state='active'").first();
  }
  if (user) {
    await db.batch([
      db.prepare('DELETE FROM staff_challenges WHERE expires_at<=unixepoch()'),
      db.prepare(`INSERT INTO staff_challenges (challenge,purpose,access_id,expires_at)
        SELECT ?,?,id,unixepoch()+300 FROM staff_access WHERE id=? AND state=?`)
        .bind(options.challenge,register?'register':'login',user.id,register?'invited':'active'),
    ]);
  }
  return send(200,{options});
}

async function verify(db, env, send, register, data, origin, rpID, agent) {
  const response = data.response;
  let client;
  try { client = JSON.parse(new TextDecoder().decode(base64url.decode(response.response.clientDataJSON))); }
  catch { return denied(send); }
  if (typeof client?.challenge!=='string' || client.crossOrigin || client.topOrigin) return denied(send);
  // A challenge is bound to one account and ceremony. Consume it even on failure.
  const attempt = await db.prepare(`DELETE FROM staff_challenges
    WHERE challenge=? AND purpose=? AND expires_at>unixepoch() RETURNING access_id,challenge`)
    .bind(client.challenge,register?'register':'login').first();
  if (!attempt) return send(400,{error:'O pedido expirou. Tenta de novo.'});
  const checks = {
    response, expectedOrigin:origin, expectedRPID:rpID, expectedChallenge:attempt.challenge,
    requireUserVerification:true,
  };
  if (register) {
    let result;
    try { result = await verifyRegistrationResponse({...checks,supportedAlgorithmIDs:[-7,-257]}); }
    catch { return denied(send); }
    if (!result.verified || !result.registrationInfo) return denied(send);
    const key = result.registrationInfo.credential;
    const verification = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6,'0');
    const saved = await db.prepare(`UPDATE staff_access SET state='pending',invite_hash=NULL,
      credential_id=?,public_key=?,counter=?,verification=?
      WHERE id=? AND state='invited' AND expires_at>unixepoch()`)
      .bind(key.id,base64url.encode(key.publicKey),key.counter,verification,attempt.access_id).run();
    return saved.meta.changes ? send(200,{verification}) : badInvite(send);
  }
  const user = await db.prepare("SELECT * FROM staff_access WHERE state='active' AND id=?").bind(attempt.access_id).first();
  if (!user || response.id!==user.credential_id || response.response.userHandle!==base64url.encode(encode(user.id)))
    return denied(send);
  let result;
  try {
    result = await verifyAuthenticationResponse({...checks,credential:{
      id:user.credential_id, publicKey:base64url.decode(user.public_key), counter:user.counter,
    }});
  } catch { return denied(send); }
  if (!result.verified) return denied(send);
  const saved = await db.prepare(`UPDATE staff_access SET counter=?
    WHERE id=? AND state='active' AND counter=?`).bind(result.authenticationInfo.newCounter,user.id,user.counter).run();
  if (!saved.meta.changes) return denied(send);
  const session = await issueManagerSession(env,user.id,agent);
  return session ? send(200,{session,...sessionLimits,role:'manager',name:user.name}) : denied(send);
}

export async function passkey(request, env, path, send, origin, ip) {
  const action = path.slice('/admin/passkey/'.length);
  if (request.method!=='POST' || !['register-options','register','login-options','login'].includes(action))
    return send(404,{error:'Operação desconhecida.'});
  if (!(await env.ADMIN_LIMIT.limit({key:'passkey:'+ip})).success)
    return send(429,{error:'Demasiadas tentativas. Aguarda um minuto.'});
  const data = await readData(request,32768);
  if (!data) return send(400,{error:'Pedido inválido.'});
  const rpID = new URL(origin).hostname;
  const register = action.startsWith('register');
  if (action.endsWith('-options')) return options(env.DB,send,register,data,rpID);
  return verify(env.DB,env,send,register,data,origin,rpID,request.headers.get('User-Agent')||'');
}
