import { useEffect, useRef, useState } from 'react';
import { type Call, type Snapshot, timeZone, today } from './staff';
import StaffIcon from './StaffIcon';
import './operations.css';

type Pending = {id:string;date:string;time:string;people:number};
type AlertProps = {
  call:Call; snapshot?:Snapshot; reload:()=>Promise<void>; open:(id:string)=>void;
  disabled:boolean; list:()=>void;
};

function play(context:AudioContext) {
  for (const [delay,frequency] of [[0,659.25],[0.16,880]]) {
    const tone=context.createOscillator(),level=context.createGain();
    const start=context.currentTime+delay;
    tone.frequency.value=frequency;
    level.gain.setValueAtTime(0.001,start);
    level.gain.exponentialRampToValueAtTime(0.16,start+0.02);
    level.gain.exponentialRampToValueAtTime(0.001,start+0.45);
    tone.connect(level).connect(context.destination);
    tone.start(start);
    tone.stop(start+0.48);
  }
}

// Audio starts only after a gesture on this device. The visual alert is independent.
export function RequestAlerts({call,snapshot,reload,open,disabled,list}:AlertProps) {
  const [sound,setSound]=useState(false);
  const [audioError,setAudioError]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const [arrivals,setArrivals]=useState<Pending[]>([]);
  const audio=useRef<AudioContext|null>(null);
  const initial=useRef<Set<string>|null>(null);
  const latest=useRef({reload,disabled});
  useEffect(()=>{latest.current={reload,disabled};},[reload,disabled]);
  useEffect(()=>()=>{void audio.current?.close();},[]);

  async function toggle(){
    if (sound) {
      setSound(false);
      void audio.current?.close();
      audio.current=null;
      return;
    }
    try {
      audio.current ??= new AudioContext();
      await audio.current.resume();
      play(audio.current);
      setSound(true);
      setAudioError(false);
    } catch {setAudioError(true);}
  }
  useEffect(()=>{
    if (!snapshot) return;
    const pending = new Set(snapshot.bookings.filter(b=>b.status==='pending' && b.date>=today()).map(b=>b.id));
    initial.current ??= pending;
    setArrivals(prev=>prev.filter(item=>pending.has(item.id)));
  },[snapshot]);

  useEffect(()=>{
    if (!initial.current) return;
    let valid=true,fetching=false;
    async function poll() {
      if (fetching || !initial.current) return;
      fetching=true;
      try {
        const {pending} = await call('/admin/alerts') as {pending:Pending[]};
        if (!valid) return;
        const previous=initial.current;
        const next=new Set(pending.map(row=>row.id));
        const fresh=pending.filter(row=>!previous.has(row.id));
        initial.current=next;
        setUnavailable(false);
        setArrivals(rows=>[...fresh,...rows.filter(row=>next.has(row.id))]);
        if (fresh.length && audio.current) {
          if (audio.current.state==='running') play(audio.current);
          else { setAudioError(true);setSound(false); }
        }
        if ((fresh.length||previous.size!==next.size) && !latest.current.disabled)
          await latest.current.reload();
      } catch { if (valid) setUnavailable(true); }
      finally { fetching=false; }
    }
    const timer=window.setInterval(poll,20000);
    function resume(){ if (!document.hidden) void poll(); }
    document.addEventListener('visibilitychange',resume);
    return ()=>{valid=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',resume);};
  },[call,!!snapshot]);
  useEffect(()=>{
    if (!arrivals.length) return;
    const original=document.title;
    document.title='('+arrivals.length+') Novos pedidos · Furna';
    return ()=>{document.title=original;};
  },[arrivals.length]);

  const first=arrivals[0];
  return <div className="staff-alerts">
    <button className="staff-outline bell-switch" type="button" onClick={toggle} aria-pressed={sound}
      aria-label={sound?'Desativar som':'Ativar som'}
      title={sound?'Desativar som dos novos pedidos':'Ativar e testar som dos novos pedidos'}>
      <StaffIcon name="bell" size={18}/>{sound?'Som ativo':'Ativar som'}
    </button>
    {(first||unavailable||audioError) && <div className="arrival-alert" role="status" aria-live="polite">
      {first && <div>
        <div><strong>{arrivals.length>1?arrivals.length+' novos pedidos':'Novo pedido'}</strong>
          <p>{first.date.split('-').reverse().join('/')} · {first.time} · {first.people} {first.people===1?'pessoa':'pessoas'}</p>
        </div>
        <button disabled={disabled} onClick={()=>{
          if (arrivals.length>1) list(); else open(first.id);
          setArrivals([]);
        }}>{arrivals.length>1?'Ver pedidos':'Abrir pedido'}</button>
        <button className="icon-button" aria-label="Dispensar aviso" onClick={()=>setArrivals([])}><StaffIcon name="close"/></button>
      </div>}
      {unavailable && <p>Sem atualização de pedidos. Verifica a ligação e consulta Por aprovar.</p>}
      {audioError && <p>O navegador interrompeu o som. Seleciona Ativar som para tentar de novo.</p>}
    </div>}
  </div>;
}

type Copy = {state:'ok'|'failed'|'late'|'missing'|'unavailable';lastSuccess:number|null;lastAttempt:number|null};
type Health = {local:Copy;remote:Copy;retentionDays:number};
const states={ok:'Verificada',failed:'Execução falhou',late:'Em atraso',missing:'Sem cópia',unavailable:'Sem ligação'};
const stamp=(time:number|null)=>time?new Date(time*1000).toLocaleString('pt-PT',{timeZone,dateStyle:'short',timeStyle:'short'}):'Sem registo';

export function BackupHealth({call,details,show,version}:{call:Call;details:boolean;show:()=>void;version:number}) {
  const [health,setHealth]=useState<Health>();
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let current=true;
    async function load(){
      try {
        const data=await call('/admin/backups') as Health;
        if (!data?.local || !data?.remote) throw Error();
        if (current) {setHealth(data);setError(false);}
      } catch {if(current) setError(true);}
    }
    void load();
    const id=window.setInterval(load,300000);
    return ()=>{current=false;window.clearInterval(id);};
  },[call,retry,details,details?version:0]);
  const problem=error||health&&[health.remote,health.local].some(c=>c.state!=='ok');
  if (!details) return problem?<p role="alert" className="staff-notice">
    {error?'Não foi possível verificar as cópias de segurança.':'Há uma cópia de segurança em falta ou com falha.'}
    <button type="button" className="staff-text" onClick={show}>Ver cópias</button>
  </p>:null;
  return <section className="copy-check">
    {error && <p role="alert" className="admin-alert">A informação pode estar desatualizada. Não foi possível consultar a Cloudflare.</p>}
    {!health && !error && <p role="status">A verificar as cópias…</p>}
    {health && <>
      <div>{(['remote','local'] as const).map(kind=>{
        const item=health[kind];
        return <article key={kind}>
          <div><h2>{kind==='remote'?'Cloudflare':'Computador'}</h2>
            <strong className={item.state==='ok'?'copy-ok':'copy-bad'}>{states[item.state]}</strong></div>
          <small>Última cópia verificada · Açores</small>
          <p>{stamp(item.lastSuccess)}</p>
          <small>Última tentativa · {stamp(item.lastAttempt)}</small>
          <p>{kind==='remote'?'Cópia diária independente do computador. Conservação de '+health.retentionDays+' dias.':'Cópia diária cifrada no perfil Windows do proprietário.'}</p>
          {item.state!=='ok' && <p className="staff-notice">{kind==='local'?'Confirma a ligação e a tarefa FurnaBackup no computador do proprietário.':'Verifica a base de cópias e as execuções agendadas da Cloudflare.'}</p>}
        </article>;
      })}</div>
      <p>Após uma falha, usa a última cópia verificada. O restauro deve ser feito numa base separada e validado antes de substituir os dados em uso.</p>
    </>}
    <button className="staff-outline" onClick={()=>setRetry(n=>n+1)}><StaffIcon name="refresh"/>Verificar novamente</button>
  </section>;
}
