import { TOTP, Secret } from 'otpauth';
import { SignJWT, jwtVerify } from 'jose';
const encoder = new TextEncoder();
function session(env, claims) {
 return new SignJWT(claims).setProtectedHeader({alg:'HS256'})
  .setIssuer('furna-admin').setAudience('furna-admin').setIssuedAt().setExpirationTime('15m')
  .sign(encoder.encode(env.ADMIN_SESSION_SECRET));
}
export function issueManagerSession(env, id) {
 if (!id || !env.ADMIN_TOTP_SECRET || !(env.ADMIN_SESSION_SECRET?.length >= 32)) throw Error('Acesso indisponível.');
 return session(env, {scope:'manager', sub:id});
}
export async function issueAdminSession(env, code) {
 if (!env.ADMIN_TOTP_SECRET || !env.ADMIN_SESSION_SECRET || env.ADMIN_SESSION_SECRET.length < 32 || !/^\d{6}$/.test(code || '')) return null;
 try {
  const totp = new TOTP({secret: Secret.fromBase32(env.ADMIN_TOTP_SECRET), algorithm:'SHA1', digits:6, period:30});
  if (totp.validate({token:code,window:1}) === null) return null;
  return await session(env, {scope:'admin'});
 } catch { return null; }
}
export async function adminIdentity(env, token) {
 if (!env.ADMIN_TOTP_SECRET || !(env.ADMIN_SESSION_SECRET?.length >= 32) || !token) return null;
 let claims;
 try {
  const verified = await jwtVerify(token,encoder.encode(env.ADMIN_SESSION_SECRET),{
   algorithms:['HS256'],issuer:'furna-admin',audience:'furna-admin',maxTokenAge:'15m'
  });
  claims = verified.payload;
 } catch { return null; }
 if (claims.scope === 'admin') return {role:'owner'};
 if (claims.scope !== 'manager' || !claims.sub) return null;
 // Do not trust a still-valid session once the owner has revoked this account.
 const person = await env.DB.prepare("SELECT name FROM staff_access WHERE id=? AND state='active'").bind(claims.sub).first();
 return person ? {role:'manager', name:person.name} : null;
}
