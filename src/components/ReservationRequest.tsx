'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { bookingConfig } from '@/data/booking';
import { addMinutes, daysOpen, defaultHours, durationText, isClosedDay, validTimes, type ServiceHours } from '@/data/serviceHours';
import { useBookingRequestId } from './useBookingRequestId';
import { publishHours, usePublicHours } from './usePublicHours';
import Telephone from './Telephone';
import { Icon } from './Icons';
import styles from './ReservationRequest.module.css';

const api = process.env.NEXT_PUBLIC_ENABLE_BOOKINGS === 'true'
  ? process.env.NEXT_PUBLIC_BOOKING_API?.replace(/\/$/, '')
  : undefined;

type Slot = { time: string; tables: number; seats: number };
type Service = 'Almoço' | 'Jantar';
type Group = { adults: number; children: number; babies: number };
const guests = { adults: 'Adultos', children: 'Crianças', babies: 'Bebés' };
const services: Service[] = ['Almoço', 'Jantar'];
const azores = new Intl.DateTimeFormat('sv-SE', {
  timeZone: bookingConfig.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const longDate = new Intl.DateTimeFormat('pt-PT', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
});
const week = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const months = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function dayOf(date: string) {
  return new Date(date + 'T12:00:00Z');
}

function nextDay(date: string, offset = 1) {
  const day = dayOf(date);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function nextOpening(day:string, settings:ServiceHours) {
  let date=day;
  for (let i=0;i<6 && isClosedDay(date,settings) && date<'9999-12-31';i++) date=nextDay(date);
  return date;
}

function firstAvailableDay(today:string, settings:ServiceHours) {
  const [day,clock]=azores.format(new Date(Date.now()+settings.minNotice*60000)).split(' ');
  const hasFuture = validTimes(settings,day).some(time=>time>clock);
  const first=nextOpening(hasFuture ? day : nextDay(day),settings);
  return first<=nextDay(today,settings.maxDays) ? first : today;
}

function serviceOf(time: string): Service {
  return time < '16:00' ? 'Almoço' : 'Jantar';
}

function Reference({ value }: { value: string }) {
  const [status, setStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('Referência copiada.');
    } catch {
      setStatus('Selecione a referência e copie-a manualmente.');
    }
  }
  return <>
    <div className={styles.reference}>
      <code>{value}</code>
      <button type="button" onClick={copy} aria-label="Copiar referência">Copiar</button>
    </div>
    <p role="status">{status}</p>
  </>;
}

function ServiceIcon({ service }: { service: Service }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {service === 'Almoço' ? <>
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
      </> : <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />}
    </svg>
  );
}

