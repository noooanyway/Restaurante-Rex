import {useState} from 'react';
import {message, states, timeZone, type Call} from './staff';

type Event = {action: string; actor: string | null; created_at: number};

function actionLabel(action: string) {
  return action.replace(/\b(approved|rejected|cancelled|pending|expired)\b/g, key => states[key as keyof typeof states]);
}

export default function ReservationHistory({id,call}: {id: string; call: Call}) {
  const [events, setEvents] = useState<Event[]>();
  const [error, setError] = useState('');
  async function load() {
    setError('');
    try {
      const data = await call('/admin/history?id='+encodeURIComponent(id)) as {history: Event[]};
      setEvents(data.history);
    } catch (err) { setError(message(err)); }
  }
  return <details className="staff-history" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>Histórico da reserva</summary>
    {error ? <p role="alert">{error}</p> : !events ? <p>A carregar…</p> : !events.length ? <p>Sem alterações registadas.</p> :
      <ol>{events.map((event,i) => <li key={i}>
        <small>{new Date(event.created_at*1000).toLocaleString('pt-PT', {timeZone, dateStyle:'short', timeStyle:'short'})}</small>
        {actionLabel(event.action)}{event.actor && ' · ' + event.actor}
      </li>)}</ol>}
  </details>;
}
