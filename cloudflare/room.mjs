// Schedule calculations are for the restaurant's clock in the Azores.
// Store a duration per visit, so changing the defaults cannot move an existing booking.
const azores = new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores',year:'numeric',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function nowAtFurna() {
  const local = azores.format(new Date());
  return {date:local.slice(0,10),time:local.slice(-5),minute:minute(local.slice(-5))};
}
export const validDay = date => {
  if (typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date+'T12:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===date;
};
const validTime = time => typeof time==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
const minute = time => Number(time.slice(0,2))*60+Number(time.slice(3));
const padded = n => String(n).padStart(2,'0');
const clock = n => padded(Math.floor(n/60))+':'+padded(n%60);
const dayOfWeek = date => new Date(date+'T12:00:00Z').getUTCDay();
const asMinutes = field => '(CAST(substr('+field+',1,2) AS INTEGER)*60+CAST(substr('+field+',4,2) AS INTEGER))';
const validId = id=>typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const bad = send => send(400,{error:'Verifica a data, o horário e os dados do pedido.'});
const conflict = send => send(409,{error:'A reserva ou a disponibilidade mudou. Atualiza a sala e confirma os lugares.'});
const changed = send => send(409,{error:'O horário do restaurante mudou. Atualiza os horários antes de continuar.'});
const settingsSql = 'SELECT version,duration,closedDays,lunchStart,lunchEnd,dinnerStart,dinnerEnd FROM service_settings WHERE slot=1';
export const decodeHours = row => ({...row,closedDays:JSON.parse(row.closedDays)});
export const hoursStatement = db=>db.prepare(settingsSql);
export const hours = async db=>decodeHours(await hoursStatement(db).first());
const openTimes = (date,s,duration=s.duration) => {
  if (s.closedDays.includes(dayOfWeek(date))) return [];
  const times = [];
  for (const [start,end] of [[s.lunchStart,s.lunchEnd],[s.dinnerStart,s.dinnerEnd]]) {
    for (let t=minute(start);t+duration<=minute(end);t+=15) times.push(clock(t));
  }
  return times;
};
export const live = alias => `(${alias}.status='approved' AND coalesce(${alias}.service_state,'') NOT IN ('completed','no_show')
  OR ${alias}.status='pending' AND (${alias}.expires_at IS NULL OR ${alias}.expires_at>unixepoch()))`;
const startOf = alias => `min(${asMinutes(alias+'.time')},coalesce(${alias}.service_start,1440))`;
const endOf = (alias,now) => `max(${asMinutes(alias+'.time')}+${alias}.duration,
  CASE WHEN ${alias}.service_state IN ('arrived','seated') THEN ${now}+1 ELSE 0 END)`;
const overlapped = (a,b,c,d) => a<d && b>c;
const occupied = (row,start,end,now) => {
  const time=minute(row.time);
  return overlapped(start,end,Math.min(time,row.service_start??1440),Math.max(time+row.duration,
    ['arrived','seated'].includes(row.service_state)?now+1:0));
};
const tableSql = 'SELECT t.id,t.seats,p.x,p.y FROM dining_tables t LEFT JOIN table_positions p ON p.table_id=t.id WHERE t.active=1 ORDER BY t.id';

export async function saveHours(db,s,actor,send) {
  if (!s || !Number.isInteger(s.version) || !Array.isArray(s.closedDays) || s.closedDays.length>6 ||
    !s.closedDays.every(n=>Number.isInteger(n)&&n>=0&&n<=6) ||
    !Number.isInteger(s.duration) || s.duration<30 || s.duration>180 || s.duration%15 ||
    ![s.lunchStart,s.lunchEnd,s.dinnerStart,s.dinnerEnd].every(t=>validTime(t)&&minute(t)%15===0) ||
    s.lunchEnd>'16:00' || s.dinnerStart<'16:00' || minute(s.lunchEnd)-minute(s.lunchStart)<s.duration ||
    minute(s.dinnerEnd)-minute(s.dinnerStart)<s.duration) return bad(send);
  const closed = JSON.stringify([...new Set(s.closedDays)].sort());
  const today = nowAtFurna().date;
  const clashes = `SELECT r.date,r.time FROM reservations r WHERE r.date>=? AND ${live('r')} AND
    (CAST(strftime('%w',r.date) AS INTEGER) IN (SELECT value FROM json_each(?)) OR NOT
      ((r.time>=? AND ${asMinutes('r.time')}+r.duration<=?) OR (r.time>=? AND ${asMinutes('r.time')}+r.duration<=?)))`;
  const constraints = [today,closed,s.lunchStart,minute(s.lunchEnd),s.dinnerStart,minute(s.dinnerEnd)];
  const row = await db.prepare(`UPDATE service_settings SET version=version+1,closedDays=?,duration=?,
    lunchStart=?,lunchEnd=?,dinnerStart=?,dinnerEnd=?,changed_by=?
    WHERE slot=1 AND version=? AND NOT EXISTS(${clashes}) RETURNING version`)
    .bind(closed,s.duration,s.lunchStart,s.lunchEnd,s.dinnerStart,s.dinnerEnd,actor,s.version,...constraints).first();
  if (!row) {
    const problem = await db.prepare(clashes+' ORDER BY r.date,r.time LIMIT 1').bind(...constraints).first();
    if (problem) return send(409,{error:'Há uma reserva em '+problem.date.split('-').reverse().join('/')+' às '+problem.time+' fora do novo horário. Reagenda-a primeiro.'});
    return changed(send);
  }
  return send(200,{settings:await hours(db)});
}

export async function availability(db,params,admin,send) {
  const date=params.get('date'), id=admin?params.get('id'):null;
  if (!validDay(date) || (id!==null && !validId(id))) return bad(send);
  const [schedule,tables,visits,blocks,editing] = await db.batch([
    hoursStatement(db),db.prepare('SELECT id,seats FROM dining_tables WHERE active=1 ORDER BY id'),
    db.prepare(`SELECT r.time,r.duration,r.table_ids,r.service_start,r.service_state FROM reservations r
      WHERE r.date=? AND r.id IS NOT ? AND ${live('r')}`).bind(date,id),
    db.prepare('SELECT start,end FROM schedule_blocks WHERE date=?').bind(date),
    db.prepare('SELECT duration FROM reservations WHERE id=?').bind(id)
  ]);
  const settings = decodeHours(schedule.results[0]);
  if (id && !editing.results.length) return conflict(send);
  const duration=editing.results[0]?.duration??settings.duration;
  const now=nowAtFurna();
  const slots=[];
  for (const time of openTimes(date,settings,duration)) {
    if (!admin && date+' '+time<=now.date+' '+now.time) continue;
    const start=minute(time),end=start+duration;
    if (blocks.results.some(b=>overlapped(start,end,minute(b.start),minute(b.end)))) continue;
    const taken = new Set();
    for (const row of visits.results) {
      if (!occupied(row,start,end,date===now.date?now.minute:-1)) continue;
      const ids=JSON.parse(row.table_ids);
      if (!Array.isArray(ids)||ids.some(x=>!Number.isSafeInteger(x))) throw Error('Invalid table assignment');
      for (const id of ids) taken.add(id);
    }
    const free=tables.results.filter(t=>!taken.has(t.id));
    slots.push({time,tables:free.length,seats:free.reduce((n,t)=>n+t.seats,0),
      ...(admin?{availableIds:free.map(t=>t.id)}:{})});
  }
  return send(200,{date,slots,settings,duration});
}

export async function room(db,params,floor,send) {
  const date=params.get('date'),time=params.get('time');
  if (!validDay(date) || (floor && !validTime(time))) return bad(send);
  const filter=floor?live('r'):`(r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch())))`;
  const [schedule,tables,rows]=await db.batch([hoursStatement(db),db.prepare(tableSql),
    db.prepare(`SELECT id,name,time,people,status,table_ids,duration,service_start,service_state
      FROM reservations r WHERE date=? AND ${filter} ORDER BY time,id`).bind(date)]);
  const settings=decodeHours(schedule.results[0]);
  const now=nowAtFurna();
  const bookings=floor?rows.results.filter(r=>occupied(r,minute(time),minute(time)+settings.duration,
    date===now.date?now.minute:-1)):rows.results;
  return send(200,{tables:tables.results,bookings,settings});
}

// Match retries to the original request, including after a lost HTTP response.
// The unique database index arbitrates simultaneous submissions.
async function fingerprint(d) {
  const data = JSON.stringify([d.date,d.time,d.name.trim(),d.phone,d.email,d.people,d.children,d.babies,!!d.chair,d.message]);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function writeBooking(db,d,mode,actor,send,validEmail,validPhone) {
  const edit=mode==='edit',publicForm=mode==='public';
  if (!d || !validDay(d.date) || !validTime(d.time) || !Number.isInteger(d.people) || d.people<1 || d.people>48 ||
      [d.children,d.babies].some(n=>!(edit && n===undefined) && (!Number.isInteger(n)||n<0 || n>47)) ||
      (d.chair!==undefined && typeof d.chair!=='boolean') ||
      (edit?!validId(d.id):(!validEmail(d.email)||!validPhone(d.phone)||typeof d.name!=='string'||!d.name.trim()||
       d.name.length>120||typeof d.message!=='string'||d.message.length>2000||d.children+d.babies>=d.people)) ||
      (d.requestId!==undefined && !validId(d.requestId))) return bad(send);
  const key=!edit && d.requestId?mode+':'+d.requestId:null;
  const hash=key?await fingerprint(d):null;
  const status=publicForm?'pending':'approved';
  async function replay() {
    if (!key) return;
    const saved=await db.prepare('SELECT id,request_hash FROM reservations WHERE request_key=?').bind(key).first();
    if (saved) return saved.request_hash===hash?send(201,{id:saved.id,status}):conflict(send);
  }
  const known=await replay();
  if (known) return known;
  const settings=await hours(db);
  if (d.settingsVersion!==undefined && d.settingsVersion!==settings.version) return changed(send);
  const original = edit?await db.prepare('SELECT duration,children,babies FROM reservations WHERE id=?').bind(d.id).first():null;
  if (edit && !original) return conflict(send);
  const duration=original?.duration??settings.duration;
  const now=nowAtFurna(), start=minute(d.time);
  if (!openTimes(d.date,settings,duration).includes(d.time) || publicForm && d.date+' '+d.time<=now.date+' '+now.time ||
    (d.children??original?.children)+(d.babies??original?.babies)>=d.people) return bad(send);
  // Availability, configuration version, capacity, and assignment are checked
  // in the same write. No SELECT-then-claim race between simultaneous groups.
  const selection=`WITH visit(day,first,last,now,excluded_id,guests) AS (VALUES (?,?,?,?,?,?)),
    free AS (
      SELECT t.id,t.seats FROM dining_tables t,visit v WHERE t.active=1
      AND (SELECT version FROM service_settings WHERE slot=1)=?
      AND NOT EXISTS (SELECT 1 FROM schedule_blocks b WHERE b.date=v.day
        AND ${asMinutes('b.start')}<v.last AND ${asMinutes('b.end')}>v.first)
      AND NOT EXISTS (SELECT 1 FROM reservations r,json_each(r.table_ids) j WHERE r.date=v.day
        AND r.id IS NOT v.excluded_id AND ${live('r')} AND ${startOf('r')}<v.last
        AND ${endOf('r','v.now')}>v.first AND j.value=t.id)
    ),ranked AS (SELECT id,seats,sum(seats) OVER (ORDER BY id) AS cumulative FROM free),
    chosen AS (SELECT id,seats FROM ranked,visit WHERE cumulative-seats<guests)`;
  const args=[d.date,start,start+duration,now.date===d.date?now.minute:-1,edit?d.id:null,d.people,settings.version];
  if (edit) {
    const res=await db.prepare(selection+` UPDATE reservations AS r SET date=?,time=?,people=?,children=coalesce(?,children),
      babies=coalesce(?,babies),chair=coalesce(?,chair),table_ids=(SELECT json_group_array(id) FROM chosen),changed_by=?
      WHERE id=? AND service_state IS NULL AND ${live('r')} AND coalesce(?,children)+coalesce(?,babies)<?
      AND (SELECT coalesce(sum(seats),0) FROM chosen)>=?`)
      .bind(...args,d.date,d.time,d.people,d.children??null,d.babies??null,d.chair===undefined?null:Number(d.chair),
        actor,d.id,d.children??null,d.babies??null,d.people,d.people).run();
    return res.meta.changes?send(200,{ok:true}):conflict(send);
  }
  const id=crypto.randomUUID();
  const res=await db.prepare(selection+` INSERT INTO reservations
    (id,date,time,name,phone,people,children,babies,chair,message,status,table_ids,email,duration,changed_by,request_key,request_hash)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,json_group_array(id),?,?,?,?,? FROM chosen
    HAVING coalesce(sum(seats),0)>=? ON CONFLICT DO NOTHING`)
    .bind(...args,id,d.date,d.time,d.name.trim(),d.phone,d.people,d.children,d.babies,d.chair?1:0,d.message,status,d.email,
      duration,actor,key,hash,d.people).run();
  if (!res.meta.changes) return await replay() || send(409,{error:'Sem mesas suficientes neste horário. Atualiza a disponibilidade.'});
  return send(201,{id,status});
}

const paths = new Map([
  [null,['arrived','seated','no_show']], ['arrived',[null,'seated']], ['seated',['completed','arrived']],
  ['completed',['seated']], ['no_show',[null]],
]);

// The same collision check is used to assign, seat early, or reopen a group.
// A late occupied table remains in use until staff mark the visit complete.
function freeForGroup(tables) {
  return `(SELECT count(*) FROM dining_tables WHERE active=1 AND id IN (SELECT value FROM json_each(${tables})))=json_array_length(${tables})
    AND (SELECT coalesce(sum(seats),0) FROM dining_tables WHERE active=1 AND id IN (SELECT value FROM json_each(${tables})))>=r.people
    AND NOT EXISTS (SELECT 1 FROM reservations other,json_each(other.table_ids) j,span s
      WHERE other.id<>r.id AND other.date=r.date AND ${live('other')}
      AND ${startOf('other')}<s.last AND ${endOf('other','s.now')}>s.first
      AND j.value IN (SELECT value FROM json_each(${tables})))
    AND NOT EXISTS (SELECT 1 FROM schedule_blocks bl,span s WHERE bl.date=r.date
      AND ${asMinutes('bl.start')}<s.last AND ${asMinutes('bl.end')}>s.first)`;
}

export async function service(db,d,actor,send) {
  if (!validId(d?.id) || !paths.get(d.previous)?.includes(d.state)) return bad(send);
  const now=nowAtFurna();
  const present=d.state==='arrived'||d.state==='seated';
  const shouldCheck=d.state==='seated'||d.previous==='no_show';
  const start=present?'coalesce(service_start,?)':'NULL';
  const span=`WITH span AS (SELECT min(${asMinutes('time')},coalesce(${start},1440)) AS first,
    max(${asMinutes('time')}+duration,?) AS last,? AS now FROM reservations WHERE id=?)`;
  const args=shouldCheck?[...(present?[now.minute]:[]),present?now.minute+1:0,now.minute,d.id]:[];
  const result=await db.prepare(`${shouldCheck?span:''} UPDATE reservations AS r
    SET service_state=?,service_start=${start},changed_by=?
    WHERE id=? AND date=? AND status='approved' AND service_state IS ?
    AND (? IS NOT 'no_show' OR time<=?) ${shouldCheck?' AND '+freeForGroup('r.table_ids'):''}`)
    .bind(...args,d.state,...(present?[now.minute]:[]),actor,d.id,now.date,d.previous,d.state,now.time).run();
  if (result.meta.changes) return send(200,{ok:true});
  return send(409,{error:'Confirma a data, o estado e as mesas livres. Só podes registar uma falta a partir da hora da reserva.'});
}

export async function assign(db,d,actor,send) {
  const ids=d?.tableIds;
  if (!validId(d?.id)||!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||id<1)
      || new Set(ids).size!==ids.length) return send(400,{error:'Escolhe mesas válidas, sem duplicados.'});
  const now=nowAtFurna();
  const res=await db.prepare(`WITH params AS (SELECT ? AS ids,CASE WHEN date=? THEN ? ELSE -1 END AS now FROM reservations WHERE id=?),
    span AS (SELECT ${startOf('r')} AS first,${endOf('r','p.now')} AS last,p.now FROM reservations r,params p WHERE r.id=?)
    UPDATE reservations AS r SET table_ids=(SELECT ids FROM params),changed_by=?
    WHERE id=? AND ${live('r')} AND ${freeForGroup('(SELECT ids FROM params)')}`)
    .bind(JSON.stringify(ids),now.date,now.minute,d.id,d.id,actor,d.id).run();
  return res.meta.changes?send(200,{ok:true}):conflict(send);
}

export async function block(db,d,send) {
  if (!validDay(d?.date) || !validTime(d.start)||!validTime(d.end)||d.start>=d.end||
      typeof d.reason!=='string'||d.reason.length>200) return bad(send);
  const now=nowAtFurna(),id=crypto.randomUUID();
  const result=await db.prepare(`INSERT INTO schedule_blocks(id,date,start,end,reason)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM reservations r WHERE date=? AND ${live('r')}
      AND ${startOf('r')}<? AND ${endOf('r','?')}>?)`)
    .bind(id,d.date,d.start,d.end,d.reason,d.date,minute(d.end),d.date===now.date?now.minute:-1,minute(d.start)).run();
  return result.meta.changes?send(201,{id}):send(409,{error:'Existem reservas neste intervalo. Reagenda-as primeiro.'});
}
