/* =========================================================================
   FRONT — SKÓRA INTERFEJSU: ramy paneli i przycisków.

   Każda rama to mały rysunek SVG 96×96 krojony na dziewięć pól (border-image):
   ścięte narożniki, jasna krawędź od góry, cień od dołu, druga linia w środku
   i akcent na ścięciu. Materiał to frezowana stal, jak na panelach dowodzenia z
   klasycznych RTS-ów: gruba faza (`faza`), nity w rogach, bez niebieskiego lakieru.
   Rysunek jest wektorowy, więc na ekranach o dużej gęstości
   zostaje ostry, a przeglądarka maluje go raz — bez rozmyć i filtrów, które przy
   scenie WebGL kosztowałyby klatki.

   CSS używa ich przez zmienne: `border-image: var(--f-plate) 24 fill / 14px`.
   Druga liczba to wielkość narożnika na ekranie.
   ========================================================================= */
import { I } from './icons.js';

const S = 96;
// wielokąt ze ściętymi narożnikami (lewy górny, prawy górny, prawy dolny, lewy dolny), odsunięty o d do środka
function cutPath([p, q, r, s], d){
  const k = d*0.414, a = v => v ? v + k : d, f = n => +n.toFixed(2);
  return `M${f(a(p))} ${d}H${f(S - a(q))}` + (q ? `L${S - d} ${f(a(q))}` : '') + `V${f(S - a(r))}` + (r ? `L${f(S - a(r))} ${S - d}` : '') + `H${f(a(s))}` + (s ? `L${d} ${f(S - a(s))}` : '') + `V${f(a(p))}Z`;
}
function rama({ cut = [11, 11, 11, 11], c, edge = '#060b0e', top = 0.42, line = 'rgba(170,205,218,.13)', tick, bolt, deep = 0.45, alpha = 1, faza = 1.8 }){
  const st = c.map(([o, k]) => `<stop offset="${o}" stop-color="${k}"/>`).join('');
  const [p, q, r, s] = cut, i = 3.4 + faza, ti = (x0, y0, x1, y1) => `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="${tick}" stroke-width="2.6"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>`
    + `<linearGradient id="b" x1="0" y1="0" x2="0" y2="1">${st}</linearGradient>`
    + `<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${top}"/><stop offset=".2" stop-color="#fff" stop-opacity="${top*0.22}"/><stop offset=".8" stop-color="#000" stop-opacity="${deep*0.3}"/><stop offset="1" stop-color="#000" stop-opacity="${deep}"/></linearGradient></defs>`
    + `<g fill="none"><path d="${cutPath(cut, 0.4)}" fill="${edge}"/><path d="${cutPath(cut, 1.8)}" fill="url(#b)" fill-opacity="${alpha}"/>`
    + `<path d="${cutPath(cut, 1.8 + faza/2)}" stroke="url(#h)" stroke-width="${faza}"/>`
    + (line ? `<path d="${cutPath(cut, i + 0.6)}" stroke="${line}" stroke-width="1.2"/>` : '')
    + (tick ? (p ? ti(1.4, p + 0.8, p + 0.8, 1.4) : '') + (r ? ti(S - 1.4, S - r - 0.8, S - r - 0.8, S - 1.4) : '') : '')
    + (bolt ? [[13.5, 13.5], [S - 13.5, 13.5], [S - 13.5, S - 13.5], [13.5, S - 13.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#0a0d0e"/><circle cx="${x}" cy="${y - 0.3}" r="2.3" fill="${bolt}"/><path d="M${x - 1.5} ${y + 0.9}L${x + 1.5} ${y - 1.5}" stroke="#0a0d0e" stroke-width=".8"/>`).join('') : '')
    + '</g></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
const V = (a, b, c) => [[0, a], [0.16, b], [1, c]];
export const RAMY = {
  plate: rama({ c:V('#666d6c', '#434949', '#212526'), faza:2.8, top:0.5, bolt:'#99a19f', line:'' }),
  bolt:  rama({ c:V('#6b7271', '#454b4b', '#1f2324'), faza:3.2, top:0.55, tick:'#ffb52b', bolt:'#b3bab6', cut:[15, 15, 15, 15] }),
  glass: rama({ c:V('#1b2220', '#121816', '#0b0f0e'), alpha:0.88, top:0.3, faza:2.2, line:'rgba(165,232,189,.13)', cut:[9, 9, 9, 9] }),
  well:  rama({ c:V('#040605', '#090d0c', '#101614'), top:0.02, deep:0, line:'rgba(165,232,189,.10)', edge:'#020303', cut:[5, 5, 5, 5] }),
  btn:   rama({ c:V('#8d9592', '#5b6362', '#2f3535'), faza:3, top:0.6, deep:0.6, line:'', cut:[7, 7, 7, 7] }),
  btnh:  rama({ c:V('#b5beba', '#7b8584', '#434b4b'), faza:3, top:0.8, deep:0.5, line:'', cut:[7, 7, 7, 7] }),
  btnd:  rama({ c:V('#1b1f1f', '#2a3030', '#3c4444'), faza:3, line:'', top:0.02, deep:0.1, cut:[7, 7, 7, 7] }),
  go:    rama({ c:V('#ffe08a', '#ffc02e', '#c97f0c'), faza:3, line:'rgba(90,50,0,.25)', top:0.9, edge:'#1c1202', deep:0.4, cut:[9, 9, 9, 9] }),
  goh:   rama({ c:V('#fff0bd', '#ffd763', '#eaa425'), faza:3, line:'rgba(90,50,0,.25)', top:1, edge:'#1c1202', deep:0.25, cut:[9, 9, 9, 9] }),
  on:    rama({ c:V('#8ff2b4', '#2f9a55', '#154e2c'), faza:2.8, line:'rgba(200,255,225,.25)', top:0.75, edge:'#04140b', cut:[7, 7, 7, 7] }),
  red:   rama({ c:V('#ff9a83', '#bb3520', '#64140b'), faza:2.8, line:'rgba(255,215,205,.22)', top:0.65, edge:'#180503', cut:[9, 9, 9, 9] }),
  blue:  rama({ c:V('#9ad0ff', '#2c74c4', '#153f72'), faza:2.8, line:'rgba(210,235,255,.25)', top:0.75, edge:'#04101c', cut:[9, 9, 9, 9] }),
  gold:  rama({ c:V('#ffe9ab', '#a8791f', '#4c3508'), faza:2.8, line:'rgba(255,240,200,.28)', top:0.85, edge:'#ffd763', cut:[7, 7, 7, 7] }),
  lock:  rama({ c:V('#262b2b', '#1d2121', '#161919'), line:'', top:0.08, deep:0.25, cut:[7, 7, 7, 7] }),
  k1:    rama({ c:V('#7d8583', '#434a49', '#202424'), faza:3, top:0.55, bolt:'#aab2ae', cut:[13, 13, 13, 13] }),
  k2:    rama({ c:V('#4f8fd0', '#28486a', '#172635'), faza:3, top:0.55, tick:'#7cc0ff', line:'rgba(130,195,255,.32)', cut:[13, 13, 13, 13] }),
  k3:    rama({ c:V('#e8b445', '#6b4d18', '#2c2210'), faza:3, top:0.6, tick:'#ffe08a', line:'rgba(255,214,120,.42)', cut:[13, 13, 13, 13] }),
  kt:    rama({ c:V('#8f7434', '#463a1f', '#241f14'), faza:3, top:0.5, tick:'#ffd35c', line:'rgba(255,214,120,.22)', cut:[13, 13, 13, 13], bolt:'#c9a24a' }),
};
export function initSkin(){
  const st = document.documentElement.style; for (const k in RAMY) st.setProperty('--f-' + k, RAMY[k]);
  for (const e of document.querySelectorAll('[data-ic]')) e.textContent = I[e.dataset.ic];
  // napisy na polu rysuje Pixi z tych samych krojów: tekstura powstaje raz, więc krój musi już być
  return document.fonts ? Promise.race([Promise.all(['700 16px Saira', '500 16px Saira', '700 16px "Saira Waska"', '600 16px "Saira Waska"', '16px Szablon', '16px "Front Ikony"'].map(f => document.fonts.load(f, 'AąĘ\uE000'))), new Promise(r => setTimeout(r, 2500))]).catch(() => {}) : Promise.resolve();
}
