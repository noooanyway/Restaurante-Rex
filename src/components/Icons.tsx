const icons = {
  print: <path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1"/>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M4 17v4h16v-4"/></>,
  arrow: <path d="M4 12h16M13 5l7 7-7 7"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4M8 14h1m3 0h1m3 0h.1M8 17h1m3 0h1"/></>,
  menu: <><path d="M9 4v16M5 4v5q0 3 4 3t4-3V4m6 16V4c-3 1-3 7-3 10h3"/></>,
  pin: <><path d="M20 10c0 5.8-8 12-8 12S4 15.8 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/></>,
  phone: <path d="M5 3h3l2 5-2.6 2q2.5 4.5 6.6 6.6l2-2.6 5 2v3q0 2-2 2C11 21 3 13 3 5q0-2 2-2Z"/>,
  clock: <><circle cx="12" cy="12" r="9.2"/><path d="M12 6v6l4 2"/></>,
  prev: <path d="m14.5 6-6 6 6 6"/>,
  next: <path d="m9.5 6 6 6-6 6"/>,
  close: <path d="m5 5 14 14M19 5 5 19"/>,
  bars: <path d="M2 8h20M2 16h20"/>,
  expand: <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>,
  check: <path d="m5 12 5 5 9-10"/>,
};

export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.55" aria-hidden="true">{icons[name]}</svg>;
}

export function Pico() {
  return <svg width="61" height="42" viewBox="0 0 80 54" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 34c8-1 17-7 24-13l6-7 4-1 3-6 3 1 2 6 4 1c8 9 16 16 29 19M13 34c11-3 19-11 25-18M28 34l12-15 5 7 7 5M47 20l6 7 12 7"/>
    <path d="M6 40q8-4 17 0t17 0 17 0 17 0M14 46q5-2 11 0t15 0 15 0 11 0"/>
  </svg>;
}
