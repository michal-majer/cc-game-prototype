/* =========================================================================
   FRONT — HARVESTERY: to one przywożą kredyty.

   Każda czynna rafineria ma `bHarv` wozów. Kurs = dojazd po wolnych kratkach
   + kopanie + powrót + zrzut; kredyty wpadają dopiero przy zrzucie. Stąd biorą
   się wszystkie decyzje o rudzie:
     · rafineria dalej od żyły zarabia mniej (dłuższy kurs),
     · więcej wozów = szybciej, ale żyły w bazie są skończone,
     · trzymane złoże TUŻ PRZED BAZĄ (`trucks` w missions.js) przyciąga wozy: kurs jest
       wart więcej, ale wóz można stracić,
     · złoże DALEKO na froncie kopie szyb na miejscu: płaci, dopóki trzymasz cel
       i nie ma przy nim wroga. Do 22.12.2026 jeździły tam wozy — kurs płacił za
       długość, więc cała kolumna jechała pod bastion i tam ginęła.
   Wóz sam wybiera najlepszy kurs (kr./s), sam zawraca przed wrogiem i sam
   szuka następnej żyły. Gracz decyduje o miejscu, poziomie i o froncie.
   ========================================================================= */

import { S, SECT, say } from './state.js';
import { BASE_X, BASE_Y, BASE_R, CELL, COLS, ROWS, CO, ORE, LANE_Y, ringOf, roadY, roadHalf } from './config.js';
import { bHarv } from './buildings.js';
import { explode } from './effects.js';
import { boom } from './audio.js';

const cell = (c, r) => ({ x:BASE_X+(c+0.5)*CELL, y:BASE_Y+(r+0.5)*CELL });

// Złoże leży po południowej stronie traktu — budowla celu stoi po północnej (scene3d.objZ).
export function fieldPos(q){
  const x = q.x + 40, i = Math.max(0, q.road);
  return { x, y: roadY(i, x) + roadHalf(x)*0.80 };      // skraj drogi: środkiem idzie wojsko, dalej są już drzewa i skarpa
}
// wozy jeżdżą tylko na złoże przed bramą; dalsze ma własny szyb
export const truckField = q => !!q.oreMax && !!q.trucks;
const enemyNear = (x, y, r) => S.units.some(u => u.side==='e' && u.hp>0 && Math.abs(u.x-x)<r && Math.hypot(u.x-x, u.y-y)<r);
// Czy na złoże wolno wysłać wóz: cel nasz, wrogów nie ma przy złożu ani na drodze do niego.
export function fieldOpen(q){
  if (!truckField(q) || q.own!==1 || q.ore < 60) return false;
  const p = fieldPos(q), lim = p.x + ORE.F_SAFE + 60;
  return !S.units.some(u => u.side==='e' && u.hp>0 && u.x < lim && (q.road<0 || u.lane===q.road || u.x < BASE_R+60));
}

/* Drogi z rafinerii po WOLNYCH kratkach (Dijkstra na 42 kratkach). Budynek jest
   przeszkodą, żyła nie. `wt` = rafineria stojąca albo dopiero planowana {c,r}.  */
function reach(ref){
  const N = COLS*ROWS, D = new Array(N).fill(Infinity), P = new Array(N).fill(-1), done = new Array(N).fill(false);
  const cx = BASE_X+(ref.c+1)*CELL, cy = BASE_Y+(ref.r+1)*CELL;
  const inRef = (c, r) => c>=ref.c && c<ref.c+2 && r>=ref.r && r<ref.r+2;
  const free = (c, r) => c>=0 && r>=0 && c<COLS && r<ROWS && !S.grid[r][c].b && !inRef(c, r);
  for (const [c, r] of ringOf('refinery', ref.c, ref.r)) if (free(c, r)){ const p = cell(c, r); D[r*COLS+c] = Math.hypot(p.x-cx, p.y-cy)*0.42; }
  for (;;){
    let k = -1; for (let i=0;i<N;i++) if (!done[i] && D[i]<Infinity && (k<0 || D[i]<D[k])) k = i;
    if (k<0) break;
    done[k] = true; const c = k%COLS, r = (k/COLS)|0;
    for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++){
      if (!dx && !dy || !free(c+dx, r+dy) || (dx && dy && !(free(c+dx, r) && free(c, r+dy)))) continue;
      const j = (r+dy)*COLS+c+dx, d = D[k] + CELL*(dx && dy ? 1.41 : 1);
      if (d < D[j]){ D[j] = d; P[j] = k; }
    }
  }
  const path = k => { const out = []; for (let i=k;i>=0;i=P[i]) out.unshift(cell(i%COLS, (i/COLS)|0));
    if (out.length) out.unshift({ x:cx+(out[0].x-cx)*0.58, y:cy+(out[0].y-cy)*0.58 }); return out; };
  return { D, path, cx, cy };
}
// trasa na złoże: przez bazę do bramy, potem poboczem drogi
function lanePath(R, q){
  let g = -1; for (let r=0;r<ROWS;r++){ const k = r*COLS+COLS-1; if (R.D[k]<Infinity && (g<0 || R.D[k]+Math.abs(cell(0,r).y-LANE_Y)*0.6 < R.D[g]+Math.abs(cell(0,(g/COLS)|0).y-LANE_Y)*0.6)) g = k; }
  const out = g>=0 ? R.path(g) : [{ x:R.cx, y:R.cy }], f = fieldPos(q), i = Math.max(0, q.road);
  for (let x=BASE_R+40; x<f.x-60; x+=80) out.push({ x, y:roadY(i, x)+roadHalf(x)*0.42 });
  out.push(f);
  let d = g>=0 ? R.D[g] : 60; for (let k=Math.max(1, out.length-1); k>0; k--){ const a = out[k-1], b = out[k]; if (b.x > BASE_R) d += Math.hypot(b.x-a.x, b.y-a.y); }
  return { out, d };
}
const cycle = (d, n=0) => 2*d/ORE.SPD + ORE.MINE*(1+n) + ORE.DUMP;

