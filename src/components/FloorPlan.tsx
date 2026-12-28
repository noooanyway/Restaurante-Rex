'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';
import { people, periodOf, periodsFor, Restrictions, seats, state, useRoomDay, type RoomTable } from './TableAgenda';
import { assignment, occupancy, unavailable } from './roomTime';
import { active, bookingStatus, clock, endTime as end, message, today } from './staff';
import { defaultHours, minutes, validTimes, type ServiceHours } from '../data/serviceHours';

type Props = {
  call: (path: string, method?: string, data?: object) => Promise<unknown>;
  version: number;
  onAssigned: () => Promise<void>;
  serviceDate: string;
  initial?: { time: string; id: string };
  onOpen?: (id: string) => void;
  settings?: ServiceHours;
};

const key = (x: number, y: number) => y * 12 + x;

// Place saved positions first. An extra table must not hide one already moved into its default cell.
function positions(tables: RoomTable[]) {
  const cells = new Map<number, RoomTable>();
  const remaining: RoomTable[] = [];
  for (const table of tables) {
    const { x, y } = table;
    if (x != null && y != null && !cells.has(key(x, y))) cells.set(key(x, y), table);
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

export default function FloorPlan(props: Props) {
  // Opening a different day or an explicit group starts a fresh assignment.
  return <Room key={props.serviceDate + '/' + (props.initial?.id ?? '')} {...props}/>;
}

function Room({call, version, onAssigned, serviceDate, initial, onOpen, settings=defaultHours}: Props) {
  const [time, setTime] = useState(initial?.time);
  const [instant,setInstant] = useState(clock);
  useEffect(()=>{
    const timer = window.setInterval(()=>setInstant(clock()),15000);
    return ()=>window.clearInterval(timer);
  },[]);
  const now = serviceDate === today() ? minutes(instant) : -1;
  const [booking, setBooking] = useState(initial?.id || '');
  const [draft, setDraft] = useState<{ids: number[]; version: number}>();
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [layout, setLayout] = useState(false);
  const [list, setList] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const {day, loading, reload} = useRoomDay(call, serviceDate, version, !!draft || saving || layout || drag!==null);
  const firstSelected = useRef<HTMLButtonElement>(null);
  const group = day?.bookings.find(b => b.id === booking && active(b));
  const selected = (draft?.version === version ? draft.ids : group?.ids) ?? [];
  const changed = group && (group.ids.length !== selected.length || group.ids.some(id => !selected.includes(id)));

  useEffect(() => {
    if (group && firstSelected.current) firstSelected.current.scrollIntoView({block:'nearest', inline:'nearest'});
  }, [group?.id]);

  if (loading) return <p role="status" id="floor-title">A carregar a sala…</p>;
  if (!day) return <p role="alert">Não foi possível carregar a sala. <button className="staff-outline" onClick={reload}>Tentar novamente</button></p>;
  if (!day.tables.length) return <p>Não há mesas ativas. Consulta as definições de mesas e lugares.</p>;

  const {tables,bookings:dayBookings} = day;
  const hours = day.settings ?? settings;
  const bookings = day.bookings.filter(active);
  const periods = periodsFor(hours,bookings);
  const times = Array.from(new Set([...validTimes(hours), ...bookings.map(b=>b.time)])).sort();
  const next = bookings.find(b=>occupancy(b,now).finish>now);
  const start = group?.time || (time && times.includes(time) ? time : undefined) || next?.time ||
    bookings[0]?.time || times.find(t=>minutes(t)+hours.duration>now) || times.at(-1) || hours.lunchStart;
  const finish = end(start,group?.duration ?? hours.duration);
  const windowRange = group ? assignment(group,now) : {start:minutes(start),finish:minutes(finish)};
  const index = times.indexOf(start);
  const capacity = tables.reduce((sum,t) => selected.includes(t.id) ? sum + t.seats : sum, 0);
  const cells = positions(tables);
  const columns = Math.min(12, Math.max(4, ...Array.from(cells.keys(), id => id % 12 + (layout ? 2 : 1))));
  const rows = Math.min(12, Math.max(3, ...Array.from(cells.keys(), id => Math.floor(id / 12) + (layout ? 2 : 1))));
  const compact = list && !layout;
  const visible = bookings.filter(b => unavailable(b,windowRange,now,hours.buffer));
  const preparing = new Set(day.bookings.filter(b=>b.service_state==='completed' && unavailable(b,windowRange,now,hours.buffer)).flatMap(b=>b.ids));
  const busy = new Set([...visible.flatMap(b => b.ids),...preparing]);
  const free = tables.filter(t => !busy.has(t.id)).length;
  const occupants = (id: number) => visible.filter(b => b.ids.includes(id));
  const discard = () => !changed || window.confirm('Descartar a alteração de mesas que ainda não foi guardada?');

  function choose(id: string, extra?: number) {
    if (saving || (booking !== id && !discard())) return;
    const target = bookings.find(b => b.id === id);
    setBooking(id);
    if (target) setTime(target.time);
    setDraft(target && extra ? {ids:Array.from(new Set([...(booking === id ? selected : target.ids), extra])), version} : undefined);
    setNotice('');
  }

  function changeTime(value: string) {
    if (saving || !discard()) return;
    setTime(value);
    setBooking('');
    setDraft(undefined);
    setNotice('');
  }

  async function move(id: number, x: number, y: number) {
    if (saving || x < 0 || x > 11 || y < 0 || y > 11) return;
    if (cells.has(key(x, y))) return setNotice('Esta posição já está ocupada. Escolhe um espaço vazio.');
    setSaving(true);
    setNotice('');
    try {
      await call('/admin/position', 'POST', { id, x, y });
      setMoving(null);
      setNotice('Mesa ' + id + ' movida. A posição ficou guardada para todos os dias.');
      reload();
    } catch (error) { setNotice(message(error)); }
    finally { setSaving(false); }
  }

  async function save() {
    if (saving || !group || !changed || !selected.length || capacity < group.people) return;
    setSaving(true);
    setNotice('');
    try {
      await call('/admin/assign', 'PATCH', {id:booking, tableIds:selected});
      setDraft(undefined);
      setBooking('');
      try { await onAssigned(); setNotice('Mesas guardadas para ' + group.name + ' · ' + selected.join(', ') + '.'); }
      catch { setNotice('Atribuição guardada. Atualiza o painel para confirmar as mesas.'); reload(); }
    } catch (error) {
      setDraft(undefined);
      setNotice(message(error));
      reload();
    } finally { setSaving(false); }
  }

  function drop(table: RoomTable | undefined, x: number, y: number) {
    const id = drag;
    setDrag(null);
    if (!id || saving) return;
    if (layout) return void move(id, x, y);
    const groups = table ? occupants(table.id) : [];
    const target = groups.find(b => b.id === booking) || (groups.length === 1 ? groups[0] : undefined);
    if (groups.length > 1 && !target) return setNotice('Escolhe em «Grupo» qual das reservas vai receber a mesa.');
    if (!target || busy.has(id)) return setNotice('Arrasta uma mesa sem reservas para uma mesa ocupada.');
    // The target may begin before or after the displayed window.
    if (dayBookings.some(b => b.ids.includes(id) && unavailable(b,assignment(target,now),now,hours.buffer))) {
      return setNotice('A mesa ' + id + ' está ocupada durante parte da reserva de ' + target.name + '.');
    }
    choose(target.id, id);
  }

  function tile(table: RoomTable) {
    const groups = occupants(table.id);
    const occupied = groups.find(b => b.id === booking) || groups[0];
    const chosen = group && selected.includes(table.id);
    const released = occupied && occupied.id === booking && !chosen;
    const cleaning = !occupied && preparing.has(table.id);
    return <button draggable={!occupied && !cleaning && !saving && bookings.length > 0} onDragStart={e => {
      setDrag(table.id); e.dataTransfer.setData('text/plain', String(table.id));
    }} onDragEnd={() => setDrag(null)}
      ref={table.id === group?.ids[0] ? firstSelected : undefined}
      className={'floor-table ' + (occupied ? bookingStatus(occupied) : 'free') + (chosen ? ' selected' : '') + (released ? ' released' : '')}
      aria-pressed={!!chosen} disabled={saving || cleaning || !bookings.length} onClick={() => {
        if (occupied && occupied.id !== booking) return choose(occupied.id);
        if (!group) return setNotice('Para atribuir a mesa ' + table.id + ', começa por escolher o grupo do dia.');
        setNotice('');
        const ids = chosen ? selected.filter(id => id !== table.id) : [...selected, table.id];
        setDraft({ids, version});
      }}>
      <span className="floor-number">Mesa {table.id} <small>{seats(table.seats)}</small></span>
      <span className="floor-customer">{occupied ? occupied.name : chosen ? group.name : cleaning ? 'Em preparação' : 'Sem reserva'}</span>
      {occupied && <small>{occupied.time} – {end(occupied.time,occupied.duration)} · {people(occupied.people)}</small>}
      {(occupied || chosen) && <small className="floor-status">{released ? 'A libertar' : occupied ? state(occupied) : 'A juntar'}</small>}
      {groups.filter(b => b !== occupied).map(b => <small key={b.id}>{b.time} · {b.name} · {people(b.people)} · {state(b)}</small>)}
      {chosen && <span className="floor-check"><Icon name="check" size={16}/></span>}
    </button>;
  }

  return <section className="floor" aria-label="Mesas da sala" id="floor-title">
    <div className="room-options">
      {!layout && <>
        <div className="floor-range">
          <button className="staff-outline" disabled={saving || index <= 0} aria-label="Horário anterior" onClick={() => changeTime(times[index-1])}><Icon name="prev"/></button>
          <select aria-label="Período a consultar" value={start} disabled={saving} onChange={e => changeTime(e.target.value)}>
            {periods.map(p => <optgroup key={p.name} label={p.name}>
              {times.filter(t => periodOf(t)===p.name).map(t => <option key={t} value={t}>{t} – {t===start ? finish : end(t,hours.duration)}</option>)}
            </optgroup>)}
          </select>
          <button className="staff-outline" disabled={saving || index >= times.length-1} aria-label="Horário seguinte" onClick={() => changeTime(times[index+1])}><Icon name="next"/></button>
        </div>
        <select className="floor-groups" aria-label="Grupo a atribuir" value={group?.id || ''} disabled={saving || !bookings.length} onChange={e => choose(e.target.value)}>
          <option value="">{bookings.length ? 'Escolher grupo do dia' : 'Sem reservas neste dia'}</option>
          {bookings.map(b => <option key={b.id} value={b.id}>{b.time} · {b.name} · {people(b.people)} · {state(b)}</option>)}
        </select>
      </>}
      {layout && <strong>Posição das mesas</strong>}
      <button className="staff-outline" disabled={saving} onClick={() => {
        if (!discard()) return;
        setLayout(!layout);
        setMoving(null);
        setBooking('');
        setDraft(undefined);
        setNotice('');
      }}>{layout ? 'Concluir organização' : 'Organizar sala'}</button>
    </div>
    {!layout && <>
      <Restrictions date={serviceDate} blocks={day.blocks} start={start} finish={finish} settings={hours}/>
      <div className="floor-tools">
        <p><strong>{free} de {tables.length}</strong> mesas sem reserva · {visible.length} {visible.length === 1 ? 'grupo' : 'grupos'} neste período</p>
        <div className="room-switch" role="group" aria-label="Ver mesas">
          <button aria-pressed={!list} onClick={() => setList(false)}>Planta</button>
          <button aria-pressed={list} onClick={() => setList(true)}>Lista</button>
        </div>
      </div>
    </>}
    {!layout && hours.buffer>0 && <p className="room-note">A disponibilidade inclui {hours.buffer} min de preparação entre grupos.</p>}
    <p className="room-note">{layout
      ? 'Arrasta a mesa ou toca nela e depois num espaço vazio. Cada movimento altera a sala em todas as datas e fica guardado de imediato.'
      : group ? 'Escolhe uma mesa livre e toca na anterior para a retirar. Para juntar mesas, mantém ambas selecionadas.'
      : bookings.length ? 'Escolhe um grupo do dia ou toca numa mesa ocupada. Também podes arrastar uma mesa livre para um grupo.'
      : 'A planta mostra as mesas interiores. Usa «Organizar sala» para mudar as posições.'}</p>
    {booking && !group && <p role="alert">Esta reserva já não está ativa. Atualiza os dados antes de continuar.</p>}
    {cells.size !== tables.length && <p role="alert">O espaço da planta está esgotado. Consulta as restantes mesas em Lista.</p>}
    {notice && <p role="status" className="room-caution">{notice}</p>}
    <div className={'floor-plan-scroll' + (compact ? ' compact' : '')}>
      {compact ? <div className="floor-list">{tables.map(t => <div key={t.id}>{tile(t)}</div>)}</div> :
        <div className={'floor-grid physical-grid' + (layout ? ' editing' : '')}
          style={{gridTemplateColumns:'repeat(' + columns + ', minmax(0,1fr))', minWidth:columns * 144}}>
          {Array.from({length:rows * columns}, (_, i) => {
            const x = i % columns, y = Math.floor(i / columns);
            const table = cells.get(key(x, y));
            return <div className="floor-cell" key={key(x, y)}
              onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); drop(table, x, y);}}>
              {table && !layout && tile(table)}
              {table && layout && <button className="floor-move" draggable aria-pressed={moving === table.id} disabled={saving}
                onClick={() => {setMoving(moving === table.id ? null : table.id); setNotice('');}}
                onDragStart={e => {setDrag(table.id); e.dataTransfer.setData('text/plain', String(table.id));}}
                onDragEnd={() => setDrag(null)}>
                <strong>Mesa {table.id}</strong>
                <small>{moving === table.id ? 'Escolhe o destino' : 'Tocar ou arrastar'}</small>
              </button>}
              {!table && layout && <button className="floor-empty" disabled={saving || !moving}
                aria-label={'Mover para a linha ' + (y+1) + ', coluna ' + (x+1)}
                onClick={() => moving && move(moving,x,y)}>{moving || drag ? 'Colocar aqui' : '+'}</button>}
            </div>;
          })}
        </div>}
    </div>
    {!layout && group && <div className="floor-save">
      <div aria-live="polite">
        <strong>{group.name} · {group.time} – {end(group.time,group.duration)} · {state(group)}</strong>
        <p>{selected.length ? 'Mesa' + (selected.length === 1 ? ' ' : 's ') + selected.join(', ') : 'Sem mesa'} · {seats(capacity)} para {people(group.people)}</p>
        {capacity < group.people && <p className="floor-short">Junta mais {seats(group.people-capacity)} para guardar.</p>}
      </div>
      <div className="staff-actions">
        <button className="staff-outline" disabled={saving} onClick={() => choose('')}>{changed ? 'Descartar' : 'Fechar'}</button>
        {!changed && onOpen && <button disabled={saving} onClick={() => onOpen(group.id)}>Ver reserva</button>}
        {changed && <button disabled={capacity < group.people || saving} onClick={save}>{saving ? 'A guardar…' : 'Guardar atribuição'}</button>}
      </div>
    </div>}
  </section>;
}
