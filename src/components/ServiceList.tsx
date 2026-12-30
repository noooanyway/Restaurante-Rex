import {useEffect, useState, type ReactNode} from 'react';
import {active, bookingStatus, byVisit, count, displayDate, endTime, matches, message, statusLabels, tablesFor, today, type Block, type Booking, type Call, type Table} from './staff';
import LiveRoom from './LiveRoom';
import {defaultHours, daysOpen, durationText, isClosedDay, type ServiceHours} from '../data/serviceHours';
import { GroupFields, group as readGroup, type GroupPlan } from './BookingFields';
import {Icon} from './Icons';
import StaffIcon from './StaffIcon';

import { mailLabel } from './BookingEmail';
export type ListView = 'service' | 'pending' | 'contact' | 'all';
const empty = {
  service: 'Ainda não há reservas para este dia.',
  pending: 'Não há pedidos por aprovar.',
  contact: 'Não há respostas nem contactos pendentes.',
  all: 'Ainda não há reservas.',
};
type Props = {
  view: ListView; bookings: Booking[]; date: string; truncated?: boolean;
  startBooking?:(plan:GroupPlan)=>void;
  call?: Call; settings?: ServiceHours;
  refresh?: () => Promise<void>; tables?:Table[]; blocks?:Block[]; print?:ReactNode;
  open: (id: string) => void; openFloor: (booking: Booking) => void;
  searchAll: (text: string) => void; initialSearch: string;
};

function BookingRow({booking: b, open, openFloor}: {booking: Booking} & Pick<Props,'open'|'openFloor'>) {
  const status = bookingStatus(b);
  return <li className="booking-row">
    <button className="booking-link" aria-label={'Abrir reserva de ' + [b.name,displayDate(b.date),b.time,count(b.people,'pessoa'),tablesFor(b),statusLabels[status]].join(', ')} onClick={() => open(b.id)}>
      <span className="row-interval"><strong className="row-hour">{b.time}</strong><small>{endTime(b.time,b.duration)}</small></span>
      <span className="row-name">
        <strong>{b.name}</strong>
        <span className="row-extras">
          {b.children > 0 && <span>{count(b.children, 'criança')}</span>}
          {b.babies > 0 && <span>{count(b.babies, 'bebé')}</span>}
          {!!b.chair && <span>Cadeira de bebé</span>}
          {!!b.message && <span className="row-note"><StaffIcon name="note" size={15}/>Notas</span>}
          {!!b.unread_replies && <strong className="row-note"><StaffIcon name="emails" size={15}/>Resposta do cliente</strong>}
          {b.status!=='expired' && mailLabel(b) && <span className="row-note">{mailLabel(b)}</span>}
          {!!b.needs_contact && !mailLabel(b) && <span className="row-note">Por contactar</span>}
        </span>
      </span>
      <span className="row-count"><StaffIcon name="people" size={18}/>{b.people}<span className="sr-only"> pessoas</span></span>
      <span className="row-table">{active(b) || b.service_state ? tablesFor(b) : '—'}</span>
      <span className={'staff-state ' + status}>{statusLabels[status]}</span>
      <Icon name="next" size={17}/>
    </button>
    {active(b) && <button className="row-map" aria-label={'Ver na planta · '+b.name} onClick={() => openFloor(b)}>{tablesFor(b)}</button>}
  </li>;
}
const flow = {approved:'Por chegar',arrived:'À espera',seated:'À mesa',completed:'Concluídas',no_show:'Faltas'};
type Archive = {bookings:Booking[];total:number};
const serviceOf = (time:string) => time<'16:00'?'lunch':'dinner';

