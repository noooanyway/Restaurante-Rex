// Small, unfilled line drawings for the negative space in the menu.
function Leaf() {
  return <g>
    <path d="M56 59C44 68 33 69 21 65l3-4-10-4 5-3-7-8q14-5 25-2L26 32l5-1-2-9 5 1 4-13 13 9 2-4 5 13 4-5q3 10 1 19l11-12 2 4 17-3-5 13 4 2-11 8 5 3q-11 6-24 5"/>
    <path d="M62 64Q47 42 39 15m17 43L19 48m40 13 28-26M46 34l-11-8m15 17 4-17m-17 27-9 6m42-10 4-9m-4 10 10-1"/>
    <path strokeWidth=".95" d="m25 51 9 1m4-18 7 6m10 9 4-10M38 61l7-3m28 0 7-3"/>
  </g>;
}

function Bunch() {
  // Back to front so each berry hides the edge of the one above it.
  return <g>
    <path d="M0 0Q5 11 1 21M1 14Q-10 9-21 22M3 9Q14 7 20 17"/>
    {[[0,62],[-9,48],[9,49],[-16,34],[1,36],[18,33],[-23,20],[-6,21],[12,17],[25,23],[-9,35],[9,34],[-1,48]].map(([x,y])=>
      <g key={x+'-'+y} transform={'translate('+x+' '+y+')'}>
        <ellipse rx="9" ry="9.5" fill="var(--paper)"/>
        <path strokeWidth="1.1" d="M-5-3q-3 5 2 8"/>
      </g>)}
  </g>;
}

