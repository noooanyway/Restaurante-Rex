'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon, Pico } from './Icons';
import { bookingConfig } from '@/data/booking';
import FloorPlan from './FloorPlan';
import TableAgenda from './TableAgenda';
import ScheduleBlocks from './ScheduleBlocks';
import ReservationHistory from './ReservationHistory';
import './admin.css';

const api = process.env.NEXT_PUBLIC_BOOKING_API || 'https://furna-reservas.badduckstudio.workers.dev';
const mailEvents: Record<string, string> = {
  receipt: 'Receção do pedido', pending: 'Aviso ao restaurante', approved: 'Confirmação',
  rejected: 'Recusa', cancelled: 'Cancelamento', changed: 'Alteração', test: 'Teste',
};
const states = {
  pending: 'Pendente', approved: 'Confirmada', rejected: 'Recusada',
  cancelled: 'Cancelada', expired: 'Expirada',
};
const views = {
  requests: 'Reservas', agenda: 'Agenda por mesa', floor: 'Planta da sala',
  blocks: 'Bloqueios', settings: 'Mesas e lugares', emails: 'Emails', manual: 'Nova reserva',
};
const timeZone = 'Atlantic/Azores';
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date());
const shift = (date: string, delta: number) => {
  const day = new Date(date + 'T12:00:00Z');
  day.setUTCDate(day.getUTCDate() + delta);
  return day.toISOString().slice(0, 10);
};
const displayDate = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('pt-PT',
  { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone });
const clock = () => new Date().toLocaleTimeString('pt-PT', { timeZone, hour: '2-digit', minute: '2-digit' });
const times = [12, 19].flatMap(hour => Array.from({ length: 9 }, (_, i) =>
  `${hour + Math.floor(i / 4)}:${String(i % 4 * 15).padStart(2, '0')}`));
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT').trim();
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

type View = keyof typeof views;
type Booking = {
  id: string; date: string; time: string; name: string; phone: string; email?: string | null;
  people: number; children: number; babies: number; chair: number; message: string;
  status: keyof typeof states; table_ids: string;
};
type Table = { id: number; seats: number; active: number };
type Failure = { id: number; reservation_id: string; event: string; attempts: number; state: string; last_error?: string };
type Snapshot = { bookings: Booking[]; tables: Table[]; deliveryFailures?: Failure[] };
type Save = (path: string, method: string, values: object, success: string, after?: () => void) => Promise<void>;
type Call = (path: string, method?: string, data?: object) => Promise<unknown>;
const message = (error: unknown) => error instanceof Error && !(error instanceof TypeError)
  ? error.message : 'Falha de ligação. Atualiza os dados antes de repetir a ação.';

async function request(path: string, method: string, data?: object, session?: string, expire?: () => void) {
  const response = await fetch(api + path, {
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
  const [session, setSession] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const logout = useCallback((expired = false) => {
    setSession('');
    setError(expired ? 'A sessão expirou. Volta a entrar para continuar.' : '');
  }, []);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const data = await request('/admin/login', 'POST', { password: form.get('password'), code: form.get('code') });
      setSession(data.session);
    } catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }

  if (session) return <Dashboard session={session} logout={logout} />;
  return <main className="admin-page staff-login">
    <div className="staff-box">
      <a className="staff-brand" href="../"><Pico />Furna</a>
      <h1>Gestão de reservas</h1>
      <p>Área privada da equipa</p>
      <form onSubmit={login}>
        <label>Chave de acesso<input type="password" name="password" autoComplete="current-password" required /></label>
        <label>Código da aplicação<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="6 dígitos" required /></label>
        {error && <p role="alert" className="admin-alert">{error}</p>}
        <button disabled={busy}>{busy ? 'A entrar…' : 'Entrar no painel'}</button>
      </form>
      <a className="staff-link" href="../">Voltar ao site</a>
    </div>
  </main>;
}

type EmailCheck = {
  enabled: boolean;
  test: null | { state: string; created_at: number; sent_at: number | null; last_error: string | null };
};

