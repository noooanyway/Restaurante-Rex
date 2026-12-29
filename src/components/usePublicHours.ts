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

// Other browsers check once a minute. A save in another tab triggers an
// immediate fetch, never trusting local storage as the source of the hours.
const revisionKey = 'furna-hours-revision';
export function notifyHoursChanged(version:number) {
  try { localStorage.setItem(revisionKey, String(version)); } catch { /* Polling still works. */ }
}

export function watchService(refresh:()=>void) {
  const check = () => { if (!document.hidden && navigator.onLine) refresh(); };
  const changed = (event:StorageEvent) => { if (event.key===revisionKey) check(); };
  const timer = window.setInterval(check,60000);
  window.addEventListener('storage',changed);
  document.addEventListener('visibilitychange',check);
  window.addEventListener('online',check);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('storage',changed);
    document.removeEventListener('visibilitychange',check);
    window.removeEventListener('online',check);
  };
}
let stopWatching:(()=>void) | undefined;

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
  if (listeners.size===1 && api) {
    void load();
    stopWatching=watchService(load);
  }
  return ()=>{
    listeners.delete(listener);
    if (!listeners.size) stopWatching?.();
  };
}

export function usePublicHours() {
  return useSyncExternalStore(subscribe,snapshot,initial);
}
