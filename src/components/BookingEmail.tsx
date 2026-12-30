import { useEffect, useState, type ReactNode } from 'react';
import { bookingEmail } from '../data/bookingEmail.mjs';
import { availability } from './BookingFields';
import { clock, today, timeZone, type Booking, type Call } from './staff';
import StaffIcon from './StaffIcon';

type Action = 'approved'|'rejected'|'cancelled'|'message';
const labels = {message:'Enviar email',approved:'Aprovar',rejected:'Recusar',cancelled:'Cancelar'};
type Props = {
  b:Booking; decision:Action; call:Call; enabled:boolean; authorizationFailed:boolean; busy:boolean;
  back:ReactNode; changed:()=>void; submit:(data:object)=>void;
};

function Preview({subject,text}:{subject:string;text:string}) {
  return <details className="mail-preview">
    <summary>Ver mensagem ao cliente</summary>
    <strong>{subject}</strong>
    <p>{text}</p>
  </details>;
}

export function DecisionEmail({b,decision,call,enabled,authorizationFailed,busy,back,changed,submit}:Props) {
  const [note,setNote] = useState('');
  const [suggestion,setSuggestion] = useState('');
  const [times,setTimes] = useState<string[]>();
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  const writing=decision==='message';
  const offer = (decision==='rejected'||(writing && !b.service_state && ['pending','approved'].includes(b.status))) && !!b.email;
  const blocked=writing && (!enabled || authorizationFailed || !b.email || (!note.trim() && !suggestion));
  const preview=bookingEmail(decision,{...b,status:writing?b.status:decision,language:b.mail_language,note,suggestion});

  useEffect(()=>{
    if (!offer) return;
    let active=true;
    availability(call,b.date,b.id).then(result=>{
      if (!active) return;
      const now=today()+'T'+clock();
      setTimes(result.slots.filter(s=>s.time!==b.time && b.date+'T'+s.time>now && s.seats>=b.people).map(s=>s.time));
    }).catch(()=>{if (active) setFailed(true);});
    return ()=>{active=false;};
  },[b,offer,call,retry]);

  return <form onSubmit={e=>{
    e.preventDefault();
    if(blocked) return;
    const {date,time,people,email}=b;
    if (writing) return submit({id:b.id,note:note.trim(),suggestion:suggestion||null,
      expected:{date,time,people,email,status:b.status,lastId:b.last_mail_id??0}});
    submit({id:b.id,status:decision,note:note.trim(),suggestion:suggestion||null,expected:{date,time,people,email:email??null}});
  }} onChange={changed}>
    <p>{writing?'A proposta não bloqueia uma mesa nem altera o pedido. Aguarda a resposta antes de mudar a hora.':decision==='approved'?'Vais confirmar a mesa para as '+b.time+'. Se o cliente aceitou outro horário, volta à ficha e altera a hora primeiro.':'As mesas ficam livres para outros pedidos. Esta ação não pode ser anulada.'}</p>
    {!b.email ? <p className="staff-notice">Sem endereço de email. Comunica a decisão por telefone.</p> :
      <fieldset className="mail-compose" disabled={busy}>
        <div className="mail-recipient"><StaffIcon name="emails" size={18}/><div>
          <strong>{b.email}</strong>
          <small>{b.mail_language==='en'?'Email em inglês · Escreve a nota em inglês.':'Email em português'}</small>
        </div></div>
        {!enabled && <strong>O envio automático está desligado. Comunica a decisão diretamente.</strong>}
        {enabled && authorizationFailed && <strong>{writing?'O Gmail precisa de nova autorização. Contacta o cliente por telefone ou pelo Gmail.':'Falhou a autorização do Gmail. A mensagem ficará em fila. Liga ao cliente para comunicar a decisão.'}</strong>}
        {b.mail_error && enabled && !authorizationFailed && <strong>O último envio teve um problema. Confirma o resultado na ficha.</strong>}
        {offer && (failed ? <p>Não foi possível consultar outras horas. <button className="staff-text" type="button" onClick={()=>{setFailed(false);setRetry(v=>v+1);}}>Tentar novamente</button></p>
          : !times ? <small>A verificar horários para o grupo…</small> : !times.length ? <small>Sem outra hora disponível neste dia.</small> :
          <label>Sugerir outra hora no mesmo dia
            <select value={suggestion} onChange={e=>setSuggestion(e.target.value)}>
              <option value="">Sem sugestão</option>
              {times.map(t=><option key={t} value={t}>{t}</option>)}
            </select>
            {!writing && <small>O pedido será recusado. Para manter o pedido em aberto, escolhe antes «Propor outra hora ou escrever».</small>}
          </label>)}
        <label>{writing?'Mensagem ou proposta de hora':'Mensagem para o cliente (opcional)'}
          <textarea maxLength={500} rows={3} value={note} onChange={e=>setNote(e.target.value)}
            placeholder={b.mail_language==='en'?'Add a message in English…':'Escreve aqui o que queres dizer ao cliente…'}/>
          <small>{note.length}/500 · As observações da reserva ficam de fora.</small>
        </label>
        <Preview {...preview}/>
        <small>O link de resposta envia a mensagem para esta ficha.</small>
      </fieldset>}
    <div className="sheet-footer">{back}
      <button className={decision!=='approved'?'destructive':''} disabled={busy||blocked}>
        {busy?'A guardar…':writing?'Enviar email':labels[decision]+(b.email && enabled && !authorizationFailed?' e enviar email':' e guardar')}
      </button>
    </div>
  </form>;
}

