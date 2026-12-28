import { minutes, isClosedDay, type ServiceHours } from '../data/serviceHours';
import { active, type Block, type Booking } from './staff';

type Visit = Pick<Booking,'time'|'duration'|'status'|'service_state'|'service_start'|'service_end'>;
export type Span = { start:number; finish:number };
export const overlaps = (a:Span, b:Span, buffer=0) => a.start < b.finish+buffer && a.finish+buffer > b.start;

export function occupancy(b: Visit, now:number) {
  const start = minutes(b.time);
  const finish = start + (b.duration ?? 60);
  const here = b.service_state==='seated' || b.service_state==='arrived';
  return here ? { start:Math.min(start,b.service_start ?? start), finish:Math.max(finish,now+1) } : {start,finish};
}

// Only the remaining interval changes tables when the group is already here.
export function assignment(b:Visit, now:number) {
  const span = occupancy(b,now);
  if (now>=0 && (b.service_state==='seated' || b.service_state==='arrived')) span.start=now;
  return span;
}

export function cleaning(b:Visit, at:number, buffer:number) {
  return b.service_state==='completed' && b.service_end!=null && b.service_end<=at && at<b.service_end+buffer;
}

export function unavailable(b:Visit, span:Span, now:number, buffer:number) {
  if (active(b)) return overlaps(span,occupancy(b,now),buffer);
  return b.service_state==='completed' && buffer>0 && b.service_end!=null &&
    overlaps(span,{start:b.service_end,finish:b.service_end+buffer});
}

export function serviceWindow(date:string, now:number, settings:ServiceHours, blocks:Block[]=[]) {
  if (isClosedDay(date,settings)) return {limit:0, reason:'Hoje é dia de descanso da Furna.'};
  const periods = [[settings.lunchStart,settings.lunchEnd],[settings.dinnerStart,settings.dinnerEnd]];
  const service = periods.find(([start,end])=>minutes(start)<=now && now<minutes(end));
  if (!service) return {limit:0,reason:'Fora do horário de serviço. Hoje abrimos das '+settings.lunchStart+' às '+settings.lunchEnd+' e das '+settings.dinnerStart+' às '+settings.dinnerEnd+'.'};
  const current = blocks.find(b=>minutes(b.start)<=now && now<minutes(b.end));
  if (current) return {limit:0,reason:'A sala está bloqueada até às '+current.end+'.'};
  const end = Math.min(minutes(service[1]), ...blocks.map(b=>minutes(b.start)).filter(start=>start>now));
  const limit = Math.min(180,end-now);
  return {limit,reason:limit<30 ? 'Faltam menos de 30 minutos para o fecho ou para um bloqueio.' : ''};
}
