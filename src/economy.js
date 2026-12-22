/* =========================================================================
   FRONT — ruda: generacja żył, odrost, statystyki złóż. Wydobycie prowadzą
   wozy (harvesters.js), liczby i powód zmiany są przy ORE w config.js.
   ========================================================================= */

import { COLS, ROWS, BASE_INCOME, ORE, BAL, WAR, ringOf, hqZone } from './config.js';
import { S, SECT, say } from './state.js';
import { shaftRate } from './harvesters.js';
import { isWar } from './campaign.js';

/* ============================ UKŁAD ZŁÓŻ =================================
   Misja kampanii ma STAŁY, AUTORSKI układ pól. Losowa ruda znaczy, że każdy
   przebieg tej samej misji ma inną ekonomię — a wtedy nie da się jej zbalansować:
   „cel 600 kredytów" raz jest za łatwy, raz niewykonalny, i żaden pomiar nie
   mówi nic o misji, tylko o losowaniu.

   Układ podaje się MAPKĄ ZNAKOWĄ w danych misji, wiersz = wiersz siatki:
       ore:['..##..',
            '..#...',
            '......'],
     #  bogata ruda      ·  o  uboga (połowa)      ·  .  puste

   Mapka krótsza albo węższa od siatki po prostu nie sięga dalej — brakujące
   kratki zostają puste, więc siatka może urosnąć (nowe kratki z terenu),
   a mapka nie musi o tym wiedzieć.

   Losowanie zostaje GRZE DOWOLNEJ, gdzie różnorodność jest sensem.           */
export function oreFromMap(map){
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){ S.grid[r][c].ore=0; S.grid[r][c].seam=false; }
  const rich = Math.round(BAL.ORE_MAX * ORE.START);
  for (let r=0;r<Math.min(ROWS, map.length);r++){
    const row = map[r] || '';
    for (let c=0;c<Math.min(COLS, row.length);c++){
      const ch = row[c];
      if (ch==='#'){ S.grid[r][c].seam=true; S.grid[r][c].ore=rich; }
      else if (ch==='o'){ S.grid[r][c].seam=true; S.grid[r][c].ore=Math.round(rich*0.5); }
    }
  }
}

/* Sprawdzian układu autorskiego: czy rafineria ma GDZIE stanąć i czy pojedynczy
   budynek 1×1 nie zablokuje misji (patrz ensureRefinerySpot). Nie poprawia
   niczego po cichu — krzyczy w konsoli, bo to błąd w danych misji, a nie
   sytuacja do naprawienia losowaniem.                                         */
export function checkOreLayout(label){
  const anchors=[];
  for (let r=0;r+2<=ROWS;r++) for (let c=0;c+2<=COLS;c++){
    const cells=[[c,r],[c+1,r],[c,r+1],[c+1,r+1]];
    let clear=true;
    for (const [cc,rr] of cells) if (S.grid[rr][cc].ore>0 || S.grid[rr][cc].b){ clear=false; break; }
    if (!clear) continue;
    for (const [cc,rr] of ringOf('refinery',c,r)) if (S.grid[rr][cc].ore>0){ anchors.push(cells); break; }
  }
  let disjoint=false;
  for (let i=0;i<anchors.length && !disjoint;i++) for (let j=i+1;j<anchors.length;j++){
    const set=new Set(anchors[i].map(([c,r])=>r*100+c));
    if (!anchors[j].some(([c,r])=>set.has(r*100+c))){ disjoint=true; break; }
  }
  if (!anchors.length) console.error('[układ '+label+'] BRAK miejsca na rafinerię przy złożu');
  else if (!disjoint)  console.warn('[układ '+label+'] tylko jedno miejsce na rafinerię — '
                                    +'jeden budynek 1×1 zablokuje misję');
  return { anchors:anchors.length, disjoint };
}

