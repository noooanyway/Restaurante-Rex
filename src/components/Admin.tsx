'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import Brand from './Brand';
import { Icon } from './Icons';
import { Island } from './Engravings';
import StaffIcon from './StaffIcon';
import StaffDialog from './StaffDialog';
import BookingSheet from './BookingSheet';
import type { GroupPlan } from './BookingFields';
import ServiceList, {type ListView} from './ServiceList';
import { StaffEmails, TableSettings } from './StaffSettings';
import FloorPlan from './FloorPlan';
import TableAgenda from './TableAgenda';
import ScheduleBlocks from './ScheduleBlocks';
import { clock, displayDate, message, shift, today, type Booking, type Call, type Snapshot } from './staff';
import { DeviceEntry, OwnerAccess, OwnerFields } from './StaffAccess';
import { useShift, type EndReason, type Login, type Shift } from './useShift';
import { forgetShift, profileChanged, readPage, readShift, rememberPage, rememberShift } from './shiftStorage';
import { BackupHealth, RequestAlerts } from './Operations';
import PrintService from './PrintService';
import ServiceSettings from './ServiceSettings';
import './admin.css';
import './staff-access.css';

const api = process.env.NEXT_PUBLIC_BOOKING_API || 'https://furna-reservas.badduckstudio.workers.dev';