export default function ServiceList({view, bookings, date, truncated, open, openFloor, initialSearch, searchAll, call, settings=defaultHours, refresh, tables, blocks, print, startBooking}: Props) {
  const [planning,setPlanning]=useState(false);
  const [search, setSearch] = useState(initialSearch);
  const [state, setState] = useState(view === 'service' ? 'active' : 'all');
  const [period, setPeriod] = useState('all');
  const [when, setWhen] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [response,setResponse] = useState<{key:string;result?:Archive;error?:string}>();
  const dayView = view === 'service';
  const archived = view === 'all';
  const remote = archived && !!call && (truncated || bookings.length>50);
  const key = JSON.stringify({q:search.trim(),status:state,service:period,offset,date:when || undefined});
  const page = remote && response?.key===key ? response : undefined;
  useEffect(()=>{
    if (!remote || !call) return;
    let current = true;
    const timer = window.setTimeout(async ()=>{
      try {
        const result = await call('/admin/search','POST',JSON.parse(key)) as Archive;
        if (!current) return;
        if (!result.bookings.length && offset>0) setOffset(0);
        else setResponse({key,result});
      } catch (err) { if (current) setResponse({key,error:message(err)}); }
    },250);
    return ()=>{current=false;window.clearTimeout(timer);};
  },[remote,call,key,offset,revision,bookings]);

  const base = bookings.filter(b => dayView ? b.date === date : view === 'pending' ? b.status === 'pending' && b.date >= today()
    : view === 'contact' ? b.needs_contact || b.unread_replies : true);
  const confirmed = base.filter(b => b.status === 'approved' && b.service_state!=='no_show');
  const lunch = confirmed.filter(b => serviceOf(b.time)==='lunch');
  const dinner = confirmed.filter(b => serviceOf(b.time)==='dinner');
  const pending = base.filter(b => b.status === 'pending');
  const inPeriod = base.filter(b=>period==='all' || serviceOf(b.time)===period);
  const list = remote ? (page?.result?.bookings ?? []) : inPeriod.filter(b =>
    (state === 'all' || (state === 'active' ? active(b) : state === bookingStatus(b))) &&
    (!when || when===b.date) && matches(b,search)
  ).sort((a,b) => {
    if (!archived) return byVisit(a,b);
    // Future visits come first. The most recent past service follows them.
    if (a.date < today() && b.date < today()) return b.date.localeCompare(a.date) || byVisit(a,b);
    return Number(a.date < today()) - Number(b.date < today()) || byVisit(a,b);
  });
  const groups = new Map<string, Booking[]>();
  for (const b of list) {
    const key = dayView ? (serviceOf(b.time)==='lunch' ? 'Almoço' : 'Jantar') : b.date;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(b);
  }
  const filtering = !!search || !!when || period !== 'all' || state !== (dayView ? 'active' : 'all');
  const total = page?.result?.total ?? list.length;
  const closed = isClosedDay(date,settings);
  function clear() { setSearch(''); setWhen(''); setPeriod('all'); setState(dayView ? 'active' : 'all'); setOffset(0); }
  return <>
    {dayView && <>
      {startBooking && call && tables && <section className="day-planner" aria-label="Horário e simulação de mesas">
        <div className="day-hours">
          <div>
            <strong><StaffIcon name="hours" size={17}/>{closed ? 'Encerrado neste dia' :
              'Almoço '+settings.lunchStart+'–'+settings.lunchEnd+'  ·  Jantar '+settings.dinnerStart+'–'+settings.dinnerEnd}</strong>
            <small>{daysOpen(settings)} · {durationText(settings.duration)} por reserva
              {!!blocks?.length && ' · Bloqueios '+blocks.map(b=>b.start+'–'+b.end).join(', ')}</small>
          </div>
          <button type="button" className="staff-outline" aria-expanded={planning} onClick={()=>setPlanning(!planning)}>
            <StaffIcon name="people" size={18}/>{planning ? 'Fechar simulação' : 'Simular grupo'}
          </button>
        </div>
        {planning && <form onSubmit={event=>{
          event.preventDefault();
          const value=readGroup(new FormData(event.currentTarget));
          if (!value.date || !value.time) return;
          setPlanning(false);
          startBooking({...value,date:String(value.date),time:String(value.time)});
        }}>
          <p>Indica o grupo e escolhe a hora para prever as mesas, sem criar uma reserva.</p>
          <GroupFields date={date} call={call} tables={tables}/>
          <button type="submit">Continuar para nova reserva<Icon name="next" size={17}/></button>
        </form>}
      </section>}
      {date===today() && call && refresh && tables ?
        <LiveRoom visits={base} all={bookings} tables={tables} blocks={blocks} settings={settings} call={call}
          refresh={refresh} open={open} openFloor={openFloor} print={print}/> :
        print && <div className="shift-print">{print}</div>}
      <div className={'day-totals'+(date===today()?' compact-day':'')} aria-label="Resumo do dia">
        {[['all','people','Confirmadas',confirmed],['lunch','lunch','Almoço',lunch],['dinner','dinner','Jantar',dinner]].map(item => {
          const [key, icon, title, visits] = item as [string,'people'|'lunch'|'dinner',string,Booking[]];
          return <button key={key} aria-pressed={period === key} onClick={() => setPeriod(period === key ? 'all' : key)}>
            <span className="total-icon"><StaffIcon name={icon} size={22}/></span>
            <span><span className="total-title">{title}</span><strong>{visits.reduce((n,b) => n+b.people,0)}</strong>
              <span className="people-unit"> pessoas</span><small>{count(visits.length,'reserva')}</small>
            </span>
          </button>;
        })}
      </div>
      {date===today() && base.some(b=>b.status==='approved') &&
        <div className="room-flow" role="group" aria-label="Filtrar grupos por etapa do serviço">
          {Object.entries(flow).map(([key,label])=>{
            const n = inPeriod.filter(b=>bookingStatus(b)===key).length;
            return <button key={key} className={'flow-filter '+key} aria-pressed={state===key}
              onClick={()=>setState(state===key?'active':key)}>
              <strong>{n}</strong>{label}
            </button>;
          })}
        </div>}
      {pending.length > 0 && <div className="staff-notice day-pending">
        <span><strong>{count(pending.length,'pedido')} por aprovar</strong> · {count(pending.reduce((n,b)=>n+b.people,0),'pessoa')} fora dos totais confirmados</span>
        <button className="staff-text" onClick={() => {clear(); setState(state === 'pending' ? 'active':'pending');}}>{state === 'pending' ? 'Ver todas' : 'Ver pedidos'}</button>
      </div>}
    </>}
    {view === 'pending' && <p className="list-lead">Estes pedidos já ocupam mesas. Abre cada pedido para verificar os detalhes e decidir.</p>}
    {view === 'contact' && <p className="list-lead">Abre a ficha para ler as respostas dos clientes e marcá-las como tratadas. Se o email falhar, liga ao cliente e escolhe <strong>Registar contacto</strong>.</p>}
    {archived && <p className="list-lead">Pesquisa em todo o histórico ou escolhe uma data para consultar esse dia.</p>}
    <div className="list-tools">
      <label className="search-reservations"><span className="sr-only">Pesquisar</span><StaffIcon name="search"/>
        <input type="search" value={search} maxLength={160} onChange={e => {setOffset(0);setSearch(e.target.value);}} placeholder="Nome, telefone, email ou referência"/>
      </label>
      {archived && <label><span className="sr-only">Data da reserva</span>
        <input type="date" value={when} onChange={e=>{setOffset(0);setWhen(e.target.value);}}/>
      </label>}
      {(dayView || archived) && <label><span className="sr-only">Estado</span>
        <select value={state} onChange={e => {setOffset(0);setState(e.target.value);}}>
          <option value="active">Ativas</option>
          <option value="all">Todos os estados</option>
          {Object.entries(statusLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      <label><span className="sr-only">Serviço</span>
        <select value={period} onChange={e => {setOffset(0);setPeriod(e.target.value);}}>
          <option value="all">Almoço e jantar</option><option value="lunch">Almoço</option><option value="dinner">Jantar</option>
        </select>
      </label>
      {filtering && <button className="staff-text" onClick={clear}>Limpar</button>}
    </div>
    {!archived && search && <button className="staff-text" onClick={() => searchAll(search)}>Pesquisar em todas as reservas</button>}
    {remote && !page ? <p role="status" className="staff-loading">A pesquisar no histórico…</p>
      : page?.error ? <div className="admin-alert" role="alert">{page.error} <button className="staff-outline" onClick={()=>{setResponse(undefined);setRevision(v=>v+1);}}>Tentar novamente</button></div>
      : <p role="status" className={archived?'archive-count':'sr-only'}>{count(total,'resultado')}</p>}
    {!list.length && (!remote || page?.result) && <div className="list-empty">
      <StaffIcon name={dayView && closed ? 'blocks' : view} size={30}/>
      <h2>{filtering ? 'Sem resultados para estes filtros.' : dayView && base.length > 0 ? 'Não há reservas ativas.' : empty[view]}</h2>
      {filtering ? <button className="staff-text" onClick={clear}>Limpar filtros</button>
        : dayView && (base.length ? <button className="staff-text" onClick={() => setState('all')}>Ver todos os estados</button> :
           <p>{closed ? 'A Furna está encerrada neste dia.' : 'Usa Nova reserva para registar uma marcação por telefone.'}</p>)}
    </div>}
    {Array.from(groups, ([key, entries]) => <section key={key} className="booking-group">
      <h2>{dayView ? key : displayDate(key)}<small>{count(entries.length, 'reserva')}</small></h2>
      <div className="booking-list">
        <div className="row-columns" aria-hidden="true"><span>Hora</span><span>Cliente</span><span>Pessoas</span><span>Mesas</span><span>Estado</span></div>
        <ul>{entries.map(b => <BookingRow key={b.id} booking={b} open={open} openFloor={openFloor}/>)}</ul>
      </div>
    </section>)}
    {remote && total>list.length && <nav className="archive-pages" aria-label="Páginas do histórico">
      <button className="staff-outline" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-50))}>Anterior</button>
      <span>{offset+1} – {offset+list.length} de {total}</span>
      <button className="staff-outline" disabled={offset+list.length>=total} onClick={()=>setOffset(offset+list.length)}>Seguinte</button>
    </nav>}
  </>;
}
