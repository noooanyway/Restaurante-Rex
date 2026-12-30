// Schedule calculations are for the restaurant's clock in the Azores.
// Store a duration per visit, so changing the defaults cannot move an existing booking.
const azores = new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores',year:'numeric',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function nowAtFurna(instant=new Date()) {
  const local = azores.format(instant);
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
const addDays = (date,days) => new Date(Date.parse(date+'T00:00Z')+86400000*days).toISOString().slice(0,10);
const asMinutes = field => '(CAST(substr('+field+',1,2) AS INTEGER)*60+CAST(substr('+field+',4,2) AS INTEGER))';
export const validId = id=>typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const bad = send => send(400,{error:'Verifica a data, o horário e os dados do pedido.'});
const conflict = send => send(409,{error:'A reserva ou a disponibilidade mudou. Atualiza a sala e confirma os lugares.'});
const changed = send => send(409,{error:'O horário do restaurante mudou. Atualiza os horários antes de continuar.'});
const limits = {
  minNotice:[0,1440], maxDays:[1,365], grace:[0,60], warnAfter:[1,120],
  urgentAfter:[2,240], buffer:[0,60], pendingHours:[1,168], retentionDays:[1,3650],
};
const rules = Object.keys(limits);
const settingsSql = 'SELECT version,duration,closedDays,lunchStart,lunchEnd,dinnerStart,dinnerEnd,'+
  rules.join(',')+' FROM service_settings WHERE slot=1';
export const decodeHours = row => ({...row,closedDays:JSON.parse(row.closedDays)});
export const hoursStatement = db=>db.prepare(settingsSql);
export const hours = async db=>decodeHours(await hoursStatement(db).first());
const periods = s=>[[minute(s.lunchStart),minute(s.lunchEnd)],[minute(s.dinnerStart),minute(s.dinnerEnd)]];
const openTimes = (date,s,duration=s.duration) => {
  if (s.closedDays.includes(dayOfWeek(date))) return [];
  const times = [];
  for (const [start,end] of periods(s)) {
    for (let t=start;t+duration<=end;t+=15) times.push(clock(t));
  }
  return times;
};

// UTC and UTC-1 are both used in the Azores. Round-trip through the IANA zone
// to skip nonexistent times and use the first occurrence of an ambiguous time.
function unixAt(date,time) {
  const base=Date.parse(date+'T'+time+'Z');
  for (const ms of [base,base+3600000]) {
    const local=nowAtFurna(ms);
    if (local.date===date && local.time===time) return ms/1000;
  }
  return null;
}
function publicTime(s,date,time,nowMs) {
  const local=nowAtFurna(nowMs);
  if (date<local.date || date>addDays(local.date,s.maxDays)) return false;
  const instant=unixAt(date,time);
  return instant!==null && instant*1000>nowMs && instant*1000>=nowMs+s.minNotice*60000;
}

// Expiry is fixed at creation. When it falls outside service, staff have at
// least 30 minutes after reopening to respond, never beyond the visit itself.
async function deadline(db,s,date,time,created) {
  const visit=unixAt(date,time);
  const due=created+s.pendingHours*3600;
  if (due>=visit) return visit;
  const first=nowAtFurna(due*1000);
  const blocks=(await db.prepare('SELECT date,start,end FROM schedule_blocks WHERE date BETWEEN ? AND ? ORDER BY date,start')
    .bind(first.date,date).all()).results;
  for (let day=first.date;day<=date;day=addDays(day,1)) {
    if (s.closedDays.includes(dayOfWeek(day))) continue;
    for (const [open,close] of periods(s)) {
      let start=open;
      const until=end=>{
        if (end-start<30) return;
        const cutoff=unixAt(day,clock(end));
        const earliest=unixAt(day,clock(start+30));
        if (earliest!==null && cutoff!==null && cutoff>due)
          return Math.min(visit,Math.max(due,earliest));
      };
      for (const block of blocks) {
        if (block.date!==day || minute(block.end)<=start || minute(block.start)>=close) continue;
        const possible=until(minute(block.start));
        if (possible) return possible;
        start=Math.max(start,minute(block.end));
      }
      const possible=until(close);
      if (possible) return possible;
    }
  }
  return visit;
}

