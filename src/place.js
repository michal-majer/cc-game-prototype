/* =========================================================================
   FRONT — STAWIANIE: wspólne akcje na budynkach (postaw, przesuń, ulepsz,
   napraw, rozbierz) i tryb STAWIANIA PALCEM.

   Mysz ma podgląd pod kursorem i trafia w kratkę 40 px. Palec nie ma podglądu,
   zasłania miejsce, a kratka na telefonie ma 25 px — dawne „dotknij i stoi"
   było więc loterią (zgłoszenie z 22.12.2026). Na dotyku:
     · wybór kafla najeżdża kamerą na bazę i od razu kładzie DUCHA budynku
       w rozsądnym miejscu (spotFor) — często wystarczy potwierdzić,
     · ducha się PRZECIĄGA (chwyt nie zasłania go palcem) albo stuka w inną
       kratkę; sam dociąga do najbliższego wolnego miejsca,
     · stawia dopiero duży przycisk POSTAW; nic nie dzieje się przypadkiem,
     · kafel można też po prostu wyciągnąć z paska na pole.
   Stan: S.place = { t, c, r, ok, b } — `b` to budynek, gdy to przeprowadzka.
   Reszta gry widzi zwykłe S.sel, więc podgląd premii i szyku jest ten sam.
   ========================================================================= */

import { B, CELL, BASE_X, BASE_Y, ROWS, COLS, CO, SELL_BACK, REPAIR_FRAC, LINK, clamp } from './config.js';
import { S, say } from './state.js';
import { boom, resumeAudio } from './audio.js';
import { explode } from './effects.js';
import { cam, focusBase, project, screenToWorld } from './render.js';
import { fits, unlocked, canUp, upCost, mkBuilding, recalcPower, clearCells, reqText, lvlGate,
         canMove, moveCost, moveBuilding, investedIn, fitsMoved } from './buildings.js';
import { linkAt, linkTo, linkText, placeText, roadAt } from './layout.js';
import { oreAround } from './economy.js';
import { siteRate } from './harvesters.js';
import { isWar } from './campaign.js';
import { toast } from './hud.js';

const qs = id => document.getElementById(id);
const noMoney = cost => { toast('Za mało kredytów, potrzeba '+cost); return false; };

/* ------------------------------- AKCJE ----------------------------------- */
export function buildAt(t, c, r){
  if (!fits(t, c, r)) return false;
  if (!unlocked(t)){ S.sel=null; toast('Najpierw postaw: '+reqText(t)); return false; }
  if (S.money < B[t].cost) return noMoney(B[t].cost);
  S.money -= B[t].cost; mkBuilding(t, c, r);
  say('Budujemy: '+B[t].name,'good'); boom(0.15); recalcPower();
  return true;
}
export function moveTo(b, c, r){
  const cost = moveCost(b);
  if (S.money < cost) return noMoney(cost);
  if (!fitsMoved(b, c, r)){ toast('Tu się nie zmieści'); return false; }
  S.money -= cost; moveBuilding(b, c, r); S.moveSel = null;
  say('Przeniesione: '+B[b.type].name+', −'+cost+' kr.','good'); boom(0.18); S.shake = Math.max(S.shake, 2);
  return true;
}
export function upgrade(b){
  if (b && (b.build||0)>0){ toast('Jeszcze się buduje'); return; }
  if (!b || !canUp(b)){ toast((b && lvlGate(b)) || 'To najwyższy poziom'); return; }
  const cost = upCost(b);
  if (S.money < cost) return noMoney(cost);
  S.money -= cost; b.lvl++;
  say('Ulepszone: '+B[b.type].name+' '+'I'.repeat(b.lvl).replace('IIII','IV'),'good');
  b.flash=1; explode(b.x,b.y,10,B[b.type].col,'puff'); boom(0.1); recalcPower();
}
export const repairCost = b => Math.ceil(investedIn(b)*(1 - clamp(b.hp/b.maxHp, 0, 1))*REPAIR_FRAC);      // im bardziej uszkodzony, tym drożej
export function repair(b){
  if ((b.build||0)>0){ toast('Jeszcze się buduje'); return; }
  if (b.hp>=b.maxHp){ toast('Budynek jest cały'); return; }
  const cost = repairCost(b);
  if (S.money < cost) return noMoney(cost);
  S.money -= cost; b.hp = b.maxHp; b.flash = 1;
  say('Naprawione: '+B[b.type].name+', −'+cost+' kr.','good');
  explode(b.x,b.y,12,CO.ok,'puff'); boom(0.12);
}
// uszkodzony budynek wart mniej przy rozbiórce: 50% z WARTOŚCI, nie z pełnego kosztu
export const sellBack = b => Math.floor(investedIn(b)*SELL_BACK*clamp(b.hp/b.maxHp, 0, 1));
export function sell(b){
  if (b.type==='hq'){ toast('Sztabu nie rozbierzesz'); return; }
  const back = sellBack(b), underC = (b.build||0)>0; S.money += back; if (S.stat) S.stat.inc.zlom += back;
  say((underC?'Budowa anulowana: ':'Rozebrane: ')+B[b.type].name+', +'+back+' kr.','good');
  if (b._view){ b._view.destroy({children:true}); b._view=null; }
  clearCells(b); S.buildings.splice(S.buildings.indexOf(b),1); if (S.upSel===b) S.upSel=null;
  if (back>0) S.pops.push({ x:b.x, y:b.y, n:back, t:0, ore:1 });          // zwrot widać tam, gdzie stał budynek
  explode(b.x,b.y,16,CO.dim,'puff'); boom(0.14); S.shake=Math.max(S.shake,3); recalcPower();
}

