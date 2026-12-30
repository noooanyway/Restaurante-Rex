// Real WebAuthn verification against ephemeral authenticators, with an in-memory D1.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { Secret, TOTP } from 'otpauth';
import worker from './worker.mjs';
import { createTestD1 } from './test-d1.mjs';

const origin = 'https://noooanyway.github.io';
const rp = new URL(origin).hostname;
const hash = bytes => createHash('sha256').update(bytes).digest();
const encode = bytes => Buffer.from(bytes).toString('base64url');

// Each device has its own resident credential. Only its public key goes to the Worker.
function device(options) {
  assert.equal(options.rp.id,rp);
  assert.equal(options.authenticatorSelection.userVerification,'required');
  assert.equal(options.authenticatorSelection.residentKey,'required');
  const {privateKey,publicKey} = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const {x,y} = publicKey.export({format:'jwk'});
  const cose = isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],
    [-2,Buffer.from(x,'base64url')],[-3,Buffer.from(y,'base64url')]]));
  const rawId = randomBytes(32);
  const credential = {type:'public-key',id:encode(rawId),rawId:encode(rawId),clientExtensionResults:{}};
  const client = (type,challenge) => Buffer.from(JSON.stringify({type,challenge,origin,crossOrigin:false}));
  let count = 0;
  return {
    userHandle:options.user.id,
    registration(verified=true) {
      // AT + UP + optional UV, counter zero, empty AAGUID, credential length and key.
      const authData = Buffer.concat([hash(rp),Buffer.from([verified ? 0x45 : 0x41]),
        Buffer.alloc(20),Buffer.from([0,rawId.length]),rawId,cose]);
      const attestation = isoCBOR.encode(new Map([['fmt','none'],['authData',authData],['attStmt',new Map()]]));
      return {...credential,response:{attestationObject:encode(attestation),
        clientDataJSON:encode(client('webauthn.create',options.challenge))}};
    },
    assertion(challenge,verified=true) {
      const bytes = client('webauthn.get',challenge);
      const counter = Buffer.alloc(4);
      counter.writeUInt32BE(++count);
      const authData = Buffer.concat([hash(rp),Buffer.from([verified ? 5 : 1]),counter]);
      const signature = sign('sha256',Buffer.concat([authData,hash(bytes)]),privateKey);
      return {...credential,response:{userHandle:options.user.id,clientDataJSON:encode(bytes),
        authenticatorData:encode(authData),signature:encode(signature)}};
    },
  };
}

const {db,DB} = createTestD1();
const totp = new TOTP({secret:new Secret()});
let limited = false;
const env = {DB, ADMIN_TOKEN:crypto.randomUUID(), ADMIN_TOTP_SECRET:totp.secret.base32,
  ADMIN_SESSION_SECRET:crypto.randomUUID(),ADMIN_LIMIT:{limit:async()=>({success:!limited})}};
