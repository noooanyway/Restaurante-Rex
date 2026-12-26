import { useRef, useState } from 'react';
import { ContactFields, GroupFields, contact, group } from './BookingFields';
import ReservationHistory from './ReservationHistory';
import StaffDialog from './StaffDialog';
import StaffIcon from './StaffIcon';
import { active, count, displayDate, endTime, message, states, tablesFor, timeZone, today, type Booking, type Call } from './staff';

type Props = {
  initial?: Booking;
  actor?: string;
  date: string;
  call: Call;
  close: () => void;
  openFloor: (booking: Booking) => void;
  saved: (id: string, date: string) => Promise<Booking | undefined>;
};
const decisions = { approved: 'Aprovar', rejected: 'Recusar', cancelled: 'Cancelar' };
const titles = {
  manual: 'Nova reserva', details: 'Ficha da reserva', contact: 'Editar contactos e notas',
  visit: 'Alterar a visita', record: 'Registar contacto', approved:'Aprovar pedido',
  rejected: 'Recusar pedido', cancelled: 'Cancelar reserva',
};
type Mode = keyof typeof titles;

export default function BookingSheet({initial, actor, date, call, close, openFloor, saved}: Props) {
  const [booking, setBooking] = useState(initial);
  const [mode, setMode] = useState<Mode>(booking ? 'details' : 'manual');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const dirty = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);
  const b = booking;
  function navigate(next?: Mode) {
    if (busy || (dirty.current && !window.confirm('Sair sem guardar as alterações?'))) return;
    dirty.current = false;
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
        <div className="staff-actions"><h3>{b.name}</h3><span className={'staff-state '+b.status}>{states[b.status]}</span></div>
        <p>{displayDate(b.date)} · <strong>{b.time} – {endTime(b.time)}</strong></p>
        <p>{count(b.people, 'pessoa')} · {tablesFor(b)}</p>
        <p>{[count(b.people-b.children-b.babies, 'adulto'), b.children && count(b.children, 'criança'),
          b.babies && count(b.babies, 'bebé'), b.chair && 'Cadeira de bebé'].filter(Boolean).join(' · ')}</p>
        {b.message && <p className="staff-note"><strong>Observações</strong> · {b.message}</p>}
      </div>}
      {b && mode === 'details' && <>
        {b.status === 'pending' && <div className="sheet-decision">
          <button onClick={() => navigate('approved')}>Aprovar pedido</button>
          <button className="staff-outline danger" onClick={() => navigate('rejected')}>Recusar</button>
        </div>}
        {b.needs_contact ? <p className="staff-notice"><strong>Falta avisar o cliente.</strong> Liga ou envia uma mensagem. Depois regista o contacto abaixo.</p>
          : b.contacted_at ? <p className="staff-success">Último contacto por {b.contact_channel} · {b.contacted_by} · {new Date(b.contacted_at * 1000).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone})}</p> : null}
        <div className="sheet-contacts">
          <a href={'tel:'+b.phone}><StaffIcon name="contact"/>{b.phone}</a>
          {b.email && <a href={'mailto:'+b.email}><StaffIcon name="emails"/>{b.email}</a>}
        </div>
        <div className="staff-actions">
          <button className={b.needs_contact ? '' : 'staff-outline'} onClick={() => navigate('record')}>Registar contacto</button>
          {b.email && <a className="staff-link" target="_blank" rel="noopener noreferrer" href={'https://mail.google.com/mail/?view=cm&fs=1&to='+encodeURIComponent(b.email)+'&su='+encodeURIComponent('Furna — esclarecimento sobre a reserva '+b.id)}>Pedir esclarecimento no Gmail</a>}
        </div>
        {active(b) && <div className="sheet-tools">
          <button className="staff-outline" onClick={() => navigate('visit')}><StaffIcon name="service"/>Data, hora e grupo</button>
          <button className="staff-outline" onClick={() => navigate('contact')}><StaffIcon name="edit"/>Contactos e notas</button>
          <button className="staff-outline" onClick={() => openFloor(b)}><StaffIcon name="floor"/>Atribuir mesas</button>
        </div>}
        <ReservationHistory id={b.id} call={call}/>
        <p className="sheet-id">Referência · {b.id}</p>
        {b.status === 'approved' && <button className="staff-text danger" onClick={() => navigate('cancelled')}>Cancelar reserva</button>}
      </>}
      {decision && b && <>
        <p>{decision === 'approved' ? 'A mesa fica confirmada para este grupo.' : 'As mesas ficam livres para outros pedidos. Esta ação não pode ser anulada.'} A seguir, avisa o cliente e regista o contacto.</p>
        <div className="sheet-footer">{back}
          <button className={decision !== 'approved' ? 'destructive' : ''} disabled={busy}
            onClick={() => save('/admin/bookings','PATCH',{id:b.id,status:decision},'Reserva '+states[decision].toLowerCase()+'.')}>
            {busy ? 'A guardar…' : decisions[decision]+' e guardar'}</button>
        </div>
      </>}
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
          void save('/admin/manual','POST',{...group(fields),...contact(fields)},'Reserva confirmada. Comunica a hora e a data ao cliente.', String(fields.get('date')));
        } else if (b && mode === 'visit') {
          void save('/admin/edit','PATCH',{id:b.id,...group(fields)},'Visita alterada. Verifica as mesas atribuídas.',String(fields.get('date')));
        } else if (b) {
          void save('/admin/contact','PATCH',{id:b.id,...contact(fields)},'Contactos e observações guardados.');
        }
      }}>
        {mode === 'manual' && <p className="staff-wide staff-notice">Para pedidos por telefone ou ao balcão. Ao guardar, a reserva fica confirmada e as mesas são atribuídas automaticamente.</p>}
        {mode !== 'contact' && <GroupFields date={b?.date || (date < today() ? today() : date)} b={b} call={call}/>}
        {mode !== 'visit' && <ContactFields b={b}/>}
        {mode === 'visit' && <p className="staff-wide">A sala volta a atribuir mesas disponíveis ao guardar. Confirma a alteração com o cliente.</p>}
        <div className="staff-wide sheet-footer">{back}<button disabled={busy}>{busy ? 'A guardar…' : mode === 'manual' ? 'Confirmar reserva' : 'Guardar alterações'}</button></div>
      </form>}
    </>}
  </StaffDialog>;
}
