import { base64url } from 'jose';
import { validId, availability, nowAtFurna } from './room.mjs';
import { validEmail } from './email.mjs';

const hash = async token => base64url.encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
const validText = s => typeof s==='string' && !/[\p{Cc}]/u.test(s.replace(/[\n\r]/g,''));

export async function makeReplyLink(language) {
  const token=base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
  const lang=language==='en'?'en':'pt';
  return {url:'https://noooanyway.github.io/Restaurante-Rex/responder/?lang='+lang+'#'+token,digest:await hash(token)};
}

// A link grants one write. It never grants access to the reservation or previous messages.
export async function customerReply(db,request,send) {
  if (Number(request.headers.get('Content-Length'))>8192) return send(413,{error:'Mensagem demasiado longa.'});
  let data;
  try {
    const raw=await request.text();
    if (raw.length>8192) return send(413,{error:'Mensagem demasiado longa.'});
    data=JSON.parse(raw);
  } catch {return send(400,{error:'Resposta inválida.'});}
  if (typeof data?.token!=='string' || !/^[\w-]{43}$/.test(data.token) || !validText(data.text)
    || !data.text.trim() || data.text.length>1000) return send(400,{error:'Resposta inválida.'});
  const result=await db.prepare(`UPDATE gmail_outbox SET reply_text=?,replied_at=unixepoch(),reply_hash=NULL
    WHERE reply_hash=? AND state='sent' AND replied_at IS NULL AND sent_at>unixepoch()-604800
    AND EXISTS (SELECT 1 FROM reservations r WHERE r.id=gmail_outbox.reservation_id
      AND r.email=json_extract(gmail_outbox.payload,'$.email'))`).bind(data.text.trim(),await hash(data.token)).run();
  return result.meta.changes ? send(201,{ok:true}) : send(410,{error:'Ligação indisponível.'});
}

export async function canSuggest(db,visit,id,suggestion) {
  const now=nowAtFurna();
  if (typeof suggestion!=='string' || !/^\d\d:\d\d$/.test(suggestion) ||
      visit.time===suggestion || visit.date+'T'+suggestion<=now.date+'T'+now.time) return false;
  return availability(db,new URLSearchParams({date:visit.date,id}),true,
    (status,result)=>status===200 && result.slots.some(slot=>slot.time===suggestion && slot.seats>=visit.people));
}

