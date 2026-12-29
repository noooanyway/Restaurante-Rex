'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { addMinutes, defaultRules, type Rules, daysOpen, durationText, minutes, mondayFirst, validTimes, weekdays, type ServiceHours } from '@/data/serviceHours';
import { message, timeZone, type Call } from './staff';
import StaffIcon from './StaffIcon';
import { notifyHoursChanged } from './usePublicHours';
import './service-settings.css';

type Props = {settings?:ServiceHours;call:Call;refresh:()=>Promise<void>};
type RecordEntry = {actor:string;created_at:number;settings:ServiceHours};
type Configuration = {settings:ServiceHours;history:RecordEntry[];privacy?:{last_run:number;removed:number}|null};
const fields:[keyof Rules,string,number,number][] = [
  ['minNotice','Antecedência mínima (min)',0,1440],
  ['maxDays','Reservar até (dias)',1,365],
  ['pendingHours','Prazo dos pedidos (h)',1,168],
  ['grace','Tolerância de atraso (min)',0,60],
  ['warnAfter','Primeiro aviso (min)',1,120],
  ['urgentAfter','Aviso urgente (min)',2,240],
  ['buffer','Pausa entre grupos (min)',0,60],
  ['retentionDays','Guardar dados (dias)',1,3650],
];
const periods = [
  {name:'Almoço',from:'lunchStart',to:'lunchEnd',min:'00:00',max:'16:00',icon:'lunch'},
  {name:'Jantar',from:'dinnerStart',to:'dinnerEnd',min:'16:00',max:'23:45',icon:'dinner'},
] as const;

function validate(data:ServiceHours) {
  for (const [field,label,min,max] of fields) {
    if (!Number.isInteger(data[field]) || data[field]<min || data[field]>max)
      return label+' deve ficar entre '+min+' e '+max+'.';
  }
  if (data.warnAfter>=data.urgentAfter) return 'O aviso urgente tem de ser posterior ao primeiro aviso.';
  if (data.closedDays.length>=7) return 'Mantém pelo menos um dia de abertura por semana.';
  for (const {name,from,to,min,max} of periods) {
    if (!data[from] || !data[to]) return 'Preenche as horas de abertura e fecho.';
    if (data[from]<min || data[to]>max) return name+' entre as '+min+' e as '+max+'.';
    if (minutes(data[from])%15 || minutes(data[to])%15) return 'Escolhe horários em intervalos de 15 minutos.';
    if (minutes(data[to])-minutes(data[from])<data.duration)
      return 'O período de '+name.toLowerCase()+' deve permitir uma reserva completa de '+durationText(data.duration)+'.';
  }
  return '';
}

function previous(data:ServiceHours) {
  return daysOpen(data)+' · '+data.lunchStart+'–'+data.lunchEnd+' e '+data.dinnerStart+'–'+data.dinnerEnd+' · '+durationText(data.duration);
}

function ServicePreview({form,period,arrivals}:{
  form:ServiceHours;period:typeof periods[number];arrivals:string[];
}) {
  const {name,from,to,icon}=period;
  const [picked,setPicked]=useState('');
  const times=arrivals.filter(time=>time>=form[from] && time<form[to]);
  // Only a valid schedule reaches the preview. Keep the chosen arrival while it still fits.
  const arrival=times.includes(picked)?picked:times[0];
  const departure=addMinutes(arrival,form.duration);
  const next=times.find(time=>minutes(time)>=minutes(departure)+form.buffer);
  const span=minutes(form[to])-minutes(form[from]);
  return <section className="hours-example">
    <h3><StaffIcon name={icon} size={19}/>{name} <span>{form[from]}–{form[to]}</span></h3>
    <p aria-live="polite">{times.length===1 ? 'Uma entrada às '+times[0] :
      <>{times.length} horários de entrada das <strong>{times[0]}</strong> às <strong>{times[times.length-1]}</strong></>}</p>
    <div className="hours-timeline" aria-hidden="true" style={{backgroundSize:15/span*100+'% 100%'}}>
      <span style={{marginLeft:(minutes(arrival)-minutes(form[from]))/span*100+'%',width:form.duration/span*100+'%'}}/>
    </div>
    <div className="hours-example-times">
      <label>Entrada
        <select aria-label={'Simular entrada · '+name} value={arrival} disabled={times.length===1}
          onChange={event=>setPicked(event.target.value)}>
          {times.map(time=><option key={time}>{time}</option>)}
        </select>
      </label>
      <dl aria-live="polite" aria-atomic="true">
        <div><dt>Saída</dt><dd>{departure}</dd></div>
        <div><dt>Próxima entrada</dt><dd>{next ?? 'Sem horário'}</dd></div>
      </dl>
    </div>
  </section>;
}

