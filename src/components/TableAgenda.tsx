'use client';

import { useEffect, useState } from 'react';

type Booking = {
  id: string; name: string; time: string; people: number; children?: number; babies?: number;
  chair?: number; message?: string; status: string; table_ids: string;
};
type Table = { id: number; seats: number };
type Props = {
  bookings: Booking[]; tables: Table[]; date: string; onOpen: (id: string) => void;
  call: (path: string) => Promise<unknown>; version: number;
};
type Agenda = { bookings: Booking[]; tables: Table[] };

const end = (time: string) => `${Number(time.slice(0, 2)) + 1}${time.slice(2)}`;
const assigned = (b: Booking): number[] => JSON.parse(b.table_ids || '[]') || [];

export default function TableAgenda({bookings, date, onOpen, call, version}: Props) {
  const [occupiedOnly, setOccupiedOnly] = useState(false);
  const [agenda, setAgenda] = useState<Agenda>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    setAgenda(undefined);
    setError(false);
    call('/admin/table-agenda?date=' + date)
      .then(r => {if (live) setAgenda(r as Agenda);})
      .catch(() => {if (live) setError(true);});
    return () => {live = false;};
  }, [date, version, call]);
  if (error) return <p role="alert">Não foi possível carregar a agenda. Seleciona Atualizar para voltar a tentar.</p>;
  if (!agenda) return <p role="status">A carregar a agenda…</p>;
  const details = new Map(bookings.map(b => [b.id, b]));
  const day = agenda.bookings.map(b => ({ ...details.get(b.id), ...b }));
  const occupied = new Set(day.flatMap(assigned));
  const shown = agenda.tables.filter(t => !occupiedOnly || occupied.has(t.id));
  return <section className="staff-agenda" aria-labelledby="agenda-title">
    <div className="staff-summary">
      <h2 id="agenda-title">Agenda por mesa</h2>
      <p>{day.length} reservas · {day.reduce((n,b) => n + b.people, 0)} pessoas · {occupied.size} de {agenda.tables.length} mesas com reservas</p>
    </div>
    <div className="staff-actions">
      <button className="staff-outline" aria-pressed={!occupiedOnly} onClick={() => setOccupiedOnly(false)}>Todas as mesas</button>
      <button className="staff-outline" aria-pressed={occupiedOnly} onClick={() => setOccupiedOnly(true)}>Com reservas</button>
    </div>
    <div className="staff-agenda-grid">
      {shown.map(t => {
        const list = day.filter(b => assigned(b).includes(t.id));
        return <article key={t.id} className={list.length ? 'booked' : ''}>
          <header><h3>Mesa {t.id}</h3><span>{t.seats} lugares</span></header>
          {!list.length && <p>Sem reservas neste dia</p>}
          {list.map(b => <div className="staff-group" key={b.id}>
            <div className="staff-actions">
              <strong>{b.time} – {end(b.time)}</strong>
              <span className={`staff-state ${b.status}`}>{b.status === 'pending' ? 'Pendente' : 'Confirmada'}</span>
            </div>
            <p><strong>{b.name}</strong> · {b.people} {b.people === 1 ? 'pessoa' : 'pessoas'}</p>
            {b.children ? <p>{b.children} {b.children === 1 ? 'criança' : 'crianças'}</p> : null}
            {b.babies ? <p>{b.babies} {b.babies === 1 ? 'bebé' : 'bebés'}</p> : null}
            {b.chair ? <p>Cadeira de bebé</p> : null}
            {b.message && <p>Tem observações</p>}
            {assigned(b).length > 1 && <p>Mesas {assigned(b).join(', ')}</p>}
            {details.has(b.id)
              ? <button className="staff-text" onClick={() => onOpen(b.id)}>Gerir reserva</button>
              : <small>Detalhes fora da lista de reservas carregadas.</small>}
          </div>)}
        </article>;
      })}
    </div>
    {!shown.length && <p>Sem mesas para esta seleção.</p>}
  </section>;
}
