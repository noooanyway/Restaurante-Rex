'use client';

import { useEffect, useState } from 'react';
import { defaultHours, isClosedDay, minutes, type ServiceHours } from '../data/serviceHours';
import { active, bookingStatus, count, endTime as end, statusLabels, type Booking as BookingDetails } from './staff';
import './room.css';

export type RoomBooking = Pick<BookingDetails,'id' | 'name' | 'time' | 'people' | 'status' | 'table_ids' | 'service_state' | 'service_start' | 'service_end' | 'duration' | 'walk_in'>;
export type RoomTable = { id: number; seats: number; x?: number | null; y?: number | null };
type Props = {
  bookings: BookingDetails[]; tables: RoomTable[]; date: string; onOpen: (id: string) => void;
  call: (path: string) => Promise<unknown>; version: number;
  settings?: ServiceHours;
};
type Block = { start: string; end: string };
type Agenda = { bookings: RoomBooking[]; tables: RoomTable[]; settings?:ServiceHours };
type Day = { bookings: (RoomBooking & { ids: number[] })[]; tables: RoomTable[]; blocks: Block[] | null; settings?:ServiceHours };

export const people = (n: number) => count(n, 'pessoa');
export const seats = (n: number) => n + (n === 1 ? ' lugar' : ' lugares');
export const state = (b: RoomBooking) => statusLabels[bookingStatus(b)];
export const periodOf = (time:string) => time<'16:00'?'Almoço':'Jantar';
// Keep older bookings visible even after the service hours change.
export function periodsFor(settings:ServiceHours, bookings:RoomBooking[]) {
  return [
    {start:settings.lunchStart,end:settings.lunchEnd,name:'Almoço'},
    {start:settings.dinnerStart,end:settings.dinnerEnd,name:'Jantar'},
  ].map(period=>{
    let start=period.start, finish=period.end;
    for (const b of bookings) {
      if (periodOf(b.time)!==period.name) continue;
      if (b.time<start) start=b.time;
      const until=end(b.time,b.duration);
      if (until>finish) finish=until;
    }
    // Walk-ins start on the actual minute, so quarter-hour columns would round them.
    return {name:period.name,start,end:finish,tracks:minutes(finish)-minutes(start)};
  });
}

// Use the same day snapshot for the agenda and the floor. This also lets us check
// an exact booking interval locally when the group arrives between two slots.
export function useRoomDay(call: Props['call'], date: string, version: number, pause=false) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{ key: string; day?: Day }>();
  const key = [date, version, revision].join('/');
  useEffect(() => {
    let live = true;
    let fetching=false;
    async function load() {
      if (fetching) return;
      fetching=true;
      try {
        const [result, closures] = await Promise.all([
          call('/admin/table-agenda?date=' + date) as Promise<Agenda>,
          (call('/admin/blocks?date=' + date) as Promise<{blocks: Block[]}>).catch(() => null),
        ]);
        if (!live) return;
        const bookings = result.bookings.map(b => ({...b, ids: (JSON.parse(b.table_ids || '[]') || []) as number[]}));
        setResponse({key, day:{bookings, tables:result.tables, settings:result.settings, blocks:closures?.blocks ?? null}});
      } catch { if (live) setResponse({key}); }
      finally { fetching=false; }
    }
    void load();
    const tick=()=>{ if (!pause && !document.hidden) void load(); };
    const timer=window.setInterval(tick,20000);
    document.addEventListener('visibilitychange',tick);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange',tick);
    };
  }, [call, date, key, pause]);
  const current = response?.key === key ? response : null;
  return { day:current?.day, loading:!current, reload:() => setRevision(n => n + 1) };
}

export function Restrictions({date, blocks, start, finish, settings}: {
  date: string; blocks: Block[] | null; start: string; finish: string; settings:ServiceHours;
}) {
  if (isClosedDay(date,settings)) {
    return <p className="room-caution">A sala está encerrada neste dia e não aceita novas reservas.</p>;
  }
  if (!blocks) return <p className="room-caution">Não foi possível verificar os bloqueios. Atualiza o painel antes de marcar uma mesa.</p>;
  const affected = blocks.filter(b => b.start < finish && b.end > start);
  if (!affected.length) return null;
  return <p className="room-caution">Sem novas reservas nos períodos bloqueados · {affected.map(b => b.start + ' – ' + b.end).join(' · ')}</p>;
}

type Filter = 'all' | 'busy' | 'empty';

