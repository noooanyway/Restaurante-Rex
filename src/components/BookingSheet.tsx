import { useEffect, useRef, useState } from 'react';
import { defaultHours, minutes, type ServiceHours } from '../data/serviceHours';
import { ContactFields, GroupFields, contact, group, type GroupPlan } from './BookingFields';
import type { Table } from './staff';
import Conversation from './Conversation';
import { CustomerEmail, DecisionEmail } from './BookingEmail';
import ReservationHistory from './ReservationHistory';
import StaffDialog from './StaffDialog';
import StaffIcon from './StaffIcon';
import { active, bookingStatus, clock, count, displayDate, endTime, message, states, statusLabels, tablesFor, timeZone, today, type Booking, type Call, type ServiceState } from './staff';
import { useBookingRequestId } from './useBookingRequestId';

type Props = {
  initial?: Booking;
  emailEnabled?:boolean;
  authorizationFailed?:boolean;
  tables: Table[];
  plan?: GroupPlan;
  actor?: string;
  settings?: ServiceHours;
  date: string;
  call: Call;
  close: () => void;
  openFloor: (booking: Booking) => void;
  saved: (id: string, date: string) => Promise<Booking | undefined>;
};
const titles = {
  manual: 'Nova reserva', details: 'Ficha da reserva', contact: 'Editar contactos e notas',
  visit: 'Alterar a visita', record: 'Registar contacto', approved:'Aprovar pedido',
  message: 'Escrever ao cliente', rejected: 'Recusar pedido', cancelled: 'Cancelar reserva',
};
type Mode = keyof typeof titles;

const serviceFeedback = {
  approved:'Reserva confirmada novamente.', arrived:'Chegada registada. O grupo aguarda mesa.',
  seated:'Grupo sentado. Ao sair, conclui o serviço para libertar a mesa.',
  completed:'Serviço concluído. As mesas ficaram livres.',
  no_show:'Falta registada. As mesas ficaram livres.',
};

function ServiceActions({visit, busy, change, extend, settings=defaultHours}: {
  visit:Booking; busy:boolean; change:(state:ServiceState|null)=>void; extend:()=>void; settings?:ServiceHours;
}) {
  const [now,setNow] = useState(clock);
  useEffect(()=>{
    const tick = window.setInterval(()=>setNow(clock()),15000);
    return ()=>window.clearInterval(tick);
  },[]);
  if (visit.date!==today()) return null;
  const stage = visit.service_state;
  const duration=visit.duration ?? settings.duration;
  const finish=minutes(visit.time)+duration;
  const closing=minutes(visit.time<'16:00'?settings.lunchEnd:settings.dinnerEnd);
  const grace=minutes(visit.time)+settings.grace;
  const canExtend=duration+15<=180 && finish+15<=closing;
  const release = (state:'completed'|'no_show') => {
    const action = state==='completed'?'Concluir o serviço de ':'Registar a falta de ';
    if (window.confirm(action+visit.name+' e libertar as mesas desta reserva?')) change(state);
  };
  return <section className="visit-stage" aria-label="Serviço na sala">
    <div className="visit-progress">
      <strong>Serviço na sala</strong>
      <small>{stage==='completed'||stage==='no_show'?'Mesas libertadas':tablesFor(visit)}</small>
    </div>
    <div className="staff-actions">
      {!stage && <button disabled={busy} onClick={()=>change('arrived')}>Registar chegada</button>}
      {(!stage || stage==='arrived') && <button disabled={busy} className={!stage?'staff-outline':''} onClick={()=>change('seated')}>Sentar grupo</button>}
      {!stage && minutes(now)>=grace && <button className="staff-text danger" disabled={busy} onClick={()=>release('no_show')}>Não compareceu</button>}
      {stage==='arrived' && <button className="staff-text" disabled={busy} onClick={()=>change(null)}>Anular chegada</button>}
      {stage==='seated' && <>
        <button disabled={busy} onClick={()=>release('completed')}>Concluir e libertar</button>
        {canExtend && <button className="staff-outline" disabled={busy} onClick={extend}>Prolongar 15 min</button>}
        {!visit.walk_in && <button className="staff-text" disabled={busy} onClick={()=>change('arrived')}>Voltar à espera</button>}
      </>}
      {stage==='no_show' && <button className="staff-outline" disabled={busy} onClick={()=>change(null)}>Anular falta</button>}
      {stage==='completed' && <button className="staff-outline" disabled={busy} onClick={()=>change('seated')}>Reabrir serviço</button>}
    </div>
    {!stage && now>=visit.time && minutes(now)<grace && <small>Se o grupo não chegar, tenta contactar o cliente. Podes registar a falta às {endTime(visit.time,settings.grace)}.</small>}
    {stage==='seated' && !canExtend && <small>Não é possível prolongar além do fecho ou de 3 horas de ocupação.</small>}
    {(stage==='completed'||stage==='no_show') && <small>Para anular, as mesas têm de continuar disponíveis.</small>}
  </section>;
}