export default function ReservationRequest() {
  const [today, setToday] = useState('');
  const liveHours = usePublicHours();
  const [offeredHours,setOfferedHours] = useState<ServiceHours>();
  const hours = offeredHours ?? liveHours ?? defaultHours;
  const closed = (date:string)=>isClosedDay(date,hours);
  const requestId = useBookingRequestId();
  const [firstOpen, setFirstOpen] = useState('');
  const [date, setDate] = useState('');
  const [group, setGroup] = useState<Group>({ adults: 2, children: 0, babies: 0 });
  const [chair, setChair] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reload, setReload] = useState(0);
  const [service, setService] = useState<Service>('Almoço');
  const [time, setTime] = useState('');
  const [contacts, setContacts] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [expires, setExpires] = useState<number>();
  const [decision, setDecision] = useState('pending');
  const heading = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const people = group.adults + group.children + group.babies;
  const peopleLabel = people === 1 ? '1 pessoa' : `${people} pessoas`;
  const composition = [
    group.adults === 1 ? '1 adulto' : `${group.adults} adultos`,
    group.children && (group.children === 1 ? '1 criança' : `${group.children} crianças`),
    group.babies && (group.babies === 1 ? '1 bebé' : `${group.babies} bebés`),
  ].filter(Boolean).join(' · ');
  const hasTime = slots.some(slot => slot.time === time && slot.seats >= people);
  const available = (period: Service) => slots.some(slot =>
    serviceOf(slot.time) === period && slot.seats >= people);
  const lastDay=today && nextDay(today,hours.maxDays);
  const canChoose = availability === 'ready' && !!date && date >= today && date<=lastDay && !closed(date);
  const dateLabel = date ? longDate.format(dayOf(date)) : 'Escolha uma data';
  // Keep the seven-day strip in step with the calendar, including across month boundaries.
  const elapsed = today && date > today ? (dayOf(date).getTime() - dayOf(today).getTime()) / 86400000 : 0;
  const firstDay = today && nextDay(today, Math.floor(elapsed / 7) * 7);

  useEffect(() => {
    if (liveHours===undefined || today) return;
    const [day] = azores.format(new Date()).split(' ');
    const first=firstAvailableDay(day,liveHours ?? defaultHours);
    setToday(day);
    setFirstOpen(first);
    setDate(first);
  }, [liveHours,today]);

  useEffect(() => {
    if (!api || !date || date < today || date>lastDay) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setAvailability('error');
    }, 15000);
    fetch(`${api}/availability?date=${date}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { slots: options, settings }: { slots: Slot[]; settings?: ServiceHours } = await response.json();
        if (!Array.isArray(options)) throw new Error();
        if (controller.signal.aborted) return;
        if (settings) {
          publishHours(settings);
          const current={...defaultHours,...settings};
          setOfferedHours(current);
          const [day] = azores.format(new Date()).split(' ');
          setFirstOpen(firstAvailableDay(day,current));
        }
        setSlots(options);
        setAvailability('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability('error');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [date, today, reload, lastDay]);

  useEffect(() => {
    if (error) notice.current?.focus();
    else if (contacts || reference) heading.current?.focus();
  }, [contacts, reference, error]);

  // Prefer a bookable service while preserving the visitor's choice where possible.
  const otherService = service === 'Almoço' ? 'Jantar' : 'Almoço';
  const period = !available(service) && available(otherService) ? otherService : service;

  function changeDay(value: string, refresh = false) {
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    if (value === date && !refresh) return;
    setDate(value);
    setTime('');
    setSlots([]);
    setAvailability('loading');
    setError('');
    if (refresh) setReload(n => n + 1);
  }

  function changeWeek(offset: number) {
    const target = nextDay(firstDay, offset * 7);
    const opening=nextOpening(target,hours);
    changeDay(target < firstOpen ? firstOpen : opening>lastDay ? target : opening);
  }

  function changeGroup(kind: keyof Group, delta: number) {
    setGroup({ ...group, [kind]: group[kind] + delta });
    if (time && !slots.some(slot => slot.time === time && slot.seats >= people + delta)) {
      setTime('');
      setError(`Já não há lugares suficientes às ${time} para este grupo. Escolha outra hora ou outro dia.`);
      return;
    }
    setError('');
  }

  function editVisit() {
    setContacts(false);
    setError('');
    heading.current?.focus();
  }

  async function sendRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!api || sending || !contacts || !canChoose || !hasTime) return;
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? '').trim();
    const name = read('name'), phone = read('phone'), email = read('email');
    if (!name) return setError('Indique o seu nome.');
    if (!/^\+?[\d\s()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
      return setError('Verifique o telemóvel. Indique entre 7 e 15 algarismos, incluindo o indicativo, se aplicável.');
    }
    if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)) return setError('Verifique o endereço de email.');
    if (`${date} ${time}` <= azores.format(new Date())) {
      changeDay(date, true);
      setContacts(false);
      return setError('A hora escolhida já passou. Escolha outro horário.');
    }
    setSending(true);
    setError('');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);
    try {
      const payload = { date, time, people, name, phone, email, children: group.children,
        babies: group.babies, chair, message: read('message'),settingsVersion:offeredHours?.version };
      const response = await fetch(`${api}/bookings`, {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({...payload,requestId:requestId(payload)}),
      });
      if (response.status === 409) {
        changeDay(date, true);
        setContacts(false);
        return setError('A disponibilidade mudou. Escolha novamente o horário. Guardámos os contactos neste formulário.');
      }
      const result = await response.json();
      if (!response.ok && response.status < 500) {
        return setError(result.error || 'Não foi possível enviar o pedido. Verifique os dados.');
      }
      if (!response.ok || !result.id) throw new Error();
      setReference(result.id);
      setExpires(result.expires_at);
      setDecision(result.status || 'pending');
      form.current?.reset();
    } catch {
      setError('Não foi possível confirmar a receção do pedido. Pode voltar a enviar os mesmos dados nesta página. Antes de alterar o pedido, contacte a Furna.');
    } finally {
      window.clearTimeout(timer);
      setSending(false);
    }
  }

  const summary = (
    <dl className={styles.summary}>
      <div><dt>Data</dt><dd>{dateLabel}</dd></div>
      <div><dt>Hora</dt><dd>{time ? time+' – '+addMinutes(time,hours.duration) : 'Por escolher'}</dd></div>
      <div><dt>Grupo</dt><dd>{peopleLabel}
        {(contacts || reference) && <small>{composition}</small>}
        {chair && <small>Cadeira de bebé</small>}
      </dd></div>
    </dl>
  );

  if (reference) return (
    <section id="reservas" className={styles.page}>
      <div className={styles.receipt}>
        <p className={styles.kicker}>{decision==='pending'?'Aguarda aprovação':decision==='approved'?'Confirmada':decision==='cancelled'?'Cancelada':'Recusada'}</p>
        <h1 tabIndex={-1} ref={heading}>Pedido recebido</h1>
        {decision==='pending' ? <>
          <p>A sua mesa só fica reservada depois de a equipa da Furna confirmar o pedido. Aguarde o nosso contacto.</p>
          {!!expires && <p>Sem confirmação, o pedido expira em <strong>{new Date(expires*1000).toLocaleString('pt-PT',{timeZone:bookingConfig.timezone,dateStyle:'short',timeStyle:'short'})}</strong> (Açores). Contacte-nos se precisar de uma resposta mais cedo.</p>}
        </> : <p>{decision==='approved'?'A Furna já confirmou este pedido.':'Este pedido foi encerrado. Contacte a equipa para escolher outra hora.'}</p>}
        {summary}
        <p>Guarde a referência para qualquer alteração ou cancelamento.</p>
        <Reference value={reference} />
        <p>Para falar connosco, ligue <Telephone />.</p>
        <a className={styles.primary} href="../">Voltar à Furna</a>
      </div>
    </section>
  );

  return (
    <section className={styles.page} id="reservas" aria-labelledby="booking-title">
      <div className={styles.intro}>
        <div>
          <p className={styles.kicker}>{api && <>Passo {contacts ? 2 : 1} de 2 · </>}Sala interior{(offeredHours || liveHours) && <> · {durationText(hours.duration)}</>}</p>
          <h1 tabIndex={-1} id="booking-title" ref={heading}>{contacts ? 'Os seus contactos' : 'Reservar mesa'}</h1>
        </div>
        <p>{(offeredHours || liveHours) && <>{daysOpen(hours)} · </>}Hora dos Açores<br />
          {(offeredHours || liveHours) && <>{hours.lunchStart}–{hours.lunchEnd} &nbsp; / &nbsp; {hours.dinnerStart}–{hours.dinnerEnd}</>}</p>
      </div>

      {!api ? <p className={styles.notice}>As reservas online estão indisponíveis. Para reservar, ligue <Telephone />.</p> : <>
        {error && <p ref={notice} className={styles.notice} role="alert" tabIndex={-1}>{error}</p>}
        <div className={styles.layout}>
          {!contacts && <div className={styles.options}>
            <div className={styles.dateHead}>
              <h2>Dia da visita</h2>
              <div className={styles.calendar}>
                <button type="button" disabled={!today || firstDay === today} aria-label="Semana anterior"
                  onClick={() => changeWeek(-1)}><Icon name="prev" /></button>
                <input type="date" aria-label="Data da reserva" min={today} max={lastDay} value={date}
                  onChange={event => changeDay(event.target.value)} />
                <button type="button" disabled={!today || nextDay(firstDay,7)>lastDay} aria-label="Semana seguinte"
                  onClick={() => changeWeek(1)}><Icon name="next" /></button>
              </div>
            </div>
            <div className={styles.days} role="group" aria-label="Escolher dia da visita">
              {today && Array.from({ length: 7 }, (_, index) => {
                const value = nextDay(firstDay, index);
                if (value.startsWith('+')) return null;
                const day = dayOf(value), unavailable = closed(value) || value < firstOpen || value>lastDay;
                return <button type="button" key={value} disabled={unavailable} aria-pressed={date === value}
                  aria-label={longDate.format(day) + (closed(value) ? ', encerrado' : unavailable?', indisponível':'')}
                  onClick={() => changeDay(value)}>
                  <span>{value === today ? 'Hoje' : week[day.getUTCDay()]}</span>
                  <strong>{day.getUTCDate()}</strong>
                  <span>{months[day.getUTCMonth()]}</span>
                </button>;
              })}
            </div>
            <h2>Horário</h2>
            <div role="status" className={styles.availability}>
              {!date && today ? 'Escolha a data da visita.'
                : date && date < today ? 'Escolha uma data a partir de hoje.'
                : date && date>lastDay ? 'Pode reservar até '+longDate.format(dayOf(lastDay))+'.'
                : date && availability==='ready' && closed(date) ? 'A Furna encerra neste dia da semana. Escolha outro dia.'
                : availability === 'loading' ? 'A consultar as mesas disponíveis…'
                : availability === 'error' ? <>Não foi possível consultar os horários. <button type="button" onClick={() => changeDay(date, true)}>Tentar novamente</button></>
                : !available(period) ? <>Não há horários para {peopleLabel} neste dia. {nextOpening(nextDay(date),hours)<=lastDay && <button type="button" onClick={() => {
                  changeDay(nextOpening(nextDay(date),hours));
                }}>Ver próximo dia de abertura</button>}</>
                : null}
            </div>
            {canChoose && available(period) && <>
              <div role="group" aria-label="Serviço" className={styles.services}>
                {services.map(item => (
                  <button type="button" key={item} aria-pressed={period === item} disabled={!available(item)}
                    onClick={() => { if (period !== item) { setService(item); setTime(''); setError(''); } }}>
                    <ServiceIcon service={item} />{item}
                  </button>
                ))}
              </div>
              <div className={styles.times} role="group" aria-label={`Horas disponíveis para ${peopleLabel}`}>
                {slots.filter(slot => serviceOf(slot.time) === period).map(slot => {
                  const full = slot.seats < people;
                  return <button key={slot.time} type="button" aria-pressed={time === slot.time} disabled={full}
                    onClick={() => { setService(period); setTime(slot.time); setError(''); }}>
                    <strong>{slot.time}</strong>
                    <span>{full ? 'Sem vagas' : `${slot.tables} ${slot.tables === 1 ? 'mesa' : 'mesas'}`}</span>
                  </button>;
                })}
              </div>
            </>}
          </div>}

          <form id="furna-contacts" className={styles.contacts} ref={form} onSubmit={sendRequest} hidden={!contacts}>
            <fieldset disabled={sending || !contacts}>
              <legend>Como podemos entrar em contacto?</legend>
              <label>Nome<input required name="name" autoComplete="name" maxLength={120} /></label>
              <label>Telemóvel<input required type="tel" name="phone" autoComplete="tel" maxLength={30} /></label>
              <label>Email<input required type="email" name="email" autoComplete="email" maxLength={254} /></label>
              <label>Mensagem para a equipa (opcional)
                <textarea name="message" rows={3} maxLength={2000} placeholder="Por exemplo, espaço para um carrinho de bebé" />
              </label>
              <p>Evite incluir dados de saúde. Para informações sobre alergénios, ligue <Telephone/>.</p>
              <p>A Furna usa os contactos para gerir este pedido. <a className="text-link" href="../privacidade/" target="_blank" rel="noreferrer">Privacidade e conservação dos dados (nova janela)</a></p>
            </fieldset>
          </form>

          <div className={styles.side}>
            {!contacts && <div className={styles.party}>
              <h2>Quem vem?</h2>
              {(Object.keys(guests) as (keyof Group)[]).map(kind => (
                <div className={styles.guest} key={kind}>
                  <span>{guests[kind]}</span>
                  <button type="button" aria-label={`Diminuir ${guests[kind].toLowerCase()}`}
                    disabled={group[kind] <= (kind === 'adults' ? 1 : 0)} onClick={() => changeGroup(kind, -1)}>−</button>
                  <output aria-label={guests[kind]}>{group[kind]}</output>
                  <button type="button" aria-label={`Aumentar ${guests[kind].toLowerCase()}`}
                    disabled={people >= 48} onClick={() => changeGroup(kind, 1)}>+</button>
                </div>
              ))}
              <label className={styles.chair}>
                <input type="checkbox" checked={chair} onChange={event => setChair(event.target.checked)} />
                Precisamos de cadeira de bebé
              </label>
            </div>}
            <div className={styles.review}>
              {contacts && <div className={styles.reviewHead}>
                <h2>O seu pedido</h2>
                <button type="button" disabled={sending} onClick={editVisit}>Alterar</button>
              </div>}
              <div aria-live="polite">{summary}</div>
              {/* Distinct keys prevent the Continue click from submitting the newly visible form. */}
              {contacts ? <button key="send" className={styles.primary} type="submit" form="furna-contacts" disabled={sending}>
                {sending ? 'A enviar o pedido…' : 'Enviar pedido de reserva'}
              </button> : <button key="continue" className={styles.primary} type="button" disabled={!canChoose || !hasTime}
                onClick={() => setContacts(true)}>{time ? 'Continuar para contactos' : 'Escolha um horário'}</button>}
              <p>O pedido fica a aguardar confirmação da Furna. A esplanada funciona sem reservas.</p>
            </div>
          </div>
        </div>
        <details className={styles.rules}>
          <summary>Regras, atrasos e cancelamentos</summary>
          <p>As reservas online são para a sala interior, até {hours.maxDays} {hours.maxDays===1?'dia':'dias'} antes{hours.minNotice?' e com pelo menos '+durationText(hours.minNotice)+' de antecedência':''}. A duração prevista é de {durationText(hours.duration)}.</p>
          <p>Os pedidos dependem de aprovação. O prazo habitual é de {durationText(hours.pendingHours*60)}. Pode ser ajustado ao próximo serviço e termina sempre até à hora prevista para a visita. Veja a hora exata de expiração depois do envio.</p>
          <p>Para alterar ou cancelar, avise-nos assim que possível, de preferência com 24 horas de antecedência. Em caso de atraso, telefone. {hours.grace?'Após '+hours.grace+' min de atraso, a equipa poderá libertar a mesa.':'A equipa poderá libertar a mesa a partir da hora marcada.'}</p>
        </details>
        <p className={styles.help}>Precisa de ajuda? Ligue <Telephone />.</p>
      </>}
    </section>
  );
}
