/* =========================================================================
   FRONT — ROZKAZY GENERAŁA (aktywne moce) i SUPERBROŃ

   Armia walczy sama, więc między falami gracz nie miał nic do roboty poza
   suwakiem linii. Rozkazy to jego ręka na polu bitwy (pomysł: docs/rozkazy.md):

     [Q] ZRYW     T1  BARAK          cała armia: leczenie, szybszy marsz i ogień
     [W] DESANT   T2  RADAR          celujesz; drużyna na spadochronach, także za ich linię
     [E] NALOT    T3  LABORATORIUM   celujesz; po ~1 s seria bomb wzdłuż drogi
     [R] GŁOWICA  T3  SILOS          kasuje wszystko w kole, swoich też

   ROZKAZ TRZEBA SOBIE ZBUDOWAĆ. Do 22.12.2026 wszystkie działały od pierwszej
   sekundy i wracały po kilkunastu — były więc hałasem, nie decyzją. Teraz każdy
   przychodzi z budynkiem swojego progu technologii (config.TECH), traci ważność,
   gdy budynek padnie albo zgaśnie, i ładuje się OSOBNYM, długim zegarem — jak
   wsparcia w C&C. Zegary przyspieszają trzymane sektory i wyraźna przewaga
   wroga, więc rozkazy są też sposobem na powrót do gry.

   WRÓG MA TO SAMO, zawsze z zapowiedzią na ziemi: nalot na największe skupisko
   Twojej armii (kto trzyma wszystko w kupie, ten płaci) i własny silos, który
   zaczyna odliczać późno, a STAJE, dopóki bijesz bastion. To on kończy partie,
   które inaczej stałyby w miejscu.

   Wszystko, co leci albo tyka, siedzi w S (S.strikes, S.drops, S.planes), a
   render tylko to czyta. Strzały idą przez dmgTo — te same pancerze co w walce.
   ========================================================================= */

import { S, say } from './state.js';
import { ORD, U, B, CO, BASE_R, roadCount, roadY, clamp } from './config.js';
import { isWar } from './campaign.js';
import { dmgTo, spawn, distTo } from './sim.js';
import { razy, razyE } from './battle.js';
import { eRatio, eTier } from './enemy.js';
import { tier } from './buildings.js';
import { secP } from './sectors.js';
import { explode } from './effects.js';
import { boom, siren } from './audio.js';

export const ORDERS = [
  { id:'zryw',    key:'Q', ico:'zryw', name:'Zryw',    cd:70,  req:'barracks',
    d:'Cała armia odzyskuje ćwierć sił i przez 9 s szybciej idzie i strzela.' },
  { id:'desant',  key:'W', ico:'desant', name:'Desant',  cd:85,  req:'radar', aim:true, r:46,
    d:'Drużyna na spadochronach w dowolnym miejscu przed bastionem.' },
  { id:'nalot',   key:'E', ico:'nalot', name:'Nalot',   cd:110, req:'lab',   aim:true, r:92,
    d:'Seria bomb wzdłuż drogi, przebija pancerz.' },
  { id:'glowica', key:'R', ico:'glowica', name:'Głowica', cd:0,   req:'silo',  aim:true, r:165, silo:true,
    d:'Kasuje wszystko w kole, swoich też.' },
];
export const orderById = id => ORDERS.find(o => o.id === id);
// budynek, który daje rozkaz: 2 = stoi i ma prąd · 1 = stoi, ale nie działa (budowa, brak prądu) · 0 = nie ma go
export const orderSrc = o => S.buildings.some(b => b.type === o.req && b.powered) ? 2 : S.buildings.some(b => b.type === o.req) ? 1 : 0;
// ile razy szybciej niż w tabeli ładuje się dziś rozkaz: sektory, przewaga wroga, karty
const pace = () => S.ord.rate*(1 + secP()*ORD.SECT + (S.wave > 1 && eRatio() > 1.3 ? ORD.BEHIND : 0));
export const leftOf = o => (1 - (S.ord.ch[o.id] || 0))*o.cd/((S.ord.mul[o.id] || 1)*S.ord.pace);
export const DROP_FALL = 1.9;                       // tyle spada desant (render rysuje spadochrony)
export const RALLY = { t:9, spd:1.4, rate:1.35, heal:0.25 };
const BOMBS = 8, BOMB_DX = 25, BOMB_DT = 0.085;