/* Najlepszy kurs dla wozu z tej rafinerii. `taken` mówi, ile wozów już jedzie do
   danej żyły: następny w kolejce czeka, więc żyły rozkładają się same.          */
function best(ref, R, taken, skipFields){
  let top = null;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
    const g = S.grid[r][c], k = r*COLS+c; if (!g.seam || g.b || R.D[k]===Infinity) continue;
    const n = taken.get(g)||0, val = Math.min(ORE.LOAD, g.ore - n*ORE.LOAD); if (val < ORE.MIN) continue;
    const cyc = cycle(R.D[k], n), rate = val/cyc;
    if (!top || rate > top.rate) top = { g, k, val, rate, cyc };
  }
  if (!skipFields) for (const q of SECT){
    if (!fieldOpen(q) || (taken.get(q)||0) >= ORE.F_SLOTS) continue;
    const L = lanePath(R, q), cyc = cycle(L.d), val = Math.min(q.ore, Math.round(q.rate*cyc)), rate = val/cyc;
    if (!top || rate > top.rate) top = { q, path:L.out, val, rate, cyc };
  }
  if (top && !top.path) top.path = R.path(top.k);
  return top;
}
// Szyb na dalekim złożu: ile kr./s daje teraz (0 = nie nasz, pusty albo pod ostrzałem).
export function shaftRate(q){
  if (!q.oreMax || q.own!==1 || q.ore < 5 || truckField(q)) return 0;
  const p = fieldPos(q); return enemyNear(p.x, p.y, ORE.F_SAFE) ? 0 : q.rate*ORE.SHAFT;
}
function takenNow(skip){
  const m = new Map();
  for (const h of S.harv) if (h!==skip && (h.state==='toVein' || h.state==='mining')){ const t = h.g || h.q; if (t) m.set(t, (m.get(t)||0)+1); }
  return m;
}
/* Ile kr./s da rafineria postawiona na (c,r) — podgląd przy stawianiu. Liczy
   żyły w bazie, bez złóż na froncie: te zależą od wojny, nie od miejsca.        */
export function siteRate(c, r, slots = 2 + (S.harvBonus||0)){
  const R = reach({ c, r }), taken = takenNow(); let sum = 0;
  for (let i=0;i<slots;i++){ const b = best(null, R, taken, true); if (!b) break; sum += b.rate; taken.set(b.g, (taken.get(b.g)||0)+1); }
  return sum;
}

function send(h){
  const t = best(h.ref, reach(h.ref), takenNow(h), false);
  if (!t){ h.state = 'idle'; h.timer = 1.2; h.rate = 0; h.g = h.q = null; return; }
  h.g = t.g || null; h.q = t.q || null; h.path = t.path; h.pi = 0; h.val = t.val; h.rate = t.rate; h.state = 'toVein';
}
const retreat = h => { h.path = h.path.slice(0, h.pi+1).reverse(); h.pi = 0; h.state = 'toBase'; h.rate = 0; };
// jazda po punktach; true = dojechał do końca
function drive(h, dt){
  let step = ORE.SPD*dt;
  while (h.pi < h.path.length){
    const p = h.path[h.pi], tx = p.x+h.ox, ty = p.y+h.oy, dx = tx-h.x, dy = ty-h.y, d = Math.hypot(dx, dy);
    if (d > 0.5){ let a = (Math.atan2(dy, dx)-h.ang) % 6.28319; if (a > 3.14159) a -= 6.28319; else if (a < -3.14159) a += 6.28319; h.ang += Math.max(-9*dt, Math.min(9*dt, a)); }
    if (d > step){ h.x += dx/d*step; h.y += dy/d*step; return false; }
    h.x = tx; h.y = ty; step -= d; h.pi++;
  }
  return true;
}

