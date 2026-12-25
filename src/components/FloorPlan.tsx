'use client';

import { useEffect, useRef, useState } from 'react';

type Table = { id: number; seats: number; x: number | null; y: number | null };
type Booking = { id: string; name: string; time: string; people: number; status: string; table_ids: string };
type Floor = { tables: Table[]; bookings: Booking[] };
type Props = {
  call: (path: string, method?: string, data?: object) => Promise<unknown>;
  version: number;
  onAssigned: () => Promise<void>;
  serviceDate: string;
  initial?: { time: string; id: string };
};

const times = [12, 19].flatMap(hour => Array.from({ length: 9 }, (_, i) =>
  `${hour + Math.floor(i / 4)}:${String(i % 4 * 15).padStart(2, '0')}`));
const assigned = (booking: Booking): number[] => JSON.parse(booking.table_ids || '[]') || [];
const key = (x: number, y: number) => y * 12 + x;
const state = (b: Booking) => b.status === 'pending' ? 'Pendente' : 'Confirmada';

// Place saved positions first. An extra table must not hide one already moved into its default cell.
function positions(tables: Table[]) {
  const cells = new Map<number, Table>();
  const remaining: Table[] = [];
  for (const table of tables) {
    const { x, y } = table;
    if (x !== null && y !== null && !cells.has(key(x, y))) cells.set(key(x, y), table);
    else remaining.push(table);
  }
  for (const table of remaining) {
    let index = table.id - 1;
    const cell = (i: number) => i < 48 ? key(i % 4, Math.floor(i / 4)) : key(4 + (i - 48) % 8, Math.floor((i - 48) / 8));
    if (index >= 144 || cells.has(cell(index))) index = 0;
    while (index < 144 && cells.has(cell(index))) index++;
    if (index < 144) cells.set(cell(index), table);
  }
  return cells;
}