export const live = alias => `(${alias}.status='approved' AND coalesce(${alias}.service_state,'') NOT IN ('completed','no_show')
  OR ${alias}.status='pending' AND (${alias}.expires_at IS NULL OR ${alias}.expires_at>unixepoch()))`;
const startOf = alias => `min(${asMinutes(alias+'.time')},coalesce(${alias}.service_start,1440))`;
const endOf = (alias,now) => `max(${asMinutes(alias+'.time')}+${alias}.duration,
  CASE WHEN ${alias}.service_state IN ('arrived','seated') THEN ${now}+1 ELSE 0 END)`;
// One buffer between groups, applied symmetrically for booking out of order.
// A completed visit only blocks until cleaning ends, never until its planned end.
const bufferSql='(SELECT buffer FROM service_settings WHERE slot=1)';
const overlapSql = (alias,span) => `(
  (${live(alias)} AND ${startOf(alias)}<${span}.last+${bufferSql}
    AND ${endOf(alias,span+'.now')}+${bufferSql}>${span}.first)
  OR (${alias}.service_state='completed' AND ${bufferSql}>0 AND ${alias}.service_end<${span}.last
    AND ${alias}.service_end+${bufferSql}>${span}.first))`;
const overlapped = (a,b,c,d) => a<d && b>c;
const occupied = (row,start,end,now,buffer) => {
  if (row.service_state==='completed')
    return buffer>0 && row.service_end!=null && overlapped(start,end,row.service_end,row.service_end+buffer);
  const time=minute(row.time);
  return overlapped(start,end+buffer,Math.min(time,row.service_start??1440),Math.max(time+row.duration,
    ['arrived','seated'].includes(row.service_state)?now+1:0)+buffer);
};
const tableSql = 'SELECT t.id,t.seats,p.x,p.y FROM dining_tables t LEFT JOIN table_positions p ON p.table_id=t.id WHERE t.active=1 ORDER BY t.id';

export async function saveHours(db,s,actor,send) {
  if (!s || !Number.isInteger(s.version)) return bad(send);
  // Older owner panels may omit the new policy fields. Keep their saved values.
  const current=await hours(db);
  if (s.version!==current.version) return changed(send);
  s={...current,...s};
  if (!Array.isArray(s.closedDays) || s.closedDays.length>6 ||
    !s.closedDays.every(n=>Number.isInteger(n)&&n>=0&&n<=6) ||
    !Number.isInteger(s.duration) || s.duration<30 || s.duration>180 || s.duration%15 ||
    ![s.lunchStart,s.lunchEnd,s.dinnerStart,s.dinnerEnd].every(t=>validTime(t)&&minute(t)%15===0) ||
    s.lunchEnd>'16:00' || s.dinnerStart<'16:00' || minute(s.lunchEnd)-minute(s.lunchStart)<s.duration ||
    minute(s.dinnerEnd)-minute(s.dinnerStart)<s.duration ||
    rules.some(k=>!Number.isInteger(s[k]) || s[k]<limits[k][0] || s[k]>limits[k][1]) ||
    s.urgentAfter<=s.warnAfter) return bad(send);
  const closed = JSON.stringify([...new Set(s.closedDays)].sort());
  const today = nowAtFurna().date;
  const clashes = `SELECT r.date,r.time FROM reservations r WHERE r.date>=? AND ${live('r')} AND
    (CAST(strftime('%w',r.date) AS INTEGER) IN (SELECT value FROM json_each(?)) OR NOT
      ((r.time>=? AND ${asMinutes('r.time')}+r.duration<=?) OR (r.time>=? AND ${asMinutes('r.time')}+r.duration<=?))
      OR (? > 0 AND EXISTS (SELECT 1 FROM reservations n,json_each(n.table_ids) j
        WHERE n.date=r.date AND n.id<>r.id AND ${live('n')}
        AND j.value IN (SELECT value FROM json_each(r.table_ids))
        AND ${asMinutes('n.time')}>=${asMinutes('r.time')}+r.duration
        AND ${asMinutes('n.time')}<${asMinutes('r.time')}+r.duration+?)))`;
  const constraints = [today,closed,s.lunchStart,minute(s.lunchEnd),s.dinnerStart,minute(s.dinnerEnd),s.buffer,s.buffer];
  const row = await db.prepare(`UPDATE service_settings SET version=version+1,closedDays=?,duration=?,
    lunchStart=?,lunchEnd=?,dinnerStart=?,dinnerEnd=?,changed_by=?,${rules.map(k=>k+'=?').join(',')}
    WHERE slot=1 AND version=? AND NOT EXISTS(${clashes}) RETURNING version`)
    .bind(closed,s.duration,s.lunchStart,s.lunchEnd,s.dinnerStart,s.dinnerEnd,actor,...rules.map(k=>s[k]),s.version,...constraints).first();
  if (!row) {
    const problem = await db.prepare(clashes+' ORDER BY r.date,r.time LIMIT 1').bind(...constraints).first();
    if (problem) return send(409,{error:'A reserva de '+problem.date.split('-').reverse().join('/')+' às '+problem.time+' não cabe no novo horário ou intervalo entre grupos. Reagenda-a primeiro.'});
    return changed(send);
  }
  return send(200,{settings:await hours(db)});
}