export async function conversation(request,env,actor,send) {
  const db=env.DB;
  const get=request.method==='GET';
  const d=get?{id:new URL(request.url).searchParams.get('id')}:await request.json().catch(()=>null);
  if (!validId(d?.id)) return send(400,{error:'Reserva inválida.'});
  if (get) {
    const rows=await db.prepare(`SELECT id,event,state,sender,created_at,sent_at,last_error,reply_text,replied_at,handled_by,
      json_extract(payload,'$.note') AS note,json_extract(payload,'$.suggestion') AS suggestion,
      json_extract(payload,'$.date') AS date,json_extract(payload,'$.time') AS time
      FROM gmail_outbox WHERE reservation_id=? AND event NOT IN ('test','pending') AND state<>'superseded'
      ORDER BY id DESC`).bind(d.id).all();
    return send(200,{items:rows.results});
  }
  if (request.method==='PATCH' && Number.isSafeInteger(d.replyId)) {
    const result=await db.prepare(`UPDATE gmail_outbox SET handled_by=? WHERE reservation_id=? AND id=?
      AND replied_at IS NOT NULL AND handled_by IS NULL`).bind(actor,d.id,d.replyId).run();
    return result.meta.changes?send(200,{ok:true}):send(409,{error:'Resposta já tratada ou indisponível. Atualiza a ficha.'});
  }
  // Only definite failures can be retried. Never repeat an uncertain delivery,
  // send to an old address, or reissue an obsolete decision.
  if (request.method==='POST' && Number.isSafeInteger(d.retryId)) {
    if (env.ENABLE_EMAILS!=='true') return send(503,{error:'Envio desativado.'});
    const result=await db.prepare(`UPDATE gmail_outbox SET state='queued',attempts=0,next_attempt_at=unixepoch(),last_error=NULL
      WHERE reservation_id=? AND id=? AND state='failed' AND event IN ('approved','rejected','cancelled','changed')
      AND NOT EXISTS (SELECT 1 FROM gmail_outbox newer WHERE newer.reservation_id=gmail_outbox.reservation_id
        AND newer.id>gmail_outbox.id AND newer.event NOT IN ('message','pending'))
      AND EXISTS (SELECT 1 FROM reservations r WHERE r.id=gmail_outbox.reservation_id AND r.service_state IS NULL AND r.date>=?
        AND r.email=json_extract(gmail_outbox.payload,'$.email') AND r.status=json_extract(gmail_outbox.payload,'$.status')
        AND r.time=json_extract(gmail_outbox.payload,'$.time') AND r.date=json_extract(gmail_outbox.payload,'$.date')
        AND r.people=json_extract(gmail_outbox.payload,'$.people') AND r.status<>'pending')`)
      .bind(d.id,d.retryId,nowAtFurna().date).run();
    return result.meta.changes?send(202,{ok:true}):send(409,{error:'Envio desatualizado ou já repetido. Confirma o contacto na ficha.'});
  }
  if (request.method!=='POST' || !validText(d.note) || d.note.length>500 || (!d.note.trim() && !d.suggestion)
    || !Number.isSafeInteger(d.expected?.lastId)) return send(400,{error:'Escreve uma mensagem até 500 caracteres ou escolhe uma hora.'});
  if (env.ENABLE_EMAILS!=='true') return send(503,{error:'O envio de emails está desativado.'});
  const effective=`CASE WHEN status='pending' AND expires_at<=unixepoch() THEN 'expired' ELSE status END`;
  const visit=await db.prepare(`SELECT date,time,people,${effective} AS status,email,service_state FROM reservations WHERE id=? AND walk_in=0`).bind(d.id).first();
  const conflict=()=>send(409,{error:'A reserva ou a conversa mudou. Atualiza a ficha antes de voltar a enviar.'});
  if (!visit || !validEmail(visit.email) || ['date','time','people','status','email'].some(k=>visit[k]!==d.expected[k])) return conflict();
  if (d.suggestion!=null && (visit.service_state || !['pending','approved'].includes(visit.status) || !await canSuggest(db,visit,d.id,d.suggestion)))
    return send(409,{error:'A hora proposta já não está disponível. Escolhe outra hora.'});
  // Read all recipient details from the reservation. Compare the thread version
  // inside the INSERT so a double click or another staff member cannot send twice.
  const result=await db.prepare(`INSERT INTO gmail_outbox(reservation_id,event,sender,payload)
    SELECT id,'message',?,json_object('id',id,'email',email,'language',mail_language,'date',date,'time',time,
      'people',people,'status',${effective},'note',?,'suggestion',?)
    FROM reservations r WHERE id=? AND ${effective}=? AND date=? AND time=? AND people=? AND email=? AND service_state IS ?
      AND coalesce((SELECT max(m.id) FROM gmail_outbox m WHERE m.reservation_id=r.id AND m.event<>'pending'),0)=?
      AND NOT EXISTS(SELECT 1 FROM gmail_outbox m WHERE m.reservation_id=r.id AND m.event='message'
        AND (m.state IN ('queued','sending') OR m.created_at>unixepoch()-30))`)
    .bind(actor,d.note.trim(),d.suggestion??null,d.id,visit.status,visit.date,visit.time,visit.people,visit.email,visit.service_state,d.expected.lastId).run();
  return result.meta.changes?send(202,{ok:true}):send(409,{error:'Verifica se há uma mensagem em fila ou se a ficha mudou. Aguarda 30 segundos entre mensagens.'});
}
