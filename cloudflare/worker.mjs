import { cleanExpiredReservations, privacyStatus } from './privacy.mjs';
import { scheduledBackup, backupStatus } from './backup.mjs';
import { availability, block, assign, service, walkIn, extendVisit, writeBooking, room, hours, saveHours,
  hoursStatement, decodeHours, nowAtFurna, validDay, live } from './room.mjs';
import { issueAdminSession, adminIdentity, sessionLimits, sessionRequest, validOwnerPassword } from './admin-auth.mjs';
import { canManage, manageAccess, ownerKey, passkey } from './staff-access.mjs';
import { deliveryError, sendNotification, validEmail } from './email.mjs';
import { canSuggest, conversation, customerReply, makeReplyLink } from './conversation.mjs';
// ADMIN_TOKEN is configured as a Cloudflare secret, never in this file.
const origin = 'https://noooanyway.github.io';
const validPhone=v=>typeof v==='string'&&/^\+?[\d\s()-]{7,30}$/.test(v)&&v.replace(/\D/g,'').length>=7&&v.replace(/\D/g,'').length<=15;

function adminBookings(db, today, date, id, search) {
 // Only scan history for the recent list, selected day and upcoming work.
 const candidates = search ? `candidates AS (SELECT r.id ${search.filter} ORDER BY r.date DESC,r.time,r.id LIMIT 50 OFFSET ?)` : id ? 'candidates AS (SELECT id FROM reservations WHERE id=?)' : `
  recent AS (SELECT id FROM reservations ORDER BY date DESC,time,id LIMIT 500),
  candidates AS (
   SELECT id FROM recent
   UNION SELECT reservation_id FROM gmail_outbox WHERE replied_at IS NOT NULL AND handled_by IS NULL
   UNION SELECT id FROM reservations WHERE date=? OR date>=?
  )`;
 const priority = id || search ? '' : `WHERE date=? OR (date>=? AND status='pending')
  OR needs_contact=1 OR unread_replies>0 OR id IN (SELECT id FROM recent)`;
 // History IDs resolve events in the same second. An initial phone booking
 // has no status change, but a later change to its schedule needs a call.
 const query = db.prepare(`WITH ${candidates}, flagged AS (
  SELECT r.id,r.date,r.time,r.name,r.phone,r.email,r.people,r.children,r.babies,r.chair,r.message,
   CASE WHEN r.status='pending' AND r.expires_at<=unixepoch() THEN 'expired' ELSE r.status END AS status,
   r.table_ids,r.duration,r.service_state,r.service_start,r.service_end,r.walk_in,r.created_at,r.expires_at,c.actor AS contacted_by,c.created_at AS contacted_at,
   substr(c.action,length('Cliente contactado por ')+1) AS contact_channel,
   (SELECT count(*) FROM gmail_outbox g WHERE g.reservation_id=r.id AND g.replied_at IS NOT NULL AND g.handled_by IS NULL) AS unread_replies,
   coalesce((SELECT max(g.id) FROM gmail_outbox g WHERE g.reservation_id=r.id AND g.event<>'pending'),0) AS last_mail_id,
   r.mail_language,r.customer_note,r.suggested_time,m.id AS mail_id,m.event AS mail_event,
   CASE WHEN m.state='sending' AND m.next_attempt_at<=unixepoch() THEN 'uncertain' ELSE m.state END AS mail_state,
   m.sent_at AS mail_sent_at,m.created_at AS mail_created_at,m.last_error AS mail_error,
   CASE WHEN r.date>=? AND r.service_state IS NULL AND r.status IN ('approved','rejected','cancelled') AND m.state IS NOT 'sent' AND EXISTS (
    SELECT 1 FROM reservation_history h
    WHERE h.reservation_id=r.id AND h.id>coalesce(c.id,0)
     AND (h.action GLOB ('Estado: * → ' || r.status)
       OR (r.status='approved' AND h.action='Data, hora ou grupo alterados'))
   ) THEN 1 ELSE 0 END AS needs_contact
  FROM candidates p JOIN reservations r ON r.id=p.id
  LEFT JOIN gmail_outbox m ON m.id=(
    SELECT id FROM gmail_outbox WHERE reservation_id=r.id AND event IN ('receipt','approved','rejected','cancelled','changed','expired')
    ORDER BY id DESC LIMIT 1
  ) AND json_extract(m.payload,'$.email')=r.email AND json_extract(m.payload,'$.status')=
    CASE WHEN r.status='pending' AND r.expires_at<=unixepoch() THEN 'expired' ELSE r.status END
    AND json_extract(m.payload,'$.date')=r.date AND json_extract(m.payload,'$.time')=r.time
    AND json_extract(m.payload,'$.people')=r.people
  LEFT JOIN reservation_history c ON c.id=(
   SELECT id FROM reservation_history WHERE reservation_id=r.id
    AND action GLOB 'Cliente contactado por *' ORDER BY id DESC LIMIT 1
  )
 ) SELECT * FROM flagged ${priority} ORDER BY date DESC,time,id`);
 if (search) return query.bind(...search.args,search.offset,today);
 return id ? query.bind(id,today) : query.bind(date,today,today,date,today);
}

