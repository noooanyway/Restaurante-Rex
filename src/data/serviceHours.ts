export const defaultRules = {
  minNotice:60, maxDays:60, grace:15, warnAfter:10, urgentAfter:30,
  buffer:0, pendingHours:24, retentionDays:90,
};
export type Rules = typeof defaultRules;
export type ServiceHours = Rules & {
  closedDays: number[];
  lunchStart: string; lunchEnd: string;
  dinnerStart: string; dinnerEnd: string;
  duration: number;
  version: number;
};

export const defaultHours: ServiceHours = {
  ...defaultRules, closedDays: [1], lunchStart: '12:00', lunchEnd: '15:00',
  dinnerStart: '19:00', dinnerEnd: '22:00', duration: 60, version: 1,
};

export const weekdays = ['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado'];
export const mondayFirst = [1,2,3,4,5,6,0];
export const isClosedDay = (date:string, settings:ServiceHours) =>
  settings.closedDays.includes(new Date(date + 'T12:00:00Z').getUTCDay());
export const minutes = (time:string) => Number(time.slice(0,2))*60 + Number(time.slice(3));
export const addMinutes = (time:string, duration:number) => {
  const end = minutes(time)+duration;
  return String(Math.floor(end/60)).padStart(2,'0') + ':' + String(end%60).padStart(2,'0');
};
export function validTimes(settings:ServiceHours, date?:string) {
  if (date && isClosedDay(date,settings)) return [];
  const result:string[] = [];
  for (const [from,to] of [[settings.lunchStart,settings.lunchEnd],[settings.dinnerStart,settings.dinnerEnd]]) {
    for (let offset=0; offset+settings.duration<=minutes(to)-minutes(from); offset+=15)
      result.push(addMinutes(from,offset));
  }
  return result;
}
export function durationText(value:number, english=false) {
  if (value%60===0) return value===60 ? (english ? '1 hour' : '1 hora') : value/60+(english ? ' hours' : ' horas');
  if (value<60) return value+' min';
  return Math.floor(value/60)+' h '+value%60+' min';
}
export function daysOpen({closedDays}:ServiceHours, english=false) {
  if (!closedDays.length) return english ? 'Every day' : 'Todos os dias';
  const names = english ? ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'] : weekdays;
  const groups:string[] = [];
  let first:number|null = null;
  for (const day of mondayFirst) {
    if (closedDays.includes(day)) continue;
    first ??= day;
    if (day===0 || closedDays.includes((day+1)%7)) {
      groups.push(names[first]+(first===day ? '' : english ? ' to '+names[day] : ' a '+names[day].toLowerCase()));
      first=null;
    }
  }
  return groups.join(' · ');
}