function EmailSettings({call, version, refresh}: {call: Call; version: number; refresh: () => Promise<void>}) {
  const [data, setData] = useState<EmailCheck>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
  const test = data?.test;
  const pending = test?.state === 'queued' || test?.state === 'sending';
  const path = '/admin/email-queue-test';

  useEffect(() => {
    if (sending) return;
    let active = true;
    let timer: number;
    async function read() {
      try {
        const latest = await call(path) as EmailCheck;
        if (!active) return;
        setData(latest);
        setError('');
        if (latest.test?.state === 'queued' || latest.test?.state === 'sending') {
          timer = window.setTimeout(read, 10000);
        } else if (pending) {
          await refresh();
        }
      } catch (err) {
        if (active) setError(message(err));
      }
    }
    void read();
    return () => { active = false; window.clearTimeout(timer); };
  }, [call, pending, refresh, sending, version]);

  async function sendTest() {
    setSending(true);
    setSendError('');
    try {
      setData(await call(path, 'POST') as EmailCheck);
    } catch (err) { setSendError(message(err)); }
    finally { setSending(false); }
  }

  return <section className="staff-email" aria-labelledby="email-title">
    <h2 id="email-title">Emails automáticos</h2>
    <p>O teste segue o mesmo percurso que os avisos de reserva. Só envia uma mensagem para <strong>furna.restaurante00@gmail.com</strong> e não ocupa uma mesa.</p>
    <div className="staff-result" aria-live="polite">
      {data && !data.enabled && <p className="admin-alert">Os envios estão desativados na Cloudflare.</p>}
      {data && !test && <p>Ainda não há registo de testes.</p>}
      {test && <div className="staff-email-status">
        <strong>Último teste · {new Date(test.created_at * 1000).toLocaleString('pt-PT', {dateStyle:'medium', timeStyle:'short', timeZone})} (Açores)</strong>
        {pending ? <p>A aguardar o envio automático. O resultado aparece aqui dentro de um a dois minutos.</p>
          : test.state === 'sent' ? <p role="status">O Gmail aceitou o envio. Confirma se recebeste a mensagem na caixa da Furna, incluindo o spam.</p>
          : <p className="admin-alert">{test.last_error || 'Não foi possível confirmar o envio. Verifica a caixa da Furna.'}</p>}
      </div>}
      {(sendError || error) && <p role="alert" className="admin-alert">{sendError || error}</p>}
    </div>
    <button type="button" disabled={!data?.enabled || sending || pending} onClick={sendTest}>
      {sending ? 'A pedir o teste…' : pending ? 'Teste em curso…' : 'Enviar email de teste'}
    </button>
    <div className="staff-group">
      <h3>Quem recebe os avisos com o Gmail ativo?</h3>
      <p>Quando chega um pedido pelo site, a Furna recebe um aviso e o cliente recebe um comprovativo do pedido. A mesa fica pendente até à aprovação.</p>
      <p>Ao aprovar, recusar ou cancelar, o sistema envia a decisão ao cliente. Nas reservas criadas por telefone, confirma a marcação durante a chamada.</p>
    </div>
  </section>;
}

