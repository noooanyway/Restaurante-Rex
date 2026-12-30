import { useEffect, useState } from 'react';
import type { Call } from './staff';

export type Login = { role:'admin'|'owner'|'manager'; session:string; expiresIn:number; idleSeconds:number; name?:string };
export type Shift = Login & { started:number; idleRemaining?:number; temporary?:boolean };
export type EndReason = 'exit'|'idle'|'limit'|'ended';
type Check = {remaining:number;idleRemaining:number};

// A restored page gets only the time left on the server. Real input resets
// the inactivity timer but cannot move the original end of the shift.
export function useShift(shift:Shift, call:Call, logout:(reason?:EndReason)=>void) {
  const [warning,setWarning] = useState('');
  const [offline,setOffline] = useState(false);
  useEffect(()=>{
    const idleMs = (shift.idleSeconds ?? 1800)*1000;
    let absoluteEnd = shift.started+shift.expiresIn*1000;
    let idleEnd = shift.started+(shift.idleRemaining===undefined ? idleMs : shift.idleRemaining*1000);
    let lastInput = idleEnd-idleMs;
    let reported = lastInput;
    let lastCheck = shift.started;
    let checking = false;
    let stopped = false;
    let alarm:number;
    // Tabs sharing a shift must agree on input, not on passive refreshes.
    const activity = typeof BroadcastChannel==='undefined'?null:new BroadcastChannel('furna.gestao.atividade');
    let announced=0;
    if (activity) activity.onmessage = ({data})=>{
      if (stopped || typeof data!=='number' || data<=lastInput || data>Date.now() || data>=idleEnd) return;
      lastInput=data;
      reported=data;
      idleEnd=data+idleMs;
      inspect();
    };

    function inspect() {
      if (stopped) return false;
      const now = Date.now();
      const left = Math.min(absoluteEnd,idleEnd)-now;
      window.clearTimeout(alarm);
      if (left<=0) {
        stopped = true;
        logout(absoluteEnd<=idleEnd?'limit':'idle');
        return false;
      }
      const warn = left<=120000;
      setWarning(!warn ? '' : absoluteEnd<=idleEnd
        ? 'A sessão de 8 horas termina em menos de dois minutos. Guarda as alterações.'
        : 'O painel vai bloquear por inatividade em menos de dois minutos. Interage com o painel para continuar.');
      alarm = window.setTimeout(inspect,warn?left:left-120000);
      return true;
    }
    async function check(flush=false) {
      if (!inspect() || checking || (document.hidden && !flush)) return;
      const now = Date.now();
      const input = lastInput;
      const activityAge = input>reported ? Math.max(0,Math.floor((now-input)/1000)) : null;
      checking = true;
      lastCheck = now;
      try {
        const data = await call('/admin/session/check','POST',{activityAge}) as Check;
        if (stopped) return;
        if (!Number.isFinite(data.remaining) || !Number.isFinite(data.idleRemaining)) {
          setOffline(true);
          return;
        }
        reported = Math.max(input,reported);
        absoluteEnd = Math.min(absoluteEnd,now+data.remaining*1000);
        if (lastInput===input) {
          // A sibling tab can report more recent input while this tab is suspended.
          const serverEnd = now+Math.min(idleMs,data.idleRemaining*1000);
          if (serverEnd>idleEnd+2000) {
            idleEnd=serverEnd;
            lastInput=reported=idleEnd-idleMs;
          } else idleEnd=Math.min(idleEnd,serverEnd);
        }
        setOffline(false);
        inspect();
      } catch {
        if (!stopped) setOffline(true);
      } finally { checking=false; }
    }
    function interact(event:Event) {
      if (document.hidden || !event.isTrusted) return;
      if (event instanceof KeyboardEvent && (event.key==='F5' || event.ctrlKey || event.metaKey ||
        ['Control','Meta','Shift','Alt'].includes(event.key))) return;
      const now = Date.now();
      if (now>=Math.min(absoluteEnd,idleEnd)) {
        event.stopImmediatePropagation();
        inspect();
        return;
      }
      if (now===lastInput) return;
      const wasIdle = now-lastInput>60000;
      lastInput = now;
      if (now-announced>1000) {activity?.postMessage(now);announced=now;}
      idleEnd = now+idleMs;
      inspect();
      if (wasIdle || now-lastCheck>=30000) void check();
    }
    function resume() {
      if (!document.hidden) void check();
      else if (lastInput>reported) void check(true);
    }
    const events = ['keydown','pointerdown','wheel','touchstart','input','click'];
    for (const name of events) window.addEventListener(name,interact,{capture:true,passive:true});
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    const poll = window.setInterval(()=>void check(),30000);
    inspect();
    return ()=>{
      stopped=true;
      activity?.close();
      window.clearTimeout(alarm);
      window.clearInterval(poll);
      for (const name of events) window.removeEventListener(name,interact,true);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('online',resume);
    };
  },[shift,call,logout]);
  return warning || (offline?'Sem ligação ao servidor. A verificar a sessão assim que a ligação voltar.':'');
}
