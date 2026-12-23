/* =========================================================================
   FRONT — talia (ROZKAZ ZE SZTABU co 3 fale) + otwarcia (fala 0).
   Twarda zasada: żadna karta nie rusza `fp` (obrysu) — zmiana w locie
   zostawiłaby zablokowaną dziurę. resetTables() (config) czyści mutacje U/B
   między runami.
   ========================================================================= */

import { ROWS, COLS, BAL, B, U, CO } from './config.js';
import { S, say } from './state.js';
import { boom, sygnal } from './audio.js';
import { explode } from './effects.js';
import { mkBuilding, recalcPower, fits } from './buildings.js';
import { oreAround, seedSeam } from './economy.js';
import { renderCards, syncOverlays } from './hud.js';

export const DECK = [
  {n:'Weterani',       k:'Wojsko', ico:'gwiazda', d:'Piechota wytrzymuje o 20% więcej.',
   f:()=>{ U.inf.hp=72; }},
  // --- osobne, POWTARZALNE tory ulepszeń (tylko Twoja armia) ---
  {n:'Dryl bojowy',    k:'Wojsko', ico:'amunicja', d:'Piechota i rakietowcy biją o 2 mocniej. Tę kartę można brać wiele razy.', repeat:true,
   f:()=>{ S.pBonus.atkS+=2; }},
  {n:'Kamizelki',      k:'Wojsko', ico:'helm', d:'Piechota i rakietowcy dostają 2 pancerza. Tę kartę można brać wiele razy.', repeat:true,
   f:()=>{ S.pBonus.armS+=2; }},
  {n:'Działa główne',   k:'Wojsko', ico:'pocisk', d:'Czołgi i kolosy biją o 4 mocniej. Tę kartę można brać wiele razy.', repeat:true,
   f:()=>{ S.pBonus.atkA+=4; }},
  {n:'Dodatkowe płyty', k:'Wojsko', ico:'plyty', d:'Czołgi i kolosy dostają 2 pancerza. Tę kartę można brać wiele razy.', repeat:true,
   f:()=>{ S.pBonus.armA+=2; }},
  {n:'Zapalniki',      k:'Wojsko', ico:'wybuch', d:'Odłamki artylerii ranią cztery cele zamiast trzech.',
   f:()=>{ U.arty.spl=4; }},
  {n:'Benzyna 100',    k:'Wojsko', ico:'turbo', d:'Łaziki jeżdżą o 30% szybciej.',
   f:()=>{ U.lazik.spd=72; }},
  {n:'Celowniki',      k:'Wojsko', ico:'rozpoznanie', d:'Rakietowcy strzelają o 27% dalej.',
   f:()=>{ U.rkt.range=150; }},
  {n:'Głęboki odwiert',k:'Ruda', ico:'ruda',   d:'Każda żyła w bazie od razu dostaje 220 rudy.',
   f:()=>{ BAL.ORE_MAX+=220; for(let r=0;r<ROWS;r++) for(let c=0;c<COLS;c++){
             const g=S.grid[r][c]; if(g.seam) g.ore=Math.min(BAL.ORE_MAX,g.ore+220); } }},
  {n:'Spychacze',      k:'Ruda', ico:'mlot',   d:'Zaorana żyła zwraca 70% zamiast 40%.',
   f:()=>{ BAL.CLEAR_SALV=0.7; }},
  {n:'Nowe złoże',     k:'Ruda', ico:'nowa',   d:'Nowa bogata żyła, około pięciu kratek, w wolnym miejscu.',
   f:()=>{ seedSeam(); }},
  {n:'Brygady górnicze',k:'Ruda', ico:'klucz',  d:'Każda rafineria dostaje dodatkowy harvester.',
   f:()=>{ S.harvBonus=(S.harvBonus||0)+1; }},
  {n:'Kompresja',      k:'Ruda', ico:'moc',   d:'Elektrownia daje 9 mocy zamiast 6.',
   f:()=>{ B.power.sup=9; }},
  {n:'Mobilizacja',    k:'Baza', ico:'koszary',   d:'Barak i wyrzutnia wystawiają o jeden oddział więcej na każdym poziomie.',
   f:()=>{ B.barracks.count=2; B.rocket.count=2; }},
  {n:'Sztab polowy',   k:'Baza', ico:'baza',   d:'Poziom sztabu daje 10% zamiast 7%.',
   f:()=>{ BAL.HQ_STEP=0.10; }},
  {n:'Sabotaż',        k:'Wróg', ico:'granat',   d:'Bastion od razu traci 10% wytrzymałości.',
   f:()=>{ const c=Math.round(S.bastion.maxHp*0.1); S.bastion.maxHp-=c; S.bastion.hp=Math.max(1,S.bastion.hp-c);
           explode(S.bastion.x,S.bastion.y,30,CO.warn); boom(0.9); S.shake=Math.max(S.shake,20); }},
  {n:'Blokada',        k:'Wróg', ico:'klodka',   d:'Wróg rozbudowuje się o jedną trzecią wolniej.',
   f:()=>{ BAL.EBUILD_EVERY*=1.5; }},
  // --- tylko gra dowolna (`war`): rozkazy generała i wojna mas (orders.js, config.WAR) ---
  {n:'Lotnictwo',      k:'Rozkazy', ico:'nalot', war:true, d:'Nalot ładuje się o połowę szybciej.',
   f:()=>{ S.ord.mul.nalot=1.5; }},
  {n:'Desant pancerny',k:'Rozkazy', ico:'desant', war:true, d:'Z każdym desantem lądują dodatkowo dwa czołgi.',
   f:()=>{ S.ord.squad.push('tank','tank'); }},
  {n:'Sztab operacyjny',k:'Rozkazy', ico:'radio', war:true, d:'Wszystkie rozkazy ładują się o jedną trzecią szybciej.',
   f:()=>{ S.ord.rate*=1.33; }},
  {n:'Pobór',          k:'Wojsko', ico:'wojsko', war:true, d:'Limit armii rośnie o 30.',
   f:()=>{ S.supCap+=30; }},
  {n:'Nagrody za głowy',k:'Wróg', ico:'elita',  war:true, d:'Za zabitych wrogów dostajesz dwa razy tyle.',
   f:()=>{ S.bounty=2; }},
];