export function genOre(){
  // Dwa osobne pola rudy — strefa górna i dolna — żeby DWIE rafinerie miały
  // sens (jedno pole = jedna rafineria). Wcześniej ruda potrafiła zlać się w
  // jeden klaster: opłacało się postawić jedną raf., a resztę zaorać na gotówkę.
  //
  // WSZYSTKO skaluje się SIATKĄ, bo siatka jest daną misji (misja 1 gra na 5×4,
  // misja 4 na 7×6). Sztywne „2 pola po 4–5 kratek" zjadłoby małą siatkę w całości
  // i nie zostawiło miejsca na rafinerię, która ma z tej rudy ciągnąć.
  const CELLS = COLS*ROWS;
  const nSeeds = CELLS >= 60 ? 3 : CELLS >= 30 ? 2 : 1;              // mały plac = jedno złoże, plac wojny = trzy
  const size0  = Math.max(2, Math.min(5, Math.round(CELLS*0.10/Math.max(1, nSeeds-1))));   // 10×8 → 4, 7×6 → 4, 5×4 → 2
  const ok = (c,r) => c>=0 && c<COLS && r>=0 && r<ROWS && !hqZone(c,r);
  const seeds=[];
  const far = (c,r) => !seeds.some(s=>Math.abs(s.c-c)+Math.abs(s.r-r)<(nSeeds>2 ? 4 : 3));
  const seedIn = (r0,r1) => {
    r0=Math.max(0,Math.min(r0,ROWS-1)); r1=Math.max(r0,Math.min(r1,ROWS-1));
    for (let t=0;t<200;t++){
      const c=(Math.random()*COLS)|0, r=r0+(Math.random()*(r1-r0+1)|0);
      if (ok(c,r) && far(c,r)){ seeds.push({c,r}); return; }
    }
  };
  seedIn(0, Math.max(0, Math.floor(ROWS/2)-(nSeeds>2 ? 2 : 1)));      // pole górne
  if (nSeeds>1) seedIn(Math.ceil(ROWS/2)+(nSeeds>2 ? 1 : 0), ROWS-1); // pole dolne (rozdzielone w pionie)
  if (nSeeds>2) seedIn(0, ROWS-1);                                    // trzecie gdziekolwiek: co partię inny plan bazy
  // „Mniej, ale dłuższe": każde pole WIĘKSZE i głębsze, więc rafineria ciągnie
  // z niego dłużej, zanim spadnie do sączka.
  for (const s of seeds){
    const cells=[{c:s.c,r:s.r}], size=size0+(Math.random()*2|0);
    for (let t=0;t<40 && cells.length<size;t++){
      const b=cells[(Math.random()*cells.length)|0];
      const d=[[0,1],[0,-1],[1,0],[-1,0]][(Math.random()*4)|0];
      const nc=b.c+d[0], nr=b.r+d[1];
      if (!ok(nc,nr) || cells.some(x=>x.c===nc&&x.r===nr)) continue;
      cells.push({c:nc,r:nr});
    }
    const mat = ORE.START + (Math.random()-0.5)*0.2;      // jedno pole bywa trochę bogatsze od drugiego
    for (const x of cells){ S.grid[x.r][x.c].ore=Math.round(BAL.ORE_MAX*mat); S.grid[x.r][x.c].seam=true; }
  }
  // UWAGA: ensureRefinerySpot NIE jest wołane stąd. Musi zobaczyć siatkę ze
  // SZTABEM na niej, a sztab stawia się dopiero po genOre — inaczej gwarantuje
  // miejsca, które sztab zaraz zajmie (pomiar: 118 na 200 układów dawało się
  // zablokować mimo „gwarancji"). Woła je game.buildField po postawieniu sztabu.
}

/* GWARANCJA: na siatce MUSI istnieć miejsce na rafinerię PRZY ZŁOŻU.

   Na ciasnej siatce misji 1 (5×3 = 15 kratek, z czego cztery bierze sztab)
   losowa żyła potrafiła zająć dokładnie te kratki, które były jedynym miejscem
   na rafinerię 2×2 — i misja o ekonomii stawała się nie do przejścia. Pomiar:
   bot postawił elektrownię i utknął, 4:57 bez rafinerii.

   Zamiast losować do skutku, ZDEJMUJEMY kratki żyły od jej brzegu, aż miejsce
   się znajdzie. Żyła jest wtedy mniejsza, ale misja istnieje.                 */