const factors = () => ({password:env.ADMIN_TOKEN,code:totp.generate()});
async function call(token,path,body,expected=200,site=origin) {
  const headers = {Origin:site,'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer '+token;
  const result = await worker.fetch(new Request('https://local.test/admin/'+path,{
    method:body?'POST':'GET',headers,body:JSON.stringify(body),
  }),env);
  assert([expected].flat().includes(result.status),path+' returned '+result.status+', expected '+expected);
  return result.json();
}
const challenge = async () => {
  const {options} = await call(null,'passkey/login-options',{});
  assert.equal(options.rpId,rp);
  assert.equal(options.userVerification,'required');
  assert(!options.allowCredentials?.length && !options.user);
  return options.challenge;
};
const check = (session,status=200)=>call(session,'session/check',{activityAge:null},status);
const denied = [400,401];
try {
  const {session:owner} = await call(null,'login',factors());
  const {session:other} = await call(null,'login',factors());
  const enroll = async () => device((await call(owner,'owner-key/options',factors())).options);
  await call(null,'owner-key',undefined,401);
  assert.deepEqual(await call(owner,'owner-key'),{active:false});
  for (const action of ['options','revoke']) {
    const path = 'owner-key/'+action;
    await call(owner,path,{...factors(),password:'incorrect'},403);
    await call(owner,path,{...factors(),code:'invalid'},403);
    await call(owner,path,factors(),403,'https://untrusted.invalid');
    limited=true;
    await call(owner,path,factors(),429);
    limited=false;
  }
  const expiredRegistration = (await enroll()).registration();
  db.exec('UPDATE owner_enrolments SET expires_at=unixepoch()-1');
  await call(owner,'owner-key/register',{response:expiredRegistration},400);
  const unverified = await enroll();
  await call(owner,'owner-key/register',{response:unverified.registration(false)},403);
  await call(owner,'owner-key/register',{response:unverified.registration()},400);
  const foreign = (await enroll()).registration();
  await call(other,'owner-key/register',{response:foreign},[400,403,409]);
  assert.deepEqual(await call(owner,'owner-key'),{active:false});
  const phone = await enroll();
  const registration = {response:phone.registration()};
  const active = await call(owner,'owner-key/register',registration);
  assert.equal(active.active,true);
  assert(Number.isInteger(active.createdAt) && Math.abs(Date.now()/1000-active.createdAt)<10);
  assert.deepEqual(await call(owner,'owner-key'),{active:true,createdAt:active.createdAt});
  await call(owner,'owner-key/register',registration,[400,403,409]);
  await call(owner,'owner-key/options',factors(),409);

  // Login must work before a team account exists, and a challenge can only be used once.
  const expiredAssertion = phone.assertion(await challenge());
  db.exec('UPDATE passkey_logins SET expires_at=unixepoch()-1');
  await call(null,'passkey/login',{response:expiredAssertion},400);
  const once = await challenge();
  await call(null,'passkey/login',{response:phone.assertion(once,false)},401);
  await call(null,'passkey/login',{response:phone.assertion(once)},400);
  const login = {response:phone.assertion(await challenge())};
  const signedIn = await call(null,'passkey/login',login);
  assert.equal(signedIn.role,'admin');
  assert.equal(signedIn.expiresIn,28800);
  assert.equal(signedIn.idleSeconds,1800);
  assert.equal((await check(signedIn.session)).role,'admin');
  await call(null,'passkey/login',login,400);

  const {token,access} = await call(owner,'access/invite',{name:'Funcionário de teste',role:'manager'},201);
  const staff = device((await call(null,'passkey/register-options',{token})).options);
  const {verification} = await call(null,'passkey/register',{response:staff.registration()});
  await call(owner,'access/approve',{id:access.id,verification});
  const manager = await call(null,'passkey/login',{response:staff.assertion(await challenge())});
  assert.equal(manager.role,'manager');
  assert.equal(manager.name,access.name);
  const mismatched = staff.assertion(await challenge());
  mismatched.response.userHandle = phone.userHandle;
  await call(null,'passkey/login',{response:mismatched},401);
  await call(manager.session,'owner-key',undefined,403);
  await call(manager.session,'owner-key/options',factors(),403);
  await call(manager.session,'owner-key/register',registration,403);
  await call(manager.session,'owner-key/revoke',factors(),403);
  const again = await call(null,'passkey/login',{response:phone.assertion(await challenge())});
  assert.equal(again.role,'admin');
  const outstanding = phone.assertion(await challenge());
  assert.deepEqual(await call(owner,'owner-key/revoke',factors()),{active:false});
  await call(null,'passkey/login',{response:outstanding},denied);
  await call(null,'passkey/login',{response:phone.assertion(await challenge())},denied);
  for (const token of [other,signedIn.session,again.session]) await check(token,401);
  assert.equal((await check(manager.session)).role,'manager');
  assert.deepEqual(await call(owner,'owner-key'),{active:false});
  const {session:recovery} = await call(null,'login',factors());
  const next = device((await call(recovery,'owner-key/options',factors())).options);
  await call(recovery,'owner-key/register',{response:next.registration()});
  await call(null,'passkey/login',{response:phone.assertion(await challenge())},denied);
  assert.equal((await call(null,'passkey/login',{response:next.assertion(await challenge())})).role,'admin');
  assert.equal((await call(null,'passkey/login',{response:staff.assertion(await challenge())})).role,'manager');
  // A distinct owner can invite multiple people without inheriting technical access.
  const invite = async (by,name,role) => {
    const {token,access} = await call(by,'access/invite',{name,role},201);
    const opts = await call(null,'passkey/register-options',{token});
    assert.equal(opts.role,role);
    const key = device(opts.options);
    const {verification} = await call(null,'passkey/register',{response:key.registration()});
    const early = await challenge();
    await call(by,'access/approve',{id:access.id,verification});
    await call(null,'passkey/login',{response:key.assertion(early)},401);
    const entry = await call(null,'passkey/login',{response:key.assertion(await challenge())});
    assert.equal(entry.role,role);
    assert.equal((await check(entry.session)).name,name);
    return {...entry,id:access.id,key};
  };
  await call(recovery,'access/invite',{name:'X',role:'admin'},400);
  const proprietor = await invite(recovery,'Proprietário de teste','owner');
  const p = proprietor.session;
  await call(recovery,'access/invite',{name:'Segundo',role:'owner'},409);
  await call(p,'access/invite',{name:'Outro',role:'owner'},403);
  await call(p,'access/revoke',{id:proprietor.id,state:'active'},409);
  await call(p,'owner-key',undefined,403);
  await call(p,'owner-key/revoke',factors(),403);
  await call(p,'email-queue-test',{},403);
  await call(p,'settings');
  await call(p,'tables',{seats:4},201);
  const a = await invite(p,'Ana','manager');
  const b = await invite(p,'João','manager');
  await call(b.session,'settings',undefined,403);
  await call(a.session,'access/invite',{name:'Extra',role:'manager'},403);
  const team = (await call(p,'access')).accesses;
  assert.equal(team.length,3);
  assert(team.every(person=>person.role==='manager' && !person.credential_id && !person.public_key));
  const all = await call(recovery,'sessions');
  const mine = await call(p,'sessions');
  assert(!mine.users.some(user=>user.role==='admin'));
  assert(!mine.sessions.some(session=>session.userId==='admin'));
  await call(p,'sessions/end',{id:all.sessions.find(s=>s.current).id},404);
  await call(p,'sessions/end',{id:mine.sessions.find(s=>s.userId===a.id).id});
  await check(a.session,401);
  await check(b.session);
  await call(p,'access/revoke',{id:b.id,state:'active'});
  await check(b.session,401);
  await call(recovery,'access/revoke',{id:proprietor.id,state:'active'});
  await check(p,401);
  await check(recovery);
  await call(null,'passkey/login',{response:proprietor.key.assertion(await challenge())},denied);
  console.log('PASS: administrador, proprietário, vários funcionários, convites, sessões isoladas e revogação.');
} finally {
  db.close();
}
