import {useState} from 'react';
import {active, byVisit, count, displayDate, matches, states, tablesFor, today, type Booking} from './staff';
import {Icon} from './Icons';
import StaffIcon from './StaffIcon';

export type ListView = 'service' | 'pending' | 'contact' | 'all';
const empty = {
  service: 'Ainda não há reservas para este dia.',
  pending: 'Não há pedidos por aprovar.',
  contact: 'Não há decisões por comunicar.',
  all: 'Ainda não há reservas.',
};
type Props = {
  view: ListView; bookings: Booking[]; date: string; truncated?: boolean;
  open: (id: string) => void; openFloor: (booking: Booking) => void;
  searchAll: (text: string) => void; initialSearch: string;
};

function BookingRow({booking: b, open, openFloor}: {booking: Booking} & Pick<Props,'open'|'openFloor'>) {
  return <li className="booking-row">
    <button className="booking-link" aria-label={'Abrir reserva de ' + b.name + ', ' + displayDate(b.date) + ', ' + b.time} onClick={() => open(b.id)}>
      <strong className="row-hour">{b.time}</strong>
      <span className="row-name">
        <strong>{b.name}</strong>
        <span className="row-extras">
          {b.children > 0 && <span>{count(b.children, 'criança')}</span>}
          {b.babies > 0 && <span>{count(b.babies, 'bebé')}</span>}
          {!!b.chair && <span>Cadeira de bebé</span>}
          {!!b.message && <span className="row-note"><StaffIcon name="note" size={15}/>Notas</span>}
          {!!b.needs_contact && <span className="row-note">Por contactar</span>}
        </span>
      </span>
      <span className="row-count"><StaffIcon name="people" size={18}/>{b.people}<span className="sr-only"> pessoas</span></span>
      <span className="row-table">{active(b) ? tablesFor(b) : '—'}</span>
      <span className={'staff-state ' + b.status}>{states[b.status]}</span>
      <Icon name="next" size={17}/>
    </button>
    {active(b) && <button className="row-map" aria-label={'Ver na planta · '+b.name} onClick={() => openFloor(b)}>{tablesFor(b)}</button>}
  </li>;
}
export default function ServiceList({view, bookings, date, truncated, open, openFloor, initialSearch, searchAll}: Props) {
  const [search, setSearch] = useState(initialSearch);
  const [state, setState] = useState(view === 'service' ? 'active' : 'all');
  const [period, setPeriod] = useState('all');
  const dayView = view === 'service';
  const archived = view === 'all';
  const base = bookings.filter(b => dayView ? b.date === date : view === 'pending' ? b.status === 'pending' && b.date >= today()
    : view === 'contact' ? b.needs_contact : true);
  const confirmed = base.filter(b => b.status === 'approved');
  const lunch = confirmed.filter(b => b.time < '17:00');
  const dinner = confirmed.filter(b => b.time >= '17:00');
  const pending = base.filter(b => b.status === 'pending');
  const list = base.filter(b =>
    (state === 'all' || (state === 'active' ? active(b) : state === b.status)) &&
    (period === 'all' || (period === 'lunch' ? b.time < '17:00' : b.time >= '17:00')) && matches(b,search)
  ).sort((a,b) => {
    if (!archived) return byVisit(a,b);
    // Future visits come first. The most recent past service follows them.
    if (a.date < today() && b.date < today()) return b.date.localeCompare(a.date) || byVisit(a,b);
    return Number(a.date < today()) - Number(b.date < today()) || byVisit(a,b);
  });
  const groups = new Map<string, Booking[]>();
  for (const b of list) {
    const key = dayView ? (b.time < '17:00' ? 'Almoço' : 'Jantar') : b.date;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(b);
  }
  const filtering = !!search || period !== 'all' || state !== (dayView ? 'active' : 'all');
  function clear() { setSearch(''); setPeriod('all'); setState(dayView ? 'active' : 'all'); }
  return <>
    {dayView && <>
      <div className="day-totals" aria-label="Resumo do dia">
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
      {pending.length > 0 && <div className="staff-notice day-pending">
        <span><strong>{count(pending.length,'pedido')} por aprovar</strong> · {count(pending.reduce((n,b)=>n+b.people,0),'pessoa')} fora dos totais confirmados</span>
        <button className="staff-text" onClick={() => {clear(); setState(state === 'pending' ? 'active':'pending');}}>{state === 'pending' ? 'Ver todas' : 'Ver pedidos'}</button>
      </div>}
    </>}
    {view === 'pending' && <p className="list-lead">Estes pedidos já ocupam mesas. Abre cada pedido para verificar os detalhes e decidir.</p>}
    {view === 'contact' && <p className="list-lead">Avisa cada cliente da decisão mais recente. Na ficha, escolhe <strong>Registar contacto</strong> para retirar a reserva desta lista.</p>}
    {archived && truncated && <p className="staff-notice">A pesquisa inclui as 500 reservas de data mais recente e os pedidos em curso. Para consultar um dia mais antigo, abre Serviço do dia e escolhe a data.</p>}
    <div className="list-tools">
      <label className="search-reservations"><span className="sr-only">Pesquisar</span><StaffIcon name="search"/>
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome, telefone, email ou referência"/>
      </label>
      {(dayView || archived) && <label><span className="sr-only">Estado</span>
        <select value={state} onChange={e => setState(e.target.value)}>
          <option value="active">Ativas</option>
          <option value="all">Todos os estados</option>
          {Object.entries(states).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      <label><span className="sr-only">Serviço</span>
        <select value={period} onChange={e => setPeriod(e.target.value)}>
          <option value="all">Almoço e jantar</option><option value="lunch">Almoço</option><option value="dinner">Jantar</option>
        </select>
      </label>
      {filtering && <button className="staff-text" onClick={clear}>Limpar</button>}
    </div>
    {!archived && search && <button className="staff-text" onClick={() => searchAll(search)}>Pesquisar em todas as reservas</button>}
    <p role="status" className="sr-only">{count(list.length,'resultado')}</p>
    {!list.length && <div className="list-empty">
      <StaffIcon name={dayView && new Date(date+'T12:00:00Z').getUTCDay()===1 ? 'blocks' : view} size={30}/>
      <h2>{filtering ? 'Sem resultados para estes filtros.' : dayView && base.length > 0 ? 'Não há reservas ativas.' : empty[view]}</h2>
      {filtering ? <button className="staff-text" onClick={clear}>Limpar filtros</button>
        : dayView && (base.length ? <button className="staff-text" onClick={() => setState('all')}>Ver todos os estados</button> :
           <p>{new Date(date+'T12:00:00Z').getUTCDay() === 1 ? 'A Furna encerra à segunda-feira.' : 'Usa Nova reserva para registar uma marcação por telefone.'}</p>)}
    </div>}
    {Array.from(groups, ([key, entries]) => <section key={key} className="booking-group">
      <h2>{dayView ? key : displayDate(key)}<small>{count(entries.length, 'reserva')}</small></h2>
      <div className="booking-list">
        <div className="row-columns" aria-hidden="true"><span>Hora</span><span>Cliente</span><span>Pessoas</span><span>Mesas</span><span>Estado</span></div>
        <ul>{entries.map(b => <BookingRow key={b.id} booking={b} open={open} openFloor={openFloor}/>)}</ul>
      </div>
    </section>)}
  </>;
}