export function ensureRefinerySpot(){
  // Kotwica = miejsce 2×2 wolne i przylegające do rudy. Kryterium DOKŁADNIE
  // takie, jak sprawdza gra przy stawianiu (fits + oreAround) — inaczej
  // gwarantowalibyśmy co innego, niż gracz potem próbuje zrobić.
  const anchors = () => {
    const out=[];
    for (let r=0;r+2<=ROWS;r++) for (let c=0;c+2<=COLS;c++){
      const cells=[[c,r],[c+1,r],[c,r+1],[c+1,r+1]];
      let clear=true;
      for (const [cc,rr] of cells) if (S.grid[rr][cc].ore>0 || S.grid[rr][cc].b){ clear=false; break; }
      if (!clear) continue;
      let near=false;
      for (const [cc,rr] of ringOf('refinery',c,r)) if (S.grid[rr][cc].ore>0){ near=true; break; }
      if (near) out.push(cells);
    }
    return out;
  };
  /* DWIE ROZŁĄCZNE KOTWICE, nie „dwie kotwice".

     Misja 1 nie ma rozbiórki, więc JEDNO miejsce na rafinerię znaczy, że gracz
     bezpowrotnie blokuje tutorial, stawiając tam elektrownię 1×1. Dwie kotwice
     DZIELĄCE kratkę nie pomagają — jedna elektrownia zabija obie. Dopiero dwa
     rozłączne prostokąty gwarantują, że po dowolnym pojedynczym budynku zostaje
     jeszcze gdzie postawić rafinerię.                                          */
  const twoDisjoint = (a) => {
    for (let i=0;i<a.length;i++) for (let j=i+1;j<a.length;j++){
      const set = new Set(a[i].map(([c,r])=>r*100+c));
      if (!a[j].some(([c,r])=>set.has(r*100+c))) return true;
    }
    return false;
  };

  if (twoDisjoint(anchors())) return;

  /* Na ciasnej siatce ZDEJMOWANIE rudy nie działa: żyła ma dwie–trzy kratki,
     więc nie ma z czego brać (pomiar: 125 na 200 układów dało się zablokować
     mimo „gwarancji"). Trzeba PRZESUNĄĆ ZŁOŻE, nie je zdzierać — ta sama ilość
     rudy, inne miejsce. Losujemy nowe położenie i sprawdzamy; jeśli żadne nie
     spełni warunku, zostawiamy najlepsze z prób. Ruda na 18 kratkach to
     kilkanaście możliwych układów, więc 80 prób z zapasem je pokrywa.          */
  const cells = [];
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) if (S.grid[r][c].seam) cells.push([c,r]);
  const size = Math.max(2, cells.length);
  const clearOre = () => { for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
      if (S.grid[r][c].seam){ S.grid[r][c].seam=false; S.grid[r][c].ore=0; } } };
  const amount = cells.length ? S.grid[cells[0][1]][cells[0][0]].ore : Math.round(BAL.ORE_MAX*ORE.START);
  const free = (c,r) => { const g=S.grid[r] && S.grid[r][c]; return g && !g.b && !g.seam && !hqZone(c,r); };
  const seedAt = () => {
    const blob=[];
    for (let t=0;t<60 && !blob.length;t++){
      const c=(Math.random()*COLS)|0, r=(Math.random()*ROWS)|0;
      if (free(c,r)) blob.push([c,r]);
    }
    if (!blob.length) return false;
    for (let t=0;t<40 && blob.length<size;t++){
      const [bc,br]=blob[(Math.random()*blob.length)|0];
      const [dc,dr]=[[1,0],[-1,0],[0,1],[0,-1]][(Math.random()*4)|0];
      const nc=bc+dc, nr=br+dr;
      if (nc<0||nc>=COLS||nr<0||nr>=ROWS) continue;
      if (!free(nc,nr) || blob.some(x=>x[0]===nc&&x[1]===nr)) continue;
      blob.push([nc,nr]);
    }
    for (const [c,r] of blob){ S.grid[r][c].seam=true; S.grid[r][c].ore=amount; }
    return true;
  };

  let best=null, bestN=-1;
  for (let t=0;t<80;t++){
    clearOre();
    if (!seedAt()) continue;
    const a = anchors();
    if (twoDisjoint(a)) return;                       // znalezione — zostaw jak jest
    if (a.length > bestN){
      bestN = a.length;
      best = [];
      for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) if (S.grid[r][c].seam) best.push([c,r]);
    }
  }
  clearOre();
  for (const [c,r] of (best||cells)){ S.grid[r][c].seam=true; S.grid[r][c].ore=amount; }
}

