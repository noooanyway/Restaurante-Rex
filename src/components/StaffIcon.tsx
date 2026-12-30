const paths = {
  device:'M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M8 8v2m8-2v2m-4-1v4h-1m-3 2q4 4 8 0',
  bell:'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0M12 2V1',
  close:'M6 6l12 12M6 18 18 6',
  hours:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0M12 7v5l4 2M4 3l-2 2M20 3l2 2',
  backups:'M4 6a8 3 0 1 1 16 0 8 3 0 1 1-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
  access: 'M14 3a7 7 0 1 1-3 13l-5 5H3v-4l5-5a7 7 0 0 1 6-9ZM16 8h.1',
  service: 'M3 9h18M7 3v4m10-4v4M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M8 14h2m4 0h2m-8 3h2',
  pending: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  contact: 'M4 3h4l2 5-3 2q2 4 7 7l2-3 5 2v4q0 1-2 1C10 21 3 13 3 5q0-2 1-2Z',
  all: 'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',
  agenda: 'M3 5h18v14H3zM8 5v14m0-10h13M3 14h18',
  floor: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  blocks: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M6 6l12 12',
  settings: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5v4h4V5zM13 15v4h4v-4z',
  emails: 'M3 5h18v14H3zM3 6l9 7 9-7',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.1',
  exit: 'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
  plus: 'M5 12h14M12 5v14',
  refresh: 'M20 5v5h-5m-11 9v-5h5M4 10a8.3 8.3 0 0 1 16-1m0 5a8.3 8.3 0 0 1-16 1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  people: 'M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20a6 5 0 0 1 12 0M16 5a3 3 0 0 1 0 6m1 4a5 5 0 0 1 5 5',
  lunch: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2m8-10h2M2 12h2m1-7 1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  dinner: 'M21 14A9 9 0 1 1 10 3a9 9 0 0 0 11 11Z',
  edit: 'm4 16 12-12 4 4-12 12H4zM14 6l4 4m-5 10h7',
  note: 'M4 4h16v12H9l-5 4zM8 8h8m-8 4h5',
  more: 'M3 6h18M3 12h18M3 18h18',
};
export default function StaffIcon({name, size = 20}: {name: keyof typeof paths; size?: number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>;
}
