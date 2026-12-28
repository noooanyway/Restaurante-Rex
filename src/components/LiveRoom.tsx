import { useEffect, useState, type ReactNode } from 'react';
import { minutes, type ServiceHours } from '../data/serviceHours';
import { active, bookingStatus, byVisit, clock, count, endTime, statusLabels, tablesFor, today, type Block, type Booking, type Call, type Table } from './staff';
import { cleaning, serviceWindow, unavailable } from './roomTime';
import WalkIn from './WalkIn';
import StaffIcon from './StaffIcon';
import './live-room.css';

type Props = {
  visits:Booking[]; all:Booking[]; settings:ServiceHours; call:Call; tables:Table[];
  blocks?:Block[]; print?:ReactNode; refresh:()=>Promise<void>; open:(id:string)=>void; openFloor:(booking:Booking)=>void;
};
type Item = {booking:Booking; title:string; line:string; rank:number; move?:Booking};
type AtTable = Booking & {ids:number[]};
const among = (b:AtTable,t:Table) => b.ids.includes(t.id);
const overdue = (b:Booking,now:number) => now-minutes(b.time)-(b.duration ?? 60);

function warnings(groups:AtTable[],all:Booking[],now:number,settings:ServiceHours) {
  const alerts:Item[]=[];
  for (const b of groups) {
    if (b.status!=='approved') continue;
    const late=now-minutes(b.time);
    if (!b.service_state && late>=settings.grace && late>0) {
      alerts.push({booking:b,title:'Atraso de '+late+' min',line:'Prevista às '+b.time+' · '+tablesFor(b),rank:2});
    }
    if (b.service_state!=='seated') continue;
    const extra=overdue(b,now);
    const next=groups.find(n=>n.id!==b.id && n.time>b.time && n.ids.some(id=>b.ids.includes(id)) && n.service_state!=='seated');
    const until=next ? minutes(next.time)-now : Infinity;
    if (next && until<=15+settings.buffer && (extra>=-15 || until<=settings.buffer)) {
      const shared=next.ids.filter(id=>b.ids.includes(id));
      alerts.push({booking:b,title:'Verificar '+(shared.length===1?'mesa ':'mesas ')+shared.join(' + '),
        line:'A seguir · '+next.name+' às '+next.time+' · '+count(next.people,'pessoa'),rank:0,move:next});
    } else if (extra>=0) {
      alerts.push({booking:b,title:extra===0?'Hora de saída prevista':'Mais '+extra+' min à mesa',
        line:tablesFor(b)+' · Saída prevista às '+endTime(b.time,b.duration),rank:3});
    }
  }
  for (const b of all) {
    if (b.status!=='pending' || !b.created_at || b.date<today()) continue;
    const age=Math.floor((Date.now()/1000-b.created_at)/60);
    if (age<settings.warnAfter) continue;
    const urgent=age>=settings.urgentAfter;
    const wait=age>=60 ? Math.floor(age/60)+' h '+age%60+' min' : age+' min';
    alerts.push({booking:b,title:(urgent?'Urgente · ':'')+'Por aprovar há '+wait,
      line:(b.date===today()?'Hoje':b.date.split('-').reverse().join('/'))+' às '+b.time+' · '+count(b.people,'pessoa'),rank:urgent?1:4});
  }
  return alerts.sort((a,b)=>a.rank-b.rank || byVisit(a.booking,b.booking));
}

