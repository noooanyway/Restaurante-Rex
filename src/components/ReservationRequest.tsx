'use client';

import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { bookingConfig } from '@/data/booking';
import { bookingText, type BookingError } from '@/data/bookingText';
import { addMinutes, daysOpen, defaultHours, durationText, isClosedDay, validTimes, type ServiceHours } from '@/data/serviceHours';
import { useBookingRequestId } from './useBookingRequestId';
import { publishHours, usePublicHours, watchService } from './usePublicHours';
import { useLanguage } from './Language';
import Telephone from './Telephone';
import { Icon } from './Icons';
import styles from './ReservationRequest.module.css';

const api = process.env.NEXT_PUBLIC_ENABLE_BOOKINGS === 'true'
  ? process.env.NEXT_PUBLIC_BOOKING_API?.replace(/\/$/, '')
  : undefined;

type Slot = { time: string; tables: number; seats: number };
type Service = keyof typeof bookingText.pt.services;
type Group = { adults: number; children: number; babies: number };
const services: Service[] = ['lunch', 'dinner'];
const azores = new Intl.DateTimeFormat('sv-SE', {
  timeZone: bookingConfig.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function dayOf(date: string) {
  return new Date(date + 'T12:00:00Z');
}

function dateFromLink(first:string, last:string) {
  const date=new URLSearchParams(location.search).get('date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date<first || date>last) return;
  const value=dayOf(date);
  if (Number.isFinite(value.getTime()) && value.toISOString().slice(0,10)===date) return date;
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
  return time < '16:00' ? 'lunch' : 'dinner';
}

// The Worker currently supplies Portuguese descriptions, not machine-readable codes.
function serverError(status: number, message: unknown): BookingError {
  switch (status) {
    case 400: return message === 'A hora está fora do prazo para reservas online. Atualize os horários ou ligue para a Furna.' ? 'notice' : 'invalid';
    case 403: return 'forbidden';
    case 409: return message === 'O prazo deste pedido terminou. Contacte a Furna para confirmar a disponibilidade.' ? 'expired' : 'changed';
    case 413: return 'tooLong';
    case 429: return 'limit';
    case 503: return message === 'Reservas online ainda indisponíveis.' ? 'offline' : 'unknown';
    default: return 'unknown';
  }
}

function Reference({ value }: { value: string }) {
  const { english } = useLanguage();
  const text = english ? bookingText.en : bookingText.pt;
  const [status, setStatus] = useState<'copied' | 'copyFailed'>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      setStatus('copyFailed');
    }
  }
  return <>
    <div className={styles.reference}>
      <code>{value}</code>
      <button type="button" onClick={copy} aria-label={text.copyLabel}>{text.copy}</button>
    </div>
    <p role="status">{status && text[status]}</p>
  </>;
}

function ServiceIcon({ service }: { service: Service }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {service === 'lunch' ? <>
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" />
      </> : <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />}
    </svg>
  );
}