/* ------------------------- STAWIANIE PALCEM ------------------------------- */
S.touch = matchMedia('(hover: none)').matches;
addEventListener('pointerdown', e => { S.touch = e.pointerType !== 'mouse'; }, true);      // laptop z ekranem dotykowym: liczy się ostatni wskaźnik

const can = (p, c, r) => p.b ? fitsMoved(p.b, c, r) : fits(p.t, c, r);
/* Sensowne miejsce na start: rafineria tam, gdzie najwięcej zarobi, wojsko przy
   zapleczu i na najsłabiej obsadzonej drodze, działa z przodu, zaplecze z tyłu
   i nie na żyle. To propozycja, nie optimum — układ dalej wygrywa gracz.      */
export function spotFor(t){
  const refs = S.buildings.filter(b => b.type==='refinery').length, road = {};
  for (const b of S.buildings) if (B[b.type].unit){ const d = roadAt(b.type, b.r); road[d] = (road[d]||0) + B[b.type].cost; }
  let best = null, bv = -1e9;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
    if (!fits(t, c, r)) continue;
    let v = -0.3*Math.hypot(c - S.hq.c, r - S.hq.r);
    if (t==='refinery') v += siteRate(c, r)*10;
    else {
      const e = linkAt(t, c, r, null, true); v += e.prod*40 + e.vet*6 + e.cover*10 + e.range*12;
      for (const o of linkTo(t, c, r)) v += ({ prod:6, vet:12, range:4, cover:3 })[LINK[t].k]*Math.min(3, B[o.type].cost/200);
      if (B[t].unit) v += (t==='arty' || t==='rocket' ? -0.8 : 0.8)*c - (road[roadAt(t, r)]||0)/60;
      else v += B[t].atk ? c : -0.5*c;
      if (refs<2 && oreAround(t, c, r).n) v -= 14;
    }
    if (v>bv){ bv = v; best = [c, r]; }
  }
  return best;
}
const show = on => { document.body.classList.toggle('placing', on); qs('place').classList.toggle('hidden', !on); };
function start(p){ S.place = p; p.ok = can(p, p.c, p.r); S.upSel = null; S.aim = null; show(true); focusBase(true); }
// koniec stawiania: kamera wraca tam, gdzie była, chyba że gracz sam ją przesunął
export function endPlace(){ if (!S.place) return; S.place = null; S.sel = null; S.moveSel = null; show(false); focusBase(false); }
// środek ducha w punkt świata (x,y); zajęte miejsce → najbliższe wolne w zasięgu półtorej kratki
export function placeTo(x, y){
  const p = S.place; if (!p) return;
  const [w, h] = B[p.t].fp, fc = (x - BASE_X)/CELL - w/2, fr = (y - BASE_Y)/CELL - h/2;
  let c = clamp(Math.round(fc), 0, COLS-w), r = clamp(Math.round(fr), 0, ROWS-h), ok = can(p, c, r);
  if (!ok){ let bd = 1.7;
    for (let rr=0;rr<=ROWS-h;rr++) for (let cc=0;cc<=COLS-w;cc++){ const d = Math.hypot(cc-fc, rr-fr); if (d<bd && can(p, cc, rr)){ bd = d; c = cc; r = rr; ok = true; } } }
  p.c = c; p.r = r; p.ok = ok; p.hint = false;
}
export const placeCenter = () => { const p = S.place, [w, h] = B[p.t].fp; return { x:BASE_X + (p.c + w/2)*CELL, y:BASE_Y + (p.r + h/2)*CELL }; };
// czy palec trafił w ducha (z zapasem: ma dać się chwycić bez celowania)
export function onGhost(px, py){
  const p = S.place; if (!p) return false;
  const q = placeCenter(), s = project(q.x, q.y, 10), [w, h] = B[p.t].fp;
  return Math.hypot(px - s.x, (py - s.y)*1.15) < Math.max(44, Math.max(w, h)*CELL*cam.zoom*0.8);
}
export function confirmPlace(){
  const p = S.place; if (!p) return;
  if (!can(p, p.c, p.r)){ toast('Tu się nie zmieści'); return; }
  if (p.b){ if (p.b.c===p.c && p.b.r===p.r){ endPlace(); return; } if (!moveTo(p.b, p.c, p.r)) return; }
  else if (!buildAt(p.t, p.c, p.r)) return;
  try { navigator.vibrate && navigator.vibrate(12); } catch (e) {}
  endPlace();
}
/* Budynek pod palcem. Bryła wystaje nad swoją kratkę, więc stuknięcie w dach
   trafiało w kratkę ZA nim; do tego najbliższy budynek w promieniu opuszki.   */