/* Krok wszystkich wozów. Zwraca kredyty zrzucone w tym kroku: {base, front}.   */
export function updHarvesters(dt){
  let base = 0, front = 0;
  const refs = S.buildings.filter(b => b.type==='refinery');
  for (const q of SECT){
    const take = Math.min(q.ore||0, shaftRate(q)*dt); q.dig = take > 0; if (!take) continue;
    q.ore -= take; front += take; q.bag = (q.bag||0) + take;
    if (q.bag >= 50){ const p = fieldPos(q); if (S.pops.length<30) S.pops.push({ x:p.x, y:p.y, n:Math.round(q.bag), t:0, ore:1 }); q.bag = 0; }
  }
  S.harv = S.harv.filter(h => refs.includes(h.ref));
  for (const b of refs){
    const mine = S.harv.filter(h => h.ref===b), want = b.powered ? bHarv(b) : mine.length;
    b.lost = (b.lost||[]).map(t => t-dt).filter(t => t>0);                    // zniszczone czekają na następcę
    if (mine.length + b.lost.length < want){
      const i = mine.length;
      S.harv.push({ ref:b, x:b.x, y:b.y, ang:0, state:'idle', timer:0.5*i, hp:ORE.HP, rate:0, val:0, load:0, path:[], pi:0,
                    ox:((i*2)%3-1)*7, oy:((i*5)%3-1)*7 });
    }
  }
  for (const h of S.harv){
    if (h.flash>0) h.flash -= dt*5;
    // w polu: wróg w zasięgu bije, a na widok wroga wóz zawraca
    if (h.x > BASE_R+20){
      let n = 0, by = null;
      for (const u of S.units) if (u.side==='e' && u.hp>0 && Math.abs(u.x-h.x)<ORE.HIT && Math.hypot(u.x-h.x, u.y-h.y)<ORE.HIT){ n++; by = by||u; }
      if (n){
        h.hp -= n*ORE.DPS*dt; h.hitT = (h.hitT||0)-dt;
        if (h.hitT<=0){ h.hitT = 0.3; h.flash = 1; S.tracers.push({ by, x1:by.x, y1:by.y, x2:h.x, y2:h.y, t:0.08, c:CO.red, w:1 }); }
      }
      if (h.hp<=0){
        explode(h.x, h.y, 26, CO.warn); boom(0.3); S.shake = Math.max(S.shake, 4);
        say('Straciliśmy harvester. Następny za '+ORE.RESPAWN+' s.', 'bad');
        h.ref.lost.push(ORE.RESPAWN); h.dead = true; if (S.stat) S.stat.harvLost = (S.stat.harvLost||0)+1; continue;
      }
      if ((h.state==='toVein' || h.state==='mining') && h.q && (h.q.own!==1 || enemyNear(h.x, h.y, ORE.F_SAFE))){ if (h.state==='mining') h.pi = h.path.length-1; retreat(h); }
    } else if (h.hp < ORE.HP) h.hp = Math.min(ORE.HP, h.hp+40*dt);            // w bazie wóz się łata

    if (h.state==='idle'){ h.timer -= dt; if (h.timer<=0 && h.ref.powered) send(h); continue; }
    if (h.state==='toVein'){
      if (h.g && (h.g.b || !h.g.seam || h.g.ore<ORE.MIN*0.5)){ retreat(h); continue; }   // żyłę zabudowano albo ktoś był szybszy
      if (drive(h, dt)){ h.state = 'mining'; h.timer = ORE.MINE; }
      continue;
    }
    if (h.state==='mining'){
      // przy żyle kopie jeden wóz naraz: reszta czeka w kolejce
      if (h.g && S.harv.some(o => o!==h && o.state==='mining' && o.g===h.g && o.timer<h.timer)) continue;
      h.timer -= dt; if (h.timer>0) continue;
      const src = h.g || h.q, take = Math.min(src.ore, h.val);
      src.ore -= take; h.load = take; h.path = h.path.slice().reverse(); h.pi = 0; h.state = 'toBase';
      if (h.g && src.ore < ORE.MIN && !src.dry){ src.dry = true; say('Żyła wyczerpana. Możesz zabudować tę kratkę.', 'warn'); }
      continue;
    }
    if (h.state==='toBase'){ if (drive(h, dt)){ h.state = 'dumping'; h.timer = h.load>0 ? ORE.DUMP : 0.2; } continue; }
    h.timer -= dt; if (h.timer>0) continue;                                    // zrzut
    if (h.load>0){
      if (h.q) front += h.load; else base += h.load;
      if (S.pops.length<30) S.pops.push({ x:h.x, y:h.y, n:Math.round(h.load), t:0, ore:1 });
      h.load = 0;
    }
    if (h.ref.powered) send(h); else { h.state = 'idle'; h.timer = 1; }
  }
  if (S.harv.some(h => h.dead)) S.harv = S.harv.filter(h => !h.dead);
  return { base, front };
}