// Only hydrate the matching page. Keep customers' search terms out of URLs.
async function searchBookings(db,data,send) {
 const {q='',status='all',service='all',offset=0} = data || {};
 if (typeof q!=='string' || q.length>160 || !Number.isSafeInteger(offset) || offset<0 ||
     !['all','lunch','dinner'].includes(service)) return send(400,{error:'Pesquisa inválida.'});
 const where=[],args=[];
 if (data?.date) {
  if (!validDay(data.date)) return send(400,{error:'Data inválida.'});
  where.push('r.date=?');
  args.push(data.date);
 }
 if (status==='active') where.push(live('r'));
 else if (status==='approved') where.push("r.status='approved' AND r.service_state IS NULL");
 else if (status==='pending') where.push("r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch())");
 else if (status==='expired') where.push("r.status='pending' AND r.expires_at<=unixepoch()");
 else if (['rejected','cancelled'].includes(status)) {where.push('r.status=?');args.push(status);}
 else if (['arrived','seated','completed','no_show'].includes(status)) {where.push('r.service_state=?');args.push(status);}
 else if (status!=='all') return send(400,{error:'Estado inválido.'});
 if (service!=='all') where.push(service==='lunch'?"r.time<'16:00'":"r.time>='16:00'");
 const term = q.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
 if (term) {
  let name='lower(r.name)';
  for (const letter of 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ') {
   name=`replace(${name},'${letter}','${letter.normalize('NFD')[0].toLowerCase()}')`;
  }
  const phone="replace(replace(replace(replace(replace(r.phone,' ',''),'-',''),'(',''),')',''),'+','')";
  const numeric=term.replace(/[\s()+-]/g,'');
  where.push(`(instr(${name},?) OR instr(lower(r.id),?) OR instr(lower(r.email),?) OR instr(${phone},?))`);
  args.push(term,term.replace(/^#/,'')||term,term,/^\d+$/.test(numeric)?numeric:'x');
 }
 const filter='FROM reservations r'+(where.length?' WHERE '+where.join(' AND '):'');
 const today=nowAtFurna().date;
 const [page,count]=await db.batch([
   adminBookings(db,today,null,null,{filter,args,offset}),
   db.prepare('SELECT count(*) AS total '+filter).bind(...args),
 ]);
 return send(200,{bookings:page.results,total:count.results[0].total});
}

// A decision and its email snapshot are written atomically by gmail_status.
async function decideBooking(request,db,actor,send) {
  const d=await request.json().catch(()=>null);
  if (!['approved','rejected','cancelled'].includes(d?.status) || typeof d.id!=='string' ||
      (d.note!==undefined && (typeof d.note!=='string' || d.note.length>500 || /[\p{Cc}]/u.test(d.note.replace(/[\n\r]/g,'')))) ||
      (d.suggestion!=null && (d.status!=='rejected' || typeof d.suggestion!=='string' || !/^\d\d:\d\d$/.test(d.suggestion))))
    return send(400,{error:'Verifica a decisão, a hora e a mensagem para o cliente (máximo de 500 caracteres).'});
  const previous=d.status==='cancelled'?'approved':'pending';
  const note=d.note?.trim() || null;
  const visit=await db.prepare('SELECT date,time,people,email,status,mail_language FROM reservations WHERE id=?').bind(d.id).first();
  const conflict=()=>send(409,{error:'A reserva mudou ou expirou. Fecha a ficha e confirma os dados antes de decidir.'});
  if (!visit || visit.status!==previous || (d.expected &&
      ['date','time','people','email'].some(k=>d.expected[k]!==visit[k]))) return conflict();
  if ((note || d.suggestion) && !visit.email) return send(400,{error:'Falta o email do cliente.'});
  if (d.suggestion && !await canSuggest(db,visit,d.id,d.suggestion))
    return send(409,{error:'A hora sugerida já não está disponível. Escolhe outra ou retira a sugestão.'});
  const result=await db.prepare(`UPDATE reservations SET status=?,changed_by=?,customer_note=?,suggested_time=?
    WHERE id=? AND status=? AND date=? AND time=? AND people=? AND email IS ?
      AND service_state IS NULL AND (status<>'pending' OR expires_at IS NULL OR expires_at>unixepoch())`)
    .bind(d.status,actor,note,d.suggestion??null,d.id,previous,visit.date,visit.time,visit.people,visit.email).run();
  return result.meta.changes?send(200,{ok:true}):conflict();
}

// The restaurant owner inherits service operations. New endpoints remain
// technical-only unless explicitly delegated here or in the service list.
const ownerActions = new Set([
 'GET /admin/access','POST /admin/access/invite','POST /admin/access/revoke','POST /admin/access/approve',
 'GET /admin/backups','GET /admin/settings','PATCH /admin/settings','POST /admin/tables','PATCH /admin/tables',
 'GET /admin/email-queue-test',
]);

export default {
 async scheduled(event,env,ctx){
  ctx.waitUntil(processOutbox(env));
  // Run at 02:00 UTC and retry once per hour in case of transient D1 errors.
  if (new Date(event.scheduledTime).getUTCMinutes()===0)
    ctx.waitUntil(cleanExpiredReservations(env.DB,event.scheduledTime));
  if(env.BACKUPS)ctx.waitUntil(scheduledBackup(env,event.scheduledTime));
 },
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
 const query = new URL(request.url).searchParams;
 const db=env.DB;
 if(path==='/settings' && request.method==='GET')return send(200,{settings:await hours(db)});
 if(path==='/availability' && request.method==='GET')return availability(db,query,false,send);
 if(path==='/booking-reply' && request.method==='POST'){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  if(!(await env.BOOKING_LIMIT.limit({key:'reply:'+ip})).success)return send(429,{error:'Aguarde e tente mais tarde.'});
  return customerReply(db,request,send);
 }
 if(path==='/bookings'&&request.method==='POST'){
  if(!(await env.BOOKING_LIMIT.limit({key:ip})).success)return send(429,{error:'Demasiados pedidos. Tente mais tarde.'});
  if(request.headers.get('Origin')!==origin && !(env.ALLOW_LOCAL_TEST==='1'&&allowedOrigin))return send(403,{error:'Origem não autorizada.'});
  if(Number(request.headers.get('Content-Length')||0)>8192)return send(413,{error:'Pedido demasiado longo.'});
  let d;try{const raw=await request.text();if(raw.length>8192)return send(413,{error:'Pedido demasiado longo.'});d=JSON.parse(raw)}catch{return send(400,{error:'Pedido inválido.'})}
  return writeBooking(db,d,'public','Site',send,validEmail,validPhone);
 }
 if(!path.startsWith('/admin'))return send(404,{error:'Não encontrado.'});
 if(path==='/admin/login'&&request.method==='POST'){
  if(!(await env.ADMIN_LIMIT.limit({key:ip})).success)return send(429,{error:'Demasiadas tentativas. Aguarde e volte a tentar.'});
  if(requestOrigin!==origin && !(env.ALLOW_LOCAL_TEST==='1'&&allowedOrigin))return send(403,{error:'Origem não autorizada.'});
  let data;try{const body=await request.text();if(body.length>1024)return send(400,{error:'Pedido inválido.'});data=JSON.parse(body)}catch{return send(400,{error:'Pedido inválido.'})}
  if(!await validOwnerPassword(env,data?.password))return send(401,{error:'Credenciais inválidas.'});
  const session=await issueAdminSession(env,data.code,request.headers.get('User-Agent')||'');if(!session)return send(401,{error:'Credenciais inválidas.'});return send(200,{session,role:'admin',name:null,...sessionLimits});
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
 if(identity.role!=='admin' && !canManage(request.method,path) &&
    !(identity.role==='owner' && ownerActions.has(request.method+' '+path)))return send(403,{error:'Função reservada ao proprietário.'});
 if(path==='/admin/owner-key' || path.startsWith('/admin/owner-key/')){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  return ownerKey(request,env,path,send,identity,requestOrigin,ip);
 }
 if(path==='/admin/access'||path.startsWith('/admin/access/')){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  return manageAccess(request,env.DB,path,send,identity);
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
 const actor = identity.name || 'Administrador técnico';
 const read = ()=>request.json().catch(()=>null);
 if(path==='/admin/conversation'){
  if(!allowedOrigin)return send(403,{error:'Origem não autorizada.'});
  return conversation(request,env,actor,send);
 }
 if (request.method==='GET' && path==='/admin/backups') return send(200,await backupStatus(env));
 if (request.method==='GET' && path==='/admin/settings') {
  const history=await db.prepare('SELECT actor,settings,created_at FROM settings_history ORDER BY id DESC LIMIT 10').all();
  return send(200,{settings:await hours(db),privacy:await privacyStatus(db),history:history.results.map(row=>({...row,settings:JSON.parse(row.settings)}))});
 }
 if (request.method==='PATCH' && path==='/admin/settings') return saveHours(db,await read(),actor,send);
 if (request.method==='GET' && path==='/admin/alerts') {
  const pending=await db.prepare(`SELECT id,date,time,people,created_at,expires_at FROM reservations WHERE status='pending'
    AND date>=? AND (expires_at IS NULL OR expires_at>unixepoch()) ORDER BY rowid DESC`).bind(nowAtFurna().date).all();
  return send(200,{pending:pending.results});
 }
 if (request.method==='POST' && path==='/admin/search') return searchBookings(db,await read(),send);
 if (request.method==='POST' && path==='/admin/walkin') return walkIn(db,await read(),actor,send);
 if (request.method==='POST' && path==='/admin/extend') return extendVisit(db,await read(),actor,send);
 if (request.method==='POST' && path==='/admin/service') return service(db,await read(),actor,send);
 if (request.method==='GET' && path==='/admin/availability') return availability(db,query,true,send);
 if (request.method==='POST' && path==='/admin/manual') return writeBooking(db,await read(),'manual',actor,send,validEmail,validPhone);
 if (request.method==='PATCH' && path==='/admin/edit') return writeBooking(db,await read(),'edit',actor,send,validEmail,validPhone);
 if(request.method==='GET'&&path==='/admin/history'){const id=new URL(request.url).searchParams.get('id')||'';if(!/^[0-9a-f-]{36}$/i.test(id))return send(400,{error:'Reserva inválida.'});const r=await env.DB.prepare('SELECT action,actor,created_at FROM reservation_history WHERE reservation_id=? ORDER BY id DESC LIMIT 100').bind(id).all();return send(200,{history:r.results});}
 if(request.method==='POST'&&path==='/admin/contacted'){let d;try{d=await request.json();if(identity.role!=='admin')d.actor=identity.name}catch{return send(400,{error:'Pedido inválido.'})}if(typeof d.id!=='string'||!/^[0-9a-f-]{36}$/i.test(d.id)||typeof d.actor!=='string'||!d.actor.trim()||d.actor.trim().length>80||!['telefone','email','outro'].includes(d.channel))return send(400,{error:'Indica quem contactou e o meio utilizado.'});const r=await env.DB.prepare('INSERT INTO reservation_history(reservation_id,action,actor) SELECT id,?,? FROM reservations WHERE id=? AND walk_in=0').bind('Cliente contactado por '+d.channel,d.actor.trim(),d.id).run();return r.meta.changes?send(201,{ok:true}):send(404,{error:'Reserva não encontrada.'});}
 if(request.method==='GET'&&path==='/admin/blocks'){const date=new URL(request.url).searchParams.get('date')||'';if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return send(400,{error:'Data inválida.'});const rows=await env.DB.prepare('SELECT id,date,start,end,reason FROM schedule_blocks WHERE date=? ORDER BY start').bind(date).all();return send(200,{blocks:rows.results});}
 if (request.method==='POST' && path==='/admin/blocks') return block(db,await read(),send);
 if(request.method==='POST'&&path==='/admin/unblock'){let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(typeof d.id!=='string')return send(400,{error:'Bloqueio inválido.'});const r=await env.DB.prepare('DELETE FROM schedule_blocks WHERE id=?').bind(d.id).run();return r.meta.changes?send(200,{ok:true}):send(404,{error:'Bloqueio não encontrado.'});}
 if(request.method==='POST'&&path==='/admin/position'){let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!Number.isSafeInteger(d.id)||!Number.isInteger(d.x)||!Number.isInteger(d.y)||d.x<0||d.x>11||d.y<0||d.y>11)return send(400,{error:'Posição inválida.'});const r=await env.DB.prepare('INSERT INTO table_positions(table_id,x,y) SELECT id,?,? FROM dining_tables WHERE id=? AND active=1 AND NOT EXISTS (SELECT 1 FROM table_positions p JOIN dining_tables t ON t.id=p.table_id WHERE p.table_id<>? AND t.active=1 AND p.x=? AND p.y=?) ON CONFLICT(table_id) DO UPDATE SET x=excluded.x,y=excluded.y').bind(d.x,d.y,d.id,d.id,d.x,d.y).run();return r.meta.changes?send(200,{ok:true}):send(409,{error:'Posição ocupada ou mesa indisponível. Atualiza a planta.'});}
 if(request.method==='GET' && (path==='/admin/table-agenda'||path==='/admin/floor'))return room(db,query,path==='/admin/floor',send);
 if(request.method==='PATCH'&&path==='/admin/contact'){
  let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}
  if(typeof d.id!=='string'||typeof d.name!=='string'||!d.name.trim()||d.name.length>120||!validPhone(d.phone)||!validEmail(d.email)||typeof d.message!=='string'||d.message.length>2000)return send(400,{error:'Verifique os contactos e observações.'});
  const r=await env.DB.prepare("UPDATE reservations SET name=?,phone=?,email=?,message=?,changed_by=? WHERE id=? AND walk_in=0 AND coalesce(service_state,'') NOT IN ('completed','no_show') AND (status='approved' OR (status='pending' AND (expires_at IS NULL OR expires_at>unixepoch())))").bind(d.name.trim(),d.phone,d.email||null,d.message,actor,d.id).run();if(!r.meta.changes)return send(409,{error:'Reserva não encontrada ou já encerrada.'});return send(200,{ok:true});
 }
 if(request.method==='PATCH'&&path==='/admin/assign')return assign(db,await read(),actor,send);
 if(request.method==='PATCH'&&path==='/admin/tables'){
  let d;try{d=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!Number.isSafeInteger(d.id)||d.id<1||!Number.isInteger(d.seats)||d.seats<1||d.seats>20||typeof d.active!=='boolean')return send(400,{error:'Mesa inválida.'});
  // Do not invalidate any existing active allocation; make adjustments on empty tables only.
  const result=await env.DB.prepare("UPDATE dining_tables SET seats=?,active=? WHERE id=? AND NOT EXISTS (SELECT 1 FROM reservations r,json_each(r.table_ids) j WHERE j.value=dining_tables.id AND (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch()))) AND r.date>=date('now','-1 day'))").bind(d.seats,d.active?1:0,d.id).run();if(!result.meta.changes)return send(409,{error:'Mesa não encontrada ou com reservas ativas. Reatribui primeiro as reservas.'});return send(200,{ok:true});
 }
 if(request.method==='POST'&&path==='/admin/tables'){let data;try{data=await request.json()}catch{return send(400,{error:'Pedido inválido.'})}if(!Number.isInteger(data.seats)||data.seats<1||data.seats>20)return send(400,{error:'Capacidade inválida.'});await env.DB.prepare('INSERT INTO dining_tables(seats) VALUES (?)').bind(data.seats).run();return send(201,{ok:true});}
 if(request.method==='PATCH'&&path==='/admin/bookings')return decideBooking(request,db,actor,send);
 if(request.method!=='GET'||path!=='/admin')return send(404,{error:'Não encontrado.'});
 const params=new URL(request.url).searchParams;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores'}).format(new Date());
 const date=params.get('date')??today,id=params.get('id');
 const day=new Date(date+'T12:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(day.getTime())||day.toISOString().slice(0,10)!==date)return send(400,{error:'Data inválida.'});
 if(id!==null&&!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))return send(400,{error:'Reserva inválida.'});
 const [bookings,tables,delivery,count,schedule,blocks,mailHealth]=await env.DB.batch([
  adminBookings(env.DB,today,date,id?.toLowerCase()),
  env.DB.prepare('SELECT id,seats,active FROM dining_tables ORDER BY id'),
  env.DB.prepare(`SELECT id,reservation_id,event,attempts,last_error,state FROM gmail_outbox
  WHERE (event<>'test' OR id=(SELECT max(id) FROM gmail_outbox WHERE event='test'))
  AND (state IN ('failed','uncertain') OR (state='queued' AND last_error IS NOT NULL) OR (state='sending' AND next_attempt_at<=unixepoch()))
  ORDER BY id DESC LIMIT 100`),
  env.DB.prepare('SELECT count(*) AS total FROM reservations'),hoursStatement(env.DB),
  env.DB.prepare('SELECT start,end FROM schedule_blocks WHERE date=? ORDER BY start').bind(date),
  env.DB.prepare(`SELECT last_error LIKE 'A autorização do Gmail%' AS invalid FROM gmail_outbox
    WHERE state='sent' OR last_error LIKE 'A autorização do Gmail%'
    ORDER BY coalesce(sent_at,created_at) DESC,id DESC LIMIT 1`)
 ]);
 return send(200,{mailAuthorizationFailed:!!mailHealth.results[0]?.invalid,emailEnabled:env.ENABLE_EMAILS==='true',settings:decodeHours(schedule.results[0]),bookings:bookings.results,blocks:blocks.results,tables:tables.results,deliveryFailures:identity.role!=='manager'?delivery.results:[],
  truncated:id===null && bookings.results.length<count.results[0].total});
}};

// Gmail has no send idempotency key: interrupted sends require manual inspection.
export async function processOutbox(env){
 if(env.ENABLE_EMAILS!=='true')return;
 // Only new online requests opt in. In a single transaction, issue the
 // expiry notice once, even if an earlier cron invocation is still running.
 const due="status='pending' AND notify_expiry=1 AND expires_at<=?";
 const stamp=Math.floor(Date.now()/1000);
 await env.DB.batch([
  env.DB.prepare(`INSERT INTO gmail_outbox(reservation_id,event,payload)
    SELECT id,'expired',json_object('id',id,'email',email,'language',mail_language,'date',date,'time',time,
      'people',people,'status','expired') FROM reservations WHERE ${due} AND email<>''`).bind(stamp),
  env.DB.prepare('UPDATE reservations SET notify_expiry=0 WHERE '+due).bind(stamp)
 ]);
 await env.DB.prepare(`UPDATE gmail_outbox SET state='superseded' WHERE state='queued'
   AND (event='pending' OR json_extract(payload,'$.status')='pending')
   AND EXISTS(SELECT 1 FROM reservations r WHERE r.id=gmail_outbox.reservation_id
     AND (r.status<>'pending' OR r.expires_at<=unixepoch()))`).run();
 await env.DB.prepare("UPDATE gmail_outbox SET state='superseded' WHERE state='queued' AND event<>'pending' AND EXISTS (SELECT 1 FROM gmail_outbox newer WHERE newer.reservation_id=gmail_outbox.reservation_id AND newer.id>gmail_outbox.id AND newer.event NOT IN ('pending','message'))").run();
 await env.DB.prepare("UPDATE gmail_outbox SET state='uncertain',last_error='Envio interrompido: confirmar no Gmail' WHERE state='sending' AND next_attempt_at<=unixepoch()").run();
 for(let i=0;i<8;i++){
  // Check again when claiming work, since a newer decision can arrive mid-batch.
  const item=await env.DB.prepare(`UPDATE gmail_outbox SET state='sending',attempts=attempts+1,next_attempt_at=unixepoch()+600
    WHERE id=(SELECT q.id FROM gmail_outbox q WHERE q.state='queued' AND q.next_attempt_at<=unixepoch()
      AND (q.event='pending' OR NOT EXISTS (SELECT 1 FROM gmail_outbox newer WHERE newer.reservation_id=q.reservation_id
        AND newer.id>q.id AND newer.event NOT IN ('pending','message')))
      ORDER BY q.id LIMIT 1) RETURNING id,event,payload,attempts`).first();
  if(!item)break;
  try{
   const payload=JSON.parse(item.payload);
   const link=['test','pending'].includes(item.event)?null:await makeReplyLink(payload.language);
   if (link) payload.replyUrl=link.url;
   const result=await sendNotification(env,item.event,payload);
   try {
    await env.DB.prepare(`UPDATE gmail_outbox SET state=?,sent_at=unixepoch(),last_error=NULL,
      reply_hash=CASE WHEN EXISTS (SELECT 1 FROM reservations r WHERE r.id=gmail_outbox.reservation_id
        AND r.email=json_extract(gmail_outbox.payload,'$.email')) THEN ? END WHERE id=?`)
      .bind(result.skipped?'skipped':'sent',link?.digest??null,item.id).run();
   } catch {throw {uncertain:true}}
  }catch(error){
   const finalAttempt=item.event==='test'||item.attempts>=5;
   const state=error.uncertain?'uncertain':finalAttempt?'failed':'queued';
   await env.DB.prepare("UPDATE gmail_outbox SET state=?,last_error=?,next_attempt_at=unixepoch()+600 WHERE id=?").bind(state,deliveryError(error),item.id).run();
  }
 }
}
