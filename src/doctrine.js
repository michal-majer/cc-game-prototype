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

   Mnożniki są w jednym miejscu (pole `m`), a reszta gry pyta o nie przez
   pmod('klucz'). Wybór trzyma się w localStorage, żeby odprawa pamiętała
   ostatnią doktrynę. Misje bez `feats.doctrine` (1 i 2) grają LINIĄ.
   ========================================================================= */

import { S } from './state.js';

export const PDOC = [
  { id:'linia', name:'WOJSKA LINIOWE', tag:'równowaga', m:{},
    lines:['Wojska tyle i takiego, jak mówi budynek.', 'Najprostsza w prowadzeniu.'] },
  { id:'masa', name:'MASA', tag:'liczebność', m:{ cnt:1.5, hp:0.72, dmg:0.9 },
    lines:['Każdy budynek wystawia o połowę więcej wojska.', 'Żołnierz słabszy: −28% wytrzymałości, −10% ognia.', 'Straty nie bolą — linia stoi z przodu.'] },
  { id:'gwardia', name:'GWARDIA', tag:'elita', m:{ cnt:0.67, hp:1.5, dmg:1.2, vet:0.12 },
    lines:['O jedną trzecią mniej wojska, za to +50% wytrzymałości i +20% ognia.', 'Weterani: co dwie przeżyte fale belka, do trzech — każda +12%.', 'Każda strata boli — cofaj linię, zanim padną.'] },
  { id:'saperzy', name:'SAPERZY', tag:'umocnienia', m:{ build:0.5, bdmg:1.4, repair:0.012, dmg:0.85 },
    lines:['Budowa o połowę krótsza, obrona stała bije o 40% mocniej.', 'Budynki same się naprawiają.', 'Armia polowa −15% ognia — wygrywasz bazą i terenem.'] },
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