// Karta bonus (NOWE ZŁOŻE): dokłada świeżą, bogatą żyłę w wolnym miejscu siatki.
// Comeback-lever, gdy pola się wypaliły — „+1 ruda na planszy" z talii.
export function seedSeam(){
  const empty = (c,r) => { const g=S.grid[r]&&S.grid[r][c]; return g && !g.b && !g.seam && g.ore<=0 && !hqZone(c,r); };
  const seeds=[];
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) if (empty(c,r)) seeds.push({c,r});
  if (!seeds.length){ say('BRAK MIEJSCA NA NOWĄ ŻYŁĘ','warn'); return false; }
  const s = seeds[(Math.random()*seeds.length)|0];
  const cells=[{c:s.c,r:s.r}], size=4+(Math.random()*2|0);   // 4–5 kratek, jak pola startowe
  for (let t=0;t<40 && cells.length<size;t++){
    const b=cells[(Math.random()*cells.length)|0];
    const d=[[0,1],[0,-1],[1,0],[-1,0]][(Math.random()*4)|0];
    const nc=b.c+d[0], nr=b.r+d[1];
    if (nc<0||nc>=COLS||nr<0||nr>=ROWS) continue;
    if (!empty(nc,nr) || cells.some(x=>x.c===nc&&x.r===nr)) continue;
    cells.push({c:nc,r:nr});
  }
  // Świeże złoże z karty jest PEŁNE — to nagroda, ma od razu robić robotę.
  for (const x of cells){ S.grid[x.r][x.c].ore=Math.round(BAL.ORE_MAX); S.grid[x.r][x.c].seam=true; }
  say('◆ NOWE ZŁOŻE — '+cells.length+' KRATEK RUDY','good');
  return true;
}

export function oreAround(t,c,r){
  let n=0, res=0;
  for (const [cc,rr] of ringOf(t,c,r)){ if (S.grid[rr][cc].ore>0){ n++; res+=S.grid[rr][cc].ore; } }
  return {n,res};
}
export function oreTotal(){
  let n=0;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) n+=S.grid[r][c].ore;
  return n;
}
const regen = () => isWar() ? WAR.REGEN : ORE.REGEN;
// kr./s z tego, co wozy właśnie wożą (szacunek kursu, nie skoki przy zrzutach)
export const incomeRate = () => BASE_INCOME + S.harv.reduce((v,h)=> v + h.rate, 0) + shaftIncome();
/* Stan rudy dla HUD-u: ile zostało w bazie, na jak długo (s, Infinity = odrost
   nadąża) i ile wozów pracuje na froncie.                                       */
export function oreStat(){
  let cells=0, drain=0, front=0;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) if (S.grid[r][c].seam && S.grid[r][c].ore<BAL.ORE_MAX) cells++;
  for (const h of S.harv){ if (h.q) front++; else drain += h.rate; }
  const total=oreTotal(), net=drain-cells*regen();
  return { total, front, trucks:S.harv.length, left: net>0.3 ? total/net : Infinity };
}
export const shaftIncome = () => SECT.reduce((v,q)=> v + shaftRate(q), 0);      // szyby na dalekich złożach
export const fieldsOwned = () => SECT.filter(q=>q.oreMax && q.own===1);
export function seamsAlive(){
  let n=0;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) if (S.grid[r][c].seam) n++;
  return n;
}
export const seamsTapped = () => S.harv.filter(h=>h.g).length;      // ile wozów pracuje na żyłach w bazie
// Odrost: żyły w bazie powoli (podłoga, z której da się wrócić), złoża na froncie szybciej.
export function regrow(dt){
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
    const g=S.grid[r][c];
    if (g.seam && !g.b && g.ore<BAL.ORE_MAX) g.ore = Math.min(BAL.ORE_MAX, g.ore + regen()*dt);
  }
  for (const q of SECT) if (q.oreMax && q.ore<q.oreMax) q.ore = Math.min(q.oreMax, q.ore + ORE.F_REGEN*dt);
}
