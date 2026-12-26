/* =========================================================================
   FRONT — co kto zabiera wrogowi: ile wartości wroga (w kredytach) zdejmuje każda karta na wydany kredyt,
   z podziałem na ludzi, pojazdy i lotnictwo, a osobno ile zdrowia bossa na 100 kredytów. Liczniki: K.wart i K.wBoss (battle.krTake).

     SLAWA=700 WYGRANE=0 SILNY=1.7 BOT=kolej RUNS=6 node tools/wartosc-test.mjs     # cztery procesy, każdy z innym korpusem
   ========================================================================= */
import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
if (process.env.PROC){ const { wyprawa, zasiej, B } = await import('./wyprawa-test.mjs'); const F=globalThis.__front, S=F.S, out=[]; let last=null;
  const n=+process.env.RUNS||4, z=+process.env.PROC;
  const org=F.startRunBattle; const all=[]; F.startRunBattle=(...a)=>{ const K=org(...a); all.push(K); return K; };
  let win=0; for (let i=0;i<n;i++) win+=!!wyprawa(z+i).win;
  const r={ win, n, b:all.map(K=>({ boss:K.spec.kind==='boss'?K.spec.bi:-1, t:K.t, wart:K.wart, wB:K.wBoss, uz:Object.fromEntries(K.cards.map(c=>[c.type,c.used*c.cost])) })) };
  console.log('@@'+JSON.stringify(r)); process.exit(0); }
const res=await Promise.all([1,101,201,301].map((z,i)=>new Promise(ok=>{ const p=spawn('node',[fileURLToPath(import.meta.url)],{ env:{...process.env,PROC:z,KORPUS:process.env.KORPUS||['piechota','pancerny','desant','ogniowy'][i]} }); let o='',e=''; p.stdout.on('data',d=>o+=d); p.stderr.on('data',d=>e+=d); p.on('close',()=>{ const l=o.split('\n').find(x=>x.startsWith('@@')); if(!l) console.log(e.slice(0,600)); ok(l?JSON.parse(l.slice(2)):{win:0,n:0,b:[]}); }); })));
const b=res.flatMap(r=>r.b), T=['inf','rkt','ogn','snip','lazik','tank','arty','kolos','heli'], s=(L,f)=>L.reduce((a,x)=>a+(f(x)||0),0);
console.log(`wygrane ${s(res,r=>r.win)}/${s(res,r=>r.n)}, bitew ${b.length}`);
const zw=b.filter(x=>x.boss<0); console.log('karta    zabrane/kredyt   ludzie pojazdy lotn. |  boss: % zdrowia na 100 kr.  1    2    3   (wydane na bossów)');
for (const t of T){ const kr=s(zw,x=>x.uz[t]); const bs=[0,1,2].map(i=>{ const L=b.filter(x=>x.boss===i&&x.uz[t]); const k=s(L,x=>x.uz[t]); return k>300?(1e4*s(L,x=>x.wB[t])/k).toFixed(1):'-'; });
  console.log(t.padEnd(8),(s(zw,x=>x.wart[t])/kr).toFixed(2).padStart(8),' '.repeat(8),...['z','p','l'].map(g=>(s(zw,x=>x.wart[t+g])/kr).toFixed(2).padStart(6)),' | ',' '.repeat(24),...bs.map(x=>x.padStart(5)), Math.round(s(b.filter(x=>x.boss>=0),x=>x.uz[t]))); }
const cz=[0,1,2].map(i=>{ const L=b.filter(x=>x.boss===i); return L.length?Math.round(s(L,x=>x.t)/L.length)+'s z '+L.length:'-'; }); console.log('czas z bossem:',cz.join(' · '));