export function mailLabel(b:Booking) {
  if (b.mail_state==='sent') return 'Email enviado';
  if (b.mail_state==='uncertain') return 'Verificar envio';
  if (b.mail_state==='failed') return 'Email falhou';
  if (b.mail_state==='queued' && b.mail_error) return 'Envio com erro';
  if (['queued','sending'].includes(b.mail_state||'')) return 'Email em fila';
  return '';
}

export function CustomerEmail({b,enabled}:{b:Booking;enabled:boolean}) {
  const [copied,setCopied]=useState(false);
  const [failed,setFailed]=useState(false);
  const label=mailLabel(b);
  if (!label || !b.mail_event || !b.email) return null;
  const sent=b.mail_state==='sent';
  const uncertain=b.mail_state==='uncertain';
  const pending=['queued','sending'].includes(b.mail_state||'');
  const caution=!sent && (!pending || !!b.mail_error || !enabled);
  const preview=bookingEmail(b.mail_event,{...b,language:b.mail_language,
    note:b.mail_event===b.status?b.customer_note:null,suggestion:b.mail_event===b.status?b.suggested_time:null});
  const stamp=b.mail_sent_at && new Date(b.mail_sent_at*1000).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone});
  return <section className={'mail-status '+(sent?'staff-success':caution?'staff-notice':'')} aria-live="polite">
    <strong>{label}{sent && stamp?' · '+stamp:''}</strong>
    <p>{sent?'O Gmail aceitou a mensagem para '+b.email+'. A leitura não é confirmada.'
      : uncertain?'Confirma nos Enviados do Gmail antes de repetir o contacto.'
      : !enabled?'Envio automático desligado. Contacta o cliente diretamente.'
      : b.mail_error || 'A aguardar o Gmail. A ficha atualiza automaticamente.'}</p>
    {pending && b.mail_error && enabled && <p>O sistema vai voltar a tentar. Se for urgente, liga ao cliente.</p>}
    {b.mail_created_at && b.mail_event!=='receipt' && <Preview {...preview}/>}
    {caution && !uncertain && <button className="staff-text" type="button" onClick={async()=>{
      try { await navigator.clipboard.writeText(preview.text); setCopied(true); }
      catch { setFailed(true); }
    }}>{copied?'Mensagem copiada':failed?'Seleciona o texto da mensagem para copiar':'Copiar mensagem'}</button>}
  </section>;
}
