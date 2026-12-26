import assert from 'node:assert/strict';
import {TOTP, Secret} from 'otpauth';
import worker from './worker.mjs';
let limited=false,queries=0;
const env={ENABLE_PUBLIC_BOOKINGS:'true',ADMIN_TOKEN:'senha-teste',ADMIN_LIMIT:{limit:async()=>({success:!limited})},BOOKING_LIMIT:{limit:async()=>({success:true})},DB:{prepare(sql){return {sql,bind(){return this}}},async batch(){queries++;return [{results:[]},{results:[{id:1,seats:4}]},{results:[]},{results:[{total:0}]}]}}};
let r=await worker.fetch(new Request('https://example.test/admin'),env);assert.equal(r.status,401);assert.equal(queries,0);
const origin='https://noooanyway.github.io';
const secret=new Secret();
env.ADMIN_TOTP_SECRET=secret.base32;
env.ADMIN_SESSION_SECRET=crypto.randomUUID();
const login=()=>worker.fetch(new Request('https://example.test/admin/login',{
 method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
 body:JSON.stringify({password:env.ADMIN_TOKEN,code:new TOTP({secret}).generate()}),
}),env);
const {session}=await (await login()).json();
r=await worker.fetch(new Request('https://example.test/admin',{headers:{Authorization:'Bearer '+session,Origin:origin}}),env);assert.equal(r.status,200);assert.equal((await r.json()).tables.length,1);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
limited=true;r=await login();assert.equal(r.status,429);
r=await worker.fetch(new Request('https://example.test/bookings',{method:'POST'}),env);assert.equal(r.status,403);
console.log('PASS: autenticação, limite, origem e origem não autorizada bloqueada.');
