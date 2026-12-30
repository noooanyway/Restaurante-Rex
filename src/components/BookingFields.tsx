'use client';

import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { bookingConfig } from '@/data/booking';
import { addMinutes, defaultHours, durationText, isClosedDay, type ServiceHours } from '@/data/serviceHours';
import type { Table } from './staff';
import { watchService } from './usePublicHours';
import './booking-fields.css';

type Call = (path: string, method?: string, data?: object) => Promise<unknown>;
type Visit = { id: string; date: string; time: string; people: number; children: number; babies: number; chair: number; duration?: number };
type Contact = { name: string; phone: string; email?: string | null; message: string };
type Slot = { time: string; tables: number; seats: number; availableIds?:number[] };
export type GroupPlan = {date:string; time:string; people:number; children:number; babies:number; chair:boolean; settingsVersion?:number};
type Availability = { slots: Slot[]; settings?:ServiceHours };

const localClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: bookingConfig.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const now = () => localClock.format(new Date());
const dateAtNoon = (date: string) => new Date(date + 'T12:00:00Z');

function nextDay(date: string) {
  const value = dateAtNoon(date);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

const service = (time: string) => time < '16:00' ? 'Almoço' : 'Jantar';
const fits = (slot: Slot, total: number) => slot.seats >= total;
const peopleLabel = (total: number) => total === 1 ? '1 pessoa' : total + ' pessoas';
const tablesLabel = (tables: number) => tables === 1 ? '1 mesa livre' : tables + ' mesas livres';
const maxGroup = 48;

export function contact(fields: FormData) {
  const read = (name: string) => String(fields.get(name) ?? '').trim();
  return { name: read('name'), phone: read('phone'), email: read('email'), message: read('message') };
}

export function group(fields: FormData) {
  const adults = Number(fields.get('adults')), children = Number(fields.get('children')), babies = Number(fields.get('babies'));
  return { date: fields.get('date'), time: fields.get('time'), people: adults + children + babies,
    children, babies, chair: fields.has('chair'),
    ...(fields.has('settingsVersion') && {settingsVersion:Number(fields.get('settingsVersion'))}) };
}

export function ContactFields({b}: {b?: Contact}) {
  return <>
    <label className="staff-wide">Nome do cliente
      <input name="name" defaultValue={b?.name} autoComplete="off" maxLength={120} required
        onChange={e => e.currentTarget.setCustomValidity(e.target.value.trim() ? '' : 'Indica o nome do cliente.')} />
    </label>
    <label>Telemóvel
      <input name="phone" defaultValue={b?.phone} type="tel" autoComplete="off" maxLength={30} required
        onChange={e => {
          const value = e.target.value.trim();
          const valid = /^\+?[\d\s()-]+$/.test(value) && /^\d{7,15}$/.test(value.replace(/\D/g, ''));
          e.currentTarget.setCustomValidity(valid ? '' : 'Indica entre 7 e 15 algarismos, incluindo o indicativo, se aplicável.');
        }} />
    </label>
    <label>Email
      <input name="email" defaultValue={b?.email || ''} type="email" autoComplete="off" maxLength={254} required />
    </label>
    <label className="staff-wide">Observações (opcional)
      <textarea name="message" defaultValue={b?.message} rows={2} maxLength={2000}
        placeholder="Pedidos para a sala. Evita registar dados de saúde." />
    </label>
  </>;
}

export async function availability(call: Call, date: string, id?: string) {
  // Only the server can exclude this group and account for actual occupancy.
  const query = new URLSearchParams({date});
  if (id) query.set('id',id);
  const result = await call('/admin/availability?'+query.toString()) as Availability;
  if (!Array.isArray(result.slots)) throw new Error();
  return result;
}

const labels = { adults: 'Adultos', children: 'Crianças', babies: 'Bebés' };
type Guest = keyof typeof labels;

// Mirror the Worker's ORDER BY id for a preview only. The atomic write
// on the server remains the final authority if two people act at once.
function TablePreview({slot, tables, total}: {slot:Slot; tables:Table[]; total:number}) {
  const available = slot.availableIds;
  if (!available || !Number.isInteger(total) || total<1 || total>maxGroup) return null;
  const free = tables.filter(t=>t.active && available.includes(t.id)).sort((a,b)=>a.id-b.id);
  if (free.length!==slot.tables || free.reduce((n,t)=>n+t.seats,0)!==slot.seats) {
    return <p className="bf-info">A configuração da sala mudou. Atualiza o painel para simular as mesas.</p>;
  }
  const assigned:Table[]=[];
  let capacity=0;
  for (const t of free) {
    assigned.push(t);
    capacity+=t.seats;
    if (capacity>=total) break;
  }
  return <div className="bf-forecast" role="status">
    <strong>{assigned.length===1 ? 'Mesa prevista' : 'Junção prevista · '+assigned.length+' mesas'}</strong>
    <div>{assigned.map(t=><span key={t.id}>Mesa {t.id}</span>)}</div>
    <p>{capacity===1?'1 lugar':capacity+' lugares'} para {peopleLabel(total)} · {tablesLabel(free.length-assigned.length)} depois da atribuição</p>
    <small>Estimativa sem bloquear mesas. Confirma a disposição na planta ao guardar.</small>
  </div>;
}

export function GroupFields({date, b, call, tables, plan}: {date: string; b?: Visit; call: Call; tables:Table[]; plan?:GroupPlan}) {
  const [clock, setClock] = useState(now);
  const today = clock.slice(0, 10);
  const tomorrow = nextDay(today);
  const initial=b ?? plan;
  const [day, setDay] = useState(initial?.date || (date >= today ? date : today));
  const [time, setTime] = useState(initial?.time || '');
  const [reselect, setReselect] = useState(false);
  const [period, setPeriod] = useState(service(initial?.time || defaultHours.lunchStart));
  const [party, setParty] = useState({
    adults: String(initial ? initial.people - initial.children - initial.babies : 2),
    children: String(initial?.children || 0), babies: String(initial?.babies || 0),
  });
  const [response, setResponse] = useState<Availability>();
  const slots = response?.slots;
  const settings = response?.settings ?? defaultHours;
  const duration = b?.duration ?? settings.duration;
  const closed = (date:string) => isClosedDay(date,settings);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const dayInput = useRef<HTMLInputElement>(null);
  const prefix = useId();
  const total = Object.values(party).reduce((n, v) => n + Number(v), 0);
  const validDay = /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= today;

  const offerLoaded = useEffectEvent((data:Availability)=>{
    const changedDuration = !b && data.settings && (response?.settings
      ? response.settings.duration!==data.settings.duration
      : plan?.settingsVersion!==undefined && plan.settingsVersion!==data.settings.version);
    if (time && (changedDuration || !data.slots.some(s=>s.time===time && fits(s,total)))) {
      setTime('');
      setReselect(true);
    }
    setFailed(false);
    setResponse(data);
  });

  useEffect(() => {
    const timer = window.setInterval(() => setClock(now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!validDay) return;
    let current = true;
    let sequence=0;
    let timer:number;
    function check() {
      const request=++sequence;
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>{sequence++;setFailed(true);},12000);
      availability(call,day,b?.id)
        .then(data=>{
          if (!current || sequence!==request) return;
          offerLoaded(data);
        })
        .catch(()=>{if (current && sequence===request) setFailed(true);})
        .finally(()=>{if (sequence===request) window.clearTimeout(timer);});
    }
    check();
    const stop=watchService(check);
    return () => { current = false; window.clearTimeout(timer); stop(); };
  }, [call, day, b?.id, retry, validDay]);

  function chooseDay(value: string) {
    if (value === day) return;
    setDay(value);
    setFailed(false);
    setResponse(undefined);
    setReselect(false);
    setTime('');
  }
  const options = slots?.filter(slot => day + ' ' + slot.time > clock) || [];
  const selected = options.find(slot => slot.time === time && fits(slot, total));
  const available = (p: string) => options.some(slot => service(slot.time) === p && fits(slot, total));
  const chosenPeriod = available(period) ? period : available('Almoço') ? 'Almoço' : 'Jantar';
  const issue = !day ? 'Escolhe o dia da visita.'
    : day < today ? 'Escolhe uma data a partir de hoje.'
    : !validDay ? 'Escolhe uma data válida.'
    : failed ? 'Não foi possível consultar os horários.'
    : !slots ? 'A consultar as mesas livres…'
    : closed(day) ? 'A Furna encerra neste dia da semana.'
    : !options.length ? 'Sem horários disponíveis neste dia.'
    : !available(chosenPeriod) ? 'Sem mesas para ' + peopleLabel(total) + ' neste dia.' : '';

  // A day with no rendered radio buttons must still prevent form submission.
  useEffect(() => { dayInput.current?.setCustomValidity(issue); }, [issue]);

  function changeGuest(key: Guest, value: string) {
    const next = total - Number(party[key]) + Number(value);
    setParty({ ...party, [key]: value });
    if (selected && !fits(selected, next)) {
      setTime('');
      setReselect(true);
    }
  }

  return <div className="staff-wide booking-fields">
    {response?.settings && <input type="hidden" name="settingsVersion" value={settings.version}/>}
    <div className="bf-date">
      <label>Data da visita
        <input ref={dayInput} type="date" name="date" min={today} max="9999-12-31" required
          value={day} onChange={e => chooseDay(e.target.value)} />
      </label>
      <div className="bf-shortcuts">
        <button type="button" className="staff-outline" aria-pressed={day === today} onClick={() => chooseDay(today)}>Hoje</button>
        <button type="button" className="staff-outline" aria-pressed={day === tomorrow} onClick={() => chooseDay(tomorrow)}>Amanhã</button>
      </div>
    </div>
    <div className="bf-party">
      {(Object.keys(labels) as Guest[]).map(key => {
        const minimum = key === 'adults' ? 1 : 0;
        const value = Number(party[key]);
        const maximum = maxGroup - total + value;
        return <div key={key}>
          <label htmlFor={prefix + key}>{labels[key]}</label>
          <div className="bf-stepper">
            <button type="button" disabled={value <= minimum} aria-label={'Diminuir ' + labels[key].toLowerCase()}
              onClick={() => changeGuest(key, String(value - 1))}>−</button>
            <input id={prefix + key} name={key} type="number" inputMode="numeric" min={minimum} max={Math.max(minimum, maximum)}
              value={party[key]} onFocus={e=>e.target.select()} onChange={e => changeGuest(key, e.target.value)} required />
            <button type="button" disabled={value >= maximum} aria-label={'Aumentar ' + labels[key].toLowerCase()}
              onClick={() => changeGuest(key, String(value + 1))}>+</button>
          </div>
        </div>;
      })}
    </div>
    <div className="bf-extra">
      <output>{peopleLabel(total)} no total</output>
      <label className="staff-check"><input type="checkbox" name="chair" defaultChecked={!!initial?.chair} />Cadeira de bebé</label>
    </div>
    <div className="bf-schedule">
      <div className="bf-heading">
        <strong>Hora dos Açores</strong>
        {!issue && <div className="bf-shortcuts">
          {['Almoço', 'Jantar'].map(p => <button type="button" className="staff-outline" key={p}
            disabled={!available(p)} aria-pressed={p === chosenPeriod}
            onClick={() => { if (p !== chosenPeriod) { setTime(''); setPeriod(p); } }}>{p}</button>)}
        </div>}
      </div>
      {issue ? <div className="bf-issue" role="status">
        {total > maxGroup ? 'Máximo de 48 pessoas por reserva.' : issue}
        {failed && <button type="button" className="staff-text" onClick={() => {
          setFailed(false); setRetry(n => n + 1);
        }}>Tentar de novo</button>}
        {day >= today && day < '9999-12-30' && slots && !available(chosenPeriod) && total <= maxGroup &&
          <button type="button" className="staff-text" onClick={() => {
            let next = nextDay(day);
            for (let i=0; i<6 && closed(next) && next<'9999-12-31'; i++) next=nextDay(next);
            chooseDay(next);
          }}>Ver dia seguinte</button>}
      </div> : <>
        <div className="bf-times" role="radiogroup" aria-label="Hora da reserva">
          {options.filter(slot => service(slot.time) === chosenPeriod).map(slot => (
            <label key={slot.time}>
              <input type="radio" name="time" value={slot.time} checked={selected?.time === slot.time}
                disabled={!fits(slot, total)} required onChange={() => { setPeriod(service(slot.time)); setTime(slot.time); setReselect(false); }} />
              <span>{slot.time}</span>
            </label>
          ))}
        </div>
        <p className="bf-info" role="status">{selected
          ? <><strong>{selected.time} – {addMinutes(selected.time,duration)}</strong>
            {' · '}{tablesLabel(selected.tables)}</>
          : reselect || time ? 'O horário ou a disponibilidade mudou. Escolhe novamente a hora.'
          : 'Escolhe a hora de chegada. A reserva dura '+durationText(duration)+'.'}</p>
        {selected && <TablePreview slot={selected} tables={tables} total={total}/>}
      </>}
    </div>
  </div>;
}