function Dashboard({session, logout}: {session: string; logout: (expired?: boolean) => void}) {
  const [view, setView] = useState<View>('requests');
  const [date, setDate] = useState(today);
  const [allDays, setAllDays] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [service, setService] = useState('all');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [updated, setUpdated] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [highlight, setHighlight] = useState('');
  const [floorStart, setFloorStart] = useState<{time: string; id: string}>();
  const result = useRef<HTMLDivElement>(null);
  const call: Call = useCallback((path, method = 'GET', data) =>
    request(path, method, data, session, () => logout(true)), [session, logout]);

  const refresh = useCallback(async () => {
    const data = await call('/admin') as Snapshot;
    setSnapshot(data);
    setVersion(v => v + 1);
    setUpdated(clock());
    setError('');
  }, [call]);

  const reload = useCallback(async () => {
    setBusy(true);
    setNotice('');
    try { await refresh(); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }, [refresh]);

  useEffect(() => {
    void reload();
    const timeout = window.setTimeout(() => logout(true), 900_000);
    return () => window.clearTimeout(timeout);
  }, [reload, logout]);

  // Keep the inbox fresh without resetting edits, layout changes or a newer save.
  useEffect(() => {
    if (view !== 'requests' || busy || !snapshot) return;
    let current = true;
    let fetching = false;
    async function checkInbox() {
      if (document.hidden || fetching || document.querySelector('.staff-details')) return;
      fetching = true;
      try {
        const data = await call('/admin') as Snapshot;
        if (current && !document.querySelector('.staff-details')) {
          setSnapshot(data);
          setUpdated(clock());
        }
      } catch {
        if (current) setError('Não foi possível atualizar as reservas. Seleciona Atualizar para tentar de novo.');
      } finally { fetching = false; }
    }
    const timer = window.setInterval(checkInbox, 60_000);
    document.addEventListener('visibilitychange', checkInbox);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkInbox);
    };
  }, [view, busy, snapshot, call]);

  useEffect(() => {
    if (highlight) {
      document.getElementById('reserva-' + highlight)?.focus();
      setHighlight('');
    }
  }, [highlight]);

  const save: Save = async (path, method, values, success, after) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await call(path, method, values);
      after?.();
      setNotice(success);
      try { await refresh(); }
      catch { setError('Alteração guardada. Atualiza o painel para veres os dados mais recentes.'); }
    } catch (err) { setError(message(err)); }
    finally {
      setBusy(false);
      requestAnimationFrame(() => result.current?.scrollIntoView({block: 'nearest'}));
    }
  };
  const { bookings = [], tables = [], deliveryFailures = [] } = snapshot || {};
  const pending = bookings.filter(b => b.status === 'pending');
  const day = bookings.filter(b => b.date === date && ['pending','approved'].includes(b.status));
  const guests = day.reduce((sum, b) => sum + b.people, 0);
  const query = normalize(search);
  const digits = query.replace(/\D/g, '');
  const filtered = bookings.filter(b =>
    (allDays || b.date === date) &&
    (status === 'all' || b.status === status) &&
    (service === 'all' || (service === 'lunch' ? b.time < '17:00' : b.time >= '17:00')) &&
    (!query || [b.name, b.email || '', b.phone, b.id].some(s => normalize(s).includes(query)) ||
      (digits && /^[+\d ()-]+$/.test(query) && b.phone.replace(/\D/g, '').includes(digits)))
  ).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  function chooseDate(value: string) {
    if (value) { setDate(value); setAllDays(false); setNotice(''); }
  }
  function showRequests(showAll = false, filter = 'all') {
    setAllDays(showAll);
    setStatus(filter);
    setService('all');
    setSearch('');
    setView('requests');
  }
  const showDate = view !== 'settings' && view !== 'manual' && view !== 'emails';
  const failures = deliveryFailures.filter(f => f.event !== 'test');
  const failedTest = deliveryFailures.find(f => f.event === 'test');
  const multi = view === 'requests' && allDays;
  return <main className="admin-page staff">
    <header className="staff-head">
      <a className="staff-brand" href="../" aria-label="Furna, voltar ao site"><Pico />Furna</a>
      <h1>Gestão de reservas</h1>
      <div className="staff-actions">
        {updated && <small>Atualizado às {updated} · Açores</small>}
        <button className="staff-outline" onClick={reload} disabled={busy}>{busy ? 'A atualizar…' : 'Atualizar'}</button>
        <button className="staff-text" onClick={() => logout()}>Sair</button>
      </div>
    </header>
    {snapshot && <>
      <nav className="staff-nav" aria-label="Gestão">
        {(Object.keys(views) as View[]).map(key => <button type="button" key={key}
          aria-current={view === key ? 'page' : undefined}
          onClick={() => {setView(key); setFloorStart(undefined); setNotice('');}}>{views[key]}</button>)}
      </nav>
      {failedTest && view !== 'emails' && <div className="admin-alert">
        <strong>Último teste de email sem confirmação.</strong> {failedTest.last_error}
        <button className="staff-text" onClick={() => setView('emails')}>Ver emails</button>
      </div>}
      {failures.length > 0 && <details className="admin-alert">
        <summary>Emails por verificar ({failures.length})</summary>
        <p>Confirma no Gmail as entregas incertas antes de contactar o cliente. Em caso de falha, há até cinco tentativas de envio.</p>
        <ul>{failures.map(f => <li key={f.id}>
          {bookings.find(b => b.id === f.reservation_id)?.name || f.reservation_id} · {mailEvents[f.event] || f.event} · {f.state === 'uncertain' || f.state === 'sending' ? 'Entrega incerta' : count(f.attempts, 'tentativa')}
          {f.last_error && <p>{f.last_error}</p>}
          {bookings.some(b => b.id === f.reservation_id) && <button className="staff-text" onClick={() => {showRequests(true); setSearch(f.reservation_id);}}>Ver reserva</button>}
        </li>)}</ul>
      </details>}
      {showDate && <section className="staff-date" aria-label="Data do serviço">
        <div className="staff-date-controls">
          <button className="staff-outline" aria-label="Dia anterior" onClick={() => chooseDate(shift(date, -1))}><Icon name="prev" /></button>
          <input aria-label="Data do serviço" type="date" value={multi ? '' : date} onChange={e => chooseDate(e.target.value)} />
          <button className="staff-outline" aria-label="Dia seguinte" onClick={() => chooseDate(shift(date, 1))}><Icon name="next" /></button>
        </div>
        <div className="staff-date-presets">
          <button aria-pressed={!multi && date === today()} onClick={() => chooseDate(today())}>Hoje</button>
          <button aria-pressed={!multi && date === shift(today(), 1)} onClick={() => chooseDate(shift(today(), 1))}>Amanhã</button>
          {view === 'requests' && <button aria-pressed={multi} onClick={() => setAllDays(true)}>Todas as datas</button>}
        </div>
        <button className="staff-pending" onClick={() => showRequests(true, 'pending')}>
          Pendentes de todas as datas <strong>{pending.length}</strong>
        </button>
      </section>}
    </>}
    <div ref={result} className="staff-result">
      {busy && !snapshot && <p role="status">A carregar as reservas…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert" className="admin-alert">{error}</p>}
    </div>
    {snapshot && <>
      {view === 'requests' && <section>
        <div className="staff-summary">
          <h2>{multi ? 'Todas as datas' : displayDate(date)}</h2>
          {!multi && <p>{count(day.length, 'reserva')} · {count(guests, 'pessoa')} · {day.filter(b => b.status === 'pending').length} por aprovar</p>}
        </div>
        <div className="staff-filters">
          <label>Pesquisar<input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome, email, telefone ou referência" /></label>
          <label>Estado<select value={status} onChange={e => setStatus(e.target.value)}>
            <option value="all">Todos</option>
            {Object.entries(states).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select></label>
          <label>Serviço<select value={service} onChange={e => setService(e.target.value)}>
            <option value="all">Todos</option><option value="lunch">Almoço</option><option value="dinner">Jantar</option>
          </select></label>
          <button className="staff-text" onClick={() => showRequests(allDays)}>Limpar filtros</button>
        </div>
        {bookings.length >= 500 && <p className="admin-alert">A pesquisa e os totais mostram as 500 reservas com datas mais recentes. Consulta a agenda por mesa para verificar um dia específico.</p>}
        <p role="status">{filtered.length ? count(filtered.length, 'resultado') : 'Sem reservas para esta seleção.'}</p>
        {filtered.map(b => <RequestCard key={b.id} booking={b} save={save} call={call} busy={busy}
          onFloor={() => {
            chooseDate(b.date);
            setFloorStart({time: b.time, id: b.id});
            setView('floor');
            requestAnimationFrame(() => document.getElementById('floor-title')?.scrollIntoView({block: 'start'}));
          }}
          onMove={d => {chooseDate(d); showRequests();}} />)}
      </section>}
      {view === 'agenda' && <TableAgenda bookings={bookings} tables={tables} date={date} call={call} version={version}
        onOpen={id => {showRequests(); setHighlight(id);}} />}
      {view === 'floor' && <FloorPlan call={call} version={version} onAssigned={refresh} serviceDate={date} initial={floorStart} />}
      {view === 'blocks' && <ScheduleBlocks call={call} onChanged={refresh} serviceDate={date} version={version} />}
      {view === 'manual' && <section>
        <h2>Reserva por telefone</h2>
        <p>Ao guardar, a mesa fica confirmada. Comunica a confirmação por telefone.</p>
        <form className="staff-form" onSubmit={e => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const values = group(fields);
          void save('/admin/manual', 'POST', {...values, ...contact(fields)}, 'Reserva confirmada e mesas atribuídas.',
            () => {chooseDate(String(values.date)); showRequests();});
        }}>
          <GroupFields date={date} />
          <ContactFields />
          <button disabled={busy}>Guardar reserva confirmada</button>
        </form>
      </section>}
      {view === 'settings' && <TableSettings tables={tables} save={save} busy={busy} />}
      {view === 'emails' && <EmailSettings call={call} version={version} refresh={refresh} />}
    </>}
  </main>;
}