export function resetOrders(){
  S.ord = { ch:{}, seen:{}, mul:{}, used:{}, rate:1, pace:1, squad:['inf','inf','inf','inf','inf','inf','rkt','rkt','rkt'] };   // ch: naładowanie 0..1
  S.aim = null; S.tier = S.topTier = 1; S.rally = 0; S.strikes = []; S.drops = []; S.planes = [];
  S.eAirN = 0; S.eAir = ORD.E_EVERY*0.5; S.eSilo = null; S.basHurtT = 0; S.nuke = 0;
}

/* ------------------------------ GRACZ ----------------------------------- */
const silos = () => S.buildings.filter(b => b.type === 'silo' && !(b.build > 0));
// najbardziej naładowany silos: { b, left } albo null, gdy żaden nie stoi
export function siloState(){
  let best = null;
  for (const b of silos()){ const left = Math.max(0, ORD.SILO - (b.charge || 0)); if (!best || left < best.left) best = { b, left }; }
  return best;
}
// czemu NIE można teraz odpalić ('' = można) — jeden tekst dla przycisku, klawisza i bota
export function orderBlock(o){
  if (!isWar() || S.state !== 'play') return 'Nie teraz';
  if (!S.ready) return 'Najpierw zacznij partię';
  if (o.silo){ const s = siloState();
    if (!s) return 'Najpierw postaw silos';
    if (!s.b.powered) return 'Silos nie ma prądu';
    return s.left > 0 ? 'Głowica za ' + Math.ceil(s.left) + ' s' : ''; }
  const src = orderSrc(o);
  if (src < 2) return (src ? B[o.req].name + ' jeszcze nie działa' : 'Najpierw postaw: ' + B[o.req].name.toLowerCase());
  if ((S.ord.ch[o.id] || 0) < 1) return o.name + ' za ' + Math.ceil(leftOf(o)) + ' s';
  return '';
}
const nearestRoad = (x, y) => { let b = 0, bd = 1e9; for (let i = 0; i < roadCount(); i++){ const d = Math.abs(roadY(i, x) - y); if (d < bd){ bd = d; b = i; } } return b; };
// desant nie ląduje w bazie ani pod samym bastionem — inaczej byłby teleportem na cel
export const dropRange = () => [BASE_R + 40, S.bastion.x - 250];

// zwraca '' po odpaleniu albo powód odmowy
export function fireOrder(id, x, y){
  const o = orderById(id); if (!o) return 'Nie ma takiego rozkazu';
  const why = orderBlock(o); if (why) return why;
  if (id === 'nalot') bombRun('p', x, y, 1.0);
  if (id === 'desant'){
    const [x0, x1] = dropRange();
    if (x < x0 || x > x1) return x < x0 ? 'Za blisko własnej bazy' : 'Za blisko bastionu';
    const road = nearestRoad(x, y), cy = roadY(road, x);
    S.ord.squad.forEach((t, i) => S.drops.push({ type:t, x:x + (i % 4)*18 - 27, y:cy + ((i / 4) | 0)*26 - 13 + Math.random()*8, road, t:-i*0.09 }));
    S.planes.push({ x:x - 820, y:cy, v:900, side:'p', t:0 });
    say('Desant w drodze', 'good');
  }
  if (id === 'zryw'){
    S.rally = RALLY.t;
    for (const u of S.units) if (u.side === 'p'){ u.hp = Math.min(u.maxHp, u.hp + u.maxHp*RALLY.heal); u.flash = 1; }
    say('Zryw! Cała armia naprzód.', 'good'); S.shake = Math.max(S.shake, 6); siren();
  }
  if (id === 'glowica'){
    const s = siloState(); s.b.charge = 0; s.b.flash = 1;
    explode(s.b.x, s.b.y, 40, CO.warn);
    warhead('p', x, y, 3.0);
    say('Głowica w powietrzu', 'warn'); siren();
  }
  S.ord.ch[id] = 0;
  S.ord.used[id] = (S.ord.used[id] || 0) + 1;
  if (S.stat) S.stat.orders = S.ord.used;
  S.aim = null;
  return '';
}

