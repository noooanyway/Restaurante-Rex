'use client';

import { useEffect, useState } from 'react';
import { bookingConfig } from '@/data/booking';
import { count, endTime as end, type Booking as BookingDetails } from './staff';
import './room.css';

type Booking = Pick<BookingDetails,'id' | 'name' | 'time' | 'people' | 'status' | 'table_ids'>;
export type RoomTable = { id: number; seats: number; x?: number | null; y?: number | null };
type Props = {
  bookings: BookingDetails[]; tables: RoomTable[]; date: string; onOpen: (id: string) => void;
  call: (path: string) => Promise<unknown>; version: number;
};
type Block = { start: string; end: string };
type Agenda = { bookings: Booking[]; tables: RoomTable[] };
type Day = { bookings: (Booking & { ids: number[] })[]; tables: RoomTable[]; blocks: Block[] | null };

export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const people = (n: number) => count(n, 'pessoa');
export const seats = (n: number) => n + (n === 1 ? ' lugar' : ' lugares');
export const state = (b: Booking) => b.status === 'pending' ? 'Pendente' : 'Confirmada';
export const periods = bookingConfig.serviceHours.periods.map((period, index) => ({
  ...period, name: index === 0 ? 'Almoço' : 'Jantar',
}));

// Use the same day snapshot for the agenda and the floor. This also lets us check
// an exact booking interval locally when the group arrives between two slots.
export function useRoomDay(call: Props['call'], date: string, version: number) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState<{ key: string; day?: Day }>();
  const key = [date, version, revision].join('/');
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const [result, closures] = await Promise.all([
          call('/admin/table-agenda?date=' + date) as Promise<Agenda>,
          (call('/admin/blocks?date=' + date) as Promise<{blocks: Block[]}>).catch(() => null),
        ]);
        if (!live) return;
        const bookings = result.bookings.map(b => ({...b, ids: (JSON.parse(b.table_ids || '[]') || []) as number[]}));
        setResponse({key, day:{bookings, tables:result.tables, blocks:closures?.blocks ?? null}});
      } catch { if (live) setResponse({key}); }
    }
    void load();
    return () => {live = false;};
  }, [call, date, key]);
  const current = response?.key === key ? response : null;
  return { day:current?.day, loading:!current, reload:() => setRevision(n => n + 1) };
}

export function Restrictions({date, blocks, start, finish}: {
  date: string; blocks: Block[] | null; start: string; finish: string;
}) {
  if (bookingConfig.serviceHours.closedWeekdays.includes(new Date(date + 'T12:00:00Z').getUTCDay())) {
    return <p className="room-caution">Encerrado à segunda-feira. A sala não aceita reservas neste dia.</p>;
  }
  if (!blocks) return <p className="room-caution">Não foi possível verificar os bloqueios. Atualiza o painel antes de marcar uma mesa.</p>;
  const affected = blocks.filter(b => b.start < finish && b.end > start);
  if (!affected.length) return null;
  return <p className="room-caution">Sem novas reservas nos períodos bloqueados · {affected.map(b => b.start + ' – ' + b.end).join(' · ')}</p>;
}

type Filter = 'all' | 'busy' | 'empty';

export default function TableAgenda({bookings, date, onOpen, call, version}: Props) {
  const [service, setService] = useState('Dia inteiro');
  const [filter, setFilter] = useState<Filter>('all');
  const {day, loading, reload} = useRoomDay(call, date, version);
  if (loading) return <p role="status">A carregar a agenda…</p>;
  if (!day) return <p role="alert">Não foi possível carregar a agenda. <button className="staff-outline" onClick={reload}>Tentar novamente</button></p>;
  const details = new Map(bookings.map(b => [b.id, b]));
  const shifts = periods.filter(p => service === 'Dia inteiro' || p.name === service);
  const groups = day.bookings.filter(b => shifts.some(p => b.time >= p.start && b.time < p.end))
    .map(b => ({ ...details.get(b.id), ...b }));
  const used = new Set(groups.flatMap(b => b.ids));
  const tables = day.tables.filter(t => filter === 'all' || used.has(t.id) === (filter === 'busy'));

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
    <Restrictions date={date} blocks={day.blocks} start={shifts[0].start} finish={shifts[shifts.length - 1].end}/>
    <div className="agenda-totals" role="status">
      <p><strong>{groups.length} {groups.length === 1 ? 'reserva' : 'reservas'}</strong> · {people(groups.reduce((n,b) => n + b.people, 0))} · {used.size} de {day.tables.length} mesas com reservas</p>
      <span className="room-legend"><span>Confirmada</span><span>Pendente</span></span>
    </div>
    {tables.length > 0 ? <div className={'agenda-chart' + (shifts.length === 1 ? ' single' : '')}>
      <div className="agenda-row agenda-hours" aria-hidden="true">
        <strong>Mesa</strong>
        {shifts.map(shift => <div className="agenda-hours-scale" key={shift.start}>
          <strong>{shift.name}</strong>
          <div>{[0, 1, 2, 3].map(n => <span key={n}>{Number(shift.start.slice(0, 2)) + n}:00</span>)}</div>
        </div>)}
      </div>
      {tables.map(t => <article key={t.id} className="agenda-row">
        <header><strong>Mesa {t.id}</strong><small>{seats(t.seats)}</small></header>
        {shifts.map(shift => {
          const list = groups.filter(b => b.ids.includes(t.id) && b.time >= shift.start && b.time < shift.end);
          return <div key={shift.start} className={'agenda-shift' + (list.length ? '' : ' empty')}>
            {list.map(b => {
              const extras = [
                b.children && (b.children === 1 ? '1 criança' : b.children + ' crianças'),
                b.babies && (b.babies === 1 ? '1 bebé' : b.babies + ' bebés'),
                b.chair && 'Cadeira de bebé', b.message && 'Com observações',
                b.ids.length > 1 && 'Mesas ' + b.ids.join(', '),
              ].filter(Boolean).join(' · ');
              const label = [b.name, people(b.people), b.time + ' – ' + end(b.time), state(b), extras].filter(Boolean).join(' · ');
              return <button key={b.id} className={'agenda-event ' + b.status}
                style={{gridColumn: (1 + (minutes(b.time) - minutes(shift.start)) / 15) + ' / span 4'}}
                title={label} aria-label={'Gerir reserva de ' + label}
                onClick={() => onOpen(b.id)}>
                <span className="agenda-guest"><strong>{b.name}</strong><span>{b.people}<span className="sr-only"> pessoas</span></span></span>
                <span>{b.time} – {end(b.time)}</span>
                <span className="agenda-info">{state(b)}{extras && ' · ' + extras}</span>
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
