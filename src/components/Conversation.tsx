import {useEffect, useState} from 'react';
import {message, timeZone, type Booking, type Call} from './staff';
import StaffIcon from './StaffIcon';

type Delivery = {
  id:number; event:string; state:string; sender?:string; created_at:number; sent_at?:number;
  last_error?:string; reply_text?:string; replied_at?:number; handled_by?:string;
  note?:string; suggestion?:string; time:string; date:string;
};
const types:Record<string,string>={message:'Mensagem',approved:'Confirmação',rejected:'Recusa',cancelled:'Cancelamento',changed:'Alteração',receipt:'Receção do pedido',expired:'Prazo terminado'};
const delivery:Record<string,string>={queued:'Em fila',sending:'A enviar',sent:'Enviado',failed:'Erro no envio',uncertain:'Verificar em Enviados'};
const stamp=(time:number)=>new Date(time*1000).toLocaleString('pt-PT',{timeZone,dateStyle:'short',timeStyle:'short'});

type Props={b:Booking; call:Call; busy:boolean; enabled:boolean; compose:()=>void; review:(time:string)=>void; handled:(id:number)=>void};

export default function Conversation({b,call,busy,enabled,compose,review,handled}:Props) {
  const [items,setItems]=useState<Delivery[]>();
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    async function read() {
      if(document.hidden)return;
      try {
        const {items}=await call('/admin/conversation?id='+encodeURIComponent(b.id)) as {items:Delivery[]};
        if(active){setItems(items);setError('');}
      }catch(err){if(active)setError(message(err));}
    }
    void read();
    const timer=setInterval(read,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[b.id,call,retry]);

  const open=items?.filter(m=>m.reply_text && !m.handled_by)??[];
  const latest=items?.[0];
  const canOffer=!b.service_state && ['pending','approved'].includes(b.status);
  function entry(m:Delivery) {
    return <article key={m.id}>
      <strong>{m.suggestion?'Proposta para as '+m.suggestion:types[m.event]} · {delivery[m.state]}</strong>
      <small>{m.sender||'Furna'} · {stamp(m.sent_at||m.created_at)}</small>
      {m.note && <p>{m.note}</p>}
      {m.last_error && <small>{m.last_error}</small>}
      {m.reply_text && <div className="customer-reply">
        <strong>Resposta do cliente</strong>
        <small>{stamp(m.replied_at!)}</small>
        <p>{m.reply_text}</p>
        {m.suggestion && m.date===b.date && m.time===b.time && canOffer &&
          <button type="button" className="staff-outline" disabled={busy} onClick={()=>review(m.suggestion!)}>Rever horário das {m.suggestion}</button>}
        {m.handled_by?<small>Tratada por {m.handled_by}</small>
          :<button className="staff-text" disabled={busy} onClick={()=>handled(m.id)}>Marcar como tratada</button>}
      </div>}
    </article>;
  }
  return <section className="booking-thread">
    <strong><StaffIcon name="emails" size={18}/> Conversa com o cliente</strong>
    {error && <p role="alert">{error} <button className="staff-text" onClick={()=>setRetry(n=>n+1)}>Atualizar</button></p>}
    {open.map(entry)}
    {latest?.event==='message' && !open.includes(latest) && entry(latest)}
    <button className="staff-outline" onClick={compose} disabled={busy}>
      {open.length?'Responder ao cliente':canOffer?'Propor outra hora ou escrever':'Escrever ao cliente'}
    </button>
    {!enabled && <small>Envio pelo painel indisponível. Usa o telefone ou escreve diretamente no Gmail.</small>}
    {items && items.length>0 && <details>
      <summary>Histórico de emails ({items.length})</summary>
      {items.map(entry)}
    </details>}
    <small>As respostas pelo link aparecem aqui. As respostas diretas ao email chegam ao Gmail da Furna.</small>
  </section>;
}