function Grapes() {
  return <>
    <g transform="translate(0 1) scale(.72)"><Leaf/></g>
    <path d="M40 43Q70 54 102 19l-4-3Q87 32 61 41m13-1q8 11 22 9c17-1 21-18 11-18-9 0-9 12-3 10"/>
    <g transform="translate(61 46) rotate(6)"><Bunch/></g>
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

function FigLeaf() {
  return <>
    <path d="M56 77C45 92 20 85 12 74 1 57 29 65 29 59S8 53 7 37Q6 23 19 25C32 26 37 41 41 36S33 20 42 10C54-5 67 15 64 30Q63 43 71 35C99 8 103 43 79 53 67 58 85 59 92 58 105 60 97 76 89 80 78 87 61 85 56 77Z"/>
    <path d="M61 94Q54 66 52 15M55 71Q38 44 14 33m42 41Q68 46 89 32M55 73 18 72m40 1 32-6"/>
    <path strokeWidth="1" d="m52 26-7-10m8 17 7-13m-7 27 9-9m-8 12-9-11m-5 13-16-2m6-7-6-10m47 17 13-6m-20 17 9-6M41 72l-12 6m5-6-8-4m51 3 8-7m-13 8 12 3"/>
  </>;
}

function Tide() {
  return <>
    <path d="M1 22C20 24 31 12 47 15S73 26 100 19 135 6 160 13M26 27Q44 19 61 26T103 25M106 13Q126 6 145 8M111 23C134 14 142 17 158 18"/>
    <path strokeWidth="1" d="M10 17Q21 17 34 12m13 19q12 0 23 4m15-19 10-1m27 10q8-3 15-2"/>
  </>;
}

// Keep the coastline along the bottom of the sheet, independent of the number
// of visible courses. Reuse the same drawings at smaller scale between dishes.
function Shore() {
  return <>
    <path d="M-9 69Q16 68 45 94T115 113C163 107 190 135 235 146Q278 158 331 147M-7 76C38 72 44 129 114 121S207 165 294 160M-5 93C44 87 51 142 130 133Q153 132 185 147M-7 109C42 103 53 151 115 147M18 127Q26 128 43 139M-3 141Q18 138 43 156M-4 148Q9 147 28 156"/>
    <path strokeWidth="1" d="M12 83Q27 85 36 94m20 15Q78 123 99 118M131 118q16 0 33 8m6 11 21 9m45 6q28 10 60 5M14 101q13 2 28 13m13 13q28 14 52 10m38 3q13 1 23 7M-2 115q13-2 30 6m45 23q9 5 18 5m99 5q16 9 37 10"/>
  </>;
}

function Vine() {
  return <>
    <path d="M-5 111Q28 26 104 25C143 20 220 49 298-7M-2 92Q31 20 105 21C171 21 198 47 292-6M44 46 37 34m38-8q10-6 13-28m10 28q-6 13-16 17m91-13 6 9"/>
    <path d="M12 82C-5 119 35 128 20 165c-9 22-31 6-16-3m205-136c43 0 25 43 59 35 21-5 5-30-4-16-4 5 1 8 4 5M134 22q6-23 28-25"/>
    <path strokeWidth="1" d="M7 79Q18 59 35 44m9-7 11-5M98 17q24-2 35 1m11 10 19 3m23-7 30-4m23 2q20-6 35-16M25 136q5 12 2 19M215 31q13 2 22 21"/>
    <g transform="translate(40 37) rotate(-23) translate(-56 -59)"><Leaf/></g>
    <g transform="translate(27 60) rotate(212) scale(.9) translate(-56 -59)"><Leaf/></g>
    <g transform="translate(83 42) rotate(176) scale(.88) translate(-56 -59)"><Leaf/></g>
    <g transform="translate(178 37) rotate(9) scale(.86)"><Bunch/></g>
  </>;
}

function FigBranch() {
  return <>
    <path d="M328 116C283 14 219 45 148 28Q84 13 40-6M324 119C281 21 216 48 146 31Q76 12 60 4M132 28 120 40m68-7-6 8m41-4 8-9m73 60-7 27"/>
    <path strokeWidth="1" d="M298 83Q284 53 239 45M216 30l-36-2M168 27Q118 16 115 10M280 51l14 13m-13-6q20 23 10 51"/>
    <use href="#pico-fig-leaf" transform="translate(208 39) rotate(177) scale(.72) translate(-61 -94)"/>
    <use href="#pico-fig-leaf" transform="translate(226 34) rotate(64) scale(1.06) translate(-61 -94)"/>
    <use href="#pico-fig" transform="translate(78 14) rotate(10 50 74) scale(.69)"/>
    <use href="#pico-fig-leaf" transform="translate(298 110) rotate(172) scale(.88) translate(-61 -94)"/>
  </>;
}

export function MenuPaper() {
  return <div className="menu-paper" aria-hidden="true">
    <svg width="0" height="0" focusable="false">
      <defs>
        <g id="pico-leaf"><Leaf/><path d="M59 60Q79 79 101 77c11 0 9-13 1-10q-5 2-1 6"/></g>
        <g id="pico-fig-leaf"><FigLeaf/></g>
        <g id="pico-grapes"><Grapes/></g>
        <g id="pico-tuna"><Tuna/></g>
        <g id="pico-fig"><Fig/></g>
        <g id="pico-tide"><Tide/></g>
        <g id="pico-shore"><Shore/></g>
      </defs>
    </svg>
    <svg className="paper-vine" viewBox="0 0 320 195" focusable="false"><Vine/></svg>
    <svg className="paper-fig" viewBox="0 0 320 195" focusable="false"><FigBranch/></svg>
    <svg className="paper-port" viewBox="0 0 320 160" focusable="false">
      <use href="#pico-shore"/>
      <use href="#pico-tuna" transform="translate(178 20) scale(-.84 .84) rotate(-9 90 60)"/>
      <use href="#pico-tuna" transform="translate(250 68) scale(-.52 .52) rotate(9 90 60)"/>
      <use href="#pico-tide" transform="translate(8 23) scale(.52)"/>
    </svg>
    <svg className="paper-starboard" viewBox="0 0 320 160" focusable="false">
      <use href="#pico-shore" transform="translate(320 0) scale(-1 1)"/>
      <use href="#pico-tuna" transform="translate(97 32) scale(.89) rotate(-12 90 60)"/>
      <use href="#pico-tide" transform="translate(221 7) scale(.65)"/>
      <use href="#pico-tide" transform="translate(221 43) scale(.56)"/>
    </svg>
  </div>;
}

// Anchor each repeat to its course so filtering, wrapping and switching
// languages never put two prints on top of each other.
const frames = {
  grapes:'0 0 120 125', fig:'0 0 120 125', 'fig-leaf':'0 0 105 100',
  tuna:'0 20 180 77', leaf:'5 0 105 93', tide:'0 0 163 38',
};
type Shape = keyof typeof frames;
type Stamp = [shape:Shape, x:number, y:number, width:number, angle:number];
const motifs:Record<string,{main:Shape; repeat:Stamp[]}> = {
  couvert:{main:'grapes',repeat:[['fig-leaf',-5,46,26,-32],['tide',46,64,24,-15],['tuna',106,89,29,44]]},
  peixe:{main:'tuna',repeat:[['leaf',26,55,22,17],['fig',108,69,26,-24],['tide',56,95,24,1]]},
  entradas:{main:'tuna',repeat:[['fig',-3,18,24,29],['tide',37,44,26,6],['grapes',78,61,24,-36],['leaf',3,90,25,-40]]},
  carne:{main:'fig-leaf',repeat:[['grapes',103,14,26,34],['tuna',-6,32,31,-53],['tide',36,49,22,7],['tuna',108,80,30,51],['fig',29,91,20,-21]]},
  vegetariano:{main:'leaf',repeat:[['grapes',-5,59,25,-26],['tuna',40,61,28,-19],['tide',107,43,20,-13]]},
  sobremesas:{main:'fig',repeat:[['tide',59,27,22,-11],['leaf',108,15,28,75],['fig-leaf',17,79,22,25]]},
};

export default function MenuEtching({course}:{course:string}) {
  const design=motifs[course];
  if (!design) return null;
  return <div className="menu-imprint" aria-hidden="true">
    <svg className={'menu-etching motif-'+course} focusable="false" viewBox={frames[design.main]}>
      <use href={'#pico-'+design.main}/>
    </svg>
    {design.repeat.map(([shape,x,y,width,angle],i)=>
      <svg key={i} className="menu-repeat" viewBox={frames[shape]} focusable="false"
        style={{left:x+'%',top:y+'%',width:width+'%',transform:'translate(-50%, -50%) rotate('+angle+'deg)'}}>
        <use href={'#pico-'+shape}/>
      </svg>)}
  </div>;
}
