/* =========================================================================
   FRONT — budynki: stawianie, moc, poziomy, technologia, walidacja kratek.
   ========================================================================= */

import {
  B, U, CO, BASE_X, BASE_Y, CELL, COLS, ROWS, MAXLVL, NOUP, HQ_COST, ORE,
  MOVE_FRAC, MOVE_SEC,
  BUILD_DIV, BUILD_MIN, BUILD_MAX, BAL, WAR, TECH, clamp, cellsOf, ringOf, fpOf, plObj
} from './config.js';
import { S, say } from './state.js';
import { allows, missionReq, isWar } from './campaign.js';
import { sectSupply, sectRadar } from './sectors.js';
import { boom } from './audio.js';
import { explode } from './effects.js';
import { pmod } from './doctrine.js';
import { relink } from './layout.js';

// --- technologia / poziomy (czyste helpery na S.buildings) ---
export const hasTech  = t => S.buildings.some(b=>b.type===t && b.powered);
// MGŁA WOJNY (wariant): S.run.fogged tnie radar do poziomu I — pełnej widoczności
// (radar II) nie da się osiągnąć, skład fali poznasz dopiero w zwarciu.
// Radar: najwyzszy poziom z wlasnych radarow PLUS poziomy z zajetych WIEZ na
// drogach — dlatego „wieza na gornej drodze" jest realna alternatywa dla radaru
// za 350 kr., a nie ozdoba.
export const radarLvl = () => {
  if (S.kr) return 2;                                      // wyprawa nie ma radaru: pole widać całe
  let m=0; for (const b of S.buildings) if (b.type==='radar' && b.powered) m=Math.max(m,b.lvl);
  m += sectRadar();
  if (S.night) m = Math.max(0, m-1);                  // noc: radar ślepnie o poziom (haczyk finału, twists.js)
  return Math.min(S.run&&S.run.fogged?1:2, m);
};
// Odblokowanie budynku = RAMKA MISJI + technika. Kampania rozkłada odblokowania
// na cały świat (FRONT.md §4.5 — dziś 13 budynków i 17 kart od razu); w grze
// dowolnej `allows` przepuszcza wszystko i zostaje samo drzewko `req`.
export const unlocked = t => allows(t) && missionReq(t).every(hasTech);
export const reqText  = t => missionReq(t).map(x=>B[x].name.toLowerCase()).join(' i ');
// Próg technologii (gra dowolna): 1 na start, 2 z radarem, 3 z laboratorium. Wyznacza też sufit poziomów.
export const tier     = () => hasTech('lab') ? 3 : hasTech('radar') ? 2 : 1;
export const maxLvl   = () => isWar() ? tier()+1 : hasTech('lab') ? MAXLVL+1 : MAXLVL;
// czemu budynek nie idzie wyżej: '' = to już naprawdę koniec
export const lvlGate  = b => isWar() && !NOUP.includes(b.type) && b.lvl < 4 ? 'Poziom '+'I'.repeat(b.lvl+1).replace('IIII','IV')+' otwiera '+B[TECH.GATE[tier()+1] || 'lab'].name.toLowerCase() : '';

export const bSup   = b => B[b.type].sup ? B[b.type].sup + (b.lvl-1)*4 : 0;
export const bDrn   = b => B[b.type].drn ? B[b.type].drn + (b.lvl-1)   : 0;
export const bCount = b => (B[b.type].count||0) + (b.lvl-1);
export const bHarv  = b => 1 + b.lvl + (S.harvBonus||0);      // wozy rafinerii: dwa na starcie, każdy poziom i karta dokłada jeden
export const bDmg   = b => B[b.type].atk ? Math.round(B[b.type].atk.dmg*(1+(b.lvl-1)*0.5)*pmod('bdmg')) : 0;   // bdmg: doktryna SAPERZY
export const bReady = b => (b.build||0) <= 0;                 // budowa ukończona?
export const buildSec = t => B[t].bt && isWar() ? Math.round(B[t].bt*pmod('build')) : clamp(Math.round(B[t].cost/BUILD_DIV*pmod('build')), Math.round(BUILD_MIN*pmod('build')), BUILD_MAX);
export function canUp(b){
  if (!b || !bReady(b) || NOUP.includes(b.type)) return false;
  if (b.type==='hq') return true;
  return b.lvl < maxLvl();
}
export const upCost = b => b.type==='hq' ? HQ_COST*b.lvl : B[b.type].cost*b.lvl;
export const pBuff  = () => S.hq ? 1 + (S.hq.lvl-1)*BAL.HQ_STEP : 1;
export function upText(b){
  const d=B[b.type];
  if (b.type==='hq') return 'działa bazy +'+Math.round(b.lvl*BAL.HQ_STEP*100)+'%';
  if (d.unit) return (bCount(b)+1)*(isWar() ? WAR.MASS : 1)+'× '+U[d.unit].name.toLowerCase()+' co falę';
  if (d.sup)  return '+'+(bSup(b)+4)+' mocy';
  if (b.type==='refinery') return '+1 harvester (razem '+(bHarv(b)+1)+')';
  if (d.atk)  return 'obrażenia '+Math.round(d.atk.dmg*(1+b.lvl*0.5));
  return '';
}

