/* =========================================================================
   FRONT — KARIERA: to, co zostaje między wyprawami

   Wyprawa kończy się po kwadransie, a kariera nie: stopień wojskowy, trzy zadania
   na dziś i medale. Wszystko płaci SŁAWĄ, tą samą, która odblokowuje karty, trofea
   i korpusy (run.TOR), więc nie ma drugiej waluty ani osobnego sklepu.

   Zasady, których to się trzyma:
     · nic nie przepada za karę: opuszczony dzień to trzy inne zadania jutro,
     · nie ma energii, skrzynek ani odliczania, które każe wrócić o danej godzinie,
     · medal „Specjalista” i „Zbieracz” płacą za próbowanie RÓŻNYCH dróg i trofeów,
       a nie za granie w kółko tą samą talią.

   Plik zna tylko liczby. Ekran rysuje runui.js, bitwę liczy battle.js.
   ========================================================================= */
import { loadMeta, dodajSlawe, torName, dzis, zDnia, SPEC, TROF } from './run.js';

const KEY = 'front.kariera';

/* ------------------------------- STOPNIE ---------------------------------- */
export const STOPNIE = [
  [0, 'Rekrut'], [40, 'Szeregowy'], [100, 'Kapral'], [200, 'Plutonowy'], [340, 'Sierżant'], [520, 'Chorąży'], [760, 'Podporucznik'],
  [1050, 'Porucznik'], [1400, 'Kapitan'], [1900, 'Major'], [2600, 'Pułkownik'], [3600, 'Generał'], [5000, 'Marszałek'],
];
export function stopien(f = loadMeta().fame){ let i = 0; while (i + 1 < STOPNIE.length && STOPNIE[i + 1][0] <= f) i++;
  const nx = STOPNIE[i + 1]; return { i, n:STOPNIE[i][1], od:STOPNIE[i][0], do:nx ? nx[0] : 0, nast:nx ? nx[1] : '', k:nx ? (f - STOPNIE[i][0])/(nx[0] - STOPNIE[i][0]) : 1 }; }
// belki do piątego stopnia, dalej gwiazdki
export const insygnia = i => i < 5 ? { ico:'wyzej', n:i } : { ico:'gwiazda', n:i < 6 ? 1 : i < 9 ? i - 5 : i < 11 ? i - 7 : i - 9 };

/* -------------------------------- ZADANIA --------------------------------- */
/* l — licznik (patrz bitwa() niżej) · n — ile trzeba. Trzy dziennie: łatwe, średnie, trudne. */
const ZADANIA = [
  [ { l:'won', n:2, t:'Wygraj 2 bitwy' }, { l:'kills', n:60, t:'Rozbij 60 oddziałów wroga' }, { l:'punkty', n:8, t:'Zajmij 8 punktów na drodze' }, { l:'wspar', n:8, t:'Wezwij wsparcie 8 razy' } ],
  [ { l:'odparte', n:3, t:'Odeprzyj 3 szturmy' }, { l:'cele', n:2, t:'Zalicz 2 cele dodatkowe' }, { l:'wet', n:8, t:'Wychowaj 8 weteranów' }, { l:'kontry', n:12, t:'Wyślij 12 oddziałów z zielonym znakiem' } ],
  [ { l:'boss', n:1, t:'Rozbij bossa' }, { l:'elity', n:1, t:'Wygraj z elitą' }, { l:'gladko', n:3, t:'Wygraj 3 bitwy, w których sztab straci najwyżej 5%' }, { l:'szybko', n:2, t:'Wygraj 2 bitwy przed upływem 100 sekund' } ],
];
export const ZA_ZADANIE = [10, 15, 20], ZA_KOMPLET = 15;

/* --------------------------------- MEDALE --------------------------------- */
export const MEDALE = [
  { id:'pogromca',  n:'Pogromca',    ico:'walka',    l:'kills',   p:[150, 1000, 5000], t:'Rozbite oddziały wroga' },
  { id:'zdobywca',  n:'Zdobywca',    ico:'punkt',    l:'punkty',  p:[40, 250, 1200],   t:'Zajęte punkty na drodze' },
  { id:'mur',       n:'Mur',         ico:'mur',      l:'odparte', p:[10, 80, 400],     t:'Odparte szturmy' },
  { id:'strateg',   n:'Strateg',     ico:'mapa',     l:'kontry',  p:[30, 250, 1200],   t:'Oddziały wysłane z zielonym znakiem' },
  { id:'wychowawca',n:'Wychowawca',  ico:'gwiazda',  l:'wet',     p:[15, 120, 600],    t:'Wychowani weterani' },
  { id:'elita',     n:'Łamacz elit', ico:'elita',    l:'elity',   p:[3, 20, 80],       t:'Wygrane bitwy z elitą' },
  { id:'boss',      n:'Olbrzymobójca', ico:'boss',   l:'boss',    p:[1, 10, 40],       t:'Rozbici bossowie' },
  { id:'cele',      n:'Skrupulatny', ico:'ok',       l:'cele',    p:[5, 40, 200],      t:'Zaliczone cele dodatkowe' },
  { id:'specjalista', n:'Specjalista', ico:'wyzej',  l:'spec',    p:[4, 11, 20],       t:'Różne specjalizacje, z którymi wygrałeś bitwę' },
  { id:'zbieracz',  n:'Zbieracz',    ico:'zdobycz',  l:'trof',    p:[8, 24, 40],       t:'Różne zdobyte trofea' },
  { id:'korpusy',   n:'Marszałek polny', ico:'choragiew', l:'wyprawy', p:[1, 5, 20],   t:'Wygrane wyprawy' },
  { id:'sluzba',    n:'Stała służba', ico:'radio',   l:'rozkazy', p:[1, 10, 50],       t:'Rozegrane rozkazy dnia' },
];
export const ZA_MEDAL = [10, 25, 60], KRUSZEC = ['brązowy', 'srebrny', 'złoty'];

