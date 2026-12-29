import { useEffect, useState } from 'react';
import { addMinutes, durationText, type ServiceHours } from '../data/serviceHours';
import { count, message, type Call, type Table } from './staff';
import { useBookingRequestId } from './useBookingRequestId';
import StaffDialog from './StaffDialog';
import { Icon } from './Icons';
import { suggestTables, together } from './tableSuggestion';

type Props = {
  date:string; time:string; limit:number; reason:string; settings:ServiceHours; call:Call;
  preferred?:number; close:()=>void; done:(message:string)=>Promise<void>;
};
type Offer = {availableIds:number[];tables:Table[]};

export default function WalkIn({date,time,limit,reason,settings,call,preferred,close,done}:Props) {
  const requestId = useBookingRequestId();
  const [people,setPeople] = useState(2);
  const [empty,setEmpty] = useState(false);
  const [wanted,setWanted] = useState(settings.duration);
  const [selection,setSelection] = useState<number[]>(preferred?[preferred]:[]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const [response,setResponse] = useState<{key:string;offer?:Offer}>();
  const duration = Math.min(wanted,15*Math.floor(limit/15));
  const key = [date,time,duration,revision].join('/');
  const offer = response?.key===key ? response.offer : undefined;
  const tables = offer?.tables.filter(t=>offer.availableIds.includes(t.id)) ?? [];
  const selected = tables.filter(t=>selection.includes(t.id));
  const seats = selected.reduce((n,t)=>n+t.seats,0);
  const missing = !!offer && selected.length!==selection.length;
  const suggested = offer ? suggestTables(offer.tables, offer.availableIds, people, selection) : [];
  const currentSuggestion = suggested.length===selection.length && suggested.every(id=>selection.includes(id));
  const canSeat = !!offer && !missing && seats>=people && !busy && !reason;

  useEffect(()=>{
    if (reason) return;
    let valid=true;
    async function check() {
      try {
        const offer = await call('/admin/floor?date='+date+'&time='+time+'&duration='+duration) as Offer;
        if (!Array.isArray(offer?.availableIds) || !Array.isArray(offer.tables)) throw Error();
        if (valid) setResponse({key,offer});
      } catch { if (valid) setResponse({key}); }
    }
    void check();
    return ()=>{valid=false;};
  },[call,key,date,duration,time,reason]);

  async function seat() {
    if (!canSeat) return;
    setBusy(true);
    setError('');
    const tableIds = selected.map(t=>t.id);
    const data = {people,duration,tableIds};
    try {
      await call('/admin/walkin','POST',{...data,requestId:requestId(data)});
    } catch (err) {
      setBusy(false);
      setError(message(err));
      setRevision(n=>n+1);
      return;
    }
    await done('Grupo de '+count(people,'pessoa')+' sentado · '+(tableIds.length===1?'Mesa ':'Mesas ')+tableIds.join(' + ')+'.');
  }

  return <StaffDialog title="Sentar sem reserva" close={close} busy={busy}>
    {reason ? <>
      <p className="staff-notice">{reason}</p>
      <p>Para registar uma visita futura, fecha esta janela e escolhe <strong>Nova reserva</strong>.</p>
      <div className="sheet-footer"><button onClick={close}>Voltar ao serviço</button></div>
    </> : <div className="walk-in">
      <p>Entrada agora · <strong>{time} – {addMinutes(time,duration)}</strong> · Sala interior</p>
      <div className="seat-inputs">
        <div role="group" aria-label="Pessoas">
          <strong>Pessoas</strong>
          <div className="person-count">
            <button type="button" className="staff-outline" aria-label="Diminuir pessoas" disabled={busy||people<=1} onClick={()=>setPeople(people-1)}>−</button>
            <input aria-label="Total de pessoas" type="number" inputMode="numeric" min={1} max={48}
              disabled={busy} value={empty?'':people} onFocus={e=>e.target.select()} onBlur={()=>setEmpty(false)}
              onChange={event=>{
                const raw=event.target.value;
                setEmpty(!raw);
                if (/^\d+$/.test(raw)) setPeople(Math.max(1,Math.min(48,Number(raw))));
              }}/>
            <button type="button" className="staff-outline" aria-label="Aumentar pessoas" disabled={busy||people>=48} onClick={()=>setPeople(people+1)}>+</button>
          </div>
        </div>
        <label>Duração
          <select disabled={busy} value={duration} onChange={event=>{setWanted(Number(event.target.value));setSelection([]);}}>
            {Array.from({length:Math.floor(limit/15)-1},(_,i)=>30+15*i).map(value=>
              <option key={value} value={value}>{durationText(value)}</option>)}
          </select>
        </label>
      </div>
      <div>
        <strong>Mesas livres</strong>
        <p>Escolhe uma mesa ou junta várias para este grupo.</p>
        {offer && !!tables.length && (suggested.length
          ? <button className="staff-outline" type="button" disabled={busy || currentSuggestion}
            onClick={()=>{setSelection(suggested); setError('');}}>
            {currentSuggestion ? 'Sugestão selecionada' : 'Usar sugestão'} · {suggested.join(' + ')}
          </button> : <p className="staff-notice" role="status">Não há lugares suficientes para este grupo neste período.</p>)}
      </div>
      {response?.key!==key ? <p role="status">A verificar as mesas…</p> :
        !offer ? <p role="alert" className="admin-alert">Não foi possível consultar a sala. <button className="staff-outline" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></p> :
        !tables.length ? <p className="staff-notice" role="status">Não há mesas livres para este período. Experimenta uma duração mais curta ou consulta a agenda.</p> :
        <div className="seat-grid" role="group" aria-label="Mesas livres">
          {tables.map(t=>{
            const chosen = selection.includes(t.id);
            return <button key={t.id} type="button" disabled={busy} aria-pressed={chosen} className="staff-outline"
              onClick={()=>{
                const valid=selected.map(t=>t.id);
                setSelection(chosen?valid.filter(id=>id!==t.id):[...valid,t.id]);
                setError('');
              }}>
              <span>{chosen&&<Icon name="check" size={15}/>}Mesa {t.id}</span>
              <small>{t.seats===1?'1 lugar':t.seats+' lugares'}</small>
            </button>;
          })}
        </div>}
      {missing && !!tables.length && <p className="staff-notice" role="status">A disponibilidade mudou. Escolhe novamente as mesas para este grupo.</p>}
      {offer && !missing && !together(offer.tables,selection) && <p className="staff-notice">Mesas separadas na planta. Confirma se as podes juntar.</p>}
      {error && <p role="alert" className="admin-alert">{error}</p>}
      <div className="seat-save">
        <strong role="status">{seats===1?'1 lugar':seats+' lugares'} para {count(people,'pessoa')}</strong>
        <button type="button" disabled={!canSeat} onClick={seat}>{busy?'A guardar…':'Sentar grupo'}</button>
      </div>
    </div>}
  </StaffDialog>;
}
