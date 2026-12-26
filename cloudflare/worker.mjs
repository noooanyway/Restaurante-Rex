import { issueAdminSession, adminIdentity, sessionLimits, sessionRequest } from './admin-auth.mjs';
import { canManage, manageAccess, passkey } from './staff-access.mjs';
import { deliveryError, sendNotification } from './email.mjs';
// ADMIN_TOKEN is configured as a Cloudflare secret, never in this file.
const origin = 'https://noooanyway.github.io';
const enc = new TextEncoder();
const validEmail=v=>typeof v==='string'&&v.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(v);
const validPhone=v=>typeof v==='string'&&/^\+?[\d\s()-]{7,30}$/.test(v)&&v.replace(/\D/g,'').length>=7&&v.replace(/\D/g,'').length<=15;
async function sameSecret(a,b){if(!a||!b)return false;const [x,y]=await Promise.all([crypto.subtle.digest('SHA-256',enc.encode(a)),crypto.subtle.digest('SHA-256',enc.encode(b))]);const x8=new Uint8Array(x),y8=new Uint8Array(y);let difference=0;for(let i=0;i<x8.length;i++)difference|=x8[i]^y8[i];return difference===0;}

function adminBookings(db, today, date, id) {
 // Only scan history for the recent list, selected day and upcoming work.
 const candidates = id ? 'candidates AS (SELECT id FROM reservations WHERE id=?)' : `
  recent AS (SELECT id FROM reservations ORDER BY date DESC,time,id LIMIT 500),
  candidates AS (
   SELECT id FROM recent
   UNION SELECT id FROM reservations WHERE date=? OR date>=?
  )`;
 const priority = id ? '' : `WHERE date=? OR (date>=? AND status='pending')
  OR needs_contact=1 OR id IN (SELECT id FROM recent)`;
 // History IDs resolve events in the same second. An initial phone booking
 // has no status change, but a later change to its schedule needs a call.
 const query = db.prepare(`WITH ${candidates}, flagged AS (
  SELECT r.id,r.date,r.time,r.name,r.phone,r.email,r.people,r.children,r.babies,r.chair,r.message,
   CASE WHEN r.status='pending' AND r.expires_at<=unixepoch() THEN 'expired' ELSE r.status END AS status,
   r.table_ids,r.expires_at,c.actor AS contacted_by,c.created_at AS contacted_at,
   substr(c.action,length('Cliente contactado por ')+1) AS contact_channel,
   CASE WHEN r.date>=? AND r.status IN ('approved','rejected','cancelled') AND EXISTS (
    SELECT 1 FROM reservation_history h
    WHERE h.reservation_id=r.id AND h.id>coalesce(c.id,0)
     AND (h.action GLOB ('Estado: * → ' || r.status)
       OR (r.status='approved' AND h.action='Data, hora ou grupo alterados'))
   ) THEN 1 ELSE 0 END AS needs_contact
  FROM candidates p JOIN reservations r ON r.id=p.id
  LEFT JOIN reservation_history c ON c.id=(
   SELECT id FROM reservation_history WHERE reservation_id=r.id
    AND action GLOB 'Cliente contactado por *' ORDER BY id DESC LIMIT 1
  )
 ) SELECT * FROM flagged ${priority} ORDER BY date DESC,time,id`);
 return id ? query.bind(id,today) : query.bind(date,today,today,date,today);
}