/* ---------------------------------- STAN ---------------------------------- */
const czytaj = () => { try { const k = JSON.parse(localStorage.getItem(KEY)); return { l:{}, m:{}, spec:[], trof:[], d:null, ...k }; } catch (e) { return { l:{}, m:{}, spec:[], trof:[], d:null }; } };
const zapisz = k => { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch (e) {} };
function dzien(k){ const d = dzis(); if (!k.d || k.d.d !== d) k.d = { d, s:[0, 0, 0], ok:[0, 0, 0], kpl:0 }; return k.d; }
const naDzis = d => zDnia('zadania:' + d, r => ZADANIA.map(L => L[r(L.length)]));      // te same dla wszystkich, jak rozkaz dnia
export function zadania(){ const k = czytaj(), D = dzien(k); return naDzis(D.d).map((z, i) => ({ t:z.t, n:z.n, s:Math.min(z.n, D.s[i]), ok:!!D.ok[i], g:ZA_ZADANIE[i] })); }
export const gotoweDzis = () => zadania().filter(z => z.ok).length;
export function medale(){ const k = czytaj(); return MEDALE.map(m => { const s = ile(k, m.l), g = k.m[m.id] || 0; return { ...m, s, g, cel:m.p[Math.min(2, g)] }; }); }
const ile = (k, l) => l === 'spec' ? k.spec.length : l === 'trof' ? k.trof.length : k.l[l] || 0;

/* Dolicza przyrost do liczników i wypłaca, co się należy. Zwraca WIEŚCI: linijki na ekran nagrody. */
function dolicz(k, p){
  const D = dzien(k), Z = naDzis(D.d), W = []; let g = 0;
  for (const l in p) if (p[l]) k.l[l] = (k.l[l] || 0) + p[l];
  Z.forEach((z, i) => { if (D.ok[i] || !p[z.l]) return; D.s[i] += p[z.l]; if (D.s[i] >= z.n){ D.ok[i] = 1; g += ZA_ZADANIE[i]; W.push({ ico:'ok', t:'Zadanie: ' + z.t, g:ZA_ZADANIE[i] }); } });
  if (!D.kpl && D.ok.every(Boolean)){ D.kpl = 1; g += ZA_KOMPLET; W.push({ ico:'gwiazda', t:'Komplet zadań na dziś', g:ZA_KOMPLET }); }
  for (const m of MEDALE){ let s = k.m[m.id] || 0; while (s < 3 && ile(k, m.l) >= m.p[s]){ W.push({ ico:m.ico, t:'Medal ' + KRUSZEC[s] + ': ' + m.n, g:ZA_MEDAL[s], m:s + 1 }); g += ZA_MEDAL[s]; k.m[m.id] = ++s; } }
  zapisz(k);
  if (g){ const f = dodajSlawe(g); W.push(...skutki(f)); }
  return W;
}
// co zmieniła nowa sława: stopień i odblokowania
export function skutki(f){ const a = stopien(f.f0), b = stopien(f.f1), W = []; if (b.i > a.i) W.push({ ico:insygnia(b.i).ico, t:'Awans: ' + b.n, st:1 }); for (const t of f.got) W.push({ ico:'klodka', t:'Odblokowane: ' + torName(t), od:1 }); return W; }

/* Po każdej bitwie (także przegranej: liczy się to, co zrobiłeś). n — węzeł, K — stan bitwy, R — wyprawa. */
export function poBitwie(n, K, R, win, strata, cel){
  const k = czytaj(), dod = (L, x) => { if (!L.includes(x)) L.push(x); };
  for (const id of R.trof) if (TROF[id]) dod(k.trof, id);
  if (win) for (const c of R.cards) if (c.sp && SPEC[c.id] && R.u.includes(c.id)) dod(k.spec, c.id + c.sp);
  return dolicz(k, { kills:K.kills, punkty:K.zdob, odparte:K.odparte, wet:K.wetN || 0, kontry:K.kontry || 0, wspar:K.sup.reduce((s, c) => s + c.used, 0),
    won:+win, boss:+(win && n.kind === 'boss'), elity:+(win && n.kind === 'elita'), cele:+!!cel, gladko:+(win && strata <= 0.05), szybko:+(win && K.t < 100) });
}
export function poWyprawie(o){ return dolicz(czytaj(), { wyprawy:+(o.win && !o.daily), rozkazy:+(!!o.daily && !o.tren) }); }