export default function ServiceSettings({settings,call,refresh}:Props) {
  const [snapshot,setSnapshot] = useState<Configuration>();
  const [draft,setDraft] = useState<ServiceHours>();
  const [attempt,setAttempt] = useState(0);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [note,setNote] = useState('');
  const current = snapshot && (!settings || snapshot.settings.version>=settings.version) ? snapshot.settings : settings;
  const form = draft ?? (current && {...defaultRules,...current});

  useEffect(()=>{
    let valid=true;
    setLoading(true);
    call('/admin/settings').then(value=>{
      if (valid) setSnapshot(value as Configuration);
    }).catch(err=>{
      if (valid) setError(message(err));
    }).finally(()=>{ if (valid) setLoading(false); });
    return ()=>{valid=false;};
  },[call,attempt,settings?.version]);

  function edit(update:Partial<ServiceHours>) {
    if (form) setDraft({...form,...update});
    setError('');
    setNote('');
  }

  const conflict = !!draft && current?.version!==draft.version;
  const issue = form && validate(form);
  const dirty = !!draft && !!current && (fields.some(([key])=>draft[key]!==current[key]) || draft.duration!==current.duration ||
    draft.closedDays.join()!==current.closedDays.join() ||
    periods.some(({from,to})=>draft[from]!==current[from] || draft[to]!==current[to]));

  async function submit(event:FormEvent) {
    event.preventDefault();
    if (!draft || !dirty || conflict || busy || issue) return;
    const shorter=current && draft.retentionDays<current.retentionDays;
    const warning=shorter?'\n\nAtenção! Ao reduzir o prazo, as reservas com mais de '+draft.retentionDays+' dias e o respetivo histórico serão apagados na próxima limpeza. Esta ação é irreversível na base ativa.':'';
    if (!window.confirm('Guardar horário e regras?\n\n'+previous(draft)+warning)) return;
    setBusy(true);
    setError('');
    setNote('');
    try {
      const result = await call('/admin/settings','PATCH',draft) as {settings:ServiceHours};
      notifyHoursChanged(result.settings.version);
      setDraft(undefined);
      setSnapshot({settings:result.settings,history:[]});
      setNote('Horário publicado. As reservas existentes mantêm a sua duração.');
      try {await refresh();}
      catch {setNote('Horário publicado. Atualiza o painel para veres os novos dados.');}
    } catch (err) {
      setError(message(err));
    } finally {
      setAttempt(v=>v+1);
      setBusy(false);
    }
  }

  if (!form) return loading ? <p role="status">A consultar horário…</p> :
    <p className="admin-alert" role="alert">{error} <button className="staff-text" onClick={()=>setAttempt(v=>v+1)}>Tentar de novo</button></p>;
  const arrivals = issue ? [] : validTimes(form);
  return <section className="service-settings">
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="hours-sheet">
        <div>
          <h2>Dias de abertura</h2>
          <p>Escolhe os dias em que a Furna recebe reservas todas as semanas.</p>
        </div>
        <div className="hours-days" role="group" aria-label="Dias de abertura">
          {mondayFirst.map(day=>{
            const open=!form.closedDays.includes(day);
            return <button type="button" className="staff-outline" key={day} aria-pressed={open} aria-label={weekdays[day]}
              onClick={()=>edit({closedDays:open ? [...form.closedDays,day].sort() : form.closedDays.filter(value=>value!==day)})}>
              <strong>{weekdays[day].slice(0,3)}</strong><span>{open?'Aberto':'Fechado'}</span>
            </button>;
          })}
        </div>
        <small>Para encerrar numa data específica ou durante um evento, usa Bloqueios.</small>
        <div className="hours-periods">
          {periods.map(({name,from,to,min,max,icon})=>
            <div className="hours-period" key={from}>
              <h3><StaffIcon name={icon}/>{name}</h3>
              <div>
                <label>Abertura<input aria-label={'Abertura · '+name} type="time" min={min} max={max} step={900} required
                  value={form[from]} onChange={e=>edit({[from]:e.target.value})}/></label>
                <label>Fecho<input aria-label={'Fecho · '+name} type="time" min={min} max={max} step={900} required
                  value={form[to]} onChange={e=>edit({[to]:e.target.value})}/></label>
              </div>
            </div>)}
        </div>
        <div className="hours-duration">
          <label>Duração da reserva
            <select value={form.duration} onChange={e=>edit({duration:Number(e.target.value)})}>
              {Array.from({length:11},(_,i)=>30+15*i).map(d=><option key={d} value={d}>{durationText(d)}</option>)}
            </select>
          </label>
          <small>As entradas são de 15 em 15 minutos. A última reserva tem de terminar até ao fecho. Hora dos Açores.</small>
        </div>
      </fieldset>
      {!issue && <section className="hours-preview" aria-label="Simulação do horário">
        <header>
          <h2>{dirty?'Pré-visualização · por guardar':'Horário publicado'}</h2>
          <span aria-live="polite">{daysOpen(form)} · {durationText(form.duration)} por reserva</span>
        </header>
        <div className="hours-examples">
          {periods.map(period=><ServicePreview key={period.from} period={period} form={form} arrivals={arrivals}/>)}
        </div>
        <small>Escolhe uma entrada para ver quando a mesa pode receber outro grupo neste serviço.
          {' '}{form.buffer?'Pausa de '+form.buffer+' min entre grupos.':'Sem pausa adicional.'} A simulação não verifica vagas.</small>
        <small>Reservas online até {form.maxDays} {form.maxDays===1?'dia':'dias'} antes
          {form.minNotice?' · Antecedência mínima de '+durationText(form.minNotice):' · Sem antecedência mínima'}</small>
      </section>}
      <details className="hours-sheet rule-sheet">
        <summary>Regras de reserva <small>Antecedência, avisos e privacidade</small></summary>
        <fieldset disabled={busy}>
          <div className="rule-fields">
            {fields.map(([key,label,min,max])=><label key={key}>{label}
              <input type="number" step={1} min={min} max={max} required
                value={Number.isFinite(form[key]) ? form[key] : ''}
                onChange={event=>edit({[key]:event.target.valueAsNumber})}/>
            </label>)}
          </div>
          <p>Os avisos assinalam pedidos ainda por aprovar. O prazo termina, no máximo, à hora da visita. Se terminar fora do serviço, passa para 30 minutos após a próxima abertura, sem ultrapassar a hora da visita.</p>
          <p>A tolerância gera um aviso. Só a equipa pode assinalar uma falta. A pausa reserva tempo para preparar a mesa entre grupos.</p>
          <p>O prazo de conservação conta a partir da data da visita. A limpeza diária elimina a reserva, os contactos, o histórico e os registos de envio associados na base ativa. As cópias têm prazos próprios.</p>
          <small>{snapshot?.privacy ? 'Última limpeza nos Açores em '+new Date(snapshot.privacy.last_run*1000).toLocaleString('pt-PT',{timeZone,dateStyle:'short',timeStyle:'short'})+' · Registos eliminados nesta execução: '+snapshot.privacy.removed : 'Ainda sem registo da limpeza diária.'}</small>
          {snapshot?.privacy && Date.now()/1000-snapshot.privacy.last_run>36*3600 &&
            <p className="staff-notice" role="alert">A limpeza está em atraso. Pede apoio técnico para verificar a execução na Cloudflare.</p>}
        </fieldset>
      </details>
      {issue && <p role="alert" className="staff-notice">{issue}</p>}
      {conflict && <p className="staff-notice" role="alert">O horário foi alterado noutro dispositivo. Descarta estas alterações para carregar a versão atual.</p>}
      {error && <p role="alert" className="admin-alert">{error}</p>}
      {note && <p role="status" className="staff-success">{note}</p>}
      <div className="staff-actions">
        <button disabled={busy || !dirty || !!issue || conflict}>{busy?'A publicar…':'Guardar horário'}</button>
        <button type="button" className="staff-outline" disabled={busy || (!dirty && !conflict)}
          onClick={()=>{setDraft(undefined);setError('');setNote('');}}>Descartar alterações</button>
      </div>
    </form>
    <details className="hours-history">
      <summary>Horários anteriores</summary>
      {loading ? <p>A consultar histórico…</p> : !snapshot ?
        <button type="button" className="staff-text" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</button> :
        !snapshot.history.length ? <p>Ainda sem alterações.</p> :
        snapshot.history.map(({created_at,actor,settings:past},index)=>
          <article key={index}>
            <small>{new Date(created_at*1000).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone})} · {actor}</small>
            <p>{previous(past)}</p>
            {past.maxDays!==undefined && <p>Antecedência de {past.minNotice} min até {past.maxDays} dias · Espera de {past.grace} min · Avisos aos {past.warnAfter} e {past.urgentAfter} min · Pendentes até {past.pendingHours} h · Pausa de {past.buffer} min · Dados guardados por {past.retentionDays} dias</p>}
            <button className="staff-outline" type="button" disabled={busy} onClick={()=>{
              edit({...past,version:current?.version});
              setNote('Horário carregado no formulário. Revê os dias e as horas antes de guardar.');
            }}>Usar este horário</button>
          </article>)}
    </details>
  </section>;
}