/* -------------------------- UDERZENIA (obie strony) ---------------------- */
export function bombRun(side, x, y, wait, k = 1){
  S.strikes.push({ kind:'nalot', k, side, x, y, r:orderById('nalot').r, t:wait, T:wait, n:0 });
  // samolot mija cel dokładnie wtedy, kiedy spadają bomby
  S.planes.push({ x:x + (side === 'p' ? -1 : 1)*900*(wait + BOMBS*BOMB_DT/2), y, v:side === 'p' ? 900 : -900, side, t:0 });
}
function warhead(side, x, y, wait){
  S.strikes.push({ kind:'glowica', side, x, y, r:orderById('glowica').r, t:wait, T:wait });
}
const foesOf = side => side === 'p' ? S.units.filter(u => u.side === 'e') : S.units.filter(u => u.side === 'p');
function hitBastion(side, x, y, r, dmg){
  if (side === 'p' && !S.bastion.dead && S.bastion.target && (S.kr ? distTo({ x, y }, S.bastion) < r : Math.hypot(S.bastion.x - x, S.bastion.y - y) < r + 60)) dmgTo(S.bastion, dmg, null, true);
}
function dropBomb(k){
  const dir = k.side === 'p' ? 1 : -1, bx = k.x + dir*(k.n - (BOMBS - 1)/2)*BOMB_DX, by = k.y + (k.n % 2 ? 17 : -17) + Math.random()*10 - 5;
  if (k.base){                                       // nalot na bazę: bomby biją w budynki (osłona z gniazda działa jak zawsze)
    for (const b of S.buildings){ if (S.kr && !b.baza) continue; const hx = B[b.type].fp[0]*26, hy = B[b.type].fp[1]*26;
      if (Math.hypot(Math.max(0, Math.abs(b.x - bx) - hx), Math.max(0, Math.abs(b.y - by) - hy)) <= 24) dmgTo(b, b.type === 'hq' ? 60 : ORD.E_BASE_DMG, null, true); }
    explode(bx, by, 26, CO.warn); boom(0.4); S.shake = Math.max(S.shake, 7); return;
  }
  const dmg = (k.side === 'p' ? 72 : 46)*(k.k || 1);
  for (const u of foesOf(k.side)) if (Math.hypot(u.x - bx, u.y - by) <= 42) dmgTo(u, dmg*(S.kr ? k.side === 'p' ? razyE(u) : razy(u) : 1), null, true);
  hitBastion(k.side, bx, by, 42, 45);
  explode(bx, by, 26, CO.warn); boom(0.4); S.shake = Math.max(S.shake, 7);
}
function blast(k){
  // środek zabija wszystko, brzeg rani: 100% → 45% obrażeń. Własnych też — to jest cena.
  for (const u of S.units){ const d = Math.hypot(u.x - k.x, u.y - k.y); if (d <= k.r) dmgTo(u, 520*(1 - 0.55*d/k.r), null, true); }
  hitBastion(k.side, k.x, k.y, k.r, 750);
  if (k.side === 'e') for (const b of S.buildings){ const d = Math.hypot(b.x - k.x, b.y - k.y); if (d <= k.r*0.8){ b.hp -= b.type === 'hq' ? 500 : 330*(1 - 0.5*d/k.r); b.flash = 1; } }
  explode(k.x, k.y, 90, CO.warn, 'nuke');
  for (let i = 0; i < 9; i++){ const a = i*0.698; explode(k.x + Math.cos(a)*k.r*0.6, k.y + Math.sin(a)*k.r*0.45, 34, CO.warn); }
  S.nuke = 1; S.shake = Math.max(S.shake, 30); boom(1); siren();
}