// stawia budynek za darmo tam, gdzie ma sens (rafineria → ruda, reszta → przy sztabie)
export function gift(t){
  let best=null, bv=-1e9;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
    if (!fits(t,c,r)) continue;
    const v = (t==='refinery' ? oreAround(t,c,r).n*100 : 0) - (Math.abs(c-S.hq.c)+Math.abs(r-S.hq.r));
    if (v>bv){ bv=v; best=[c,r]; }
  }
  if (best) mkBuilding(t, best[0], best[1], true);   // darowizny z kart stają natychmiast
}
export const OPEN = [
  // fabryka na start omijała próg T2 (radar), więc otwarcie daje pojazdy z T1
  {n:'Zmotoryzowani', k:'Wojsko', ico:'tryby', d:'Dwa warsztaty i 250 kredytów. Łaziki od pierwszej fali koszą piechotę, ale boją się rakiet.',
   f:()=>{ gift('workshop'); gift('workshop'); S.money = 250; say('Łaziki ruszają od pierwszej fali','warn'); }},
  {n:'Garnizon',     k:'Wojsko', ico:'schron', d:'Elektrownia, dwa baraki i 200 kredytów. Rudy nie ma, zarabiasz na zajętym terenie.',
   f:()=>{ gift('power'); gift('barracks'); gift('barracks'); S.money = 200; }},
  {n:'Kwatermistrz', k:'Baza', ico:'bank',   d:'450 kredytów i pusty plac. Pełna swoboda, żadnego tempa.',
   f:()=>{ S.money = 450; }},
];

export function openDraft(src, tytul, pod){
  const pool=[...(src||S.deck)], pick=[];
  if (!pool.length) return;
  while (pick.length<3 && pool.length) pick.push(pool.splice((Math.random()*pool.length)|0,1)[0]);
  // Gwarancja toru armii: karty powtarzalne (dmg/pancerz) to jedyny tor skalowania
  // jednostek, odkąd sztab ich nie mnoży. Jeśli losowy draft ich nie trafił, a talia
  // wciąż je ma — wstaw jedną, by ścieżka ulepszeń armii ZAWSZE była na stole.
  // Otwarcia (OPEN) nie mają kart repeat → to no-op.
  if (!pick.some(c=>c.repeat)){
    const rep=pool.filter(c=>c.repeat);
    if (rep.length) pick[pick.length-1]=rep[(Math.random()*rep.length)|0];
  }
  S.draft=pick; S.draftT=tytul||'Karta ze sztabu';
  S.draftS=pod||('Fala '+S.wave+'. Wybierz jedną kartę.');
  S.state='draft'; sygnal('awans'); S.shake=Math.max(S.shake,8);
  renderCards();
}
export function takeCard(c){
  if (performance.now() - (S.draftAt || 0) < 450) return;      // karta wyskoczyła pod palcem w trakcie walki: ten dotyk był dla pola, nie dla niej
  if (S.stat) S.stat.cards.push(c.n);   // metryka runu (raport końcowy)
  const before=S.money;
  c.f();
  if (S.stat) S.stat.inc.karty += S.money-before;   // KWATERMISTRZ +200, GARNIZON/ZMOTORYZOWANI −250 (zerują kasę)
  recalcPower();               // karty stawiają budynki i ruszają moc
  if (!c.repeat) S.deck=S.deck.filter(x=>x!==c);   // powtarzalne tory zostają w talii
  S.draft=null; S.state='play';
  say(c.n+'. '+c.d,'good');
  sygnal('gotowe');
  syncOverlays();
}
