/* =========================================================================
   FRONT — JĘZYK.

   Gra jest pisana po polsku i tak zostaje: żaden moduł nie zna innego języka
   i żaden nie woła tłumacza przy budowaniu ekranu. Drugi język to WARSTWA NA
   WYJŚCIU: obserwator podmienia napisy w DOM-ie, a napisy na polu (Pixi)
   przechodzą przez `tr()` w render.js. Polska wersja nie płaci za to nic.

   Słownik (src/lang/en.js) ma trzy rodzaje kluczy:
     'Wróć na mapę'          napis słowo w słowo
     '# punkty'              liczby zapisane jako #, wracają w tej samej kolejności
     'Droga {}: {}'          {} to dowolny kawałek; jest tłumaczony osobno
   Czego brakuje, zostaje po polsku, a z `?debug` trafia do `window.__brak`.

   Kolejność wyboru: `?lang=` w adresie, zapamiętany wybór, język przeglądarki
   (polski dla polskiej, angielski dla każdej innej).
   ========================================================================= */
const KEY = 'front.jezyk', DOM = typeof MutationObserver !== 'undefined';          // laboratorium w Node chodzi po polsku
function wybierz(){
  if (!DOM) return 'pl';
  const q = new URLSearchParams(location.search).get('lang'); if (q === 'pl' || q === 'en') return q;
  try { const z = localStorage.getItem(KEY); if (z === 'pl' || z === 'en') return z; } catch (e) {}
  return /^pl\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || '') ? 'pl' : 'en';
}
export const LANG = wybierz();
// zmiana języka przeładowuje stronę: napisy w pamięci (karty, dziennik) i tak trzeba by zbudować od nowa
export function setLang(l){ try { localStorage.setItem(KEY, l); } catch (e) {} const u = new URL(location.href); u.searchParams.delete('lang'); if (u.href === location.href) location.reload(); else location.replace(u.href); }

let D = null, WZ = [];
const pamiec = new Map(), brak = new Set();
const NUM = /\d+(?:[.,]\d+)?/g, LIT = /\p{L}/u, esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function wprost(s){
  if (s in D) return D[s];
  const liczby = s.match(NUM); if (!liczby) return null;
  const k = s.replace(NUM, '#'); if (!(k in D)) return null;
  let i = 0; return D[k].replace(/#/g, () => liczby[i++].replace(',', '.'));
}
function jeden(s){
  let t = wprost(s); if (t !== null) return t;
  const D1 = s[0].toUpperCase() + s.slice(1), m1 = s[0].toLowerCase() + s.slice(1);      // „bastion” w środku zdania to ten sam „Bastion”, i odwrotnie
  if (D1 !== s && (t = wprost(D1)) !== null) return /^\p{Lu}{2}/u.test(t) ? t : t[0].toLowerCase() + t.slice(1);      // skrót (HQ) zostaje skrótem
  if (m1 !== s && (t = wprost(m1)) !== null) return t[0].toUpperCase() + t.slice(1);
  if (/[^.][.:]$/.test(s) && (t = wprost(s.slice(0, -1))) !== null) return t + s.slice(-1);
  if (s.length > 3 && s === s.toUpperCase() && (t = wprost(s[0] + s.slice(1).toLowerCase())) !== null) return t.toUpperCase();      // banery piszą wersalikami to, co w słowniku stoi normalnie
  for (const w of WZ){ const m = w.re.exec(s); if (!m) continue;
    const licz = [], tekst = []; w.co.forEach((c, i) => (c === '#' ? licz : tekst).push(m[i + 1])); let i = 0, j = 0;
    return w.to.replace(/#|\{(\d?)\}/g, (z, n) => z === '#' ? licz[i++].replace(',', '.') : tr(tekst[n ? n - 1 : j++])); }
  return null;
}
export function tr(s){
  if (!D || typeof s !== 'string' || !LIT.test(s)) return s;
  const c = pamiec.get(s); if (c !== undefined) return c;
  const a = s.match(/^[\s\uE000-\uE0FF]*/)[0], z = s.slice(a.length).match(/\s*$/)[0], x = s.slice(a.length, s.length - z.length).replace(/\s+/g, ' ');
  let t = jeden(x); if (t === null){ if (/\p{L}{2}/u.test(x)) brak.add(x); t = x; }
  t = a + t + z; if (pamiec.size > 4000) pamiec.clear(); pamiec.set(s, t); return t;
}

const ATR = ['title', 'aria-label', 'data-hit'];
function wezel(n){
  if (n.nodeType === 3){ const v = n.nodeValue; if (v === n._t) return; const t = tr(v); n._t = t; if (t !== v) n.nodeValue = t; return; }
  if (n.nodeType !== 1 || n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
  for (const a of ATR) if (n.hasAttribute(a)) atrybut(n, a);
  for (let c = n.firstChild; c; c = c.nextSibling) wezel(c);
}
function atrybut(n, a){ const v = n.getAttribute(a), k = '_t' + a; if (v === n[k]) return; const t = tr(v); n[k] = t; if (t !== v) n.setAttribute(a, t); }

export async function initJezyk(){
  if (LANG === 'pl') return;
  D = Object.assign(Object.create(null), (await import('./lang/' + LANG + '.js')).default);
  // dłuższe wzorce mają więcej treści, więc idą pierwsze
  WZ = Object.keys(D).filter(k => k.includes('{}')).sort((a, b) => b.replace(/\{\}/g, '').length - a.replace(/\{\}/g, '').length)
    .map(k => ({ re:new RegExp('^' + k.split(/(#|\{\})/).map(c => c === '#' ? '(\\d+(?:[.,]\\d+)?)' : c === '{}' ? '(.+?)' : esc(c)).join('') + '$', 'u'), co:k.match(/#|\{\}/g), to:D[k] }));
  document.documentElement.lang = LANG; window.__brak = brak;
  wezel(document.body);
  new MutationObserver(L => { for (const m of L){ if (m.type === 'childList') m.addedNodes.forEach(wezel); else if (m.type === 'attributes') atrybut(m.target, m.attributeName); else wezel(m.target); } })
    .observe(document.body, { childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:ATR });
}