/* ------------------------------ WRÓG ------------------------------------ */
// najgęstsze skupisko wojsk danej strony w promieniu r: { x, y, n }
export function cluster(side, r, xMin = -1e9){
  let best = null;
  const list = S.units.filter(u => u.side === side && u.hp > 0 && u.x > xMin);
  for (const a of list){
    let n = 0, sx = 0, sy = 0;
    for (const o of list) if (Math.abs(o.x - a.x) < r && Math.abs(o.y - a.y) < r*0.6){ const w = U[o.type].hp; n += w; sx += o.x*w; sy += o.y*w; }
    if (n && (!best || n > best.w)) best = { x:sx/n, y:sy/n, w:n };
  }
  if (best) best.n = list.filter(o => Math.hypot(o.x - best.x, o.y - best.y) < r).length;
  return best;
}
export function enemyStrike(wait){
  const c = cluster('p', 90, BASE_R - 20); if (!c || c.n < (S.kr ? 2 : 5)) return false;
  bombRun('e', c.x, c.y, wait || ORD.E_WARN, S.kr ? 1.4 : 1);        // w wyprawie jest mniej ludzi, za to twardszych
  say('Ich nalot! Cofnij linię.', 'bad'); siren();
  return true;
}
/* NALOT NA BAZĘ. Ciasna baza zbiera premie od sąsiadów (layout.js), ale jest też
   najlepszym celem — to jest jej cena. GNIAZDO RAKIETOWE w pobliżu celu strąca
   część bomb, więc obrona nieba też ma swoje miejsce na placu.                */
function richSpot(r){
  let best = null, bv = -1;
  for (const b of S.buildings){ let v = 0;
    for (const o of S.buildings) if (o.type !== 'hq' && Math.hypot(o.x - b.x, o.y - b.y) < r) v += B[o.type].cost*o.lvl;
    if (b.type === 'hq') v *= 0.5; if (v > bv){ bv = v; best = b; } }
  return best;
}
export function baseStrike(){
  const c = richSpot(90); if (!c || S.buildings.length < 6) return false;
  const aa = Math.min(2, S.buildings.filter(b => b.type === 'rnest' && b.powered && Math.hypot(b.x - c.x, b.y - c.y) < ORD.AA_R).length);
  bombRun('e', c.x, c.y, ORD.E_WARN + 1);
  const k = S.strikes[S.strikes.length - 1]; k.base = true; k.max = Math.ceil(BOMBS*(1 - ORD.AA*aa));
  say('Nalot na bazę, cel: '+B[c.type].name.toLowerCase()+(aa ? '. Gniazdo rakiet strąca część bomb.' : '. Pomogłoby gniazdo rakiet obok.'), aa ? 'warn' : 'bad'); siren();
  return true;
}
function eSiloTick(dt){
  if (!S.eSilo){
    if (S.wave < ORD.E_SILO_FROM) return;
    S.eSilo = { left:ORD.E_SILO };
    say('Wróg ładuje głowicę. Bij w bastion, żeby ją wstrzymać.', 'bad'); siren();
    S.waveFlash = { title:'Ich silos', sub:'Głowica za ' + ORD.E_SILO + ' s. Ostrzał bastionu zatrzymuje zegar.' };
    return;
  }
  if (S.basHurtT > 0) return;                       // pod ostrzałem nie ładują
  S.eSilo.left -= dt;
  if (S.eSilo.left > 0) return;
  S.eSilo.left = ORD.E_SILO;
  // cel: najcenniejsze skupisko w bazie, ale nie sam sztab — cios ma boleć, nie kończyć
  const best = richSpot(110);
  if (best) warhead('e', best.x, best.y, 5);
  say('Głowica leci na Twoją bazę!', 'bad'); siren(); S.shake = Math.max(S.shake, 12);
}

