'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { bookingConfig } from '@/data/booking';
import { addMinutes, defaultHours, durationText, isClosedDay, type ServiceHours } from '@/data/serviceHours';
import './booking-fields.css';

type Call = (path: string, method?: string, data?: object) => Promise<unknown>;
type Visit = { id: string; date: string; time: string; people: number; children: number; babies: number; chair: number; duration?: number };
type Contact = { name: string; phone: string; email?: string | null; message: string };
type Slot = { time: string; tables: number; seats: number };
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

async function availability(call: Call, date: string, id?: string) {
  // Only the server can exclude this group and account for actual occupancy.
  const query = new URLSearchParams({date});
  if (id) query.set('id',id);
  const result = await call('/admin/availability?'+query.toString()) as Availability;
  if (!Array.isArray(result.slots)) throw new Error();
  return result;
}

const labels = { adults: 'Adultos', children: 'Crianças', babies: 'Bebés' };
type Guest = keyof typeof labels;

export function GroupFields({date, b, call}: {date: string; b?: Visit; call: Call}) {
  const [clock, setClock] = useState(now);
  const today = clock.slice(0, 10);
  const tomorrow = nextDay(today);
  const [day, setDay] = useState(b?.date || (date >= today ? date : today));
  const [time, setTime] = useState(b?.time || '');
  const [period, setPeriod] = useState(service(b?.time || defaultHours.lunchStart));
  const [party, setParty] = useState({
    adults: String(b ? b.people - b.children - b.babies : 2),
    children: String(b?.children || 0), babies: String(b?.babies || 0),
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

  useEffect(() => {
    const timer = window.setInterval(() => setClock(now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!validDay) return;
    let current = true;
    const timer = window.setTimeout(() => {
      current = false;
      setFailed(true);
    }, 12000);
    availability(call, day, b?.id)
      .then(data => { if (current) setResponse(data); })
      .catch(() => { if (current) setFailed(true); })
      .finally(() => window.clearTimeout(timer));
    return () => { current = false; window.clearTimeout(timer); };
  }, [call, day, b?.id, retry, validDay]);

  function chooseDay(value: string) {
    if (value === day) return;
    setDay(value);
    setFailed(false);
    setResponse(undefined);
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
    if (selected && !fits(selected, next)) setTime('');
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
              value={party[key]} onChange={e => changeGuest(key, e.target.value)} required />
            <button type="button" disabled={value >= maximum} aria-label={'Aumentar ' + labels[key].toLowerCase()}
              onClick={() => changeGuest(key, String(value + 1))}>+</button>
          </div>
        </div>;
      })}
    </div>
    <div className="bf-extra">
      <output>{peopleLabel(total)} no total</output>
      <label className="staff-check"><input type="checkbox" name="chair" defaultChecked={!!b?.chair} />Cadeira de bebé</label>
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
                disabled={!fits(slot, total)} required onChange={() => { setPeriod(service(slot.time)); setTime(slot.time); }} />
              <span>{slot.time}</span>
            </label>
          ))}
        </div>
        <p className="bf-info" role="status">{selected
          ? <><strong>{selected.time} – {addMinutes(selected.time,duration)}</strong>
            {' · '}{tablesLabel(selected.tables)}</>
          : time ? 'A hora anterior deixou de estar disponível. Escolhe outra hora.'
          : 'Escolhe a hora de chegada. A reserva dura '+durationText(duration)+'.'}</p>
      </>}
    </div>
  </div>;
}