export function pickBuilding(px, py){
  const at = lift => { const w = screenToWorld(px, py + lift*cam.zoom), c = Math.floor((w.x-BASE_X)/CELL), r = Math.floor((w.y-BASE_Y)/CELL); return S.grid[r] && S.grid[r][c] ? S.grid[r][c].b : null; };
  const hit = at(14) || at(0) || at(26); if (hit) return hit;
  const w = screenToWorld(px, py), g = S.grid[Math.floor((w.y-BASE_Y)/CELL)]?.[Math.floor((w.x-BASE_X)/CELL)]; if (g && g.seam) return null;      // dotknięta żyła to żyła
  let best = null, bd = 26;
  for (const b of S.buildings){ const q = project(b.x, b.y, 12), d = Math.hypot(q.x-px, q.y-py) - Math.min(...B[b.type].fp)*CELL*cam.zoom*0.4; if (d<bd){ bd = d; best = b; } }
  return best;
}

export function initPlace(){
  qs('pl-ok').addEventListener('click', () => { resumeAudio(); confirmPlace(); });
  qs('pl-x').addEventListener('click', endPlace);
  /* WYCIĄGANIE KAFLA. Pasek przewija się wzdłuż, więc ruch W POPRZEK paska to
     zamiar postawienia: kafel zamienia się w ducha pod palcem.                 */
  const bar = qs('buildbar'); let d = null;
  bar.addEventListener('pointerdown', e => { const el = e.target.closest('.tile[data-type]'); d = e.pointerType !== 'mouse' && el && B[el.dataset.type] ? { t:el.dataset.type, x:e.clientX, y:e.clientY, on:false } : null; });
  bar.addEventListener('pointermove', e => {
    if (!d || S.state!=='play') return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y, side = document.body.classList.contains('cc');
    if (!d.on){ const out = side ? -dx : -dy, along = side ? Math.abs(dy) : Math.abs(dx);
      if (out < 16 || out < along) return;
      if (!unlocked(d.t)){ toast('Najpierw postaw: '+reqText(d.t)); d = null; return; }
      d.on = true; S.sel = d.t; S.moveSel = null; syncPlace(); }
    const cv = document.querySelector('#stage canvas').getBoundingClientRect(), w = screenToWorld(e.clientX - cv.left, e.clientY - cv.top - 58);      // nad opuszką, żeby było widać
    placeTo(w.x, w.y);
  });
  const up = () => { if (d && d.on) bar._drag = performance.now(); d = null; };
  bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  bar.addEventListener('click', e => { if (performance.now() - (bar._drag||-1e9) < 400) e.stopPropagation(); }, true);      // puszczenie po wyciągnięciu to nie stuknięcie w kafel
}
/* Co klatkę: tryb stawiania wynika z tego, co gracz trzyma w ręku (S.sel), więc
   każda droga — kafel, panel budynku, Esc, rozkaz — prowadzi przez jedno miejsce. */