export default function BookingSheet({initial, emailEnabled=false, authorizationFailed=false, actor, date, call, close, openFloor, saved, settings, tables, plan}: Props) {
  const requestId = useBookingRequestId();
  const [booking, setBooking] = useState(initial);
  const [revision,setRevision] = useState(0);
  const [mode, setMode] = useState<Mode>(booking ? 'details' : 'manual');
  const [proposedTime,setProposedTime] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const dirty = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const b = booking;
  useEffect(()=>{
    if (!b || !emailEnabled || mode!=='details' || busy || stale ||
        !['queued','sending'].includes(b.mail_state||'')) return;
    let active=true;
    const poll=async()=>{
      if (document.hidden) return;
      try {
        const {bookings}=await call('/admin?id='+encodeURIComponent(b.id)) as {bookings:Booking[]};
        if (active && bookings[0]) setBooking(bookings[0]);
      } catch { /* Reopening always fetches the latest status. */ }
    };
    const timer=window.setInterval(poll,15000);
    return ()=>{ active=false; clearInterval(timer); };
  },[b,busy,call,emailEnabled,mode,stale]);

  function navigate(next?: Mode, proposal='') {
    if (busy || (dirty.current && !window.confirm('Sair sem guardar as alterações?'))) return;
    dirty.current = false;
    setProposedTime(proposal);
    setError('');
    setSuccess('');
    if (next) setMode(next);
    else close();
  }

  async function save(path: string, method: string, values: object, notice: string, newDate?: string) {
    if (busy || stale) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await call(path, method, values) as {id?: string};
      dirty.current = false;
      setSuccess(notice);
      try {
        const fresh = await saved(result.id || b?.id || '', newDate || b?.date || date);
        if (!fresh) throw Error();
        setBooking(fresh);
        setRevision(n=>n+1);
        setMode('details');
      } catch {
        setStale(true);
        setError('A alteração foi guardada. Fecha esta janela e atualiza o painel antes de continuar.');
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
      requestAnimationFrame(() => alert.current?.focus());
    }
  }
  const editing = mode === 'visit' || mode === 'contact' || mode === 'manual';
  const decision = mode === 'approved' || mode === 'rejected' || mode === 'cancelled' ? mode : null;
  const back = <button type="button" className="staff-outline" disabled={busy} onClick={() => navigate(b ? 'details' : undefined)}>{b ? 'Voltar' : 'Fechar'}</button>;

  return <StaffDialog title={titles[mode]} close={() => navigate()} busy={busy}>
    {success && <p role="status" className="staff-success">{success}</p>}
    {error && <p role="alert" ref={alert} tabIndex={-1} className="admin-alert">{error}</p>}
    {!stale && <>
      {b && <div className="sheet-summary">
        <div className="staff-actions"><h3>{b.name}</h3><span className={'staff-state '+bookingStatus(b)}>{statusLabels[bookingStatus(b)]}</span></div>
        <p>{displayDate(b.date)} · <strong>{b.time} – {endTime(b.time,b.duration ?? settings?.duration)}</strong></p>
        <p>{count(b.people, 'pessoa')} · {tablesFor(b)}</p>
        {!b.walk_in && <p>{[count(b.people-b.children-b.babies, 'adulto'), b.children && count(b.children, 'criança'),
          b.babies && count(b.babies, 'bebé'), b.chair && 'Cadeira de bebé'].filter(Boolean).join(' · ')}</p>}
        {b.status==='pending' && !!b.expires_at && <p>Decidir até <strong>{new Date(b.expires_at*1000).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone})}</strong> · Açores</p>}
        {b.message && <p className="staff-note"><strong>Observações</strong> · {b.message}</p>}
      </div>}
      {b && mode === 'details' && <>
        {b.status==='approved' && <ServiceActions visit={b} busy={busy} settings={settings} extend={()=>{
          const duration=b.duration ?? settings?.duration ?? 60;
          void save('/admin/extend','POST',{id:b.id,duration},'Serviço prolongado até às '+endTime(b.time,duration+15)+'.');
        }} change={state=>{
          void save('/admin/service','POST',{id:b.id,state,previous:b.service_state ?? null},serviceFeedback[state ?? 'approved']);
        }}/>}
        {b.status === 'pending' && <div className="sheet-decision">
          <button onClick={() => navigate('approved')}>Aprovar pedido</button>
          <button className="staff-outline danger" onClick={() => navigate('rejected')}>Recusar</button>
        </div>}
        {!b.walk_in && <>
        {b.email && <Conversation key={revision} b={b} call={call} busy={busy} enabled={emailEnabled && !authorizationFailed}
          compose={()=>navigate('message')} review={time=>navigate('visit',time)} handled={replyId=>void save('/admin/conversation','PATCH',{id:b.id,replyId},'Resposta marcada como tratada.')}/>}
        <CustomerEmail b={b} enabled={emailEnabled}/>
        {emailEnabled && !authorizationFailed && !!b.mail_id && !!b.needs_contact && b.mail_state==='failed' &&
          <button type="button" className="staff-outline" disabled={busy} onClick={()=>{
            if (window.confirm('Enviar novamente a decisão para '+b.email+'? Confirma primeiro que o cliente ainda não foi avisado.'))
              void save('/admin/conversation','POST',{id:b.id,retryId:b.mail_id},'Decisão novamente na fila de envio.');
          }}>Repetir envio da decisão</button>}
        {b.needs_contact ? (emailEnabled && !b.mail_error && (b.mail_state==='queued'||b.mail_state==='sending') ? null :
          <p className="staff-notice"><strong>Confirma o contacto.</strong> Se ligares ou escreveres ao cliente, regista o contacto abaixo.</p>)
          : b.contacted_at ? <p className="staff-success">Último contacto por {b.contact_channel} · {b.contacted_by} · {new Date(b.contacted_at * 1000).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone})}</p> : null}
        <div className="sheet-contacts">
          <a href={'tel:'+b.phone}><StaffIcon name="contact"/>{b.phone}</a>
          {b.email && <a href={'mailto:'+b.email}><StaffIcon name="emails"/>{b.email}</a>}
        </div>
        <div className="staff-actions">
          <button className={b.needs_contact ? '' : 'staff-outline'} onClick={() => navigate('record')}>Registar contacto</button>
          {b.email && <a className="staff-link" target="_blank" rel="noopener noreferrer" href={'https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(b.email)+'&su='+encodeURIComponent('Furna — esclarecimento sobre a reserva '+b.id)}>Escrever no Gmail</a>}
        </div>
        </>}
        {active(b) && <div className="sheet-tools">
          {!b.service_state && <button className="staff-outline" onClick={() => navigate('visit')}><StaffIcon name="service"/>Data, hora e grupo</button>}
          {!b.walk_in && <button className="staff-outline" onClick={() => navigate('contact')}><StaffIcon name="edit"/>Contactos e notas</button>}
          <button className="staff-outline" disabled={busy} onClick={() => openFloor(b)}><StaffIcon name="floor"/>{b.service_state==='seated'?'Mudar mesas':'Atribuir mesas'}</button>
        </div>}
        <ReservationHistory key={revision} id={b.id} call={call}/>
        <p className="sheet-id">Referência · {b.id}</p>
        {b.status === 'approved' && !b.service_state && <button className="staff-text danger" onClick={() => navigate('cancelled')}>Cancelar reserva</button>}
      </>}
      {mode==='message' && b && <DecisionEmail authorizationFailed={authorizationFailed} b={b} decision="message" enabled={emailEnabled} call={call} busy={busy} back={back}
        changed={()=>{dirty.current=true;}} submit={data=>void save('/admin/conversation','POST',data,'Mensagem em fila. O estado e a hora da reserva mantêm-se.')}/>}
      {decision && b && <DecisionEmail authorizationFailed={authorizationFailed} b={b} decision={decision} enabled={emailEnabled} call={call} busy={busy} back={back}
        changed={()=>{dirty.current=true;}} submit={data=>void save('/admin/bookings','PATCH',data,'Reserva '+states[decision].toLowerCase()+'.')}/>}
      {b && mode === 'record' && <form className="staff-form" onChange={() => {dirty.current = true;}} onSubmit={e => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void save('/admin/contacted','POST',{id:b.id, actor:fields.get('actor'),channel:fields.get('channel')},'Contacto registado.');
      }}>
        <p className="staff-wide">Regista apenas um contacto já realizado. Este registo é visível para a equipa.</p>
        <label>Quem contactou?<input name="actor" defaultValue={actor} readOnly={!!actor} placeholder="O teu nome" required maxLength={80}/></label>
        <label>Meio de contacto<select name="channel"><option value="telefone">Telefone</option><option value="email">Email</option><option value="outro">Outro</option></select></label>
        <div className="staff-wide sheet-footer">{back}<button disabled={busy}>{busy ? 'A guardar…' : 'Guardar contacto'}</button></div>
      </form>}
      {editing && <form key={mode} className="staff-form" onChange={() => {dirty.current = true;}}
        onClick={e => {if ((e.target as Element).closest('.booking-fields button')) dirty.current = true;}} onSubmit={e => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        if (mode === 'manual') {
          const values = {...group(fields),...contact(fields)};
          void save('/admin/manual','POST',{...values,language:fields.get('language'),requestId:requestId(values)},'Reserva confirmada. Verifica o estado do email na ficha.', String(fields.get('date')));
        } else if (b && mode === 'visit') {
          void save('/admin/edit','PATCH',{id:b.id,...group(fields)},'Visita alterada. Verifica as mesas atribuídas.',String(fields.get('date')));
        } else if (b) {
          void save('/admin/contact','PATCH',{id:b.id,...contact(fields)},'Contactos e observações guardados.');
        }
      }}>
        {mode === 'manual' && <p className="staff-wide staff-notice">Para pedidos por telefone ou ao balcão. Ao guardar, a reserva fica confirmada, as mesas são atribuídas e a confirmação entra na fila de emails.</p>}
        {mode==='visit' && proposedTime && <p className="staff-wide staff-notice">Hora atual · {b?.time}. Proposta · {proposedTime}. Guarda apenas se o cliente concordou e a hora continua disponível. {b?.status==='pending'?'Depois de guardar, aprova o pedido.':'Ao guardar, a reserva fica alterada.'}</p>}
        {mode !== 'contact' && <GroupFields date={b?.date || (date < today() ? today() : date)} b={mode==='visit' && b && proposedTime?{...b,time:proposedTime}:b} call={call} tables={tables} plan={plan}/>}
        {mode !== 'visit' && <ContactFields b={b}/>}
        {mode==='manual' && <label>Idioma do email<select name="language"><option value="pt">Português</option><option value="en">Inglês</option></select></label>}
        {mode==='contact' && <p className="staff-wide">Ao alterar o nome, o telefone ou o email, enviamos uma atualização para o endereço indicado. As observações ficam na ficha.</p>}
        {mode === 'visit' && <p className="staff-wide">A sala volta a atribuir mesas disponíveis ao guardar. Confirma a alteração com o cliente.</p>}
        <div className="staff-wide sheet-footer">{back}<button disabled={busy}>{busy ? 'A guardar…' : mode === 'manual' ? 'Confirmar reserva' : 'Guardar alterações'}</button></div>
      </form>}
    </>}
  </StaffDialog>;
}
