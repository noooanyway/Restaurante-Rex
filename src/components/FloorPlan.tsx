'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';
import { people, periodOf, periodsFor, Restrictions, seats, state, useRoomDay, type RoomTable } from './TableAgenda';
import { assignment, occupancy, unavailable } from './roomTime';
import { active, bookingStatus, clock, endTime as end, message, today } from './staff';
import { defaultHours, minutes, validTimes, type ServiceHours } from '../data/serviceHours';
import { cellKey as key, positions, suggestTables, together } from './tableSuggestion';

type Props = {
  call: (path: string, method?: string, data?: object) => Promise<unknown>;
  version: number;
  onAssigned: () => Promise<void>;
  serviceDate: string;
  initial?: { time: string; id: string };
  onOpen?: (id: string) => void;
  settings?: ServiceHours;
};

const tableNames = (ids: number[]) => (ids.length === 1 ? 'Mesa ' : 'Mesas ') + ids.join(' + ');
const sameTables = (a: number[], b: number[]) => a.length === b.length && a.every(id => b.includes(id));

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
  const {day, loading, reload} = useRoomDay(call, serviceDate, version, draft?.version === version || saving || layout || drag!==null);
  const firstSelected = useRef<HTMLButtonElement>(null);
  const group = day?.bookings.find(b => b.id === booking && active(b));
  const selected = (draft?.version === version ? draft.ids : group?.ids) ?? [];
  const changed = group && !sameTables(group.ids, selected);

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
  // The selected group may reuse its own tables, but not a table needed by
  // another visit or preparation at any point in the assignment interval.
  const locked = new Set([...visible.filter(b => b.id !== booking).flatMap(b => b.ids), ...preparing]);
  const availableIds = tables.filter(t => !locked.has(t.id)).map(t => t.id);
  const conflicts = selected.filter(id => !availableIds.includes(id));
  const blocked = day.blocks?.some(b => minutes(b.start) < windowRange.finish && minutes(b.end) > windowRange.start);
  const suggestion = group && day.blocks && !blocked ? suggestTables(tables, availableIds, group.people, selected) : [];
  const alreadySuggested = suggestion.length > 0 && sameTables(suggestion, selected);
  const proposal = group && alreadySuggested ? (changed ? [] : suggestTables(tables, availableIds, group.people, selected, true)) : suggestion;
  const balance = capacity - (group?.people ?? 0);
  const canSave = changed && day.blocks && !blocked && !conflicts.length && balance >= 0 && selected.length > 0 && selected.length <= 100;

  function changeSelection(ids: number[]) {
    if (saving || !group) return;
    setNotice('');
    setDraft(sameTables(group.ids, ids) ? undefined : {ids, version});
  }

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
    if (saving || !group || !canSave) return;
    setSaving(true);
    setNotice('');
    try {
      await call('/admin/assign', 'PATCH', {id:booking, tableIds:selected});
      setDraft(undefined);
      setBooking('');
      try { await onAssigned(); setNotice('Atribuição guardada para ' + group.name + ' · ' + tableNames(selected) + '.'); }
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
    const target = group && table && selected.includes(table.id) ? group :
      groups.find(b => b.id === booking) || (groups.length === 1 ? groups[0] : undefined);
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
    return <button draggable={!chosen && !occupied && !cleaning && !saving && bookings.length > 0} onDragStart={e => {
      setDrag(table.id); e.dataTransfer.setData('text/plain', String(table.id));
    }} onDragEnd={() => setDrag(null)}
      ref={table.id === group?.ids[0] ? firstSelected : undefined}
      className={'floor-table ' + (occupied ? bookingStatus(occupied) : 'free') + (chosen ? ' selected' : '') + (released ? ' released' : '')}
      aria-pressed={!!chosen} disabled={saving || (cleaning && !chosen) || !bookings.length} onClick={() => {
        if (chosen) return changeSelection(selected.filter(id => id !== table.id));
        if (occupied && occupied.id !== booking) return choose(occupied.id);
        if (!group) return setNotice('Para atribuir a mesa ' + table.id + ', começa por escolher o grupo do dia.');
        changeSelection([...selected, table.id]);
      }}>
      <span className="floor-number">Mesa {table.id} <small>{seats(table.seats)}</small></span>
      <span className={'floor-customer' + (occupied || chosen ? ' named' : '')}>{occupied ? occupied.name : chosen ? group.name : cleaning ? 'Em preparação' : 'Sem reserva'}</span>
      {occupied && <small className="floor-visit">{occupied.time}<span> – {end(occupied.time,occupied.duration)} · {people(occupied.people)}</span>
        <b aria-hidden="true">{occupied.people} pess.</b></small>}
      {(occupied || chosen) && <small className="floor-status">{conflicts.includes(table.id) ? 'Em conflito' : released ? 'A libertar'
        : occupied && bookingStatus(occupied)==='approved' ? <><span>Confirmada</span><b aria-hidden="true">Confirm.</b></>
        : occupied ? state(occupied) : 'A juntar'}</small>}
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
          {bookings.map(b => <option key={b.id} value={b.id}>{b.time} · {b.name} · {people(b.people)}</option>)}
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
      : group ? 'Toca numa mesa para a juntar ou retirar. A alteração só se aplica a esta reserva depois de guardares.'
      : bookings.length ? 'Escolhe um grupo do dia ou toca numa mesa ocupada. Também podes arrastar uma mesa livre para um grupo.'
      : 'A planta mostra as mesas interiores. Usa «Organizar sala» para mudar as posições.'}</p>
    {booking && !group && <p role="alert">Esta reserva já não está ativa. Atualiza os dados antes de continuar.</p>}
    {cells.size !== tables.length && <p role="alert">O espaço da planta está esgotado. Consulta as restantes mesas em Lista.</p>}
    {group && !layout && <div className="floor-suggest">
      <div>
        <strong>{group.name} · {people(group.people)} · {state(group)}</strong>
        <p>{!day.blocks ? 'Atualiza a sala antes de alterar as mesas.' : blocked ? 'Este período está bloqueado.'
          : !suggestion.length ? 'Não há lugares suficientes para todo o período.'
          : alreadySuggested && changed ? 'Seleção por guardar · ' + tableNames(selected)
          : proposal.length ? <>{alreadySuggested ? 'Alternativa' : 'Sugestão'} · {tableNames(proposal)}
            {!together(tables, proposal) && ' · Separadas na planta'}</>
          : 'A seleção já usa o mínimo de mesas disponível.'}</p>
      </div>
      {!!proposal.length && <button className="staff-outline" disabled={saving}
        onClick={() => changeSelection(proposal)}>{alreadySuggested ? 'Usar alternativa' : 'Usar sugestão'}</button>}
    </div>}
    {notice && <p role="status" className="room-caution">{notice}</p>}
    <div className={'floor-plan-scroll' + (compact ? ' compact' : '')}>
      {compact ? <div className="floor-list">{tables.map(t => <div key={t.id}>{tile(t)}</div>)}</div> :
        <div className={'floor-grid physical-grid' + (layout ? ' editing' : columns===4 ? ' standard-room' : '')}
          style={{gridTemplateColumns:'repeat(' + columns + ', minmax(0,1fr))', minWidth:columns===4 && !layout ? undefined : columns * 144}}>
          {Array.from({length:rows * columns}, (_, i) => {
            const x = i % columns, y = Math.floor(i / columns);
            const table = cells.get(key(x, y));
            const joined = table && group && selected.includes(table.id);
            const connects = (dx: number, dy: number) => joined && selected.includes(cells.get(key(x+dx,y+dy))?.id ?? -1);
            return <div className={'floor-cell' + (x > 0 && connects(-1,0) ? ' join-left' : '') + (y > 0 && connects(0,-1) ? ' join-above' : '')} key={key(x, y)}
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
      <div className="floor-summary" aria-live="polite" aria-atomic="true">
        <strong>{group.name} · {group.time} – {end(group.time,group.duration)}</strong>
        <p>{selected.length ? tableNames(selected) : 'Sem mesa'}{changed && ' · Por guardar'}</p>
        <p>{seats(capacity)} para {people(group.people)} · <span className={balance < 0 ? 'floor-short' : 'floor-fit'}>
          {balance < 0 ? (balance === -1 ? 'falta ' : 'faltam ') + seats(-balance)
            : balance > 0 ? (balance === 1 ? 'sobra ' : 'sobram ') + seats(balance) : 'lotação exata'}
        </span></p>
        {conflicts.length > 0 ? <p className="floor-short">{tableNames(conflicts)} em conflito. Retira da seleção.</p>
          : !together(tables, selected) && <p className="floor-short">Mesas separadas na planta. Confirma se as podes juntar.</p>}
        {selected.length > 100 && <p className="floor-short">Escolhe até 100 mesas por grupo.</p>}
      </div>
      <div className="staff-actions">
        <button className="staff-outline" disabled={saving}
          onClick={() => changed ? changeSelection(group.ids) : choose('')}>{changed ? 'Descartar' : 'Fechar'}</button>
        {!changed && onOpen && <button disabled={saving} onClick={() => onOpen(group.id)}>Ver reserva</button>}
        {changed && <button disabled={!canSave || saving} onClick={save}>{saving ? 'A guardar…' : 'Guardar atribuição'}</button>}
      </div>
    </div>}
  </section>;
}
