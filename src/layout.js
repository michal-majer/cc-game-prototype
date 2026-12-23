/* =========================================================================
   FRONT — USTAWIENIE: co daje MIEJSCE budynku na placu (wojna, nie kampania).

   Trzy rzeczy, każda widoczna na polu, zanim klikniesz:
     · WIERSZ   — na rozwidleniach droga, którą pójdzie wojsko z budynku;
                  na jednej drodze flanka, na której stanie,
     · KOLUMNA  — rząd w szyku: prawa strona placu to pierwsza linia, a budynek
                  stoi tam bliżej wroga,
     · SĄSIAD   — zaplecze wzmacnia to, czego DOTYKA (LINK w config.js):
                  prąd → więcej wojska, laboratorium → weterani, radar → zasięg
                  dział, gniazdo → osłona.
   Premie liczy `relink` przy każdej zmianie w bazie i zapisuje w `b.link`.
   ========================================================================= */

import { B, COLS, ROWS, LINK, LINK_MAX, FORM_DEPTH, FORM_SPREAD, ringOf, roadCount, roadName } from './config.js';
import { S } from './state.js';
import { isWar } from './campaign.js';

const NONE = Object.freeze({ prod:0, vet:0, range:0, cover:0 });
const isGun = t => !!B[t].atk;
// Kogo wspiera dany typ zaplecza.
export function helps(src, dst){
  const L = LINK[src]; if (!L || src===dst && src!=='bunker') return false;
  if (L.k==='prod' || L.k==='vet') return !!B[dst].unit;
  if (L.k==='range') return isGun(dst) && dst!=='hq';
  return !isGun(dst);                                       // osłona: wszystko, co samo się nie broni
}
const around = (t, c, r, skip) => {
  const out = new Set();
  for (const [cc, rr] of ringOf(t, c, r)){ const o = S.grid[rr][cc].b; if (o && o!==skip) out.add(o); }
  return out;
};
// Premie, które dostanie typ `t` na (c,r). `all`: licz też zaplecze jeszcze bez prądu albo w budowie (podgląd).
export function linkAt(t, c, r, skip, all){
  const e = { prod:0, vet:0, range:0, cover:0 };
  if (!isWar()) return e;
  for (const o of around(t, c, r, skip)) if (helps(o.type, t) && (all || o.powered || (B[o.type].sup && (o.build||0)<=0))){ const L = LINK[o.type]; e[L.k] = Math.min(LINK_MAX[L.k], e[L.k] + L.v); }
  return e;
}
// Kogo wesprze zaplecze `t` postawione na (c,r) — do podglądu.
export const linkTo = (t, c, r, skip) => !isWar() || !LINK[t] ? [] : [...around(t, c, r, skip)].filter(o => helps(t, o.type));
export function relink(){ for (const b of S.buildings) b.link = linkAt(b.type, b.c, b.r, b); }
export const linkOf = b => (b && b.link) || NONE;
export const linkVal = (k, v) => k==='vet' ? 'weterani' : '+'+Math.round(v*100)+'%';
export const LINK_ICO = { prod:'moc', vet:'gwiazda', range:'rozpoznanie', cover:'oslona' };
export const LINK_COL = { prod:'#ffd257', vet:'#c8f06a', range:'#7fe0e0', cover:'#b8c8d0' };
const LINK_WORD = { prod:'wojska', vet:'', range:'zasięgu', cover:'osłony' };
export const linkText = e => Object.keys(LINK_ICO).filter(k => e[k]>0).map(k => (linkVal(k, e[k])+' '+LINK_WORD[k]).trim()).join(', ');

/* WIERSZ → DROGA. Plac dzieli się na tyle pasów, ile jest dróg; budynek należy do
   tego, w którym leży jego środek. Osiem wierszy i trzy drogi: 3 + 2 + 3.       */
export function roadAt(t, r){
  const n = roadCount(); if (n<2) return 0;
  const f = (r + B[t].fp[1]/2)/ROWS;
  return n===3 ? (f <= 0.375 ? 0 : f < 0.625 ? 1 : 2) : Math.min(n-1, Math.floor(f*n));
}
// granice pasów w wierszach siatki
export const roadBands = () => { const n = roadCount(); return n===3 ? [0, 0.375*ROWS, 0.625*ROWS, ROWS] : Array.from({ length:n+1 }, (_, i) => i*ROWS/n); };
export const rankAt = (t, c) => { const f = COLS>1 ? (c + (B[t].fp[0]-1)/2)/(COLS-1) : 1; return f>0.72 ? 'pierwsza linia' : f>0.38 ? 'drugi rząd' : 'tyły'; };
export function flankAt(t, r){ const f = (r + B[t].fp[1]/2)/ROWS; return f<0.36 ? 'lewa flanka' : f>0.64 ? 'prawa flanka' : 'środek'; }
export const placeText = (t, c, r) => rankAt(t, c)+', '+(roadCount()>1 ? 'droga '+roadName(roadAt(t, r)) : flankAt(t, r));

/* Szyk z układu bazy. `d` — o ile px za linią stoi (0 = pierwsza linia), `s` —
   miejsce w poprzek drogi (−1..1, w obrębie pasa swojej drogi), `home` — droga.
   Liczone ułamkiem siatki, żeby czytało się tak samo na każdej wielkości placu. */
export function formOf(b){
  if (!b || b.c == null || b.c < 0) return { d:0, s:0, home:null };
  const [w, h] = B[b.type].fp, f = COLS>1 ? (b.c + (w-1)/2)/(COLS-1) : 1, rm = b.r + h/2;
  const home = roadAt(b.type, b.r), g = roadBands(), y0 = g[home] || 0, y1 = g[home+1] || ROWS;
  const s = Math.max(-1, Math.min(1, ((rm - y0)/(y1 - y0) - 0.5)*2));
  return { d:(1-f)*(isWar() ? FORM_DEPTH.war : FORM_DEPTH.base), s:s*(isWar() ? FORM_SPREAD.war : FORM_SPREAD.base), home: isWar() ? home : null };
}