export function syncPlace(){
  const mv = S.sel==='MOVE' ? S.moveSel : null, t = mv ? mv.type : S.sel && B[S.sel] ? S.sel : null, p = S.place;
  if (p && (S.state!=='play' || p.t!==t || p.b!==mv || (mv && !S.buildings.includes(mv)))){ const keep = S.sel, k2 = S.moveSel; endPlace(); if (S.state==='play'){ S.sel = keep; S.moveSel = k2; } }
  if (!S.place && S.touch && t && S.state==='play'){
    const q = mv ? [mv.c, mv.r] : spotFor(t);
    if (!q){ toast('Nie ma już miejsca na placu'); S.sel = null; } else start({ t, c:q[0], r:q[1], b:mv, hint:!mv });
  }
  if (S.place) S.place.ok = can(S.place, S.place.c, S.place.r);
}
export function updatePlace(){
  syncPlace();
  const p = S.place; if (!p) return;
  const d = B[p.t], cost = p.b ? moveCost(p.b) : d.cost, same = p.b && p.b.c===p.c && p.b.r===p.r, poor = S.money < cost;
  const put = (id, s) => { const n = qs(id); if (n._t!==s){ n._t = s; n.textContent = s; } };
  put('pl-n', (p.b ? 'Przesuń: ' : '')+d.name);
  const link = isWar() ? linkText(linkAt(p.t, p.c, p.r, p.b, true)) : '', n = isWar() ? linkTo(p.t, p.c, p.r, p.b).length : 0;
  let where = !p.ok ? 'Tu się nie zmieści, przeciągnij dalej' : p.t==='refinery' ? '+'+siteRate(p.c, p.r).toFixed(1)+' kr./s w tym miejscu'
            : [isWar() && d.unit ? placeText(p.t, p.c, p.r) : '', link, n ? 'wspiera '+n : ''].filter(Boolean).join(', ');
  if (p.t==='refinery'){ const k = p.c+','+p.r+','+S.harv.length+','+Math.floor(performance.now()/500); if (p._k===k) where = p._w; else { p._k = k; p._w = where; } }
  put('pl-w', where || (p.hint ? 'Przeciągnij albo stuknij kratkę' : 'Nikogo tu nie wspiera')); qs('pl-w').style.color = p.ok ? CO.ok : CO.bad;
  put('pl-d', p.b ? 'W czasie przeprowadzki nie działa' : qs('buildbar').querySelector('[data-type="'+p.t+'"] .desc')?.textContent || '');
  const ok = qs('pl-ok'); ok.classList.toggle('no', !p.ok || poor); put('pl-ok-t', same ? 'Zostaw' : p.b ? 'Przenieś' : 'Postaw');
  put('pl-ok-c', same ? '' : poor ? 'brakuje '+Math.ceil(cost - S.money) : cost+' kr.');
}
