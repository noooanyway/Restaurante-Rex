// Printed in the current palette, like the lines of the Furna wordmark.
export function Sardine() {
  return <svg className="sardine" viewBox="0 0 150 44" fill="none" stroke="currentColor" strokeWidth="1.3"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 22Q19 7 53 8C84 8 96 17 116 19Q127 19 144 9L136 22L144 35Q127 24 116 25C98 26 79 35 48 35Q19 34 5 25l9-2Z"/>
    <path d="M7 20Q28 10 52 11Q72 11 112 21M26 13Q36 24 25 31M30 14Q40 23 29 31M34 23Q70 19 117 22M41 25Q55 26 61 32Q50 31 41 25M51 8l13-6 5 7m25 8 8-2 3 3M89 30l13-3-1-1"/>
    <circle cx="19" cy="19" r="3"/><circle cx="19" cy="19" r="1" fill="currentColor"/>
    <g strokeWidth=".9">
      {Array.from({length:14},(_,i)=><path key={i} d={`M${36+i*4} ${13+Math.abs(4-i)*.54}l3 2.6`}/>)}
      {Array.from({length:10},(_,i)=><path key={i} d={`M${42+i*5} ${19+Math.abs(4-i)*.23}l-1-1`}/>)}
      <path d="M117 22l21-9m-15 9 13-5m-17 6 19 8m-14-9 12 5M37 31l10 1m18-1 16-2M55 8l8-4-3 4 6-3"/>
    </g>
  </svg>;
}

export function Island() {
  return <svg className="island" viewBox="0 0 490 244" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="322" cy="85" r="41" fill="currentColor" stroke="none" opacity=".16"/>
    <path d="M282 94a41 41 0 1 1 70 19M284 101l36 2m-35-7 18 1m-6 13h63m-16 4h29m-22-10h28"/>
    <path d="M24 157l27-11 10 2 13-6 13-2 11-7 13-5 14-10 19-9 12-9 20-10 18-16 14-15 11-2 7-13 7-1 6 16 9 3 7 9 18 16 8 4 19 18 17 10 7 1 16 10 14 6 12 9 22 4 22 11 28 4"/>
    <path d="M69 153l27-9 19-9 12-9 47-22 36-39 4-1-9 17-18 19-23 17-7 10-22 14m-23 4 33-20 18-8m35-5 20-41 6-6-3 26-8 19-5 18m22-59 2 16 10 17 2 10 16 16m-20-61 9 16 14 11 8 11 22 13 10 10m-47-47 28 31 32 18 12 11"/>
    <g strokeWidth="1.05">
      <path d="M210 62l9-1 6-7 4-9m7 17 11 14 4 10 12 15 11 16m-40-43 9 19 4 2 10 19m-66-1 15-20 4-10m7 46 6-27 4-8 1-12m-62 45 18-13 9-10m-55 19 23-12m98-8 11 19 9 6m-9-36 9 5 11 13m31 17 18 11 23 9"/>
      {Array.from({length:13},(_,i)=><path key={i} d={`M${212+i*2.6} ${75+Math.abs(i-6)*4}l${(i-6)*2.1} ${18+6*Math.sin(i)}`}/>)}
      <path d="M37 91h38m-14-6h41m-15 6h27M147 57h26m-14 5h8M340 57h25m-13 5h40"/>
    </g>
    <path d="M6 170q33 1 57-8l17-2 24-8 17-1 22-8 21-2 20-6 18 2 14-5 25 2 13-3 23 10 14-4 15 3 16 9 28 3 23 8 27 4 17 6M19 171h452M68 162l29 1 42-8 32-3 26-10 16-1 10-6m52 7 26 9 46 5 38 11m-217 1 43-16 32-4 20 3 19 5 35 9"/>
    <path d="M102 66q10-4 17 4 3-9 14-10m-5 16q6-2 11 3 2-6 9-7M380 87q7-6 16-2 1-9 11-13"/>
    <g strokeWidth="1.15">
      <path d="M9 180h88m9 0h33m-68 6h101m-46 5h77m-22-8h103m-17-4h95m-42 7h20m28-5h91m-62 7h29m-57 5h37M27 195h62m-35 5h11m50 2h58m19-4h118m-52-7h53m-75 16h36m19 2h35m43-10h84m-70 6h40m-303 12h47m29 1h51m24 5h43m-70 9h29"/>
      {Array.from({length:23},(_,i)=><path key={i} d={`M${84+i*12} ${166-14*Math.sin(i/22*Math.PI)}l-9 5m11-2-9 5`}/>)}
    </g>
    <path d="M331 197l9 6h25l8-6zm21-2v-43l-16 41 13-2m8-30 11 31-12-1m-26 17h33m-25 5h16"/>
  </svg>;
}