export default function FloorPlan({ call, version, onAssigned, serviceDate, initial }: Props) {
  const [time, setTime] = useState(initial?.time || times[0]);
  const [floor, setFloor] = useState<Floor | null>(null);
  const [selection, setSelection] = useState<number[]>([]);
  const [booking, setBooking] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [layout, setLayout] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const requested = useRef(initial?.id);
  const firstSelected = useRef<HTMLButtonElement>(null);

  useEffect(() => { setNotice(''); }, [serviceDate, time]);
  useEffect(() => {
    let active = true;
    setFloor(null);
    setLoading(true);
    call(`/admin/floor?date=${serviceDate}&time=${time}`).then(result => {
      if (!active) return;
      const data = result as Floor;
      const match = data.bookings.find(b => b.id === requested.current);
      setFloor(data);
      setBooking(match?.id || '');
      setSelection(match ? assigned(match) : []);
      if (match) requestAnimationFrame(() => firstSelected.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      requested.current = undefined;
    }).catch(() => {
      if (active) setNotice('Não foi possível carregar as mesas. Seleciona Atualizar para tentar de novo.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [serviceDate, time, version, revision, call]);

  const group = floor?.bookings.find(b => b.id === booking);
  const capacity = floor?.tables.filter(t => selection.includes(t.id)).reduce((n, t) => n + t.seats, 0) ?? 0;
  const changed = group && (assigned(group).length !== selection.length || assigned(group).some(id => !selection.includes(id)));
  const cells = positions(floor?.tables || []);
  const columns = Math.min(12, Math.max(4, ...Array.from(cells.keys(), id => id % 12 + (layout ? 2 : 1))));
  const rows = Math.min(12, Math.max(3, ...Array.from(cells.keys(), id => Math.floor(id / 12) + (layout ? 2 : 1))));
  const occupants = (id: number) => floor?.bookings.filter(b => assigned(b).includes(id)) || [];
  const free = floor?.tables.filter(t => !occupants(t.id).length).length || 0;

  function choose(id: string) {
    const target = floor?.bookings.find(b => b.id === id);
    setBooking(id);
    setSelection(target ? assigned(target) : []);
    setNotice('');
  }

  async function move(id: number, x: number, y: number) {
    if (loading || x < 0 || x > 11 || y < 0 || y > 11) return;
    if (cells.has(key(x, y))) return setNotice('Esta posição já está ocupada.');
    setLoading(true);
    try {
      await call('/admin/position', 'POST', { id, x, y });
      setRevision(n => n + 1);
      setNotice(`Mesa ${id} movida.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível mover a mesa.'); }
    finally { setLoading(false); }
  }

  async function save() {
    if (loading || !group || !selection.length || capacity < group.people) return;
    setLoading(true);
    try {
      await call('/admin/assign', 'PATCH', { id: booking, tableIds: selection });
      try { await onAssigned(); setNotice('Atribuição guardada.'); }
      catch { setNotice('Atribuição guardada. Atualiza o painel para confirmar as mesas.'); setRevision(n => n + 1); }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível guardar.');
      setRevision(n => n + 1);
    } finally { setLoading(false); }
  }

  function drop(table: Table | undefined, x: number, y: number) {
    const id = drag;
    setDrag(null);
    if (!id || loading) return;
    if (layout) return void move(id, x, y);
    const groups = table ? occupants(table.id) : [];
    const target = groups.find(b => b.id === booking) || (groups.length === 1 ? groups[0] : undefined);
    if (groups.length > 1 && !target) return setNotice('Escolhe o grupo que vai receber a mesa.');
    if (!target || occupants(id).length) return setNotice('Arrasta uma mesa livre para uma mesa do grupo.');
    setBooking(target.id);
    setSelection(ids => Array.from(new Set([...(booking === target.id ? ids : assigned(target)), id])));
    setNotice('Mesa adicionada à seleção. Confirma em Guardar atribuição.');
  }

  return <section className="floor" aria-labelledby="floor-title">
    <div className="floor-header">
      <div><h2 id="floor-title">Planta da sala</h2>
        <p>{floor ? `${free} de ${floor.tables.length} mesas livres · ${floor.bookings.length} grupos neste período` : 'Sala interior'}</p>
      </div>
      <div className="floor-controls">
        <label>Início do período de 1 hora<select value={time} onChange={e => setTime(e.target.value)}>
          {times.map(t => <option key={t}>{t}</option>)}
        </select></label>
        <button type="button" className="staff-outline" onClick={() => { setLayout(!layout); choose(''); }}>
          {layout ? 'Concluir organização' : 'Organizar sala'}
        </button>
      </div>
    </div>
    {floor && <>
      {!layout && <label>Grupo a atribuir<select value={booking} onChange={e => choose(e.target.value)}>
        <option value="">Escolhe um grupo</option>
        {floor.bookings.map(b => <option key={b.id} value={b.id}>{b.time} · {b.name} · {b.people} pessoas · {state(b)}</option>)}
      </select></label>}
      <p className="floor-note">{layout
        ? 'Arrasta uma mesa para uma posição vazia ou usa as setas. A disposição é partilhada por todas as datas.'
        : 'Toca numa mesa ocupada para escolher o grupo. Para juntar mesas, toca nas livres ou arrasta uma delas para o grupo.'}</p>
      {cells.size !== floor.tables.length && <p role="alert">O espaço da planta está esgotado. Consulta as restantes mesas na agenda.</p>}
      <div className="floor-plan-scroll">
        <div className="floor-grid physical-grid" style={{gridTemplateColumns:`repeat(${columns}, minmax(140px, 1fr))`}}>
          {Array.from({length: rows * columns}, (_, i) => {
            const x = i % columns, y = Math.floor(i / columns);
            const table = cells.get(key(x, y));
            const groups = table ? occupants(table.id) : [];
            const occupied = groups.find(b => b.id === booking) || groups[0];
            const selected = table && selection.includes(table.id);
            return <div className={`floor-cell ${layout ? 'editable' : ''}`} key={key(x, y)}
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); drop(table, x, y); }}>
              {table && (layout ? <div className="floor-move" draggable onDragStart={e => {
                setDrag(table.id); e.dataTransfer.setData('text/plain', String(table.id));
              }} onDragEnd={() => setDrag(null)}>
                <strong>Mesa {table.id}</strong><span>Arrastar para mover</span>
                <div className="floor-arrows">
                  {([[0,-1,'cima','↑'],[-1,0,'a esquerda','←'],[1,0,'a direita','→'],[0,1,'baixo','↓']] as const).map(([dx,dy,label,symbol]) =>
                    <button key={label} aria-label={`Mover mesa ${table.id} para ${label}`}
                      disabled={loading || x+dx < 0 || x+dx > 11 || y+dy < 0 || y+dy > 11 || cells.has(key(x+dx,y+dy))}
                      onClick={() => move(table.id,x+dx,y+dy)}>{symbol}</button>)}
                </div>
              </div> : <button draggable={!occupied} onDragStart={e => {
                setDrag(table.id); e.dataTransfer.setData('text/plain', String(table.id));
              }} onDragEnd={() => setDrag(null)}
                ref={table.id === selection[0] ? firstSelected : undefined}
                className={`floor-table ${occupied ? 'occupied ' + occupied.status : 'free'} ${selected ? 'selected' : ''}`}
                aria-pressed={!!selected} disabled={loading} onClick={() => {
                  if (occupied && occupied.id !== booking) return choose(occupied.id);
                  if (!booking) return setNotice('Escolhe primeiro um grupo ou toca numa mesa ocupada.');
                  setNotice('');
                  setSelection(ids => ids.includes(table.id) ? ids.filter(id => id !== table.id) : [...ids,table.id]);
                }}>
                <span>Mesa {table.id} · {table.seats} lugares</span>
                <strong>{occupied ? occupied.name : selected ? group?.name : 'Livre'}</strong>
                <small>{occupied ? `${occupied.people} pessoas · ${occupied.time} · ${state(occupied)}` : selected ? 'Por guardar' : 'Disponível'}</small>
                {groups.filter(b => b !== occupied).map(b => <small key={b.id}>{b.time} · {b.name} · {b.people} pessoas · {state(b)}</small>)}
              </button>)}
              {!table && layout && <span className="floor-empty">{drag ? 'Largar aqui' : ''}</span>}
            </div>;
          })}
        </div>
      </div>
      {!layout && group && <div className="floor-save">
        <span><strong>{group.name}</strong> · Mesas {selection.join(', ') || 'por escolher'} · {capacity} lugares para {group.people} pessoas</span>
        <div className="staff-actions"><button className="staff-outline" disabled={loading} onClick={() => choose('')}>Fechar</button>
          <button disabled={!changed || capacity < group.people || loading} onClick={save}>Guardar atribuição</button></div>
      </div>}
    </>}
    <p role="status">{loading ? 'A atualizar…' : notice}</p>
  </section>;
}