function contact(fields: FormData) {
  return {
    name: fields.get('name'), phone: fields.get('phone'), email: fields.get('email'),
    message: fields.get('message') || '',
  };
}
function group(fields: FormData) {
  const adults = Number(fields.get('adults')), children = Number(fields.get('children')), babies = Number(fields.get('babies'));
  return { date: fields.get('date'), time: fields.get('time'), people: adults + children + babies, children, babies, chair: fields.has('chair') };
}

function GroupFields({date, b}: {date: string; b?: Booking}) {
  const [adults, setAdults] = useState(String(b ? b.people - b.children - b.babies : 2));
  const [children, setChildren] = useState(String(b?.children || 0));
  const [babies, setBabies] = useState(String(b?.babies || 0));
  const total = Number(adults) + Number(children) + Number(babies);
  return <>
    <label>Data<input type="date" name="date" required defaultValue={date} /></label>
    <label>Hora<select name="time" defaultValue={b?.time} required>{times.map(time => <option key={time}>{time}</option>)}</select></label>
    <label>Adultos<input type="number" name="adults" value={adults} min={1} max={Math.max(1, 48 - Number(children) - Number(babies))} onChange={e => setAdults(e.target.value)} required /></label>
    <label>Crianças<input type="number" name="children" value={children} min={0} max={47} onChange={e => setChildren(e.target.value)} required /></label>
    <label>Bebés<input type="number" name="babies" value={babies} min={0} max={47} onChange={e => setBabies(e.target.value)} required /></label>
    <label className="staff-check"><input name="chair" type="checkbox" defaultChecked={!!b?.chair} /> Cadeira de bebé</label>
    <output className="staff-wide">{count(total,'pessoa')} no total{total > 48 && ' · O grupo não pode passar de 48 pessoas.'}</output>
  </>;
}
function ContactFields({b}: {b?: Booking}) {
  return <>
    <label>Nome<input name="name" defaultValue={b?.name} maxLength={120} required /></label>
    <label>Telemóvel<input name="phone" defaultValue={b?.phone} type="tel" maxLength={30} required /></label>
    <label>Email<input name="email" defaultValue={b?.email || ''} type="email" maxLength={254} required /></label>
    <label className="staff-wide">Observações<textarea name="message" defaultValue={b?.message} maxLength={2000} /></label>
  </>;
}