// --- walidacja kratek ---
export const oreBlocks = g => g.ore > ORE.THIN;               // żyła broni kratki, póki jest w niej co kopać
export function fits(t,c,r){
  const [w,h]=fpOf(t);
  if (c<0||r<0||c+w>COLS||r+h>ROWS) return false;
  for (const [cc,rr] of cellsOf(t,c,r)){
    const g=S.grid[rr][cc];
    if (oreBlocks(g) || g.b) return false;
  }
  return true;
}
export function roomFor(t){
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++) if (fits(t,c,r)) return true;
  return false;
}

// --- stawianie / usuwanie ---
// Licznik id budynków. Migawka (campaign.snapshot) zapisuje `id`, a kratka
// wskazuje budynek po id, nie po referencji — inaczej po JSON.stringify
// i wczytaniu dostajesz DWIE KOPIE tego samego budynku (FRONT.md §10, mina 1).
let BID = 1;
export const resetIds = () => { BID = 1; };
export function mkBuilding(type,c,r,instant=false){
  const d=B[type], [w,h]=d.fp;
  const bt = instant ? 0 : buildSec(type);   // sztab i darowizny z kart stają natychmiast
  const b={type,c,r,lvl:1, id:BID++, x:BASE_X+(c+w/2)*CELL, y:BASE_Y+(r+h/2)*CELL,
           hp:d.hp,maxHp:d.hp, brown:false, powered:false, cd:0, side:'p', flash:0,
           build:bt, buildMax:bt};
  for (const [cc,rr] of cellsOf(type,c,r)){ const g=S.grid[rr][cc]; g.b=b; g.seam=false; g.ore=0; }
  if (S.stat && type!=='hq'){ S.stat.built[type]=(S.stat.built[type]||0)+1; S.stat.builtTotal++; }   // metryka runu
  S.buildings.push(b); return b;
}

/* --------------------------- PRZENIESIENIE -------------------------------
   Budynek da się PRZESUNĄĆ na inną kratkę za ułamek wartości. Bez tego ciasna
   siatka karze za pomyłkę bardziej niż za złą strategię: jedna elektrownia
   w złym miejscu potrafiła zamknąć jedyne miejsce na rafinerię. Przeniesienie
   zachowuje poziom i HP, ale budynek na czas przeprowadzki jest MARTWY
   (bez mocy, ognia i produkcji), więc przestawianie w trakcie fali boli.     */
export function canMove(b){ return !!b && b.type!=='hq' && bReady(b); }
export const moveCost = b => Math.ceil(investedIn(b) * MOVE_FRAC);
// wartość włożona w budynek (koszt + ulepszenia) — wspólna dla złomu, naprawy
// i przeniesienia, żeby trzy miejsca nie liczyły tego samego trzema wzorami
export function investedIn(b){
  const unit = b.type==='hq' ? HQ_COST : B[b.type].cost;
  let put = unit;
  for (let l=1; l<b.lvl; l++) put += unit*l;
  return put;
}
/* Test kratki docelowej MUSI pomijać własne kratki budynku — inaczej rafineria
   2×2 nie przesunie się o jedną kolumnę („tu się nie zmieści", bo zderza się
   sama ze sobą), a to jest najczęstsza korekta, jaką się w ogóle robi.        */
