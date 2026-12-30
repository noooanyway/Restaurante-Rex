'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import VisitorPage from '@/components/VisitorPage';
import {useLanguage} from '@/components/Language';
import Telephone from '@/components/Telephone';
import styles from './reply.module.css';

const api=process.env.NEXT_PUBLIC_BOOKING_API?.replace(/\/$/, '');

function Reply() {
  const {english:en,href}=useLanguage();
  const token=useRef('');
  const [state,setState]=useState<'loading'|'ready'|'busy'|'sent'|'invalid'|'error'>('loading');
  const [text,setText]=useState('');
  useEffect(()=>{
    // The fragment never goes to the static host. Remove it from browser history.
    if (!token.current) token.current=location.hash.slice(1);
    history.replaceState(history.state,'',location.pathname+location.search);
    setState(/^[\w-]{43}$/.test(token.current)?'ready':'invalid');
  },[]);

  async function submit(event:FormEvent) {
    event.preventDefault();
    if (!text.trim() || state==='busy') return;
    setState('busy');
    try {
      if (!api) throw Error();
      const response=await fetch(api+'/booking-reply',{
        method:'POST', headers:{'Content-Type':'application/json'},referrerPolicy:'no-referrer',
        body:JSON.stringify({token:token.current,text:text.trim()}),
        signal:AbortSignal.timeout(20000),
      });
      if (response.status===410) return setState('invalid');
      if (response.status!==201 || !(await response.json()).ok) throw Error();
      token.current='';
      setText('');
      setState('sent');
    } catch {setState('error');}
  }

  return <section className={styles.page}>
    <span>{en?'Reservations':'Reservas'} · Furna</span>
    <h1>{state==='sent'?(en?'Reply received':'Resposta recebida'):(en?'Reply to the team':'Responder à equipa')}</h1>
    <div role="status">
      {state==='sent' && <p>{en?'Your message is with our team. Your booking has not changed. Please wait for us to confirm any changes.':'A sua mensagem chegou à equipa. O estado da reserva mantém-se. Aguarde a nossa confirmação de qualquer alteração.'}</p>}
      {state==='invalid' && <p>{en?'This link is missing, expired or already used. Open the link in your latest email or reply by email.':'O link está em falta, expirou ou já foi usado. Abra o link no último email da Furna ou responda diretamente ao email.'}</p>}
      {state==='error' && <p>{en?'We could not confirm receipt. Try again in a minute or call us.':'Não conseguimos confirmar a receção. Tente novamente dentro de um minuto ou ligue-nos.'}</p>}
    </div>
    {['ready','busy','error'].includes(state) && <form onSubmit={submit}>
      <p>{en?'Your reply goes to the team handling your booking. It does not confirm or change your table.':'A equipa recebe a resposta na ficha do seu pedido. A mensagem não confirma nem altera a reserva.'}</p>
      <label>{en?'Your message':'A sua mensagem'}
        <textarea required maxLength={1000} rows={5} value={text} onChange={e=>setText(e.target.value)} readOnly={state==='busy'}/>
      </label>
      <small>{en?'One reply per link. Please leave out health information.':'Uma resposta por link. Evite incluir dados de saúde.'} <a className="text-link" href={href('../privacidade/')} target="_blank" rel="noreferrer">{en?'Privacy':'Privacidade'}</a></small>
      <button className="furna-btn" disabled={state==='busy'||!text.trim()}>{state==='busy'?(en?'Sending…':'A enviar…'):(en?'Send reply':'Enviar resposta')}</button>
    </form>}
    <div className={styles.call}>{en?'Need a quick answer?':'Precisa de uma resposta rápida?'} <Telephone/></div>
  </section>;
}

export default function BookingReply() {
  return <VisitorPage page="responder"><Reply/></VisitorPage>;
}
