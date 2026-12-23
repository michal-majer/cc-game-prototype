/* =========================================================================
   FRONT — DOKTRYNA GRACZA

   Wróg od początku ma doktrynę (config.DOCTRINES). Gracz dostaje swoją: wybór
   na odprawie, który zmienia SPOSÓB prowadzenia bitwy, a nie tylko liczby.

     LINIA    — punkt odniesienia; na nim strojona jest kampania.
     MASA     — o połowę więcej wojska, słabszego. Straty nie bolą, więc linia
                stoi z przodu i zalewa.
     GWARDIA  — o jedną trzecią mniej wojska, twardszego, które z każdą drugą
                przeżytą falą dostaje belkę (do trzech). Strata boli, więc
                cofasz linię, zanim padną, i skupiasz siły na jednej drodze.
     SAPERZY  — szybka budowa, mocniejsza obrona stała, budynki same się
                naprawiają; armia polowa słabsza. Wygrywasz bazą i terenem.

   LICZBY NIE SĄ SYMETRYCZNE I NIE MAJĄ BYĆ. Siła armii rośnie z KWADRATEM
   liczebności (każdy dodatkowy strzelec i strzela, i zbiera na siebie ogień),
   więc „o połowę więcej, o jedną trzecią słabszych" to nie remis, tylko +46%.
   Pierwszy pomiar (30.11.2026) pokazał to wprost: MASA przechodziła wszystko,
   GWARDIA z +50%/+20% przegrywała misję 4 dwa razy na dwa. Stąd −38% dla masy
   i +70%/+30% dla gwardii — w rachunku kwadratowym obie lądują blisko LINII.

   Mnożniki są w jednym miejscu (pole `m`), a reszta gry pyta o nie przez
   pmod('klucz'). Wybór trzyma się w localStorage, żeby odprawa pamiętała
   ostatnią doktrynę. Misje bez `feats.doctrine` (1 i 2) grają LINIĄ.
   ========================================================================= */

import { S } from './state.js';

export const PDOC = [
  { id:'linia', name:'Wojska liniowe', tag:'równowaga', m:{},
    lines:['Wojska tyle i takiego, jak mówi budynek.', 'Najprostsza w prowadzeniu.'] },
  { id:'masa', name:'Masa', tag:'liczebność', m:{ cnt:1.5, hp:0.62, dmg:0.85 },
    lines:['Każdy budynek wystawia o połowę więcej wojska.', 'Żołnierz słabszy: −38% wytrzymałości, −15% ognia.', 'Straty nie bolą, więc linia stoi z przodu.'] },
  { id:'gwardia', name:'Gwardia', tag:'elita', m:{ cnt:0.67, hp:1.7, dmg:1.3, vet:0.12 },
    lines:['O jedną trzecią mniej wojska, za to +70% wytrzymałości i +30% ognia.', 'Weterani: co dwie przeżyte fale dostają belkę, do trzech. Każda to +12%.', 'Każda strata boli. Cofaj linię, zanim padną.'] },
  { id:'saperzy', name:'Saperzy', tag:'umocnienia', m:{ build:0.5, bdmg:1.4, repair:0.012, dmg:0.85 },
    lines:['Budowa o połowę krótsza, obrona stała bije o 40% mocniej.', 'Budynki same się naprawiają.', 'Armia polowa ma o 15% słabszy ogień. Wygrywasz bazą i terenem.'] },
];
const KEY = 'front.pdoc';
const byId = id => PDOC.find(d => d.id === id) || PDOC[0];

export function loadPdoc(){ try { return byId(localStorage.getItem(KEY)).id; } catch (e) { return 'linia'; } }
export function setPdoc(id){ S.pdoc = byId(id).id; try { localStorage.setItem(KEY, S.pdoc); } catch (e) {} }
export const pdoc = () => byId(S.pdoc);
// mnożnik doktryny; brak klucza = brak zmiany (1), a dla `vet` i `repair` — 0
export const pmod = k => { const v = pdoc().m[k]; return v != null ? v : (k === 'vet' || k === 'repair' ? 0 : 1); };

/* WETERANI (GWARDIA). Wołane, gdy wychodzi fala: każdy, kto ją przeżył, ma
   o jedną falę więcej stażu, a co drugą dostaje belkę — więcej HP od razu
   (z doleczeniem o tyle, ile przybyło) i mocniejszy ogień (patrz sim: `rank`). */
export function promote(){
  const v = pmod('vet'); if (!v) return 0;
  let n = 0;
  for (const u of S.units){
    if (u.side !== 'p' || u.hp <= 0) continue;
    u.vet = (u.vet || 0) + 1;
    const r = Math.min(3, u.vet >> 1);
    if (r > (u.rank || 0)){ const add = u.maxHp*v; u.maxHp += add; u.hp += add; u.rank = r; u.flash = 1; n++; }
  }
  return n;
}