export default function TableAgenda({bookings, date, onOpen, call, version, settings=defaultHours}: Props) {
  const [service, setService] = useState('Dia inteiro');
  const [filter, setFilter] = useState<Filter>('all');
  const {day, loading, reload} = useRoomDay(call, date, version);
  if (loading) return <p role="status">A carregar a agenda…</p>;
  if (!day) return <p role="alert">Não foi possível carregar a agenda. <button className="staff-outline" onClick={reload}>Tentar novamente</button></p>;
  const details = new Map(bookings.map(b => [b.id, b]));
  const periods = periodsFor(day.settings ?? settings,day.bookings);
  const shifts = periods.filter(p => service === 'Dia inteiro' || p.name === service);
  const groups = day.bookings.filter(b => shifts.some(p => periodOf(b.time)===p.name))
    .map(b => ({ ...details.get(b.id), ...b }));
  const inUse = groups.filter(active);
  const used = new Set(groups.flatMap(b => b.ids));
  const tables = day.tables.filter(t => filter === 'all' || used.has(t.id) === (filter === 'busy'));
  const stacked = groups.some(b=>shifts.some(p=>p.name===periodOf(b.time) && (b.duration ?? 60)*4 < p.tracks));

  return <section className="staff-agenda" aria-label="Distribuição das reservas por mesa">
    <div className="agenda-tools">
      <div className="room-switch" role="group" aria-label="Serviço">
        {['Dia inteiro', ...periods.map(p => p.name)].map(label =>
          <button key={label} aria-pressed={label === service} onClick={() => setService(label)}>{label}</button>)}
      </div>
      <select aria-label="Filtrar mesas" value={filter} onChange={e => setFilter(e.target.value as Filter)}>
        <option value="all">Todas as mesas</option>
        <option value="busy">Com reservas</option>
        <option value="empty">Sem reservas</option>
      </select>
    </div>
    <Restrictions date={date} blocks={day.blocks} start={shifts[0].start} finish={shifts[shifts.length - 1].end} settings={day.settings ?? settings}/>
    <div className="agenda-totals" role="status">
      <p><strong>{inUse.length} {inUse.length === 1 ? 'reserva ativa' : 'reservas ativas'}</strong> · {people(inUse.reduce((n,b) => n + b.people, 0))} · {new Set(inUse.flatMap(b=>b.ids)).size} de {day.tables.length} mesas com reservas ativas</p>
      <span className="agenda-legend">{Array.from(new Set(groups.map(bookingStatus)),status=>
        <span key={status} className={'staff-state '+status}>{statusLabels[status]}</span>)}</span>
    </div>
    {tables.length > 0 ? <div className={'agenda-chart' + (shifts.length === 1 ? ' single' : '') + (stacked?' stacked':'')}>
      <div className="agenda-row agenda-hours" aria-hidden="true">
        <strong>Mesa</strong>
        {shifts.map(shift => <div className="agenda-hours-scale" key={shift.start}>
          <strong>{shift.name}</strong>
          <div className="agenda-scale"><span>{shift.start}</span>{stacked && <span>até</span>}<span>{shift.end}</span></div>
        </div>)}
      </div>
      {tables.map(t => <article key={t.id} className="agenda-row">
        <header><strong>Mesa {t.id}</strong><small>{seats(t.seats)}</small></header>
        {shifts.map(shift => {
          const list = groups.filter(b => b.ids.includes(t.id) && periodOf(b.time)===shift.name);
          return <div key={shift.start} className={'agenda-shift' + (list.length ? '' : ' empty')}
            style={{gridTemplateColumns:'repeat('+shift.tracks+',minmax(0,1fr))',backgroundSize:6000/shift.tracks+'% 100%'}}>
            {list.map(b => {
              const extras = [
                b.children && (b.children === 1 ? '1 criança' : b.children + ' crianças'),
                b.babies && (b.babies === 1 ? '1 bebé' : b.babies + ' bebés'),
                b.chair && 'Cadeira de bebé', b.message && 'Com observações',
                b.ids.length > 1 && 'Mesas ' + b.ids.join(', '),
              ].filter(Boolean).join(' · ');
              const until = end(b.time,b.duration);
              const label = [b.name, people(b.people), b.time + ' – ' + until, state(b), extras].filter(Boolean).join(' · ');
              return <button key={b.id} className={'agenda-event ' + bookingStatus(b)}
                style={{gridColumn: (1 + minutes(b.time) - minutes(shift.start)) + ' / span '+(b.duration ?? 60)}}
                title={label} aria-label={'Gerir reserva de ' + label}
                onClick={() => onOpen(b.id)}>
                <span className="agenda-guest"><strong>{b.name}</strong><span>{b.people}<span className="sr-only"> pessoas</span></span></span>
                <span>{b.time} – {until}</span>
                <span className="agenda-status">{state(b)}</span>
                {extras && <span className="agenda-info">{extras}</span>}
              </button>;
            })}
          </div>;
        })}
        {!used.has(t.id) && <small className="agenda-quiet">Sem reservas</small>}
      </article>)}
    </div> : <p className="room-empty">Sem mesas para esta seleção.</p>}
    {groups.length > 0 && <p className="room-note">Toca numa reserva para abrir a ficha do cliente. Um grupo com várias mesas conta uma só vez no total.</p>}
  </section>;
}