/* ------------------------------- KROK ----------------------------------- */
export function tickOrders(dt){
  if (!isWar()) return;
  const o = S.ord;
  o.pace = pace();
  for (const d of ORDERS) if (!d.silo && orderSrc(d) === 2){
    if (o.ch[d.id] == null){ o.ch[d.id] = ORD.FIRST; say('Nowy rozkaz: ' + d.name + ' (' + d.key + ')', 'good'); }
    if (o.ch[d.id] < 1){ o.ch[d.id] = Math.min(1, o.ch[d.id] + dt/d.cd*(o.mul[d.id] || 1)*o.pace);
      if (o.ch[d.id] >= 1) say('Gotowe: ' + d.name + ' (' + d.key + ')', 'good'); }
  }
  if (S.ready && S.tier !== tier()){                                    // nowy próg technologii: baner i spis tego, co doszło
    const t = tier(); if (t > (S.tier || 1) && !o.seen[t]){ o.seen[t] = 1;
      S.waveFlash = { title:'Technologia ' + 'I'.repeat(t), sub:t === 2 ? 'Czołgi, reaktor, gniazdo rakiet, desant i budynki na poziomie III' : 'Artyleria, kolosy, silos, nalot i budynki na poziomie IV' };
      siren(); }
    S.tier = t; S.topTier = Math.max(S.topTier || 1, t); }
  if (S.wave !== o.eW){ o.eW = S.wave; const t = eTier(); if (t > (o.eT || 1)) say('Wróg rozwija technologię. ' + (t === 2 ? 'Nadjadą czołgi i artyleria.' : 'Nadejdą kolosy.'), 'bad'); o.eT = t; }
  if (S.rally > 0) S.rally -= dt;
  if (S.basHurtT > 0) S.basHurtT -= dt;
  for (const b of silos()) if (b.powered && (b.charge || 0) < ORD.SILO){
    b.charge = (b.charge || 0) + dt;
    if (b.charge >= ORD.SILO){ say('Głowica gotowa (R)', 'good'); siren(); }
  }
  if (!S.bastion.dead){
    if (S.wave >= ORD.E_FROM){ S.eAir -= dt; if (S.eAir <= 0) S.eAir = (S.wave >= ORD.E_BASE_FROM && (S.eAirN = (S.eAirN||0) + 1) % 2 === 0 ? baseStrike() : enemyStrike()) ? ORD.E_EVERY*(1 - Math.min(0.4, (S.run.esc || 0)*0.025)) : 6; }
    eSiloTick(dt);
  }
  tickAir(dt);
}
// to, co leci i spada: wspólne dla partii i wyprawy
export function tickAir(dt){
  if (S.kr && S.rally > 0) S.rally -= dt;
  for (let i = S.strikes.length - 1; i >= 0; i--){
    const k = S.strikes[i]; k.t -= dt;
    if (k.t > 0) continue;
    if (k.ghost){ S.strikes.splice(i, 1); continue; }          // sam znacznik na ziemi (ostrzał wyprawy)
    if (k.kind === 'glowica'){ S.strikes.splice(i, 1); blast(k); continue; }
    const nb = k.max || BOMBS;
    while (k.n < nb && k.t <= -k.n*BOMB_DT){ dropBomb(k); k.n++; }
    if (k.n >= nb) S.strikes.splice(i, 1);
  }
  for (let i = S.drops.length - 1; i >= 0; i--){
    const d = S.drops[i]; d.t += dt;
    if (d.t < DROP_FALL) continue;
    const u = spawn(d.type, d.side || 'p', d.x, d.y, d.road, null, d.vk || 1); if (u && d.q){ u.tyl = u.zal = d.q; u.zx = d.q.x + 4; } explode(d.x, d.y, 6, d.side ? CO.red : CO.blue, 'puff'); S.drops.splice(i, 1);
  }
  for (let i = S.planes.length - 1; i >= 0; i--){ const p = S.planes[i]; p.t += dt; p.x += p.v*dt; if (p.t > 4) S.planes.splice(i, 1); }
}
