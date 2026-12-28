import { useState } from 'react';
import { createPortal } from 'react-dom';
import { active, bookingStatus, byVisit, count, displayDate, endTime, statusLabels, tablesFor, type Booking } from './staff';
import StaffDialog from './StaffDialog';
import './print-service.css';

const periods=['Dia inteiro','Almoço','Jantar'];
const columns=['Hora','Grupo','Pessoas','Mesas','Estado'];
const opt=['Telemóvel','Observações'];

// Protect Excel and LibreOffice users from active formulas in user-supplied values.
function cell(value:string) {
  const clean=value.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/"/g,'""');
  return '"'+(/^[\s\u200B-\u200F]*[=+@\-＝＋＠－]/u.test(clean)?"'":'')+clean+'"';
}
function exportCsv(date:string,period:number,rows:string[][]) {
  const csv=rows.map(row=>row.map(cell).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='Furna-'+date+['','-almoco','-jantar'][period]+'.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}

type Props = { bookings:Booking[];date:string;owner:boolean;updated:string;blocks?:{start:string;end:string}[] };

export default function PrintService({bookings,date,owner,updated,blocks=[]}:Props) {
  const [opened,setOpen]=useState(false);
  const [period,setPeriod]=useState(0);
  const [extra,setExtra]=useState(false);
  const [notes,setNotes]=useState(false);
  const button=<button className="staff-outline print-action" aria-label="Imprimir serviço" title="Imprimir serviço" type="button"
    onClick={()=>{setPeriod(0);setExtra(false);setNotes(false);setOpen(true);}}>
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1.5"/>
    </svg><span>Imprimir serviço</span>
  </button>;
  if (!opened) return button;
  const within=(time:string)=>!period || (period===1 ? time<'16:00':time>='16:00');
  const list=bookings.filter(b=>b.date===date && active(b) && within(b.time)).sort(byVisit);
  const confirmed=list.filter(b=>b.status==='approved');
  const pending=list.length-confirmed.length;
  const seats=confirmed.reduce((n,b)=>n+b.people,0);
  const closures=blocks.filter(b=>!period || (period===1?b.start<'16:00':b.end>'16:00'));
  const detail=extra && owner;
  const headings=[...columns,...detail?[opt[0]]:[],...notes && owner?[opt[1]]:[]];
  const rows=list.map(b=>[
    b.time+'–'+endTime(b.time,b.duration), b.walk_in?'Sem reserva':b.name,
    [b.people,b.children?count(b.children,'criança'):'',b.babies?count(b.babies,'bebé'):'',b.chair?'Cadeira de bebé':''].filter(Boolean).join(' · '),
    tablesFor(b),statusLabels[bookingStatus(b)],...detail?[b.phone]:[],...notes && owner?[b.message]:[],
  ]);
  const summary=count(confirmed.length,'grupo')+' · '+count(seats,'pessoa')+' com lugar confirmado · '+pending+' por aprovar';
  const dateLabel=displayDate(date)+' · '+periods[period];
  return <>{button}
    <StaffDialog title="Imprimir serviço" close={()=>setOpen(false)}>
      <div className="print-controls">
        <p>{displayDate(date)} · Atualizado às {updated} nos Açores</p>
        <div role="group" aria-label="Período a imprimir">
          {periods.map((title,i)=><button type="button" className="staff-outline" aria-pressed={i===period}
            onClick={()=>setPeriod(i)} key={title}>{title}</button>)}
        </div>
        <p className="staff-notice">{summary}</p>
        <small>Inclui grupos à espera e à mesa. As reservas concluídas, faltas, recusas e cancelamentos ficam de fora.</small>
        {owner && <details>
          <summary>Incluir dados adicionais</summary>
          <label className="staff-check"><input type="checkbox" checked={extra} onChange={e=>setExtra(e.target.checked)}/>Telemóveis</label>
          <label className="staff-check"><input type="checkbox" checked={notes} onChange={e=>setNotes(e.target.checked)}/>Observações</label>
        </details>}
        <p>Guarda a folha num local reservado à equipa. Se a Internet falhar, anota as alterações e confere-as no painel quando a ligação voltar.</p>
        <div>
          <button type="button" onClick={()=>window.print()}>Imprimir ou guardar PDF</button>
          {owner && <button type="button" className="staff-outline" onClick={()=>exportCsv(date,period,
            [['Data',...headings],...rows.map(row=>[date,...row])])}>Exportar CSV</button>}
        </div>
      </div>
    </StaffDialog>
    {createPortal(<section className="shift-paper" aria-hidden="true">
      <header><strong>Furna</strong><span>Uso interno · Lista das {updated} · Açores</span></header>
      <h1>{dateLabel}</h1>
      <p>{summary}</p>
      {!!closures.length && <p><strong>Bloqueios</strong> · {closures.map(b=>b.start+'–'+b.end).join(' / ')}</p>}
      <table>
        <thead><tr>{headings.map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((row,i)=><tr key={list[i].id}>{row.map((v,k)=><td key={k}>{v}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={headings.length}>Sem reservas ativas neste período.</td></tr>}
        </tbody>
      </table>
      <h2>Alterações durante o serviço</h2>
      <p>Hora · Grupo · Pessoas · Mesas · Alteração · Registada no painel</p>
      <div className="paper-lines">{[1,2,3,4].map(i=><div key={i}/>)}</div>
      <footer>Verifica no painel antes de prometer uma mesa. Destrói a folha em segurança no fim do serviço.</footer>
    </section>,document.body)}
  </>;
}
