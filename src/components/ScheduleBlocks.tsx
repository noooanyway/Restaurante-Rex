'use client';

import {useEffect, useState} from 'react';
import {defaultHours, isClosedDay, type ServiceHours} from '@/data/serviceHours';
type Block = {id: string; start: string; end: string; reason: string};
type Props = {
  call: (path: string, method?: string, data?: object) => Promise<unknown>;
  onChanged: () => Promise<void>; serviceDate: string; version: number; settings?:ServiceHours;
};

export default function ScheduleBlocks({call, onChanged, serviceDate: date, version, settings=defaultHours}: Props) {
  const [blocks, setBlocks] = useState<Block[]>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [start, setStart] = useState(settings.lunchStart);
  const [end, setEnd] = useState(settings.lunchEnd);
  const day = new Date(date + 'T12:00:00Z').toLocaleDateString('pt-PT',{timeZone:'UTC'});
  useEffect(() => {
    setNote('');
    setStart(settings.lunchStart);
    setEnd(settings.lunchEnd);
  }, [date,settings.version,settings.lunchStart,settings.lunchEnd]);
  useEffect(() => {
    let live = true;
    setBlocks(undefined);
    setFailed(false);
    call('/admin/blocks?date=' + date)
      .then(r => {if (live) setBlocks((r as {blocks: Block[]}).blocks);})
      .catch(() => {if (live) setFailed(true);});
    return () => {live = false;};
  }, [call, date, version]);

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setNote('');
    try {
      await action();
      try {await onChanged(); setNote('Alteração guardada para ' + day + '.');}
      catch {setNote('Alteração guardada. Atualiza o painel para veres a lista mais recente.');}
    } catch (error) {setNote(error instanceof Error ? error.message : 'Não foi possível guardar.');}
    finally {setBusy(false);}
  }
  return <section className="staff-blocks">
    <h2>Bloqueios de horários</h2>
    <p>Os bloqueios impedem novos pedidos. Se já houver reservas neste período, é preciso reagendá-las primeiro.</p>
    {isClosedDay(date,settings) && <p className="staff-notice">A Furna já encerra neste dia pelo horário semanal.</p>}
    <form className="staff-form" key={date} onSubmit={e => {
      e.preventDefault();
      const reason = new FormData(e.currentTarget).get('reason');
      if (window.confirm(`Bloquear o dia ${day} das ${start} às ${end}?`))
        void change(() => call('/admin/blocks','POST',{date,start,end,reason}));
    }}>
      <div className="staff-actions staff-wide">
        {[['Almoço', settings.lunchStart, settings.lunchEnd], ['Jantar', settings.dinnerStart, settings.dinnerEnd], ['Dia inteiro', '00:00', '23:59']].map(([label, from, to]) =>
          <button className="staff-outline" type="button" key={label} aria-pressed={start === from && end === to}
            onClick={() => {setStart(from); setEnd(to);}}>{label}</button>)}
      </div>
      <label>Desde<input type="time" value={start} onChange={e => setStart(e.target.value)} required /></label>
      <label>Até<input type="time" value={end} onChange={e => setEnd(e.target.value)} required /></label>
      <label>Motivo (opcional)<input name="reason" maxLength={200} /></label>
      <button disabled={busy || !blocks || start >= end || isClosedDay(date,settings)}>Bloquear período</button>
      {start >= end && <p className="staff-wide">A hora de fim tem de ser posterior à hora de início.</p>}
    </form>
    <p role="status">{note}</p>
    <h3>Bloqueios em {day}</h3>
    {failed ? <p role="alert">Não foi possível carregar os bloqueios. Atualiza o painel.</p>
      : !blocks ? <p>A carregar…</p> : blocks.length === 0 ? <p>Sem bloqueios.</p> :
        blocks.map(b => <div className="block-row" key={b.id}>
          <span>{b.start} – {b.end} {b.reason && `· ${b.reason}`}</span>
          <button className="staff-outline" disabled={busy} onClick={() => {
            if (window.confirm(`Desbloquear ${day}, das ${b.start} às ${b.end}?`))
              void change(() => call('/admin/unblock','POST',{id:b.id}));
          }}>Desbloquear</button>
        </div>)}
  </section>;
}