export function fitsMoved(b, c, r){
  if (!b) return false;
  const [w,h]=fpOf(b.type);
  if (c<0||r<0||c+w>COLS||r+h>ROWS) return false;
  for (const [cc,rr] of cellsOf(b.type,c,r)){
    const g=S.grid[rr][cc];
    if (oreBlocks(g) || (g.b && g.b!==b)) return false;   // własne kratki wolno nadpisać
  }
  return true;
}
export function moveBuilding(b, c, r){
  if (!canMove(b) || !fitsMoved(b, c, r)) return false;
  clearCells(b);
  b.c=c; b.r=r;
  const [w,h]=B[b.type].fp;
  b.x = BASE_X+(c+w/2)*CELL; b.y = BASE_Y+(r+h/2)*CELL;
  for (const [cc,rr] of cellsOf(b.type,c,r)){ const g=S.grid[rr][cc]; g.b=b; g.seam=false; g.ore=0; }
  b.build = MOVE_SEC; b.buildMax = MOVE_SEC;      // przeprowadzka = budynek chwilowo martwy
  b.flash = 1;
  recalcPower();
  return true;
}

export function clearCells(b){ for (const [cc,rr] of cellsOf(b.type,b.c,b.r)) S.grid[rr][cc].b=null; }

export function killBuilding(b){
  if (b.type!=='hq' && !b.baza){ say('Straciliśmy budynek: '+B[b.type].name,'bad'); if (S.stat) S.stat.lost++; }
  clearCells(b);
  S.buildings.splice(S.buildings.indexOf(b),1);
  if (b._view){ b._view.destroy({children:true}); b._view=null; }
  explode(b.x,b.y,26,B[b.type].col);
  S.shake=Math.max(S.shake,9); boom(0.35);
  if (B[b.type].boom){
    say('Reaktor wyleciał w powietrze','bad');
    explode(b.x,b.y,60,'#fff6c0'); S.shake=Math.max(S.shake,20); boom(0.7);
    const hit=new Set();
    for (const [cc,rr] of ringOf(b.type,b.c,b.r)){
      const o=S.grid[rr][cc].b;
      if (o && !hit.has(o)){ hit.add(o); o.hp-=B[b.type].boom; o.flash=1; }
    }
  }
  recalcPower();
}

// Moc = czysty budżet. Brak → gasną obiekty najdalsze od sztabu.
export function recalcPower(){
  if (S.kr){ for (const b of S.buildings) b.powered = true; return; }      // wyprawa nie zna prądu: co stoi, to działa
  // budynki w budowie są poza siecią: nie dają mocy, nie ciągną, nie zapalają się
  S.supply=sectSupply();          // MOSTY na drogach wpinaja sie do sieci jak elektrownie
  for (const b of S.buildings) if (bReady(b)) S.supply += bSup(b);
  const cand = S.buildings.filter(b=>bReady(b) && bDrn(b)>0);
  const dHQ = b => Math.abs(b.c-S.hq.c)+Math.abs(b.r-S.hq.r);
  cand.sort((a,b)=> dHQ(b)-dHQ(a));
  for (const b of S.buildings) b.brown=false;
  S.drain = cand.reduce((s,b)=>s+bDrn(b),0);
  let over=S.drain-S.supply, i=0, nBrown=0;
  while (over>0 && i<cand.length){
    cand[i].brown=true; over-=bDrn(cand[i]); S.drain-=bDrn(cand[i]); i++; nBrown++;
  }
  for (const b of S.buildings) b.powered = bReady(b) && !b.brown;
  relink();                                        // sąsiedztwo zależy od tego, kto ma prąd
  if (nBrown>S.offBrown) say('Przeciążenie: '+nBrown+' '+plObj(nBrown)+' bez prądu','bad');
  S.offBrown=nBrown;
  const r=radarLvl();
  if (!S.kr && S.hadRadar>r && r===0) say('Nie mamy radaru. Wywiad milczy.','bad');
  if (!S.kr && S.hadRadar<r && r===1) say('Radar działa. Widzisz ich sylwetki, typ poznasz w zwarciu.','good');
  if (!S.kr && S.hadRadar<r && r===2) say('Radar na poziomie II. Znasz skład następnej fali.','good');
  S.hadRadar=r;
}