function RequestCard({booking: b, save, call, busy, onMove, onFloor}: {
  booking: Booking; save: Save; call: Call; busy: boolean; onMove: (date: string) => void; onFloor: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const ids: number[] = JSON.parse(b.table_ids || '[]') || [];
  const active = b.status === 'pending' || b.status === 'approved';
  function decide(status: 'approved' | 'cancelled' | 'rejected') {
    const label = {approved: 'Aprovar', cancelled: 'Cancelar', rejected: 'Recusar'}[status];
    if (!window.confirm(`${label} a reserva de ${b.name} para ${displayDate(b.date)}, às ${b.time}?${b.email ? ' Será agendado um email para o cliente.' : ' Avisa o cliente por telefone.'}`)) return;
    void save('/admin/bookings', 'PATCH', {id: b.id, status},
      `Reserva de ${b.name} ${states[status].toLowerCase()}. ${b.email ? 'Email agendado.' : 'Avisa o cliente por telefone.'}`);
  }
  return <article className="staff-request" tabIndex={-1} id={'reserva-' + b.id}
    onFocus={event => { if (event.target === event.currentTarget) setExpanded(true); }}>
    <div className="staff-request-top">
      <div className="staff-time"><strong>{b.time}</strong><span>{displayDate(b.date)}</span></div>
      <div>
        <h3>{b.name}</h3>
        <p>{count(b.people, 'pessoa')} · {active ? <button className="table-shortcut" onClick={onFloor}
          aria-label={`Ver na planta: ${b.name}, mesas ${ids.join(', ')}`}>
          {ids.length ? `${ids.length === 1 ? 'Mesa' : 'Mesas'} ${ids.join(', ')}` : 'Escolher mesa'}
        </button> : ids.length ? `Mesa(s) ${ids.join(', ')}` : 'Sem mesa atribuída'}</p>
        {(b.children || b.babies || b.chair) ? <p>{[
          b.children && count(b.children, 'criança'), b.babies && count(b.babies, 'bebé'), b.chair && 'Cadeira de bebé',
        ].filter(Boolean).join(' · ')}</p> : null}
      </div>
      <span className={`staff-state ${b.status}`}>{states[b.status]}</span>
      <div className="staff-actions">
        <button aria-expanded={expanded} className="staff-outline" onClick={() => setExpanded(!expanded)}>{expanded ? 'Fechar' : 'Detalhes'}</button>
        {b.status === 'pending' && <>
          <button disabled={busy} onClick={() => decide('approved')}>Aprovar</button>
          <button disabled={busy} className="staff-text danger" onClick={() => decide('rejected')}>Recusar</button>
        </>}
      </div>
    </div>
    {b.message && <p className="staff-note"><strong>Observações</strong> · {b.message}</p>}
    {expanded && <div className="staff-details">
      <div className="staff-actions">
        <a href={`tel:${b.phone}`}>{b.phone}</a>
        {b.email && <>
          <a href={`mailto:${b.email}`}>{b.email}</a>
          <a target="_blank" rel="noopener noreferrer" href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(b.email)}&su=${encodeURIComponent('Furna — esclarecimento sobre a reserva ' + b.id)}`}>Pedir esclarecimento no Gmail</a>
        </>}
      </div>
      <p>Referência · {b.id}</p>
      {active && <>
        <details><summary>Alterar contactos ou observações</summary>
          <form className="staff-form" onSubmit={e => {
            e.preventDefault();
            void save('/admin/contact', 'PATCH', {id: b.id, ...contact(new FormData(e.currentTarget))}, 'Contactos guardados.', () => setExpanded(false));
          }}>
            <ContactFields b={b} /><button disabled={busy}>Guardar contactos</button>
          </form>
        </details>
        <details><summary>Alterar data, hora ou grupo</summary>
          <form className="staff-form" onSubmit={e => {
            e.preventDefault();
            const values = group(new FormData(e.currentTarget));
            void save('/admin/edit', 'PATCH', {id: b.id, ...values}, 'Reserva atualizada.', () => {
              setExpanded(false);
              if (values.date !== b.date) onMove(String(values.date));
            });
          }}>
            <GroupFields date={b.date} b={b} />
            <p className="staff-wide">Ao guardar, o sistema volta a atribuir as mesas disponíveis.</p>
            <button disabled={busy}>Guardar alterações</button>
          </form>
        </details>
      </>}
      <ReservationHistory id={b.id} call={call} />
      {b.status === 'approved' && <button className="staff-text danger" disabled={busy} onClick={() => decide('cancelled')}>Cancelar reserva</button>}
    </div>}
  </article>;
}

function TableSettings({tables, save, busy}: {tables: Table[]; save: Save; busy: boolean}) {
  const active = tables.filter(t => t.active);
  const seats = active.reduce((n, t) => n + t.seats, 0);
  const usual = bookingConfig.tables.reduce((n, t) => n + t.seats, 0);
  return <section>
    <h2>Mesas interiores</h2>
    <p>{active.length} mesas ativas · {seats} lugares</p>
    {seats > usual && <p className="admin-alert">
      A sala tem habitualmente {usual} lugares e as reservas online estão a contar com {seats}.
      Confirma se as mesas extra devem ficar ativas.
    </p>}
    <form className="staff-add" onSubmit={e => {
      e.preventDefault();
      void save('/admin/tables', 'POST', {seats: Number(new FormData(e.currentTarget).get('seats'))}, 'Mesa adicionada.');
    }}>
      <label>Lugares da nova mesa<input name="seats" type="number" min={1} max={20} required defaultValue={4} /></label>
      <button disabled={busy}>Adicionar mesa</button>
    </form>
    <div className="staff-tables">{tables.map(t => <form key={`${t.id}-${t.seats}-${t.active}`} onSubmit={e => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      void save('/admin/tables', 'PATCH', {id: t.id, seats: Number(fields.get('seats')), active: fields.has('active')}, `Mesa ${t.id} atualizada.`);
    }}>
      <h3>Mesa {t.id}</h3>
      <label>Lugares<input name="seats" type="number" min={1} max={20} defaultValue={t.seats} required /></label>
      <label className="staff-check"><input type="checkbox" name="active" defaultChecked={!!t.active} /> Ativa</label>
      <button className="staff-outline" disabled={busy}>Guardar</button>
    </form>)}</div>
  </section>;
}