export async function availability(db,params,admin,send) {
  const date=params.get('date'), id=admin?params.get('id'):null;
  if (!validDay(date) || (id!==null && !validId(id))) return bad(send);
  const [schedule,tables,visits,blocks,editing] = await db.batch([
    hoursStatement(db),db.prepare('SELECT id,seats FROM dining_tables WHERE active=1 ORDER BY id'),
    db.prepare(`SELECT r.time,r.duration,r.table_ids,r.service_start,r.service_state,r.service_end FROM reservations r
      WHERE r.date=? AND r.id IS NOT ? AND (${live('r')} OR r.service_state='completed')`).bind(date,id),
    db.prepare('SELECT start,end FROM schedule_blocks WHERE date=?').bind(date),
    db.prepare('SELECT duration FROM reservations WHERE id=?').bind(id)
  ]);
  const settings = decodeHours(schedule.results[0]);
  if (id && !editing.results.length) return conflict(send);
  const duration=editing.results[0]?.duration??settings.duration;
  const nowMs=Date.now(),now=nowAtFurna(nowMs);
  const slots=[];
  for (const time of openTimes(date,settings,duration)) {
    if (!admin && !publicTime(settings,date,time,nowMs)) continue;
    const start=minute(time),end=start+duration;
    if (blocks.results.some(b=>overlapped(start,end,minute(b.start),minute(b.end)))) continue;
    const taken = new Set();
    for (const row of visits.results) {
      if (!occupied(row,start,end,date===now.date?now.minute:-1,settings.buffer)) continue;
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
  const date=params.get('date'),time=params.get('time'),minutes=params.get('duration');
  if (!validDay(date) || (floor && !validTime(time)) ||
    (minutes!==null && (!/^\d+$/.test(minutes) || Number(minutes)<1 || Number(minutes)>180))) return bad(send);
  const [schedule,tables,rows,blocks]=await db.batch([hoursStatement(db),db.prepare(tableSql),
    db.prepare(`SELECT id,name,time,people,status,table_ids,duration,service_start,service_state,service_end,walk_in,created_at
      FROM reservations r WHERE date=? AND
      (r.status='approved' OR (r.status='pending' AND (r.expires_at IS NULL OR r.expires_at>unixepoch())))
      ORDER BY time,id`).bind(date),
    db.prepare('SELECT start,end FROM schedule_blocks WHERE date=?').bind(date)]);
  const settings=decodeHours(schedule.results[0]);
  if (!floor) return send(200,{tables:tables.results,bookings:rows.results,settings});
  const now=nowAtFurna();
  const start=minute(time),end=start+(minutes===null?settings.duration:Number(minutes));
  const taken=new Set();
  const bookings=[];
  for (const row of rows.results) {
    if (row.service_state==='no_show' || !occupied(row,start,end,date===now.date?now.minute:-1,settings.buffer)) continue;
    if (row.service_state!=='completed') bookings.push(row);
    for (const id of JSON.parse(row.table_ids)) taken.add(id);
  }
  const blocked=blocks.results.some(b=>overlapped(start,end,minute(b.start),minute(b.end)));
  const availableIds=blocked?[]:tables.results.filter(t=>!taken.has(t.id)).map(t=>t.id);
  return send(200,{tables:tables.results,bookings,settings,availableIds});
}

// Match retries to the original request, including after a lost HTTP response.
// The unique database index arbitrates simultaneous submissions.
async function fingerprint(d) {
  const data = JSON.stringify(d);
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function writeBooking(db,d,mode,actor,send,validEmail,validPhone) {
  const edit=mode==='edit',publicForm=mode==='public';
  if (!d || (d.language!==undefined && !['pt','en'].includes(d.language)) || !validDay(d.date) || !validTime(d.time) || !Number.isInteger(d.people) || d.people<1 || d.people>48 ||
      [d.children,d.babies].some(n=>!(edit && n===undefined) && (!Number.isInteger(n)||n<0 || n>47)) ||
      (d.chair!==undefined && typeof d.chair!=='boolean') ||
      (edit?!validId(d.id):(!validEmail(d.email)||!validPhone(d.phone)||typeof d.name!=='string'||!d.name.trim()||
       d.name.length>120||typeof d.message!=='string'||d.message.length>2000||d.children+d.babies>=d.people)) ||
      (d.requestId!==undefined && !validId(d.requestId))) return bad(send);
  const key=!edit && d.requestId?mode+':'+d.requestId:null;
  const hash=key?await fingerprint([d.date,d.time,d.name.trim(),d.phone,d.email,d.people,d.children,d.babies,!!d.chair,d.message]):null;
  const status=publicForm?'pending':'approved';
  async function replay() {
    if (!key) return;
    const saved=await db.prepare('SELECT id,request_hash,status,expires_at FROM reservations WHERE request_key=?').bind(key).first();
    if (saved && saved.status==='pending' && saved.expires_at!==null && saved.expires_at<=Date.now()/1000)
      return send(409,{error:'O prazo deste pedido terminou. Contacte a Furna para confirmar a disponibilidade.'});
    if (saved) return saved.request_hash===hash?send(201,{id:saved.id,status:saved.status,expires_at:saved.expires_at}):conflict(send);
  }
  const known=await replay();
  if (known) return known;
  const settings=await hours(db);
  if (d.settingsVersion!==undefined && d.settingsVersion!==settings.version) return changed(send);
  const original = edit?await db.prepare('SELECT duration,children,babies FROM reservations WHERE id=? AND walk_in=0').bind(d.id).first():null;
  if (edit && !original) return conflict(send);
  const duration=original?.duration??settings.duration;
  const nowMs=Date.now(), now=nowAtFurna(nowMs), start=minute(d.time);
  if (publicForm && !publicTime(settings,d.date,d.time,nowMs))
    return send(400,{error:'A hora está fora do prazo para reservas online. Atualize os horários ou ligue para a Furna.'});
  const visitTime=unixAt(d.date,d.time);
  if (!openTimes(d.date,settings,duration).includes(d.time) || visitTime===null ||
    (d.children??original?.children)+(d.babies??original?.babies)>=d.people) return bad(send);
  const expires=publicForm?await deadline(db,settings,d.date,d.time,Math.floor(nowMs/1000)):null;
  // Availability, configuration version, capacity, and assignment are checked
  // in the same write. No SELECT-then-claim race between simultaneous groups.
  const selection=`WITH visit(day,first,last,now,excluded_id,guests) AS (VALUES (?,?,?,?,?,?)),
    free AS (
      SELECT t.id,t.seats FROM dining_tables t,visit v WHERE t.active=1
      AND (SELECT version FROM service_settings WHERE slot=1)=?
      AND NOT EXISTS (SELECT 1 FROM schedule_blocks b WHERE b.date=v.day
        AND ${asMinutes('b.start')}<v.last AND ${asMinutes('b.end')}>v.first)
      AND NOT EXISTS (SELECT 1 FROM reservations r,json_each(r.table_ids) j WHERE r.date=v.day
        AND r.id IS NOT v.excluded_id AND ${overlapSql('r','v')} AND j.value=t.id)
    ),ranked AS (SELECT id,seats,sum(seats) OVER (ORDER BY id) AS cumulative FROM free),
    chosen AS (SELECT id,seats FROM ranked,visit WHERE cumulative-seats<guests)`;
  const args=[d.date,start,start+duration,now.date===d.date?now.minute:-1,edit?d.id:null,d.people,settings.version];
  if (edit) {
    const res=await db.prepare(selection+` UPDATE reservations AS r SET date=?,time=?,people=?,children=coalesce(?,children),
      babies=coalesce(?,babies),chair=coalesce(?,chair),table_ids=(SELECT json_group_array(id) FROM chosen),changed_by=?,
      expires_at=CASE WHEN status='pending' THEN min(coalesce(expires_at,?),?) ELSE expires_at END
      WHERE id=? AND service_state IS NULL AND walk_in=0 AND (status<>'pending' OR ?>unixepoch()) AND ${live('r')} AND coalesce(?,children)+coalesce(?,babies)<?
      AND (SELECT coalesce(sum(seats),0) FROM chosen)>=?`)
      .bind(...args,d.date,d.time,d.people,d.children??null,d.babies??null,d.chair===undefined?null:Number(d.chair),
        actor,visitTime,visitTime,d.id,visitTime,d.children??null,d.babies??null,d.people,d.people).run();
    return res.meta.changes?send(200,{ok:true}):conflict(send);
  }
  const id=crypto.randomUUID();
  const res=await db.prepare(selection+` INSERT INTO reservations
    (id,date,time,name,phone,people,children,babies,chair,message,status,table_ids,email,duration,changed_by,request_key,request_hash,expires_at,created_at,mail_language,notify_expiry)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,json_group_array(id),?,?,?,?,?,?,?,?,? FROM chosen
    HAVING coalesce(sum(seats),0)>=? ON CONFLICT DO NOTHING`)
    .bind(...args,id,d.date,d.time,d.name.trim(),d.phone,d.people,d.children,d.babies,d.chair?1:0,d.message,status,d.email,
      duration,actor,key,hash,expires,Math.floor(nowMs/1000),d.language??'pt',Number(publicForm),d.people).run();
  if (!res.meta.changes) return await replay() || send(409,{error:'Sem mesas suficientes neste horário. Atualiza a disponibilidade.'});
  return send(201,{id,status,expires_at:expires});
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
      WHERE other.id<>r.id AND other.date=r.date AND ${overlapSql('other','s')}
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
  // A party that arrived early can be seated as soon as the previous party
  // and its cleanup are done, even if both parties were here while waiting.
  const span=`WITH span AS (SELECT ${present?'?':asMinutes('time')} AS first,
    max(${asMinutes('time')}+duration,?) AS last,? AS now FROM reservations WHERE id=?)`;
  const args=shouldCheck?[...(present?[now.minute]:[]),present?now.minute+1:0,now.minute,d.id]:[];
  const result=await db.prepare(`${shouldCheck?span:''} UPDATE reservations AS r
    SET service_state=?,service_start=${start},service_end=?,changed_by=?
    WHERE id=? AND date=? AND status='approved' AND service_state IS ?
    AND (walk_in=0 OR ? IN ('seated','completed'))
    AND (? IS NOT 'no_show' OR ${asMinutes('r.time')}+(SELECT grace FROM service_settings WHERE slot=1)<=?)
    ${shouldCheck?' AND '+freeForGroup('r.table_ids'):''}`)
    .bind(...args,d.state,...(present?[now.minute]:[]),d.state==='completed'?now.minute:null,actor,d.id,now.date,d.previous,d.state,d.state,now.minute).run();
  if (result.meta.changes) return send(200,{ok:true});
  return send(409,{error:'Confirma a data, o estado e as mesas livres. Só podes registar uma falta após o tempo de tolerância.'});
}

export async function assign(db,d,actor,send) {
  const ids=d?.tableIds;
  if (!validId(d?.id)||!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||id<1)
      || new Set(ids).size!==ids.length) return send(400,{error:'Escolhe mesas válidas, sem duplicados.'});
  const now=nowAtFurna();
  const res=await db.prepare(`WITH params AS (SELECT ? AS ids,CASE WHEN date=? THEN ? ELSE -1 END AS now FROM reservations WHERE id=?),
    span AS (SELECT CASE WHEN r.service_state IN ('seated','arrived') AND p.now>=0
      THEN p.now ELSE ${startOf('r')} END AS first,${endOf('r','p.now')} AS last,p.now FROM reservations r,params p WHERE r.id=?)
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

const fitsService=(settings,date,start,end)=>!settings.closedDays.includes(dayOfWeek(date)) &&
  periods(settings).some(([from,to])=>start>=from && end<=to);

export async function walkIn(db,d,actor,send) {
  const ids=d?.tableIds;
  if (!validId(d?.requestId) || !Array.isArray(ids) || !ids.length || ids.length>100 ||
      ids.some(id=>!Number.isSafeInteger(id)||id<1) || new Set(ids).size!==ids.length ||
      !Number.isInteger(d.people) || d.people<1 || d.people>48 ||
      !Number.isInteger(d.duration) || d.duration<30 || d.duration>180) return bad(send);
  const tables=JSON.stringify([...ids].sort((a,b)=>a-b));
  const key='walkin:'+d.requestId;
  const hash=await fingerprint([tables,d.people,d.duration]);
  async function replay() {
    const saved=await db.prepare('SELECT id,request_hash,service_state FROM reservations WHERE request_key=?')
      .bind(key).first();
    if (saved) return saved.request_hash===hash && saved.service_state==='seated'
      ?send(201,{id:saved.id,status:'approved',service_state:'seated'}):conflict(send);
  }
  const known=await replay();
  if (known) return known;
  const settings=await hours(db);
  const nowMs=Date.now(),now=nowAtFurna(nowMs);
  if (!fitsService(settings,now.date,now.minute,now.minute+d.duration))
    return send(409,{error:'O grupo tem de caber no horário de serviço atual. Confirma a duração e o fecho.'});
  const id=crypto.randomUUID();
  // Seated immediately, with no contact data and no pending or status-change event.
  const result=await db.prepare(`WITH r(id,date,people,table_ids) AS (VALUES (?,?,?,?)),
    span(first,last,now) AS (VALUES (?,?,?))
    INSERT INTO reservations (id,date,time,name,phone,people,table_ids,status,duration,service_state,
      service_start,changed_by,walk_in,request_key,request_hash,created_at)
    SELECT r.id,r.date,?,'Sem reserva','',r.people,r.table_ids,'approved',?,'seated',?,?,1,?,?,?
    FROM r WHERE (SELECT version FROM service_settings WHERE slot=1)=?
      AND ${freeForGroup('r.table_ids')} ON CONFLICT DO NOTHING`)
    .bind(id,now.date,d.people,tables,now.minute,now.minute+d.duration,now.minute,now.time,
      d.duration,now.minute,actor,key,hash,Math.floor(nowMs/1000),settings.version).run();
  if (!result.meta.changes) return await replay() || conflict(send);
  return send(201,{id,status:'approved',service_state:'seated'});
}

export async function extendVisit(db,d,actor,send) {
  if (!validId(d?.id) || !Number.isInteger(d.duration) || d.duration<30 || d.duration>180) return bad(send);
  if (d.duration+15>180) return send(409,{error:'A duração máxima é de 3 horas.'});
  const now=nowAtFurna();
  const start=asMinutes('r.time');
  const end=start+'+r.duration+15';
  // Only test the extension interval. A group can have moved from a different
  // table during the service. Changes to time, tables and hours share this write.
  const result=await db.prepare(`WITH span AS (SELECT ${start}+r.duration AS first,${end} AS last,
    ? AS now FROM reservations r WHERE r.id=?)
    UPDATE reservations AS r SET duration=duration+15,changed_by=?
    WHERE id=? AND date=? AND status='approved' AND service_state='seated' AND duration=?
      AND EXISTS (SELECT 1 FROM service_settings s WHERE s.slot=1
        AND ((r.time>=s.lunchStart AND ${end}<=${asMinutes('s.lunchEnd')}) OR
             (r.time>=s.dinnerStart AND ${end}<=${asMinutes('s.dinnerEnd')})))
      AND ${freeForGroup('r.table_ids')}`)
    .bind(now.minute,d.id,actor,d.id,now.date,d.duration).run();
  if (result.meta.changes) return send(200,{ok:true,duration:d.duration+15});
  return send(409,{error:'Não foi possível prolongar. Confirma a próxima reserva, o fecho e o estado da mesa.'});
}
