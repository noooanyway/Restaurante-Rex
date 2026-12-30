import {useEffect, useState} from 'react';
import { bookingConfig } from '@/data/booking';
import { message, timeZone, count, type Call, type Snapshot, type Table } from './staff';
const mailEvents: Record<string, string> = {
  receipt: 'Receção do pedido', pending: 'Aviso ao restaurante', approved: 'Confirmação',
  rejected: 'Recusa', cancelled: 'Cancelamento', changed: 'Alteração', test: 'Teste', message: 'Mensagem da equipa', expired:'Prazo terminado',
};

type Save = (path: string, method: string, values: object, success: string) => Promise<void>;
type EmailCheck = {
  enabled: boolean;
  test: null | { state: string; created_at: number; sent_at: number | null; last_error: string | null };
};

function EmailSettings({technical, call, version, refresh}: {technical:boolean; call: Call; version: number; refresh: () => Promise<void>}) {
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
    {technical ? <p>O teste segue o mesmo percurso que os avisos de reserva. Só envia uma mensagem para <strong>furna.restaurante00@gmail.com</strong> e não ocupa uma mesa.</p>
      : <p>Aqui podes acompanhar o último teste de envio. Para iniciar outro, pede ao administrador técnico.</p>}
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
    {technical && <button type="button" disabled={!data?.enabled || sending || pending} onClick={sendTest}>
      {sending ? 'A pedir o teste…' : pending ? 'Teste em curso…' : 'Enviar email de teste'}
    </button>}
    <div className="staff-group">
      <h3>Quem recebe os avisos com o Gmail ativo?</h3>
      <p>Quando chega um pedido pelo site, a Furna recebe um aviso e o cliente recebe um comprovativo do pedido. A mesa fica pendente até à aprovação.</p>
      <p>O cliente recebe a decisão, um aviso se o pedido expirar e as alterações da visita ou dos contactos. Uma reserva por telefone recebe também a confirmação por email. As notas internas e a distribuição de mesas ficam na gestão.</p>
      <p>Para combinar outra hora sem recusar o pedido, abre a ficha e escolhe «Propor outra hora ou escrever». As respostas pelo link ficam em «Por contactar». Consulta também o Gmail para respostas diretas.</p>
    </div>
  </section>;
}


export function StaffEmails({technical,snapshot,open,call,version,refresh}: {technical:boolean;
  snapshot: Snapshot; open:(id:string)=>void; call:Call; version:number; refresh:()=>Promise<void>;
}) {
  const failures = snapshot.deliveryFailures?.filter(f=>f.event !== 'test') || [];
  return <>
    {failures.length > 0 && <section className="admin-alert">
      <h2>Emails por verificar ({failures.length})</h2>
      <p>Confirma no Gmail as entregas incertas antes de repetir o contacto.</p>
      <ul>{failures.map(f => <li key={f.id}>
        <strong>{snapshot.bookings.find(b=>b.id === f.reservation_id)?.name || f.reservation_id}</strong> · {mailEvents[f.event] || f.event} · {count(f.attempts,'tentativa')}
        {f.last_error && <p>{f.last_error}</p>}
        <button className="staff-text" onClick={()=>open(f.reservation_id)}>Ver reserva</button>
      </li>)}</ul>
    </section>}
    <EmailSettings technical={technical} call={call} version={version} refresh={refresh}/>
  </>;
}

export function TableSettings({tables, save, busy}: {tables: Table[]; save: Save; busy: boolean}) {
  const active = tables.filter(t => t.active);
  const seats = active.reduce((n, t) => n + t.seats, 0);
  const usual = bookingConfig.tables.reduce((n, t) => n + t.seats, 0);
  return <section className="staff-capacity">
    <h2>Mesas interiores</h2>
    <p>{active.length} mesas ativas · {seats} lugares</p>
    {seats > usual && <p className="admin-alert">
      A sala tem habitualmente {usual} lugares e as reservas online estão a contar com {seats}.
      Confirma se as mesas extra devem ficar ativas.
    </p>}
    <form className="staff-add" onSubmit={e => {
      e.preventDefault();
      const seats = Number(new FormData(e.currentTarget).get('seats'));
      if (!window.confirm('Adicionar uma mesa ativa com '+seats+' lugares para todas as datas?')) return;
      void save('/admin/tables', 'POST', {seats}, 'Mesa adicionada.');
    }}>
      <label>Lugares da nova mesa<input name="seats" type="number" min={1} max={20} required defaultValue={4} /></label>
      <button disabled={busy}>Adicionar mesa</button>
    </form>
    <div className="staff-tables">{tables.map(t => <form key={`${t.id}-${t.seats}-${t.active}`} onSubmit={e => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      if (!window.confirm('Guardar a mesa ' + t.id + (fields.has('active') ? ' com ' + fields.get('seats') + ' lugares' : ' como inativa') + ' para todas as datas?')) return;
      void save('/admin/tables', 'PATCH', {id: t.id, seats: Number(fields.get('seats')), active: fields.has('active')}, `Mesa ${t.id} atualizada.`);
    }}>
      <h3>Mesa {t.id}</h3>
      <label>Lugares<input name="seats" type="number" min={1} max={20} defaultValue={t.seats} required /></label>
      <label className="staff-check"><input type="checkbox" name="active" defaultChecked={!!t.active} /> Ativa</label>
      <button className="staff-outline" disabled={busy}>Guardar</button>
    </form>)}</div>
  </section>;
}