export default function ReservationRequest() {
  const { english, href } = useLanguage();
  const text = english ? bookingText.en : bookingText.pt;
  const { longDate, week, months, guests } = text;
  const [today, setToday] = useState('');
  const liveHours = usePublicHours();
  const [offeredHours,setOfferedHours] = useState<ServiceHours>();
  const hours = liveHours ?? offeredHours ?? defaultHours;
  const [hoursChanged,setHoursChanged] = useState(false);
  const closed = (date:string)=>isClosedDay(date,hours);
  const requestId = useBookingRequestId();
  const [firstOpen, setFirstOpen] = useState('');
  const [date, setDate] = useState('');
  const [group, setGroup] = useState<Group>({ adults: 2, children: 0, babies: 0 });
  const [emptyField,setEmptyField] = useState<keyof Group>();
  const [chair, setChair] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reload, setReload] = useState(0);
  const [service, setService] = useState<Service>('lunch');
  const [time, setTime] = useState('');
  const [contacts, setContacts] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<BookingError | ''>('');
  const [reference, setReference] = useState('');
  const [expires, setExpires] = useState<number>();
  const [decision, setDecision] = useState<keyof typeof text.decisions>('pending');
  const heading = useRef<HTMLHeadingElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const people = group.adults + group.children + group.babies;
  const peopleLabel = text.people(people);
  const composition = [
    text.adults(group.adults),
    group.children && text.children(group.children),
    group.babies && text.babies(group.babies),
  ].filter(Boolean).join(' · ');
  const selectedSlot = slots.find(slot => slot.time === time && slot.seats >= people);
  const standardTables = Math.ceil(people/4);
  const hasTime = !!selectedSlot;
  const available = (period: Service) => slots.some(slot =>
    serviceOf(slot.time) === period && slot.seats >= people);
  const lastDay=today && nextDay(today,hours.maxDays);
  const outdated = !!liveHours && !!offeredHours && offeredHours.version < liveHours.version;
  // After an interrupted POST our own request may already occupy the last
  // tables. Keep its slot and version so retrying can recover the reference.
  const recovering = contacts && error==='unknown';
  const pauseRefresh = sending || !!reference || recovering;
  const canChoose = recovering || (!outdated && availability === 'ready' && !!date && date >= today && date<=lastDay && !closed(date));
  const dateLabel = date ? longDate.format(dayOf(date)) : text.chooseDate;
  // Keep the seven-day strip in step with the calendar, including across month boundaries.
  const elapsed = today && date > today && date<=lastDay ? (dayOf(date).getTime() - dayOf(today).getTime()) / 86400000 : 0;
  const firstDay = today && nextDay(today, Math.floor(elapsed / 7) * 7);

  useEffect(() => {
    if (liveHours===undefined || today) return;
    const [day] = azores.format(new Date()).split(' ');
    const first=firstAvailableDay(day,liveHours ?? defaultHours);
    setToday(day);
    setFirstOpen(first);
    setDate(dateFromLink(day,nextDay(day,(liveHours ?? defaultHours).maxDays)) ?? first);
  }, [liveHours,today]);

  // Keep the contact fields mounted. Only require a new choice if the old
  // slot no longer fits, or if its duration changed while the form was open.
  const offerLoaded = useEffectEvent((options:Slot[], settings?:ServiceHours) => {
    if (pauseRefresh) return;
    if (settings && liveHours && settings.version<liveHours.version) {
      setAvailability('error');
      return;
    }
    const updated = settings ? {...defaultHours,...settings} : hours;
    if (settings) {
      publishHours(updated);
      setOfferedHours(updated);
    }
    if (offeredHours && offeredHours.version!==updated.version) setHoursChanged(true);
    if (time && (!options.some(s=>s.time===time && s.seats>=people) ||
        (offeredHours && offeredHours.duration!==updated.duration))) {
      setTime('');
      setContacts(false);
      setError('changed');
    }
    setFirstOpen(firstAvailableDay(today,updated));
    setSlots(options);
    setAvailability('ready');
  });

  useEffect(() => {
    if (!api || !today || pauseRefresh) return;
    return watchService(()=>{
      setToday(azores.format(new Date()).slice(0,10));
      setReload(n=>n+1);
    });
  },[today,pauseRefresh]);

  useEffect(() => {
    if (!api || pauseRefresh || !date) return;
    if (date<today || date>lastDay) {
      if (time) setError(date<today ? 'past' : 'changed');
      setTime('');
      setContacts(false);
      setSlots([]);
      return;
    }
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
        offerLoaded(options,settings);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability('error');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [date, today, reload, lastDay, liveHours?.version, pauseRefresh]);

  useEffect(() => {
    if (error) notice.current?.focus();
    else if (contacts || reference) heading.current?.focus();
  }, [contacts, reference, error]);

  // Prefer a bookable service while preserving the visitor's choice where possible.
  const otherService = service === 'lunch' ? 'dinner' : 'lunch';
  const period = !available(service) && available(otherService) ? otherService : service;

  function changeDay(value: string, refresh = false) {
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    if (value === date && !refresh) return;
    setDate(value);
    setTime('');
    setSlots([]);
    setAvailability('loading');
    setError('');
    setHoursChanged(false);
    const url=new URL(location.href);
    if (url.searchParams.has('date') && value) {
      url.searchParams.set('date',value);
      window.history.replaceState(window.history.state,'',url);
    }
    if (refresh) setReload(n => n + 1);
  }

  function changeWeek(offset: number) {
    const target = nextDay(firstDay, offset * 7);
    const opening=nextOpening(target,hours);
    changeDay(target < firstOpen ? firstOpen : opening>lastDay ? target : opening);
  }

  function changeGroup(kind: keyof Group, value: number) {
    const next = Math.min(48-people+group[kind],Math.max(kind==='adults' ? 1 : 0,value));
    const delta = next-group[kind];
    setGroup({ ...group, [kind]: next });
    if (time && !slots.some(slot => slot.time === time && slot.seats >= people + delta)) {
      setTime('');
      setError({ time });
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
    if (!name) return setError('name');
    if (!/^\+?[\d\s()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
      return setError('phone');
    }
    if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email) || !event.currentTarget.checkValidity()) return setError('email');
    if (`${date} ${time}` <= azores.format(new Date())) {
      changeDay(date, true);
      setContacts(false);
      return setError('past');
    }
    setSending(true);
    setError('');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);
    try {
      const payload = { date, time, people, name, phone, email, language:english?'en':'pt', children: group.children,
        babies: group.babies, chair, message: read('message'),settingsVersion:offeredHours?.version };
      const response = await fetch(`${api}/bookings`, {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({...payload,requestId:requestId(payload)}),
      });
      const result = await response.json();
      if (!response.ok) {
        const reason = serverError(response.status, result.error);
        if (response.status === 409 || reason === 'notice') {
          changeDay(date, true);
          setContacts(false);
        }
        return setError(reason);
      }
      if (!result.id) throw new Error();
      setReference(result.id);
      setExpires(result.expires_at);
      setDecision(result.status || 'pending');
      form.current?.reset();
    } catch {
      setError('unknown');
    } finally {
      window.clearTimeout(timer);
      setSending(false);
    }
  }

  const summary = (
    <dl className={styles.summary}>
      <div><dt>{text.date}</dt><dd>{dateLabel}</dd></div>
      <div><dt>{text.time}</dt><dd>{time ? time+' – '+addMinutes(time,offeredHours?.duration ?? hours.duration) : text.noTime}</dd></div>
      <div><dt>{text.group}</dt><dd>{peopleLabel}
        {(contacts || reference) && <small>{composition}</small>}
        {chair && <small>{text.chair}</small>}
      </dd></div>
    </dl>
  );

  if (reference) return (
    <section id="reservas" className={styles.page}>
      <div className={styles.receipt}>
        <p className={styles.kicker}>{text.decisions[decision]}</p>
        <h1 tabIndex={-1} ref={heading}>{text.received}</h1>
        {decision==='pending' ? <>
          <p>{text.pending}</p>
          {!!expires && <p>{text.expiry} <strong>{new Date(expires*1000).toLocaleString(text.locale,{timeZone:bookingConfig.timezone,dateStyle:'medium',timeStyle:'short'})}</strong> {text.earlier}</p>}
        </> : <p>{decision==='approved' ? text.approved : text.ended}</p>}
        {summary}
        <p>{text.keepReference}</p>
        <Reference value={reference} />
        <p>{text.call} <Telephone />.</p>
        <a className={styles.primary} href={href('../')}>{text.home}</a>
      </div>
    </section>
  );

  return (
    <section className={styles.page} id="reservas" aria-labelledby="booking-title">
      <div className={styles.intro}>
        <div>
          <p className={styles.kicker}>{api && <>{text.step(contacts ? 2 : 1)} · </>}{text.diningRoom}{(offeredHours || liveHours) && <> · {durationText(hours.duration, english)}</>}</p>
          <h1 tabIndex={-1} id="booking-title" ref={heading}>{contacts ? text.contacts : text.title}</h1>
        </div>
        <p>{(offeredHours || liveHours) && <>{daysOpen(hours, english)} · </>}{text.timezone}<br />
          {(offeredHours || liveHours) && <>{hours.lunchStart}–{hours.lunchEnd} &nbsp; / &nbsp; {hours.dinnerStart}–{hours.dinnerEnd}</>}</p>
      </div>

      {!api ? <p className={styles.notice}>{text.offline} <Telephone />.</p> : <>
        {hoursChanged && !error && <p className={styles.notice} role="status">{text.newHours}</p>}
        {contacts && availability==='error' && <p className={styles.notice} role="alert">
          {text.stale} <button type="button" className="text-link" onClick={()=>setReload(n=>n+1)}>{text.retry}</button>
        </p>}
        {error && <p id="booking-error" ref={notice} className={styles.notice} role="alert" tabIndex={-1}>
          {typeof error === 'string' ? text.errors[error] : text.noSeats(error.time)}
        </p>}
        <div className={styles.layout}>
          {!contacts && <div className={styles.options}>
            <div className={styles.dateHead}>
              <h2>{text.visitDay}</h2>
              <div className={styles.calendar}>
                <button type="button" disabled={!today || firstDay === today} aria-label={text.previousWeek}
                  onClick={() => changeWeek(-1)}><Icon name="prev" /></button>
                <input type="date" lang={text.locale} aria-label={text.bookingDate} min={today} max={lastDay} value={date}
                  onChange={event => changeDay(event.target.value)} />
                <button type="button" disabled={!today || nextDay(firstDay,7)>lastDay} aria-label={text.nextWeek}
                  onClick={() => changeWeek(1)}><Icon name="next" /></button>
              </div>
            </div>
            <div className={styles.days} role="group" aria-label={text.chooseDay}>
              {today && Array.from({ length: 7 }, (_, index) => {
                const value = nextDay(firstDay, index);
                if (value.startsWith('+')) return null;
                const day = dayOf(value), unavailable = closed(value) || value < firstOpen || value>lastDay;
                return <button type="button" key={value} disabled={unavailable} aria-pressed={date === value}
                  aria-label={longDate.format(day) + (unavailable ? ', ' + (closed(value) ? text.closed : text.unavailable) : '')}
                  onClick={() => changeDay(value)}>
                  <span>{value === today ? text.today : week[day.getUTCDay()]}</span>
                  <strong>{day.getUTCDate()}</strong>
                  <span>{months[day.getUTCMonth()]}</span>
                </button>;
              })}
            </div>
            <h2>{text.times}</h2>
            <div role="status" className={styles.availability}>
              {!date && today ? text.missingDate
                : date && date < today ? text.pastDate
                : date && date>lastDay ? text.lastDate(longDate.format(dayOf(lastDay)))
                : availability === 'error' ? <>{text.loadFailed} <button type="button" onClick={() => changeDay(date, true)}>{text.retry}</button></>
                : availability === 'loading' || outdated ? text.loading
                : date && closed(date) ? text.closedDay
                : !available(period) ? <>{text.noTimes(peopleLabel)} {nextOpening(nextDay(date),hours)<=lastDay && <button type="button" onClick={() => {
                  changeDay(nextOpening(nextDay(date),hours));
                }}>{text.nextOpening}</button>}</>
                : null}
            </div>
            {canChoose && available(period) && <>
              <div role="group" aria-label={text.service} className={styles.services}>
                {services.map(item => (
                  <button type="button" key={item} aria-pressed={period === item} disabled={!available(item)}
                    onClick={() => { if (period !== item) { setService(item); setTime(''); setError(''); } }}>
                    <ServiceIcon service={item} />{text.services[item]}
                  </button>
                ))}
              </div>
              <div className={styles.times} role="group" aria-label={text.availableTimes(peopleLabel)}>
                {slots.filter(slot => serviceOf(slot.time) === period).map(slot => {
                  const full = slot.seats < people;
                  return <button key={slot.time} type="button" aria-pressed={time === slot.time} disabled={full}
                    onClick={() => { setService(period); setTime(slot.time); setError(''); setHoursChanged(false); }}>
                    <strong>{slot.time}</strong>
                    <span>{full ? text.full : text.freeTables(slot.tables)}</span>
                  </button>;
                })}
              </div>
            </>}
          </div>}

          <form id="furna-contacts" className={styles.contacts} ref={form} noValidate onSubmit={sendRequest} hidden={!contacts}>
            <fieldset disabled={sending || !contacts}>
              <legend>{text.contactLegend}</legend>
              <label>{text.name}<input required name="name" autoComplete="name" maxLength={120}
                aria-invalid={error === 'name'} aria-describedby={error === 'name' ? 'booking-error' : undefined} /></label>
              <label>{text.phone}<input required type="tel" name="phone" autoComplete="tel" maxLength={30}
                aria-invalid={error === 'phone'} aria-describedby={error === 'phone' ? 'booking-error' : undefined} /></label>
              <label>{english?'Email (required)':'Email (obrigatório)'}<input required type="email" name="email" autoComplete="email" maxLength={254}
                aria-invalid={error === 'email'} aria-describedby={error === 'email' ? 'booking-error' : undefined} /></label>
              <label>{text.message}
                <textarea name="message" rows={3} maxLength={2000} placeholder={text.placeholder} />
              </label>
              <p>{text.health} <Telephone/>.</p>
              <p>{text.privacy} <a className="text-link" href={href('../privacidade/')} target="_blank" rel="noreferrer">{text.policy}</a></p>
            </fieldset>
          </form>

          <div className={styles.side}>
            {!contacts && <div className={styles.party}>
              <h2>{text.party}</h2>
              {(Object.keys(guests) as (keyof Group)[]).map(kind => (
                <div className={styles.guest} key={kind}>
                  <span>{guests[kind]}</span>
                  <button type="button" aria-label={`${text.decrease} ${guests[kind].toLowerCase()}`}
                    disabled={group[kind] <= (kind === 'adults' ? 1 : 0)} onClick={() => changeGroup(kind, group[kind]-1)}>−</button>
                  <input aria-label={guests[kind]} inputMode="numeric" type="number" min={kind==='adults'?1:0}
                    max={48-people+group[kind]} value={emptyField===kind?'':group[kind]}
                    onFocus={event=>event.target.select()} onBlur={()=>setEmptyField(undefined)}
                    onChange={event=>{
                      const raw=event.target.value;
                      setEmptyField(raw ? undefined : kind);
                      if (/^\d+$/.test(raw)) changeGroup(kind, Number(raw));
                    }}/>
                  <button type="button" aria-label={`${text.increase} ${guests[kind].toLowerCase()}`}
                    disabled={people >= 48} onClick={() => changeGroup(kind, group[kind]+1)}>+</button>
                </div>
              ))}
              <label className={styles.chair}>
                <input type="checkbox" checked={chair} onChange={event => setChair(event.target.checked)} />
                {text.needChair}
              </label>
            </div>}
            <div className={styles.review}>
              {contacts && <div className={styles.reviewHead}>
                <h2>{text.request}</h2>
                <button type="button" disabled={sending} onClick={editVisit}>{text.edit}</button>
              </div>}
              <div aria-live="polite">{summary}</div>
              {/* Distinct keys prevent the Continue click from submitting the newly visible form. */}
              {people>4 && <div className={styles.arrangement} role="status">
                {!selectedSlot || selectedSlot.seats===selectedSlot.tables*4 ?
                  <><span aria-hidden="true">{Array.from({length:standardTables},(_,i)=><i key={i}/>)}</span>
                    {text.arrangement(standardTables)}</> : text.arrangeWithTeam}
              </div>}
              {contacts ? <button key="send" className={styles.primary} type="submit" form="furna-contacts" disabled={sending || !canChoose || !hasTime}>
                {sending ? text.sending : text.submit}
              </button> : <button key="continue" className={styles.primary} type="button" disabled={!canChoose || !hasTime}
                onClick={() => setContacts(true)}>{time ? text.continue : text.chooseTime}</button>}
              <p>{text.approval}</p>
            </div>
          </div>
        </div>
        <details className={styles.rules}>
          <summary>{text.rules}</summary>
          {text.terms(hours).map((term, index) => <p key={index}>{term}</p>)}
        </details>
        <p className={styles.help}>{text.help} <Telephone />.</p>
      </>}
    </section>
  );
}
