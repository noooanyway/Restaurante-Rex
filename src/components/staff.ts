import { addMinutes, type ServiceHours } from '../data/serviceHours';

export const states = {
  pending: 'Pendente', approved: 'Confirmada', rejected: 'Recusada',
  cancelled: 'Cancelada', expired: 'Expirada',
};
export const serviceStates = {
  arrived: 'Chegou', seated: 'À mesa', completed: 'Concluída', no_show: 'Não compareceu',
};
export type ServiceState = keyof typeof serviceStates;
export const statusLabels = {
  pending: states.pending, approved: states.approved, ...serviceStates,
  rejected: states.rejected, cancelled: states.cancelled, expired: states.expired,
};
export type Booking = {
  id: string; date: string; time: string; name: string; phone: string; email?: string | null;
  people: number; children: number; babies: number; chair: number; message: string;
  status: keyof typeof states; table_ids: string;
  service_state?: ServiceState | null; service_start?: number | null; service_end?: number | null; duration?: number;
  walk_in?: number; created_at?: number | null; expires_at?: number | null;
  mail_language?:'pt'|'en'; customer_note?:string|null; suggested_time?:string|null;
  unread_replies?:number; last_mail_id?:number; mail_id?:number;
  mail_event?:'receipt'|'changed'|'approved'|'rejected'|'cancelled'|'expired'|null;
  mail_state?:string|null; mail_error?:string|null; mail_created_at?:number|null; mail_sent_at?:number|null;
  needs_contact?: number; contacted_by?: string | null; contacted_at?: number | null; contact_channel?: string | null;
};
export type Table = { id: number; seats: number; active: number };
export type Failure = { id: number; reservation_id: string; event: string; attempts: number; state: string; last_error?: string };
export type Block = { start:string; end:string };
export type Snapshot = { emailEnabled?:boolean; mailAuthorizationFailed?:boolean; bookings: Booking[]; tables: Table[]; blocks?: Block[]; deliveryFailures?: Failure[]; truncated?: boolean; settings?: ServiceHours };
export type Call = (path: string, method?: string, data?: object) => Promise<unknown>;
export const message = (error: unknown) => error instanceof Error && !(error instanceof TypeError)
  ? error.message : 'Falha de ligação. Atualiza os dados antes de repetir a ação.';

export const timeZone = 'Atlantic/Azores';
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date());
export const shift = (date: string, delta: number) => {
  const day = new Date(date + 'T12:00:00Z');
  day.setUTCDate(day.getUTCDate() + delta);
  return day.toISOString().slice(0, 10);
};
export const displayDate = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('pt-PT',
  {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone});
export const clock = () => new Date().toLocaleTimeString('pt-PT', { timeZone, hour: '2-digit', minute: '2-digit' });
export const count = (n: number, word: string) => n + ' ' + word + (n === 1 ? '' : 's');
export const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT').trim();
type Status = Pick<Booking,'status'|'service_state'>;
export const bookingStatus = (b: Status) => b.status === 'approved' && b.service_state ? b.service_state : b.status;
export const active = (b: Status) => b.status === 'pending' ||
  (b.status === 'approved' && b.service_state !== 'no_show' && b.service_state !== 'completed');
export const tablesFor = (b: Booking) => {
  const ids: number[] = JSON.parse(b.table_ids || '[]') || [];
  return !ids.length ? 'Sem mesa' : (ids.length === 1 ? 'Mesa ' : 'Mesas ') + ids.join(' + ');
};
export const endTime = (time: string, duration = 60) => addMinutes(time,duration);
export const byVisit = (a: Booking, b: Booking) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.name.localeCompare(b.name);
export function matches(b: Booking, search: string) {
  const query = normalize(search);
  const digits = query.replace(/\D/g, '');
  return !query || [b.name, b.email || '', b.phone, b.id].some(s => normalize(s).includes(query)) ||
    (!!digits && /^[+\d ()-]+$/.test(query) && b.phone.replace(/\D/g, '').includes(digits));
}
