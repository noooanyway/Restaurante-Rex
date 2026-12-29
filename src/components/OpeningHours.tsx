'use client';

import { useEffect, useRef, useState } from 'react';
import { bookingConfig } from '@/data/booking';
import { addMinutes, durationText, isClosedDay, type ServiceHours } from '@/data/serviceHours';
import { Icon } from './Icons';
import { useLanguage } from './Language';
import { usePublicHours } from './usePublicHours';
import styles from './OpeningHours.module.css';

const islandDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: bookingConfig.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
});

function Week({ today, hours }: { today: string; hours: ServiceHours }) {
  const { english, href } = useLanguage();
  const [picked, pick] = useState('');
  const locale = english ? 'en-GB' : 'pt-PT';
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'short' });
  const full = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
  // Only the starting calendar date depends on the Azores clock. Advance in UTC across DST changes.
  const days = Array.from({length: 7}, (_, index) => {
    const date = new Date(today + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + index);
    const iso = date.toISOString().slice(0, 10);
    return {
      iso, label: full.format(date), day: date.getUTCDate(), closed: isClosedDay(iso, hours),
      short: index ? weekday.format(date).slice(0, 3) : (english ? 'Today' : 'Hoje'),
    };
  });
  const chosen = days.find(day => day.iso === picked) ?? days[0];
  const withinRange = days.indexOf(chosen) <= hours.maxDays;
  const book = href('./reservas/');
  const periods = [
    { name: english ? 'Lunch' : 'Almoço', start: hours.lunchStart, end: hours.lunchEnd },
    { name: english ? 'Dinner' : 'Jantar', start: hours.dinnerStart, end: hours.dinnerEnd },
  ];

  return <>
    <div className={styles.week} role="group" aria-label={english ? 'Choose a day' : 'Escolher dia'}>
      {days.map(day => <button key={day.iso} type="button" onClick={() => pick(day.iso)}
        aria-label={(day.iso === today ? day.short + ', ' : '') + day.label + (day.closed ? (english ? ', closed' : ', encerrado') : '')}
        aria-pressed={chosen.iso === day.iso} className={day.closed ? styles.closed : undefined}>
        <span>{day.short}</span><b>{day.day}</b>
      </button>)}
    </div>
    <div role="status" aria-atomic="true">
      <h3 className={styles.date}>{chosen.label}</h3>
      {chosen.closed
        ? <p className={styles.closedDay}>{english ? 'Closed on this day. Please choose another date.' : 'Encerrado neste dia. Escolha outra data.'}</p>
        : <div className={styles.periods}>
          {periods.map(({name,start,end}) => <div key={name}>
            <strong>{name}</strong>
            <p>{start} – {end}</p>
            <small>{english ? 'Last seating' : 'Última entrada'} {addMinutes(end,-hours.duration)}</small>
          </div>)}
        </div>}
    </div>
    <p className={styles.note}>{english
      ? 'We allow ' + durationText(hours.duration, true) + ' per booking. Check reservations for available times and special closures.'
      : 'Cada reserva dura ' + durationText(hours.duration) + '. Consulte as reservas para ver as vagas e os encerramentos excecionais.'}</p>
    {!chosen.closed && !withinRange && <p className={styles.note}>
      {english ? 'Bookings are not yet open for this date.' : 'Ainda não é possível reservar para esta data.'}
    </p>}
    <a className={styles.link} href={chosen.closed || !withinRange ? book : book + '&date=' + chosen.iso}>
      {chosen.closed || !withinRange
        ? (english ? 'Check other dates' : 'Consultar outras datas')
        : (english ? 'Check availability' : 'Ver disponibilidade')}
      <Icon name="arrow"/>
    </a>
  </>;
}

export default function OpeningHours() {
  const hours = usePublicHours();
  const { english } = useLanguage();
  const [today, setToday] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    function update() { setToday(islandDate.format(new Date())); }
    update();
    const timer = window.setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return <>
    <button type="button" aria-haspopup="dialog" disabled={!hours || !today}
      onClick={() => dialog.current?.showModal()}>
      <Icon name="clock" size={30}/>
      <span>
        <strong>{english ? 'Today · View week' : 'Hoje · Ver semana'}<Icon name="next" size={16}/></strong>
        {hours && today ? isClosedDay(today, hours)
          ? (english ? 'Closed today' : 'Encerrado hoje')
          : <>{hours.lunchStart} – {hours.lunchEnd} &nbsp; · &nbsp; {hours.dinnerStart} – {hours.dinnerEnd}</>
          : hours === null ? (english ? 'Call to check opening hours' : 'Confirmar por telefone')
          : (english ? 'Checking opening hours…' : 'A consultar horários…')}
      </span>
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="opening-title"
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.content}>
        <button type="button" className={styles.close} onClick={() => dialog.current?.close()}
          aria-label={english ? 'Close opening hours' : 'Fechar horário'}><Icon name="close" size={23}/></button>
        <p className="locality"><span/>{english ? 'Azores time' : 'Hora dos Açores'}</p>
        <h2 id="opening-title">{english ? 'Regular opening hours' : 'Horário habitual'}</h2>
        {hours && today && <Week today={today} hours={hours}/>}
      </div>
    </dialog>
  </>;
}