const views = {
  service: 'Serviço do dia', pending: 'Por aprovar', contact: 'Por contactar', all: 'Todas as reservas',
  agenda: 'Agenda por mesa', floor: 'Planta da sala', blocks: 'Bloqueios', settings: 'Mesas e lugares', emails: 'Emails', access: 'Acessos',
  hours:'Horários', backups:'Cópias de segurança',
};
type View = keyof typeof views;
const groups: {name:string; entries:View[]}[] = [
  {name:'Reservas', entries:['service','pending','contact','all']},
  {name:'Sala', entries:['agenda','floor','blocks']},
  {name:'Definições', entries:['hours','settings','emails','access','backups']},
];
const isList = (view: View): view is ListView => ['service','pending','contact','all'].includes(view);
async function request(path: string, method = 'GET', data?: object, session?: string, expire?: () => void) {
  const response = await fetch(api + path, {
    signal: AbortSignal.timeout(20000),
    keepalive: path==='/admin/session/logout'||path==='/admin/session/check',
    method, cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (response.status === 401 && session) expire?.();
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Não foi possível concluir a operação.');
  return result;
}

export default function Admin() {
  const [shift,setShift] = useState<Shift>();
  const [recovery,setRecovery] = useState<'checking'|'unavailable'|'done'>('checking');
  const [retry,setRetry] = useState(0);
  const [useCode,setUseCode] = useState(false);
  const current = useRef('');
  async function enter(data:Login, method:'device'|'code'='device') {
    const started = Date.now();
    const saved = await rememberShift(data.session,data.expiresIn);
    // This preference only chooses which controls to show. It grants no access.
    setUseCode(method==='code');
    try { localStorage.setItem('furna.gestao.metodo',method); } catch { /* Optional. */ }
    current.current = data.session;
    setShift({...data,started,temporary:!saved});
    setInvitation('');
    setError('');
  }
  const [invitation, setInvitation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(()=>{
    const match = /^#convite=(.*)$/.exec(window.location.hash);
    let cancelled = false;
    async function restore() {
      let denied = false;
      try { setUseCode(localStorage.getItem('furna.gestao.metodo')==='code'); } catch { /* Optional. */ }
      try {
        const token = await readShift();
        if (cancelled) return;
        if (token) {
          const started = Date.now();
          const data = await request('/admin/session/check','POST',{activityAge:null},token,()=>{denied=true;});
          if (cancelled) return;
          if (!['admin','owner','manager'].includes(data.role) || (data.role!=='admin' && !data.name) ||
              !Number.isFinite(data.remaining) || !Number.isFinite(data.idleRemaining) ||
              !Number.isFinite(data.idleSeconds)) throw Error('Sessão inválida.');
          if (Math.min(data.remaining,data.idleRemaining)*1000<=Date.now()-started) {
            denied=true;
            throw Error('Sessão expirada.');
          }
          current.current = token;
          setShift({session:token,started,role:data.role,name:data.name ?? undefined,
            expiresIn:data.remaining,idleSeconds:data.idleSeconds,idleRemaining:data.idleRemaining});
        }
        setRecovery('done');
      } catch {
        if (cancelled) return;
        if (!denied) { setRecovery('unavailable'); return; }
        forgetShift();
        setError('A sessão terminou. Volta a entrar para continuar.');
        setRecovery('done');
      }
    }
    if (match) {
      window.history.replaceState(window.history.state,'',window.location.pathname);
      setInvitation(match[1] || 'invalid');
      setRecovery('done');
    } else if (!invitation && !current.current) void restore();

    // Never show a stale dashboard restored from the browser's back/forward cache.
    function hide(event:PageTransitionEvent) {
      if (!event.persisted || !current.current) return;
      current.current = '';
      flushSync(()=>{setShift(undefined);setRecovery('checking');});
    }
    function show(event:PageTransitionEvent) {
      if (event.persisted && !invitation && !current.current) setRetry(n=>n+1);
    }
    function updated(event:StorageEvent) {
      if (!profileChanged(event) || invitation) return;
      current.current='';
      setShift(undefined);
      setRecovery('checking');
      setRetry(n=>n+1);
    }
    window.addEventListener('storage',updated);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',show);
    return ()=>{
      cancelled=true;
      window.removeEventListener('storage',updated);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',show);
    };
  },[retry,invitation]);
  useEffect(()=>{
    if (recovery!=='unavailable') return;
    const retryOnline = ()=>{setRecovery('checking');setRetry(n=>n+1);};
    window.addEventListener('online',retryOnline);
    return ()=>window.removeEventListener('online',retryOnline);
  },[recovery]);
  const logout = useCallback((reason:EndReason='exit')=>{
    if (!shift || current.current!==shift.session) return;
    current.current = '';
    forgetShift();
    try { setUseCode(localStorage.getItem('furna.gestao.metodo')==='code'); } catch { /* Optional. */ }
    setShift(undefined);
    const notices = {
      idle:'Painel bloqueado após 30 minutos sem atividade. Volta a entrar para continuar.',
      limit:'A sessão de 8 horas terminou. Volta a entrar para iniciar outra.',
      ended:'Esta sessão terminou ou o acesso foi retirado. Volta a entrar para continuar.',
      exit:'',
    };
    setError(notices[reason]);
    if (reason!=='ended') void request('/admin/session/logout','POST',{},shift.session).catch(()=>{
      if (reason==='exit' && !current.current) setError('Saíste neste dispositivo. Sem ligação para confirmar o fim da sessão no servidor.');
    });
  },[shift]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const data = await request('/admin/login', 'POST', { password: form.get('password'), code: form.get('code') });
      await enter(data,'code');
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  if (shift) return <Dashboard shift={shift} logout={logout} />;

  return <main className="admin-page staff-login">
    <section className="login-card">
      <div className="login-art">
        <Brand layout="staff" href="../"/>
        <Island/>
        <p>Santo António · Pico, Açores</p>
      </div>
      <div className="login-form">
        <span className="staff-eyebrow">{invitation?'Convite da Furna':'Área privada'}</span>
        <h1>{invitation?'Acesso à equipa':'Gestão de reservas'}</h1>
        {recovery==='checking' ? <p role="status">A verificar a sessão…</p> :
        recovery==='unavailable' ? <div className="device-entry">
          <p role="alert">Não foi possível verificar a sessão. Confirma a ligação à Internet e tenta novamente.</p>
          <button onClick={()=>{setRecovery('checking');setRetry(n=>n+1);}}>Tentar novamente</button>
          <button className="staff-text" onClick={()=>{forgetShift();setRecovery('done');}}>Esquecer sessão neste navegador</button>
        </div> : <>
        {!invitation && useCode ? <form onSubmit={login}>
          <OwnerFields/>
          <button disabled={busy}>{busy ? 'A entrar…' : 'Entrar no painel'}<Icon name="arrow"/></button>
          <small>Para ativares a entrada rápida, abre <strong>Definições → Acessos</strong> depois de entrares.</small>
        </form> : <DeviceEntry call={request} invitation={invitation} busy={busy} setBusy={setBusy} report={setError}
          close={()=>{setInvitation('');setError('');}}
          enter={enter}/>}
        {error && <p role="alert" className="admin-alert">{error}</p>}
        {!invitation && <>
          <button type="button" className="staff-outline switch-login" disabled={busy}
            onClick={()=>{setUseCode(!useCode);setError('');}}>
            <StaffIcon name={useCode?'device':'access'} size={18}/>{useCode?'Usar o dispositivo':'Administrador técnico · Chave e código'}
          </button>
          <p className="profile-hint">Podes fechar e voltar a abrir este separador. A sessão dura até 8 horas e bloqueia após 30 minutos sem atividade. Num computador partilhado, usa <strong>Sair</strong> no fim do turno.</p>
        </>}
        </>}
        <a className="staff-link" href="../">Voltar ao site</a>
      </div>
    </section>
  </main>;
}

function Dashboard({shift:sessionInfo, logout}: {shift:Shift;logout:(reason?:EndReason)=>void}) {
  const {session,role,name} = sessionInfo;
  const manager = role==='manager';
  const technical = role==='admin';
  const [initial] = useState(()=>{
    const saved = readPage();
    const allowed = groups.filter(group=>!manager || !group.entries.includes('access'));
    const view = allowed.flatMap(group=>group.entries).find(key=>key===saved.view) ?? 'service';
    const day = saved.date || '';
    const parsed = new Date(day+'T12:00:00Z');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0,10)===day ? day : today();
    return {view,date};
  });
  const [view, setView] = useState<View>(initial.view);
  const [date, setDate] = useState(initial.date);
  const [query, setQuery] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [updated, setUpdated] = useState('');
  const [disconnected,setDisconnected] = useState(false);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<'menu'|'guide'|'new'|Booking>();
  const [plan, setPlan] = useState<GroupPlan>();
  function startBooking(group?: GroupPlan) {
    setPlan(group);
    setDialog('new');
  }
  const [floorStart, setFloorStart] = useState<{time:string; id:string}>();
  const latest = useRef(0);
  const call: Call = useCallback((path,method='GET',data) =>
    request(path,method,data,session,()=>logout('ended')),[session,logout]);
  const warning = useShift(sessionInfo,call,logout);

  const load = useCallback(async (day: string, silent = false) => {
    const sequence = ++latest.current;
    const data = await call('/admin?date='+day) as Snapshot;
    if (sequence === latest.current) {
      setDate(day);
      setSnapshot(data);
      setUpdated(clock());
      if (!silent) setVersion(v => v+1);
      setError('');
    }
    return data;
  },[call]);
  const refresh = useCallback(async () => { await load(date); },[load,date]);
  useEffect(()=>{
    const connection=()=>setDisconnected(!navigator.onLine);
    connection();
    window.addEventListener('offline',connection);
    window.addEventListener('online',connection);
    return ()=>{
      window.removeEventListener('offline',connection);
      window.removeEventListener('online',connection);
    };
  },[]);
  const reload = useCallback(async (day:string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    setBusy(true);
    setNotice('');
    try { await load(day); setFloorStart(undefined); }
    catch (err) { setError(message(err)); }
    finally {setBusy(false);}
  },[load]);

  useEffect(() => {
    void reload(initial.date);
  },[reload,initial.date]);

  useEffect(()=>{
    if (snapshot) rememberPage(view,date);
  },[view,date,snapshot]);

  // A background read must never reset forms or overwrite a newer action.
  useEffect(() => {
    if (!snapshot || busy || dialog || !isList(view)) return;
    let fetching = false;
    let current = true;
    async function check() {
      if (document.hidden || fetching) return;
      fetching = true;
      try { await load(date,true); }
      catch { if (current) setError('Não foi possível atualizar a lista. Seleciona Atualizar para repetir.'); }
      finally { fetching = false; }
    }
    const timer = window.setInterval(check,view==='service' || view==='pending' ? 20000 : 60000);
    document.addEventListener('visibilitychange',check);
    window.addEventListener('online',check);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange',check);
      window.removeEventListener('online',check);
    };
  },[view,busy,dialog,date,load,snapshot]);

  function navigate(next: View, search = '') {
    setDialog(undefined);
    setView(next);
    setQuery(search);
    setNotice('');
    setFloorStart(undefined);
    window.scrollTo({top:0, behavior:'instant'});
  }
  async function open(id:string) {
    setBusy(true);
    try {
      const result = await call('/admin?id='+encodeURIComponent(id)) as Snapshot;
      if (!result.bookings[0]) throw Error('Não foi possível encontrar a reserva. Atualiza o painel.');
      setDialog(result.bookings[0]);
    } catch (err) { setError(message(err)); }
    finally {setBusy(false);}
  }
  function openFloor(booking:Booking) {
    navigate('floor');
    setDate(booking.date);
    setFloorStart({id:booking.id,time:booking.time});
    if (booking.date !== date) void load(booking.date,true).catch(err=>setError(message(err)));
  }
  async function saved(id:string, day:string) {
    const result = await load(day);
    if (dialog === 'new' || day !== date) setView('service');
    const row=result.bookings.find(b => b.id === id);
    if (row || !result.truncated) return row;
    return (await call('/admin?id='+encodeURIComponent(id)) as Snapshot).bookings[0];
  }
  async function saveTable(path:string, method:string, values:object, feedback:string) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await call(path,method,values);
      setNotice(feedback);
      try { await refresh(); }
      catch {setError('Alteração guardada. Atualiza a lista para confirmar os lugares.');}
    } catch(err) {setError(message(err));}
    finally { setBusy(false); window.scrollTo({top:0}); }
  }

  const {bookings=[], tables=[], deliveryFailures=[]} = snapshot || {};
  const taskCounts = {
    pending: bookings.filter(b=>b.status==='pending' && b.date >= today()).length,
    contact: bookings.filter(b=>b.needs_contact || b.unread_replies).length,
  };
  function navItem(key:View) {
    const badge = key==='pending' || key==='contact' ? taskCounts[key] : 0;
    return <button type="button" key={key} aria-label={views[key]} aria-current={view===key?'page':undefined}
      onClick={()=>navigate(key)}>
      <StaffIcon name={key}/>{views[key]}
      {!!badge && <strong>{badge}</strong>}
      {key==='emails' && !!deliveryFailures.length && <span className="mail-flag" title="Verificar envios"/>}
    </button>;
  }
  const menu = <>
    <nav aria-label="Gestão" className="staff-nav">
      {groups.filter(group=>!manager || !group.entries.includes('access')).map(group=><div key={group.name}>
        <span>{group.name}</span>{group.entries.map(navItem)}
      </div>)}
    </nav>
    <div className="sidebar-bottom">
      <p className="staff-person">{name && <>{name}<br/></>}{technical?'Administrador técnico':manager?'Funcionário':'Proprietário'}</p>
      <button onClick={()=>setDialog('guide')}><StaffIcon name="help"/>Guia rápido</button>
      <button onClick={()=>logout()}><StaffIcon name="exit"/>Sair</button>
    </div>
  </>;
  const waiting = bookings.filter(b=>b.status==='pending' && b.date>=today() && b.created_at)
    .sort((a,b)=>(a.created_at || 0)-(b.created_at || 0));
  const oldest = waiting[0]?.created_at;
  const age = oldest ? Math.floor((Date.now()/1000-oldest)/60) : 0;
  const dateView = ['service','agenda','floor','blocks'].includes(view);
  const title = view === 'service' && date===today() ? 'Serviço de hoje' : views[view];
  return <main className="admin-page staff">
    <aside className="staff-sidebar">
      <Brand layout="staff" href="../"/>
      {menu}
    </aside>
    <div className="staff-main">
      <header className="staff-head">
        <button className="mobile-toggle" aria-label="Menu" onClick={()=>setDialog('menu')}><StaffIcon name="more"/>Menu</button>
        <span className="staff-eyebrow">Gestão de reservas</span>
        <div className="staff-actions">
          {updated && <small>Atualizado às {updated} · Açores</small>}
            <RequestAlerts snapshot={snapshot} call={call} reload={async()=>{await load(date,true);}} disabled={busy||!!dialog}
            list={()=>navigate('pending')} open={open}/>
          <button className="icon-button" aria-label="Atualizar" title="Atualizar" disabled={busy} onClick={()=>reload(date)}><StaffIcon name="refresh"/></button>
          <button className="new-booking" disabled={busy || !snapshot} onClick={()=>startBooking()}><StaffIcon name="plus"/>Nova reserva</button>
        </div>
      </header>
      <div className="staff-work">
        {snapshot && <nav aria-label="Tarefas" className="staff-quick">{(['service','pending','contact'] as const).map(navItem)}</nav>}
        <div className="staff-page-title">
          <h1>{title}</h1>
          {snapshot && dateView && <div className="staff-date" role="group" aria-label="Dia a consultar">
            <button className="staff-outline" aria-pressed={date===today()} disabled={busy} onClick={()=>reload(today())}>Hoje</button>
            <button className="staff-outline" aria-pressed={date===shift(today(),1)} disabled={busy} onClick={()=>reload(shift(today(),1))}>Amanhã</button>
            <div className="staff-calendar">
              <button disabled={busy} aria-label="Dia anterior" onClick={()=>reload(shift(date,-1))}><Icon name="prev"/></button>
              <label><span>{displayDate(date)}<Icon name="calendar" size={17}/></span>
                <input type="date" aria-label="Data do serviço" disabled={busy} value={date}
                  onChange={e=>{if (e.target.value) void reload(e.target.value);}}/>
              </label>
              <button disabled={busy} aria-label="Dia seguinte" onClick={()=>reload(shift(date,1))}><Icon name="next"/></button>
            </div>
          </div>}
        </div>
        {snapshot?.settings && !(view==='service' && date===today()) && age>=snapshot.settings.warnAfter &&
          <p role="status" className="staff-notice">
            <strong>{age>=snapshot.settings.urgentAfter?'Urgente · ':''}Pedido por aprovar há {age<60 ? age+' min' : Math.floor(age/60)+' h '+age%60+' min'}</strong>{' '}
            <button type="button" className="staff-text" onClick={()=>open(waiting[0].id)}>Abrir pedido mais antigo</button>
          </p>}
        {disconnected ? <p role="alert" className="staff-notice shift-warning">
          Sem Internet. {updated && <>Última atualização às {updated} nos Açores. </>}
          Usa a folha impressa e anota as alterações. Quando a ligação voltar, atualiza os dados e confirma cada grupo antes de o registar.
        </p> : warning && <p role="alert" className="staff-notice shift-warning">{warning}</p>}
        {!manager && snapshot && <BackupHealth call={call} details={view==='backups'} show={()=>navigate('backups')} version={version}/>}
        {sessionInfo.temporary && <p role="status" className="staff-notice">O navegador não conseguiu guardar esta sessão. Se recarregares a página, terás de voltar a entrar.</p>}
        {busy && <p role="status" className="staff-loading">A atualizar…</p>}
        {notice && <p role="status" className="staff-success">{notice}</p>}
        {error && <p role="alert" className="admin-alert">{error}</p>}
        {snapshot?.mailAuthorizationFailed && <p className="staff-notice" role="status"><strong>O Gmail precisa de nova autorização.</strong> Até o administrador confirmar o envio, contacta os clientes por telefone e regista cada contacto.</p>}
        {snapshot && <>
          {isList(view) && <ServiceList call={call} refresh={refresh} tables={tables} blocks={snapshot.blocks} startBooking={startBooking}
            print={<PrintService date={date} owner={!manager} updated={updated} bookings={bookings} blocks={snapshot.blocks}/>}
            settings={snapshot.settings} key={view+'-'+date+'-'+query} view={view} date={date} bookings={bookings} truncated={snapshot.truncated}
            open={open} openFloor={openFloor} initialSearch={query} searchAll={q=>navigate('all',q)}/>}
          {view==='agenda' && <TableAgenda settings={snapshot.settings} bookings={bookings} tables={tables} date={date} call={call} version={version} onOpen={open}/>}
          {view==='floor' && <FloorPlan settings={snapshot.settings} call={call} version={version} onAssigned={refresh} serviceDate={date} initial={floorStart} onOpen={open}/>}
          {view==='blocks' && <ScheduleBlocks settings={snapshot.settings} key={date} call={call} onChanged={refresh} serviceDate={date} version={version}/>}
          {!manager && view==='hours' && <ServiceSettings settings={snapshot.settings} call={call} refresh={refresh}/>}
          {!manager && view==='settings' && <TableSettings tables={tables} busy={busy} save={saveTable}/>}
          {!manager && view==='access' && <OwnerAccess technical={technical} call={call} version={version}/>}
          {!manager && view==='emails' && <StaffEmails technical={technical} snapshot={snapshot} open={open} call={call} version={version} refresh={refresh}/>}
          {view==='service' && <button className="staff-text staff-guide-link" onClick={()=>setDialog('guide')}><StaffIcon name="help" size={18}/>Guia rápido da equipa</button>}
        </>}
      </div>
    </div>
    {dialog==='menu' && <StaffDialog title="Menu" close={()=>setDialog(undefined)}><div className="staff-mobile-nav">{menu}</div></StaffDialog>}
    {dialog==='guide' && <StaffDialog title="Guia rápido da equipa" close={()=>setDialog(undefined)}>
      <div className="staff-guide">
        <strong>Ao começar o turno</strong>
        <p>Seleciona Ativar som para testar a campainha. Mantém o painel aberto para ver e ouvir avisos de novos pedidos.</p>
        <p>Antes de abrir, usa Imprimir serviço para preparar a folha de sala. Se ficares sem Internet, anota as alterações e reconcilia a lista quando voltares a ter ligação.</p>
        <p>Confirma a data e as chegadas em Serviço do dia. Os totais contam só pessoas confirmadas. Os pedidos pendentes também ocupam mesas.</p>
        <button className="staff-outline" onClick={()=>navigate('pending')}>Por aprovar · {taskCounts.pending}</button>
        <p>Abre o pedido, lê as notas e verifica as mesas. Aprova ou recusa. Se precisares de esclarecimentos, liga ao cliente antes de decidir.</p>
        <button className="staff-outline" onClick={()=>navigate('contact')}>Por contactar · {taskCounts.contact}</button>
        <p>Confere o estado do email na ficha. Se falhar, liga ao cliente e escolhe Registar contacto. O estado enviado indica que o Gmail aceitou a mensagem.</p>
        <strong>Durante o serviço</strong>
        <p>Um grupo sem marcação? Escolhe Sentar sem reserva, indica as pessoas, a duração e as mesas. A sala mostra as chegadas em atraso e possíveis conflitos com o próximo grupo.</p>
        <p>Abre a reserva do dia e regista a chegada. Quando o grupo se sentar, escolhe Sentar grupo. No fim, usa Concluir e libertar. Só regista uma falta após a hora prevista e depois de confirmares com a equipa.</p>
        <p>Para pedidos por telefone, usa Simular grupo em Serviço do dia. Escolhe as pessoas e a hora para prever quantas mesas vão ser necessárias. Só a gravação da reserva ocupa as mesas.</p>
        <p>Na Planta da sala, escolhe o grupo e usa a sugestão de mesas próximas ou toca nas mesas para juntar ou retirar. Confirma que as consegues juntar fisicamente e escolhe Guardar atribuição. A junção vale só para essa reserva.</p>
        <strong>Ao terminar</strong>
        <p>Confere o que ficou por aprovar ou comunicar. Usa Sair antes de deixares o dispositivo. A sessão dura até 8 horas e bloqueia após 30 minutos sem atividade.</p>
        <a className="staff-link" href="../manual-furna.pdf" target="_blank" rel="noreferrer">Abrir manual ilustrado (PDF)</a>
      </div>
    </StaffDialog>}
    {(dialog==='new'||typeof dialog==='object') && <BookingSheet authorizationFailed={snapshot?.mailAuthorizationFailed} emailEnabled={snapshot?.emailEnabled} settings={snapshot?.settings} actor={name ?? undefined} initial={dialog==='new'?undefined:dialog} date={date} call={call} tables={tables} plan={dialog==='new'?plan:undefined}
      close={()=>setDialog(undefined)} openFloor={openFloor} saved={saved}/>}
  </main>;
}
