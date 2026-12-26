import assert from 'node:assert/strict';
import { TOTP, Secret } from 'otpauth';
import { decodeJwt, SignJWT } from 'jose';
import { createTestD1 } from './test-d1.mjs';
import worker from './worker.mjs';

const { db, DB } = createTestD1();
const secret = new Secret();
const env = {
  ADMIN_TOKEN:crypto.randomUUID(), ADMIN_TOTP_SECRET:secret.base32, ADMIN_SESSION_SECRET:crypto.randomUUID(),
  ADMIN_LIMIT:{limit:async () => ({success:true})}, DB,
};
const origin = 'https://noooanyway.github.io';
const login = (password,code,requestOrigin=origin) => worker.fetch(new Request('https://example.test/admin/login',{
  method:'POST',headers:{Origin:requestOrigin,'Content-Type':'application/json'},
  body:JSON.stringify({password,code}),
}),env);
const dashboard = (token,config=env) => worker.fetch(new Request('https://example.test/admin',{
  headers:{Authorization:'Bearer '+token},
}),config);

try {
  const code = new TOTP({secret}).generate();
  assert.equal((await login('errada',code)).status,401);
  assert.equal((await login(env.ADMIN_TOKEN,'abcdef')).status,401);
  assert.equal((await login(env.ADMIN_TOKEN,code,'https://evil.example')).status,403);
  assert.equal((await dashboard(env.ADMIN_TOKEN)).status,401,'chave antiga isolada não deve dar acesso');
  const response = await login(env.ADMIN_TOKEN,code);
  assert.equal(response.status,200);
  const {session,expiresIn} = await response.json();
  assert.equal(expiresIn,28800);
  assert.equal((await dashboard(session)).status,200);
  // Keep the real session identifier so this denial specifically checks JWT expiry.
  const expired = await new SignJWT(decodeJwt(session)).setProtectedHeader({alg:'HS256'})
    .setExpirationTime('1s ago').sign(new TextEncoder().encode(env.ADMIN_SESSION_SECRET));
  assert.equal((await dashboard(expired)).status,401);
  assert.equal((await dashboard(session,{...env,ADMIN_TOTP_SECRET:''})).status,401);
  console.log('PASS: segundo fator, origem, sessão, expiração e bloqueio da chave isolada.');
} finally {
  db.close();
}