export default {
 async scheduled(_event,env,ctx){ctx.waitUntil(processOutbox(env));},
 async fetch(request,env){
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
 const requestOrigin=request.headers.get('Origin');
 const allowedOrigin=requestOrigin===origin || (env.ALLOW_LOCAL_TEST==='1' && requestOrigin==='http://127.0.0.1:3006');
 if(allowedOrigin)headers['Access-Control-Allow-Origin']=requestOrigin;
 const send=(status,data)=>new Response(JSON.stringify(data),{status,headers});
 if(request.method==='OPTIONS'){if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, POST, PATCH, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'}});}
 const path=new URL(request.url).pathname;
 const ip=request.headers.get('CF-Connecting-IP')||'unknown';
 if((path==='/availability'||path==='/bookings')&&env.ENABLE_PUBLIC_BOOKINGS!=='true')return send(503,{error:'Reservas online ainda indisponíveis.'});
 if(path==='/availability'&&request.method==='GET'){
  const date=new URL(request.url).searchParams.get('date')||'';const parsed=new Date(date+'T12:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)return send(400,{error:'Data inválida.'});
  if(parsed.getUTCDay()===1)return send(200,{slots:[]});
  const [tables,reservations,blocks]=await env.DB.batch([env.DB.prepare('SELECT id,seats FROM dining_tables WHERE active=1'),env.DB.prepare("SELECT time,table_ids FROM reservations WHERE date=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch())))").bind(date),env.DB.prepare('SELECT start,end FROM schedule_blocks WHERE date=?').bind(date)]);
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  const slots=['12:00','12:15','12:30','12:45','13:00','13:15','13:30','13:45','14:00','19:00','19:15','19:30','19:45','20:00','20:15','20:30','20:45','21:00'].filter(time=>`${date} ${time}`>now && !blocks.results.some(b=>minutes(time)<minutes(b.end)&&minutes(time)+60>minutes(b.start))).map(time=>{const occupied=new Set();for(const r of reservations.results)if(Math.abs(minutes(r.time)-minutes(time))<60){const ids=JSON.parse(r.table_ids);if(!Array.isArray(ids)||ids.some(id=>!Number.isInteger(id)))throw Error('Invalid table assignment');ids.forEach(id=>occupied.add(id))}const free=tables.results.filter(t=>!occupied.has(t.id));return {time,tables:free.length,seats:free.reduce((n,t)=>n+t.seats,0)}});return send(200,{slots});
 }
 if(path==='/bookings'&&request.method==='POST'){
  if(!(await env.BOOKING_LIMIT.limit({key:ip})).success)return send(429,{error:'Demasiados pedidos. Tente mais tarde.'});
  if(request.headers.get('Origin')!==origin && !(env.ALLOW_LOCAL_TEST==='1'&&allowedOrigin))return send(403,{error:'Origem não autorizada.'});
  if(Number(request.headers.get('Content-Length')||0)>8192)return send(413,{error:'Pedido demasiado longo.'});
  let d;try{const raw=await request.text();if(raw.length>8192)return send(413,{error:'Pedido demasiado longo.'});d=JSON.parse(raw)}catch{return send(400,{error:'Pedido inválido.'})}
  const date=typeof d.date==='string'?d.date:'';const parsed=new Date(date+'T12:00:00Z');const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
  const times=['12:00','12:15','12:30','12:45','13:00','13:15','13:30','13:45','14:00','19:00','19:15','19:30','19:45','20:00','20:15','20:30','20:45','21:00'];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date||parsed.getUTCDay()===1||!times.includes(d.time)||`${date} ${d.time}`<=now||typeof d.name!=='string'||!d.name.trim()||d.name.length>120||!validPhone(d.phone)||![d.people,d.children,d.babies].every(Number.isInteger)||d.people<1||d.people>48||d.children<0||d.babies<0||d.children+d.babies>=d.people||typeof d.message!=='string'||d.message.length>2000||!validEmail(d.email))return send(400,{error:'Verifique os dados e o horário.'});
  const id=crypto.randomUUID();const sql=`WITH free AS (SELECT t.id,t.seats FROM dining_tables t WHERE t.active=1 AND NOT EXISTS (SELECT 1 FROM schedule_blocks bl WHERE bl.date=? AND bl.start < substr(time(?,'+60 minutes'),1,5) AND bl.end > ?) AND NOT EXISTS (SELECT 1 FROM reservations r,json_each(r.table_ids) j WHERE r.date=? AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND abs((CAST(substr(r.time,1,2) AS INTEGER)*60+CAST(substr(r.time,4,2) AS INTEGER))-(CAST(substr(?,1,2) AS INTEGER)*60+CAST(substr(?,4,2) AS INTEGER)))<60 AND j.value=t.id)), ranked AS (SELECT id,seats,SUM(seats) OVER (ORDER BY id) cumulative FROM free), chosen AS (SELECT id,seats FROM ranked WHERE cumulative-seats<?) INSERT INTO reservations(id,date,time,name,phone,people,children,babies,chair,message,status,table_ids,email,expires_at) SELECT ?,?,?,?,?,?,?,?,?,?,'pending',json_group_array(id),?,NULL FROM chosen HAVING COALESCE(SUM(seats),0)>=?`;
  const result=await env.DB.prepare(sql).bind(date,d.time,d.time,date,d.time,d.time,d.people,id,date,d.time,d.name.trim(),d.phone,d.people,d.children,d.babies,d.chair?1:0,d.message,d.email||null,d.people).run();if(!result.meta.changes)return send(409,{error:'Sem mesas suficientes para este horário.'});return send(201,{id,status:'pending'});
 }
 if(!path.startsWith('/admin'))return send(404,{error:'Não encontrado.'});
 if(path==='/admin/login'&&request.method==='POST'){
  if(!(await env.ADMIN_LIMIT.limit({key:ip})).success)return send(429,{error:'Demasiadas tentativas. Aguarde e volte a tentar.'});
  if(requestOrigin!==origin && !(env.ALLOW_LOCAL_TEST==='1'&&allowedOrigin))return send(403,{error:'Origem não autorizada.'});
  let data;try{const body=await request.text();if(body.length>1024)return send(400,{error:'Pedido inválido.'});data=JSON.parse(body)}catch{return send(400,{error:'Pedido inválido.'})}
  if(typeof data.password!=='string'||data.password.length>512||!await sameSecret(data.password,env.ADMIN_TOKEN))return send(401,{error:'Credenciais inválidas.'});
  const session=await issueAdminSession(env,data.code,request.headers.get('User-Agent')||'');if(!session)return send(401,{error:'Credenciais inválidas.'});return send(200,{session,...sessionLimits});
 }
 if(path.startsWith('/admin/passkey/')){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  return passkey(request,env,path,send,requestOrigin,ip);
 }
 const identity=await adminIdentity(env,request.headers.get('Authorization')?.replace(/^Bearer /,''));
 if(!identity)return send(401,{error:'Sessão inválida ou expirada. Entre novamente.'});
 if(path.startsWith('/admin/session/') || path==='/admin/sessions' || path==='/admin/sessions/end'){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  return sessionRequest(request,env.DB,path,identity,send);
 }
 if(identity.role!=='owner' && !canManage(request.method,path))return send(403,{error:'Função reservada ao proprietário.'});
 if(path==='/admin/access'||path.startsWith('/admin/access/')){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  return manageAccess(request,env.DB,path,send);
 }
 if(request.method==='POST'&&path==='/admin/email-test'){
  if(!(await env.ADMIN_LIMIT.limit({key:ip})).success)return send(429,{error:'Aguarde antes de repetir o teste.'});
  try{await sendNotification(env,'test',{});return send(200,{ok:true,message:'Gmail aceitou o envio. Confirme a receção na caixa da Furna.'})}catch(error){return send(502,{error:deliveryError(error)})}
 }
 if(path==='/admin/email-queue-test' && ['POST','GET'].includes(request.method)){
  const enabled=env.ENABLE_EMAILS==='true';
  if(request.method==='POST'){
   if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
   if(!enabled)return send(503,{error:'Os emails automáticos estão desativados na Cloudflare.'});
   if(!(await env.ADMIN_LIMIT.limit({key:ip})).success)return send(429,{error:'Aguarda antes de repetir o teste.'});
   // An empty payload guarantees that the test can only reach the restaurant.
   const result=await env.DB.prepare(`INSERT INTO gmail_outbox(reservation_id,event,payload)
    SELECT ?, 'test', '{}' WHERE NOT EXISTS (
     SELECT 1 FROM gmail_outbox WHERE event='test' AND (state IN ('queued','sending') OR created_at>unixepoch()-60)
    )`).bind('system-email-test-'+crypto.randomUUID()).run();
   if(!result.meta.changes)return send(409,{error:'Já existe um teste em curso ou iniciado há menos de um minuto. Atualiza o painel.'});
  }
  const test=await env.DB.prepare("SELECT state,created_at,sent_at,last_error FROM gmail_outbox WHERE event='test' ORDER BY id DESC LIMIT 1").first();
  return send(request.method==='POST'?202:200,{enabled,test});
 }
 if(request.method==='GET'&&path==='/admin/availability'){
  const date=new URL(request.url).searchParams.get('date')||'';
  const parsed=new Date(date+'T12:00:00Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)return send(400,{error:'Data inválida.'});
  if(parsed.getUTCDay()===1)return send(200,{slots:[]});
  const [tableRows,bookings,blocks]=await env.DB.batch([env.DB.prepare('SELECT id,seats FROM dining_tables WHERE active=1 ORDER BY id'),env.DB.prepare("SELECT time,table_ids FROM reservations WHERE date=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch())))").bind(date),env.DB.prepare('SELECT start,end FROM schedule_blocks WHERE date=?').bind(date)]);
  const times=['12:00','12:15','12:30','12:45','13:00','13:15','13:30','13:45','14:00','19:00','19:15','19:30','19:45','20:00','20:15','20:30','20:45','21:00'];
  const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
  const slots=times.filter(time=>!blocks.results.some(b=>minutes(time)<minutes(b.end)&&minutes(time)+60>minutes(b.start))).map(time=>{const occupied=new Set();for(const booking of bookings.results){if(Math.abs(minutes(booking.time)-minutes(time))<60){let ids;try{ids=JSON.parse(booking.table_ids)}catch{throw new Error('Atribuição inválida');}if(!Array.isArray(ids)||ids.some(id=>!Number.isInteger(id)))throw new Error('Atribuição inválida');ids.forEach(id=>occupied.add(id));}}const available=tableRows.results.filter(t=>!occupied.has(t.id));return {time,tables:available.length,seats:available.reduce((sum,t)=>sum+t.seats,0),availableIds:available.map(t=>t.id)};});
  return send(200,{date,slots});
 }
 if(request.method==='POST'&&path==='/admin/manual'){
  let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'});}
  if(!validEmail(d.email))return send(400,{error:'Indique um email válido.'});
  const date=typeof d.date==='string'?d.date:'';const parsed=new Date(date+'T12:00:00Z');const times=['12:00','12:15','12:30','12:45','13:00','13:15','13:30','13:45','14:00','19:00','19:15','19:30','19:45','20:00','20:15','20:30','20:45','21:00'];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==date||parsed.getUTCDay()===1||!times.includes(d.time)||typeof d.name!=='string'||!d.name.trim()||d.name.length>120||!validPhone(d.phone)||![d.people,d.children,d.babies].every(Number.isInteger)||d.people<1||d.people>48||d.children<0||d.babies<0||d.children+d.babies>=d.people||typeof d.message!=='string'||d.message.length>2000)return send(400,{error:'Verifique os dados e o horário.'});
  const id=crypto.randomUUID();
  // One atomic statement selects and occupies tables; concurrent requests cannot both claim them.
  const sql=`WITH free AS (SELECT t.id,t.seats FROM dining_tables t WHERE t.active=1 AND NOT EXISTS (SELECT 1 FROM schedule_blocks bl WHERE bl.date=? AND bl.start < substr(time(?,'+60 minutes'),1,5) AND bl.end > ?) AND NOT EXISTS (SELECT 1 FROM reservations r, json_each(r.table_ids) j WHERE r.date=? AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND abs((CAST(substr(r.time,1,2) AS INTEGER)*60+CAST(substr(r.time,4,2) AS INTEGER))-(CAST(substr(?,1,2) AS INTEGER)*60+CAST(substr(?,4,2) AS INTEGER)))<60 AND j.value=t.id)), ranked AS (SELECT id,seats,SUM(seats) OVER (ORDER BY id) AS cumulative FROM free), chosen AS (SELECT id,seats FROM ranked WHERE cumulative-seats<?) INSERT INTO reservations(id,date,time,name,phone,people,children,babies,chair,message,status,table_ids,email) SELECT ?,?,?,?,?,?,?,?,?,?,'approved',json_group_array(id),? FROM chosen HAVING COALESCE(SUM(seats),0)>=?`;
  const result=await env.DB.prepare(sql).bind(date,d.time,d.time,date,d.time,d.time,d.people,id,date,d.time,d.name.trim(),d.phone,d.people,d.children,d.babies,d.chair?1:0,d.message,d.email,d.people).run();
  if(!result.meta.changes)return send(409,{error:'Sem mesas suficientes para este horário.'});return send(201,{id,status:'approved'});
 }
 if(request.method==='PATCH'&&path==='/admin/edit'){
 let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}
 const date=typeof d.date==='string'?d.date:'';const day=new Date(date+'T12:00:00Z');const times=['12:00','12:15','12:30','12:45','13:00','13:15','13:30','13:45','14:00','19:00','19:15','19:30','19:45','20:00','20:15','20:30','20:45','21:00'];
 if(typeof d.id!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==date||day.getUTCDay()===1||!times.includes(d.time)||!Number.isInteger(d.people)||d.people<1||d.people>48||[d.children,d.babies].some(v=>v!==undefined&&(!Number.isInteger(v)||v<0))||(d.chair!==undefined&&typeof d.chair!=='boolean'))return send(400,{error:'Dados inválidos.'});
 const sql=`WITH free AS (SELECT t.id,t.seats FROM dining_tables t WHERE t.active=1 AND NOT EXISTS(SELECT 1 FROM reservations r,json_each(r.table_ids) j WHERE r.id<>? AND r.date=? AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND abs((CAST(substr(r.time,1,2) AS INTEGER)*60+CAST(substr(r.time,4,2) AS INTEGER))-(CAST(substr(?,1,2) AS INTEGER)*60+CAST(substr(?,4,2) AS INTEGER)))<60 AND j.value=t.id)), ranked AS (SELECT id,seats,SUM(seats) OVER (ORDER BY id) cumulative FROM free), chosen AS (SELECT id,seats FROM ranked WHERE cumulative-seats<?) UPDATE reservations SET date=?,time=?,people=?,children=COALESCE(?,children),babies=COALESCE(?,babies),chair=COALESCE(?,chair),table_ids=(SELECT json_group_array(id) FROM chosen) WHERE id=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch()))) AND NOT EXISTS (SELECT 1 FROM schedule_blocks bl WHERE bl.date=? AND bl.start < substr(time(?,'+60 minutes'),1,5) AND bl.end > ?) AND COALESCE(?,children)+COALESCE(?,babies)<? AND (SELECT COALESCE(SUM(seats),0) FROM chosen)>=?`;
 const r=await env.DB.prepare(sql).bind(d.id,date,d.time,d.time,d.people,date,d.time,d.people,d.children??null,d.babies??null,d.chair===undefined?null:(d.chair?1:0),d.id,date,d.time,d.time,d.children??null,d.babies??null,d.people,d.people).run();if(!r.meta.changes)return send(409,{error:'Reserva indisponível, sem capacidade ou total incompatível com crianças e bebés.'});return send(200,{ok:true});
 }
 if(request.method==='GET'&&path==='/admin/history'){const id=new URL(request.url).searchParams.get('id')||'';if(!/^[0-9a-f-]{36}$/i.test(id))return send(400,{error:'Reserva inválida.'});const r=await env.DB.prepare('SELECT action,actor,created_at FROM reservation_history WHERE reservation_id=? ORDER BY id DESC LIMIT 100').bind(id).all();return send(200,{history:r.results});}
 if(request.method==='POST'&&path==='/admin/contacted'){let d;try{d=await request.json();if(identity.role==='manager')d.actor=identity.name}catch{return send(400,{error:'Pedido inválido.'})}if(typeof d.id!=='string'||!/^[0-9a-f-]{36}$/i.test(d.id)||typeof d.actor!=='string'||!d.actor.trim()||d.actor.trim().length>80||!['telefone','email','outro'].includes(d.channel))return send(400,{error:'Indica quem contactou e o meio utilizado.'});const r=await env.DB.prepare('INSERT INTO reservation_history(reservation_id,action,actor) SELECT id,?,? FROM reservations WHERE id=?').bind('Cliente contactado por '+d.channel,d.actor.trim(),d.id).run();return r.meta.changes?send(201,{ok:true}):send(404,{error:'Reserva não encontrada.'});}
 if(request.method==='GET'&&path==='/admin/blocks'){const date=new URL(request.url).searchParams.get('date')||'';if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return send(400,{error:'Data inválida.'});const rows=await env.DB.prepare('SELECT id,date,start,end,reason FROM schedule_blocks WHERE date=? ORDER BY start').bind(date).all();return send(200,{blocks:rows.results});}
 if(request.method==='POST'&&path==='/admin/blocks'){let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}const date=typeof d.date==='string'?d.date:'',day=new Date(date+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.end)||d.start>=d.end||typeof d.reason!=='string'||d.reason.length>200)return send(400,{error:'Data, horas ou motivo inválidos.'});
  const sql="INSERT INTO schedule_blocks(id,date,start,end,reason) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM reservations r WHERE r.date=? AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND r.time < ? AND substr(time(r.time,'+60 minutes'),1,5) > ?)";const id=crypto.randomUUID();const r=await env.DB.prepare(sql).bind(id,date,d.start,d.end,d.reason,date,d.end,d.start).run();if(!r.meta.changes)return send(409,{error:'Existem reservas neste intervalo. Reagenda-as primeiro.'});return send(201,{id});}
 if(request.method==='POST'&&path==='/admin/unblock'){let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(typeof d.id!=='string')return send(400,{error:'Bloqueio inválido.'});const r=await env.DB.prepare('DELETE FROM schedule_blocks WHERE id=?').bind(d.id).run();return r.meta.changes?send(200,{ok:true}):send(404,{error:'Bloqueio não encontrado.'});}
 if(request.method==='POST'&&path==='/admin/position'){let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!Number.isSafeInteger(d.id)||!Number.isInteger(d.x)||!Number.isInteger(d.y)||d.x<0||d.x>11||d.y<0||d.y>11)return send(400,{error:'Posição inválida.'});const r=await env.DB.prepare('INSERT INTO table_positions(table_id,x,y) SELECT id,?,? FROM dining_tables WHERE id=? ON CONFLICT(table_id) DO UPDATE SET x=excluded.x,y=excluded.y').bind(d.x,d.y,d.id).run();return r.meta.changes?send(200,{ok:true}):send(404,{error:'Mesa não encontrada.'});}
 if(request.method==='GET'&&path==='/admin/table-agenda'){
  const date=new URL(request.url).searchParams.get('date')||'';const day=new Date(date+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==date)return send(400,{error:'Data inválida.'});
  const [tables,bookings]=await env.DB.batch([env.DB.prepare('SELECT t.id,t.seats,p.x,p.y FROM dining_tables t LEFT JOIN table_positions p ON p.table_id=t.id WHERE t.active=1 ORDER BY t.id'),env.DB.prepare("SELECT id,name,time,people,status,table_ids FROM reservations WHERE date=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch()))) ORDER BY time,id").bind(date)]);return send(200,{tables:tables.results,bookings:bookings.results});
 }
 if(request.method==='PATCH'&&path==='/admin/contact'){
  let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}
  if(typeof d.id!=='string'||typeof d.name!=='string'||!d.name.trim()||d.name.length>120||!validPhone(d.phone)||!validEmail(d.email)||typeof d.message!=='string'||d.message.length>2000)return send(400,{error:'Verifique os contactos e observações.'});
  const r=await env.DB.prepare("UPDATE reservations SET name=?,phone=?,email=?,message=? WHERE id=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch())))").bind(d.name.trim(),d.phone,d.email||null,d.message,d.id).run();if(!r.meta.changes)return send(409,{error:'Reserva não encontrada ou já encerrada.'});return send(200,{ok:true});
 }
 if(request.method==='GET'&&path==='/admin/floor'){
  const url=new URL(request.url),date=url.searchParams.get('date')||'',time=url.searchParams.get('time')||'';const day=new Date(date+'T12:00:00Z');const times=['12:00','12:15','12:30','12:45','13:00','13:15','13:30','13:45','14:00','19:00','19:15','19:30','19:45','20:00','20:15','20:30','20:45','21:00'];
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==date||!times.includes(time))return send(400,{error:'Data ou hora inválida.'});
  const [tables,bookings]=await env.DB.batch([env.DB.prepare('SELECT t.id,t.seats,p.x,p.y FROM dining_tables t LEFT JOIN table_positions p ON p.table_id=t.id WHERE t.active=1 ORDER BY t.id'),env.DB.prepare("SELECT id,name,time,people,status,table_ids FROM reservations WHERE date=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch()))) AND abs((CAST(substr(time,1,2) AS INTEGER)*60+CAST(substr(time,4,2) AS INTEGER))-(CAST(substr(?,1,2) AS INTEGER)*60+CAST(substr(?,4,2) AS INTEGER)))<60 ORDER BY time,id").bind(date,time,time)]);
  return send(200,{tables:tables.results,bookings:bookings.results});
 }
 if(request.method==='PATCH'&&path==='/admin/assign'){
  let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}
  if(typeof d.id!=='string'||!Array.isArray(d.tableIds)||!d.tableIds.length||d.tableIds.length>100||d.tableIds.some(x=>!Number.isSafeInteger(x)||x<1)||new Set(d.tableIds).size!==d.tableIds.length)return send(400,{error:'Escolhe mesas válidas, sem duplicados.'});
  const ids=JSON.stringify(d.tableIds);const sql=`UPDATE reservations SET table_ids=? WHERE id=? AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch()))) AND (SELECT COUNT(*) FROM dining_tables WHERE active=1 AND id IN (SELECT value FROM json_each(?)))=json_array_length(?) AND (SELECT COALESCE(SUM(seats),0) FROM dining_tables WHERE active=1 AND id IN (SELECT value FROM json_each(?)))>=people AND NOT EXISTS (SELECT 1 FROM reservations r,json_each(r.table_ids) occupied WHERE r.id<>reservations.id AND r.date=reservations.date AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND abs((CAST(substr(r.time,1,2) AS INTEGER)*60+CAST(substr(r.time,4,2) AS INTEGER))-(CAST(substr(reservations.time,1,2) AS INTEGER)*60+CAST(substr(reservations.time,4,2) AS INTEGER)))<60 AND occupied.value IN (SELECT value FROM json_each(?)))`;
  const result=await env.DB.prepare(sql).bind(ids,d.id,ids,ids,ids,ids).run();if(!result.meta.changes)return send(409,{error:'A atribuição não foi guardada: mesas ocupadas, capacidade insuficiente ou reserva já alterada.'});return send(200,{ok:true});
 }
 if(request.method==='PATCH'&&path==='/admin/tables'){
  let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!Number.isSafeInteger(d.id)||d.id<1||!Number.isInteger(d.seats)||d.seats<1||d.seats>20||typeof d.active!=='boolean')return send(400,{error:'Mesa inválida.'});
  // Do not invalidate any existing active allocation; make adjustments on empty tables only.
  const result=await env.DB.prepare("UPDATE dining_tables SET seats=?,active=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM reservations r,json_each(r.table_ids) j WHERE j.value=dining_tables.id AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND r.date>=date('now','-1 day'))").bind(d.seats,d.active?1:0,d.id).run();if(!result.meta.changes)return send(409,{error:'Mesa não encontrada ou com reservas ativas. Reatribui primeiro as reservas.'});return send(200,{ok:true});
 }
 if(request.method==='POST'&&path==='/admin/tables'){let data;try{data=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!Number.isInteger(data.seats)||data.seats<1||data.seats>20)return send(400,{error:'Capacidade inválida.'});await env.DB.prepare('INSERT INTO dining_tables(seats) VALUES (?)').bind(data.seats).run();return send(201,{ok:true});}
 if(request.method==='PATCH'&&path==='/admin/bookings'){let data;try{data=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!['approved','rejected','cancelled'].includes(data.status)||typeof data.id!=='string')return send(400,{error:'Estado inválido.'});const previous=data.status==='cancelled'?'approved':'pending';const result=await env.DB.prepare("UPDATE reservations SET status=? WHERE id=? AND status=? AND (status<>'pending' OR expires_at IS NULL OR expires_at>unixepoch())").bind(data.status,data.id,previous).run();if(!result.meta.changes)return send(409,{error:'Pedido inexistente ou já alterado.'});return send(200,{ok:true});}
 if(request.method!=='GET'||path!=='/admin')return send(404,{error:'Não encontrado.'});
 const params=new URL(request.url).searchParams;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores'}).format(new Date());
 const date=params.get('date')??today,id=params.get('id');
 const day=new Date(date+'T12:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==date)return send(400,{error:'Data inválida.'});
 if(id!==null&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))return send(400,{error:'Reserva inválida.'});
 const [bookings,tables,delivery,count]=await env.DB.batch([
  adminBookings(env.DB,today,date,id?.toLowerCase()),
  env.DB.prepare('SELECT id,seats,active FROM dining_tables ORDER BY id'),
  env.DB.prepare(`SELECT id,reservation_id,event,attempts,last_error,state FROM gmail_outbox
  WHERE (event<>'test' OR id=(SELECT max(id) FROM gmail_outbox WHERE event='test'))
  AND (state IN ('failed','uncertain') OR (state='queued' AND last_error IS NOT NULL) OR (state='sending' AND next_attempt_at<=unixepoch()))
  ORDER BY id DESC LIMIT 100`),
  env.DB.prepare('SELECT count(*) AS total FROM reservations')
 ]);
 return send(200,{bookings:bookings.results,tables:tables.results,deliveryFailures:identity.role==='owner'?delivery.results:[],
  truncated:id===null && bookings.results.length<count.results[0].total});
}};