export default function LiveRoom({visits,all,settings,call,tables,blocks,refresh,open,openFloor,print}:Props) {
  const [time,setTime]=useState(clock);
  const [show,setShow]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [seat,setSeat]=useState<{preferred?:number}>();
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    const tick=()=>setTime(clock());
    const timer=window.setInterval(tick,10000);
    document.addEventListener('visibilitychange',tick);
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
  },[]);
  useEffect(()=>{
    if (!notice) return;
    const timer=window.setTimeout(()=>setNotice(''),12000);
    return ()=>window.clearTimeout(timer);
  },[notice]);

  const date=today();
  const now=minutes(time);
  const {limit,reason}=serviceWindow(date,now,settings,blocks);
  const groups=visits.filter(active).sort(byVisit).map(b=>({...b,ids:JSON.parse(b.table_ids || '[]') as number[]}));
  const seated=groups.filter(b=>b.service_state==='seated');
  const present=seated.reduce((n,b)=>n+b.people,0);
  const cleaningIds=new Set(visits.filter(b=>cleaning(b,now,settings.buffer)).flatMap(b=>JSON.parse(b.table_ids || '[]') as number[]));
  const arrivals=groups.filter(b=>bookingStatus(b)==='approved' && minutes(b.time)>=now);
  const alerts=warnings(groups,all,now,settings);
  const plan=tables.filter(t=>t.active).map(table=>{
    const assigned=groups.filter(b=>among(b,table));
    const atTable=assigned.find(b=>b.service_state==='seated') ??
      assigned.find(b=>unavailable(b,{start:now,finish:now+1},now,settings.buffer));
    const next=assigned.find(b=>b!==atTable && minutes(b.time)>now);
    const clean=cleaningIds.has(table.id);
    const late=atTable && bookingStatus(atTable)==='approved' && now-minutes(atTable.time)>=settings.grace && now>minutes(atTable.time);
    const state=atTable ? late?'late':bookingStatus(atTable) : clean?'cleaning':'free';
    const label=atTable ? late?'Atrasada':statusLabels[bookingStatus(atTable)] : clean?'Preparação':reason?'Sem grupo':'Livre';
    return {table,atTable,next,state,label};
  });
  const free=plan.filter(p=>p.state==='free').length;
  async function done(text:string) {
    setSeat(undefined);
    try { await refresh();setNotice(text); }
    catch { setNotice(text+' Atualiza o painel para confirmar a ocupação.'); }
  }
  return <section className="live-room" aria-label="Sala agora">
    <div className="live-head">
      <div className="live-figures">
        <span><strong>{time}</strong>Açores</span>
        <span><strong>{present}</strong>{present===1?'pessoa à mesa':'pessoas à mesa'}</span>
        <span><strong>{free} / {plan.length}</strong>{reason?'sem grupo':'mesas livres'}</span>
      </div>
      <div className="live-actions">
        <button className="live-toggle" aria-expanded={show} aria-controls="live-tables" onClick={()=>setShow(!show)}>
          <StaffIcon name="floor" size={17}/>{show?'Ocultar mesas':'Ver mesas'}
        </button>
        <button className="live-seat" onClick={()=>setSeat({})}><StaffIcon name="people" size={18}/>Sentar sem reserva</button>
        {print}
      </div>
    </div>
    {notice && <p className="staff-success" role="status">{notice}</p>}
    <div id="live-tables" hidden={!show}>
      {reason && <p className="room-note">{reason}</p>}
      <div className="live-grid">
        {plan.map(({table,atTable,next,state,label})=>
          <button key={table.id} className={'live-tile '+state}
            disabled={!atTable && (state!=='free' || !!reason) && !next}
            onClick={()=>atTable ? open(atTable.id) : state==='free' && !reason ? setSeat({preferred:table.id}) : next && open(next.id)}>
            <span><strong>Mesa {table.id}</strong> · {label}</span>
            <strong>{atTable ? atTable.name+' · '+count(atTable.people,'pessoa') : table.seats===1?'1 lugar':table.seats+' lugares'}</strong>
            <span>{atTable?atTable.time+' – '+endTime(atTable.time,atTable.duration):' '}</span>
            {next && <span className="tile-next">A seguir · {next.time} · {next.name}</span>}
          </button>)}
      </div>
    </div>
    {alerts.length>0 ? <div className="live-alerts" aria-label="A acompanhar">
      {(expanded?alerts:alerts.slice(0,1)).map(({booking:b,title,line,move,rank})=>
        <div className={'live-warning'+(rank<2?' urgent':'')} key={b.id}>
          <div><strong>{title} · {b.name}</strong><p>{line}</p></div>
          <div className="staff-actions">
            <button className="staff-text" onClick={()=>open(b.id)}>{b.status==='pending'?'Ver pedido':'Ver ficha'}</button>
            {move && <button className="staff-outline" onClick={()=>openFloor(move)}>Mudar próxima mesa</button>}
          </div>
        </div>)}
      {alerts.length>1 && <button className="staff-text" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        {expanded?'Mostrar só o primeiro':'Ver mais '+count(alerts.length-1,'aviso')}
      </button>}
    </div> : arrivals[0] && <button className="live-next" onClick={()=>open(arrivals[0].id)}>
      <StaffIcon name="pending" size={18}/><span>Próxima chegada · <strong>{arrivals[0].time} · {arrivals[0].name}</strong> · {count(arrivals[0].people,'pessoa')} · {tablesFor(arrivals[0])}</span>
    </button>}
    {seat && <WalkIn date={date} time={time} limit={limit} reason={reason} settings={settings} call={call}
      preferred={seat.preferred} close={()=>setSeat(undefined)} done={done}/>}
  </section>;
}
