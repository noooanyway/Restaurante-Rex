'use client';

import { useSyncExternalStore } from 'react';
import { defaultHours, type ServiceHours } from '@/data/serviceHours';

const api = process.env.NEXT_PUBLIC_BOOKING_API?.replace(/\/$/, '');
// The visit strip, booking form and footer share one request per page.
let current:ServiceHours | null | undefined = api ? undefined : defaultHours;
let pending = false;
const listeners = new Set<()=>void>();
const snapshot = ()=>current;
const initial = ()=>api ? undefined : defaultHours;

export function publishHours(value:ServiceHours) {
  if (current && current.version>=value.version) return;
  current={...defaultHours,...value};
  listeners.forEach(listener=>listener());
}

async function load() {
  if (!api || pending || document.hidden) return;
  pending=true;
  try {
    const response = await fetch(api+'/settings',{signal:AbortSignal.timeout(7000),cache:'no-store'});
    if (!response.ok) throw new Error();
    const {settings} = await response.json() as {settings:ServiceHours};
    if (!Array.isArray(settings?.closedDays)) throw new Error();
    publishHours(settings);
  } catch {
    if (!current) {
      current=null;
      listeners.forEach(listener=>listener());
    }
  } finally {pending=false;}
}

function subscribe(listener:()=>void) {
  listeners.add(listener);
  if (listeners.size===1) {
    void load();
    document.addEventListener('visibilitychange',load);
    window.addEventListener('online',load);
  }
  return ()=>{
    listeners.delete(listener);
    if (!listeners.size) {
      document.removeEventListener('visibilitychange',load);
      window.removeEventListener('online',load);
    }
  };
}

export function usePublicHours() {
  return useSyncExternalStore(subscribe,snapshot,initial);
}