// Gmail has no send idempotency key: interrupted sends require manual inspection.
export async function processOutbox(env){
 if(env.ENABLE_EMAILS!=='true')return;
 await env.DB.prepare("UPDATE gmail_outbox SET state='superseded' WHERE state='queued' AND event<>'pending' AND EXISTS (SELECT 1 FROM gmail_outbox newer WHERE newer.reservation_id=gmail_outbox.reservation_id AND newer.id>gmail_outbox.id AND newer.event<>'pending')").run();
 await env.DB.prepare("UPDATE gmail_outbox SET state='uncertain',last_error='Envio interrompido: confirmar no Gmail' WHERE state='sending' AND next_attempt_at<=unixepoch()").run();
 for(let i=0;i<8;i++){
  const item=await env.DB.prepare("UPDATE gmail_outbox SET state='sending',attempts=attempts+1,next_attempt_at=unixepoch()+600 WHERE id=(SELECT id FROM gmail_outbox WHERE state='queued' AND next_attempt_at<=unixepoch() ORDER BY id LIMIT 1) RETURNING id,event,payload,attempts").first();
  if(!item)break;
  try{
   const result=await sendNotification(env,item.event,JSON.parse(item.payload));
   try{await env.DB.prepare("UPDATE gmail_outbox SET state=?,sent_at=unixepoch(),last_error=NULL WHERE id=?").bind(result.skipped?'skipped':'sent',item.id).run();}catch{throw {uncertain:true}}
  }catch(error){
   const finalAttempt=item.event==='test'||item.attempts>=5;
   const state=error.uncertain?'uncertain':finalAttempt?'failed':'queued';
   await env.DB.prepare("UPDATE gmail_outbox SET state=?,last_error=?,next_attempt_at=unixepoch()+600 WHERE id=?").bind(state,deliveryError(error),item.id).run();
  }
 }
}
