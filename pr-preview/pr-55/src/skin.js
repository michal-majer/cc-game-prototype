/* =========================================================================
   FRONT — SKÓRA INTERFEJSU: ramy paneli i przycisków.

   Każda rama to mały rysunek SVG 96×96 krojony na dziewięć pól (border-image):
   ścięte narożniki, jasna krawędź od góry, cień od dołu, druga linia w środku
   i akcent na ścięciu. Rysunek jest wektorowy, więc na ekranach o dużej gęstości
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
function rama({ cut = [11, 11, 11, 11], c, edge = '#060b0e', top = 0.42, line = 'rgba(170,205,218,.13)', tick, bolt, deep = 0.45, alpha = 1 }){
  const st = c.map(([o, k]) => `<stop offset="${o}" stop-color="${k}"/>`).join('');
  const [p, q, r, s] = cut, i = 5.2, ti = (x0, y0, x1, y1) => `<path d="M${x0} ${y0}L${x1} ${y1}" stroke="${tick}" stroke-width="2.6"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><defs>`
    + `<linearGradient id="b" x1="0" y1="0" x2="0" y2="1">${st}</linearGradient>`
    + `<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${top}"/><stop offset=".2" stop-color="#fff" stop-opacity="${top*0.22}"/><stop offset=".8" stop-color="#000" stop-opacity="${deep*0.3}"/><stop offset="1" stop-color="#000" stop-opacity="${deep}"/></linearGradient></defs>`
    + `<g fill="none"><path d="${cutPath(cut, 0.4)}" fill="${edge}"/><path d="${cutPath(cut, 1.8)}" fill="url(#b)" fill-opacity="${alpha}"/>`
    + `<path d="${cutPath(cut, 2.7)}" stroke="url(#h)" stroke-width="1.8"/>`
    + (line ? `<path d="${cutPath(cut, i + 0.6)}" stroke="${line}" stroke-width="1.2"/>` : '')
    + (tick ? (p ? ti(1.4, p + 0.8, p + 0.8, 1.4) : '') + (r ? ti(S - 1.4, S - r - 0.8, S - r - 0.8, S - 1.4) : '') : '')
    + (bolt ? [[14, 14], [S - 14, 14], [S - 14, S - 14], [14, S - 14]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.7" fill="#0a1014"/><circle cx="${x - 0.4}" cy="${y - 0.6}" r="1.9" fill="${bolt}"/>`).join('') : '')
    + '</g></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
const V = (a, b, c) => [[0, a], [0.16, b], [1, c]];
export const RAMY = {
  plate: rama({ c:V('#3b4f5b', '#2a3a44', '#18242b'), tick:'#7f9dab' }),
  bolt:  rama({ c:V('#435a67', '#2c3e49', '#17232a'), tick:'#ffc83d', bolt:'#9db4bf', cut:[15, 15, 15, 15] }),
  glass: rama({ c:V('#22323c', '#17232b', '#101a20'), alpha:0.9, top:0.2, line:'rgba(150,190,205,.10)' }),
  well:  rama({ c:V('#070c0f', '#0d151a', '#15212a'), top:0.02, deep:0, line:'rgba(150,190,205,.09)', edge:'#04070a', cut:[7, 7, 7, 7] }),
  btn:   rama({ c:V('#5b7482', '#3a4f5b', '#25343d'), line:'' }),
  btnh:  rama({ c:V('#83a0b0', '#50697a', '#304450'), line:'', top:0.6 }),
  btnd:  rama({ c:V('#162128', '#1d2b34', '#2a3c47'), line:'', top:0.04 }),
  go:    rama({ c:V('#ffe08a', '#ffc83d', '#d08a14'), line:'rgba(90,50,0,.22)', top:0.85, edge:'#1c1202', deep:0.3 }),
  goh:   rama({ c:V('#fff0bd', '#ffd763', '#eaa425'), line:'rgba(90,50,0,.22)', top:1, edge:'#1c1202', deep:0.2 }),
  on:    rama({ c:V('#7ff0b0', '#2f9a62', '#185c38'), line:'rgba(200,255,225,.25)', top:0.7, edge:'#04140b' }),
  red:   rama({ c:V('#ff9a83', '#c23c27', '#741a10'), line:'rgba(255,215,205,.22)', top:0.6, edge:'#180503' }),
  blue:  rama({ c:V('#9ad0ff', '#2f7fd2', '#1a4b85'), line:'rgba(210,235,255,.25)', top:0.7, edge:'#04101c' }),
  gold:  rama({ c:V('#ffe9ab', '#a8791f', '#4c3508'), line:'rgba(255,240,200,.28)', top:0.8, edge:'#ffd763' }),
  lock:  rama({ c:V('#1a252c', '#151f26', '#111a20'), line:'', top:0.06, deep:0.2 }),
  k1:    rama({ c:V('#5e7581', '#2f414c', '#1b2830'), tick:'#a9c0ca', cut:[13, 13, 13, 13] }),
  k2:    rama({ c:V('#4f8fd0', '#274a6e', '#182a3d'), tick:'#7cc0ff', line:'rgba(130,195,255,.32)', cut:[13, 13, 13, 13] }),
  k3:    rama({ c:V('#e8b445', '#6b4d18', '#2c2210'), tick:'#ffe08a', line:'rgba(255,214,120,.42)', cut:[13, 13, 13, 13] }),
  kt:    rama({ c:V('#8f7434', '#463a1f', '#241f14'), tick:'#ffd35c', line:'rgba(255,214,120,.22)', cut:[13, 13, 13, 13], bolt:'#c9a24a' }),
};
export function initSkin(){
  const st = document.documentElement.style; for (const k in RAMY) st.setProperty('--f-' + k, RAMY[k]);
  for (const e of document.querySelectorAll('[data-ic]')) e.textContent = I[e.dataset.ic];
  // napisy na polu rysuje Pixi z tych samych krojów: tekstura powstaje raz, więc krój musi już być
  return document.fonts ? Promise.race([Promise.all(['700 16px Saira', '500 16px Saira', '700 16px "Saira Waska"', '600 16px "Saira Waska"', '16px Szablon', '16px "Front Ikony"'].map(f => document.fonts.load(f, 'AąĘ\uE000'))), new Promise(r => setTimeout(r, 2500))]).catch(() => {}) : Promise.resolve();
}
