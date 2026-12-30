import { useEffect, useRef, useState } from 'react';
import { message, timeZone, type Call } from './staff';
import StaffIcon from './StaffIcon';

type Role = 'admin'|'owner'|'manager';
type User = {id:string;role:Role;name:string;last_login:number|null};
type Session = {
  id:string;userId:string;role:Role;device:string;started_at:number;expires_at:number;
  last_activity:number;seen_at:number;current:boolean;
};
type Status = {users:User[];sessions:Session[];now:number};
const time = (seconds:number, date=false) => new Date(seconds*1000).toLocaleString('pt-PT',{
  timeZone, dateStyle:date?'short':undefined, timeStyle:date?'short':'medium',
});

export default function SessionList({call,version,account}:{call:Call;version:number;account?:string}) {
  const [status,setStatus] = useState<Status>();
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const sequence = useRef(0);

  useEffect(()=>{
    if (busy) return;
    async function load() {
      if (document.hidden) return;
      const request = ++sequence.current;
      try {
        const result = await call('/admin/sessions') as Status;
        if (sequence.current!==request) return;
        setStatus(result);
        setError('');
      } catch(err) {
        if (sequence.current===request) setError(message(err));
      }
    }
    void load();
    const timer = window.setInterval(load,30000);
    document.addEventListener('visibilitychange',load);
    return ()=>{sequence.current++;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
  },[call,version,account,refresh,busy]);

  async function terminate(person:User,row:Session) {
    if (!window.confirm('Terminar a sessão de '+person.name+' em '+row.device+' iniciada às '+time(row.started_at)+'? A pessoa poderá voltar a entrar com a mesma chave.')) return;
    sequence.current++;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await call('/admin/sessions/end','POST',{id:row.id});
      setStatus(previous=>previous && {...previous,sessions:previous.sessions.filter(s=>s.id!==row.id)});
      setNotice('Sessão terminada. A pessoa mantém o acesso para voltar a entrar.');
    } catch(err) { setNotice('Não foi possível terminar a sessão. '+message(err)); }
    finally { setBusy(false); }
  }

  return <section className="sessions" aria-labelledby="session-title">
    <div className="sessions-top">
      <div>
        <h2 id="session-title">Sessões</h2>
        <small>Até 8 horas por sessão · Bloqueio após 30 minutos de inatividade</small>
      </div>
      <button className="staff-outline" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>
        <StaffIcon name="refresh" size={17}/>Atualizar sessões
      </button>
    </div>
    {notice && <p className="staff-notice" role="status">{notice}</p>}
    {error ? <p className="admin-alert" role="alert">Não foi possível atualizar as sessões. {error}</p>
      : !status ? <p role="status">A consultar sessões…</p>
      : status.users.map(person=>{
        const rows = status.sessions.filter(row=>row.userId===person.id);
        return <div className="session-person" key={person.id}>
          <div className="session-identity">
            <h3>{person.name}</h3>
            <small>{person.role==='manager'?'Funcionário · ':person.role==='owner'?'Proprietário · ':''}{person.last_login?'Última entrada '+time(person.last_login,true):'Ainda sem entradas'}</small>
          </div>
          <div className="session-devices">
            {!rows.length && <span className="session-state">Sem sessão aberta</span>}
            {rows.map(row=>{
              const recent = status.now-row.seen_at<75;
              return <div className="session-device" key={row.id}>
                <div className="session-info">
                  <div><strong>{row.device}</strong>
                    <span className={'session-state'+(recent?' online':'')}>{recent?'Online':'Sem sinal recente'}</span>
                  </div>
                  <small>Entrada às {time(row.started_at)} · Atividade às {time(row.last_activity)}</small>
                  <small>{recent?'Limite da sessão às '+time(row.expires_at):'Último sinal às '+time(row.seen_at)}</small>
                </div>
                {row.current ? <span className="session-current">Esta sessão</span>
                  : <button className="staff-outline danger" disabled={busy}
                    aria-label={'Terminar sessão de '+person.name+' em '+row.device+' das '+time(row.started_at)}
                    onClick={()=>terminate(person,row)}>Terminar sessão</button>}
              </div>;
            })}
          </div>
        </div>;
      })}
    {status && !error && <small className="sessions-note">Atualizado às {time(status.now)} · Açores. Online indica que o painel comunicou nos últimos 75 segundos. A lista atualiza a cada 30 segundos.</small>}
  </section>;
}
