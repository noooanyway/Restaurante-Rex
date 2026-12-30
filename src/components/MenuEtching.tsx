// Small, unfilled line drawings for the negative space in the menu.
function Leaf() {
  return <g>
    <path d="M56 59C44 68 33 69 21 65l3-4-10-4 5-3-7-8q14-5 25-2L26 32l5-1-2-9 5 1 4-13 13 9 2-4 5 13 4-5q3 10 1 19l11-12 2 4 17-3-5 13 4 2-11 8 5 3q-11 6-24 5"/>
    <path d="M62 64Q47 42 39 15m17 43L19 48m40 13 28-26M46 34l-11-8m15 17 4-17m-17 27-9 6m42-10 4-9m-4 10 10-1"/>
    <path strokeWidth=".95" d="m25 51 9 1m4-18 7 6m10 9 4-10M38 61l7-3m28 0 7-3"/>
  </g>;
}

function Grapes() {
  return <>
    <g transform="translate(-2 -2) scale(.74)"><Leaf/></g>
    <path d="M40 39Q68 54 103 20l-4-3Q79 39 54 41m14-2q2 8-2 17m7-15q5 11 19 10c17-1 22-18 12-18-9 0-9 12-3 10"/>
    <path d="M65 55c-3-8-17-1-23 6m26-7q13-9 17 0"/>
    <path d="M52 62a10 10 0 1 0-6 15M64 72a10 10 0 1 0-8-1m15-9a11 11 0 1 1 9 12M46 78a10 10 0 1 0 16-4M83 76a10 10 0 1 1-12-2M63 84a10 10 0 1 0 8-15m-4 18a10 10 0 1 0 6 8M51 91q-3 12 10 14m6 0a9 9 0 1 0 15-10"/>
    <path strokeWidth="1.25" d="M36 69q1 4 5 4m15-10q0 4 4 5m16-3q1 5 5 5M49 81q0 4 4 5m16-6q1 3 4 3m6 4q2 3 5 2m-30 6 3 4m6-4q0 4 4 4m4 7 4 3"/>
  </>;
}

function Fig() {
  return <>
    <path d="M50 80C26 90 6 73 12 51c3-10 14-23 11-36l5-2c2 19 22 17 31 37M23 15l4 4m-2 10C27 44 3 59 30 77m0-47c6 7 22 14 21 31M26 50q-8 12 2 19m6-19q-6 16 6 21"/>
    <path d="M103 32c-17 16-7 32-1 50 7 26-15 39-35 33C43 108 37 83 52 66 66 50 86 55 98 30Z"/>
    <path d="M95 41C87 62 65 54 54 76c-8 19 12 36 29 32 21-4 12-24 8-36-5-15-1-23 4-31Z"/>
    <path d="M83 63C75 70 66 67 62 82c-2 7 6 16 15 16 8-1 10-7 9-14-2-8-7-10-3-21Z"/>
    <path strokeWidth="1.5" d="m58 77 2 1m4-8 2 2m5-6 1 2m-15 18 2-1m2 10 2-2m6 8 1-2m8 4 1-2m9-3-2-2m6-8h-2m-1-10-2 1m-2-12 1 2M77 77l-2 2m-8 5 1-2m6 10-2-2m8-3 1-2"/>
  </>;
}

function Tuna() {
  return <>
    <path d="M4 64C21 53 41 45 67 46q26 0 51 10l26 7q12 0 30-19-6 13-16 22l14 20q-7-5-24-15c-14-4-29 3-44 7-38 10-68 8-99-11l10-1Z"/>
    <path d="M53 46Q64 39 69 27q1 11 17 20m14 4q9-2 17-8l-5 11m-7 24 11 6-4-9M32 55q10 9-1 23M36 55q7 8 2 18m4-8q17-1 38 7-19-1-29-4M12 61Q58 39 115 59M42 61Q91 55 147 66M52 79q-3 6-12 9l2-7"/>
    <circle cx="23" cy="61" r="3.1"/><circle cx="23" cy="61" r="1" fill="currentColor"/>
    <path strokeWidth="1.2" d="m54 45 11-9-5 9m7-5-2 5m5-4v4m45 9 6-2-2 4 7-2-2 4 7-1-2 3 6-1-1 2m-19 14 6 2-2-3 7 1-2-3 7 1-2-3M43 57l5-4m2 4 6-5m1 4 5-5m2 5 6-5m1 5 5-4m2 4 5-3m2 3 5-2M24 69l7-1m35 12 16-2m5-1 8-2m54-9 14-9m-12 10 9 7"/>
  </>;
}

const motifs = {couvert:Grapes,entradas:Tuna,vegetariano:Leaf,peixe:Tuna,carne:Leaf,sobremesas:Fig};
export default function MenuEtching({course}:{course:string}) {
  const Art=motifs[course as keyof typeof motifs];
  if (!Art) return null;
  return <svg className={'menu-etching motif-'+course} aria-hidden="true" focusable="false"
    viewBox={Art===Tuna?'0 20 180 77':Art===Leaf?'5 0 105 93':'0 0 120 125'}
    stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75">
    <Art/>
    {Art===Leaf && <path d="M59 60Q79 79 101 77c11 0 9-13 1-10q-5 2-1 6"/>}
  </svg>;
}
