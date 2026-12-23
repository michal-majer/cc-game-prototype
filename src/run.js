/* =========================================================================
   FRONT — WYPRAWA (roguelike): stan, dane, zapis

   Wyprawa to trzy fronty (akty), każdy z własną mapą węzłów i bossem na końcu.
   Między bitwami rośnie TALIA (karty oddziałów i wsparcia, trzy poziomy każda)
   i zbierają się TROFEA, które zmieniają zasady. Sztab ma JEDNĄ wytrzymałość na
   całą wyprawę: to ona jest życiem. Gdy padnie, wyprawa się kończy — ale punkty
   sławy zostają i odblokowują nowe karty, trofea i korpusy startowe.

   Tu są wyłącznie dane i reguły między bitwami. Bitwę liczy battle.js,
   ekrany rysuje runui.js. Cały stan to jeden zwykły obiekt R, więc zapis
   w localStorage to JSON.stringify i nic więcej.
   ========================================================================= */

import { maPakiet } from './zakup.js';
import { VAL, SUP, STYLE, AFFIX, BOSS, CELE, celTxt, celWynik, najlepszy } from './battle.js';
import { feats } from './missions.js';

const KEY = 'front.wyprawa', KEYD = 'front.rozkaz', META = 'front.wyprawa.meta', V = 1;
/* ZIARNO. Mapa, nagrody, sklep i zdarzenia biorą się z ziarna wyprawy i miejsca na
   mapie, a nie z kolejnego rzutu kostką. Dzięki temu ROZKAZ DNIA jest dla wszystkich
   ten sam, a odświeżenie strony nie losuje nagrody od nowa. Sama bitwa zostaje żywa. */
let los = Math.random;
const kostka = s => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619); a >>>= 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0)/4294967296; }; };
const zZiarna = (s, f) => { const z = los; los = kostka(s); try { return f(); } finally { los = z; } };
const tu = co => R.seed + ':' + co + ':' + R.act + '.' + (R.at || []).join('.');      // ziarno bieżącego węzła
const rnd = n => (los()*n) | 0;
const pick = L => L[rnd(L.length)];
export const shuffle = L => { const a = [...L]; for (let i = a.length - 1; i > 0; i--){ const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* --------------------------------- KARTY ----------------------------------
   n — ilu wychodzi (na poziomach I, II, III) · cost, cd — cena i odnowienie.
   Poziom podnosi też wyszkolenie (+20% wytrzymałości i ognia za stopień).
   Oddziały są DUŻE i drogie celowo: przy dochodzie ok. 11 kr./s karta wychodzi co
   5–6 s. Mniejsze i tańsze robiły z bitwy klikanie na wyścigi (19 kart na minutę).
   Hamuje cena, nie zegar: samo dwa razy dłuższe odnowienie dawało dalej 17.      */
export const CARDS = {
  inf:   { kind:'unit', n:[5,5,6], cost:60, cd:8, name:'Piechota',     d:'Tani trzon frontu, zatrzymuje i zajmuje punkty.', rar:1 },
  rkt:   { kind:'unit', n:[4,4,5], cost:75, cd:10, name:'Rakietowcy',   d:'Z daleka rozbijają pancerz i śmigłowce.', rar:1 },
  lazik: { kind:'unit', n:[3,3,4], cost:90, cd:12, name:'Łaziki',       d:'Szybkie; kosza piechotę, polują na artylerię.', rar:1 },
  ogn:   { kind:'unit', n:[4,4,5], cost:100, cd:13, name:'Miotacze',     d:'Z bliska palą całe grupy piechoty.', rar:1 },
  snip:  { kind:'unit', n:[3,3,4], cost:95, cd:14, name:'Snajperzy',    d:'Jeden strzał, jeden żołnierz, ogromny zasięg.', rar:2 },
  med:   { kind:'unit', n:[2,3,3], cost:65, cd:16, name:'Medycy',       d:'Idą za strzelcami i stawiają rannych na nogi.', rar:2 },
  tank:  { kind:'unit', n:[2,3,4], cost:90, cd:13, name:'Czołgi',       d:'Przyjmują ogień, gniotą piechotę.', rar:1 },
  arty:  { kind:'unit', n:[2,2,3], cost:85, cd:14, name:'Haubice',      d:'Biją przez pół pola, bezbronne z bliska.', rar:2 },
  heli:  { kind:'unit', n:[2,2,4], cost:115, cd:20, name:'Śmigłowce',    d:'Lecą nad frontem, polują na czołgi i haubice.', rar:3 },
  kolos: { kind:'unit', n:[1,1,1], cost:100, cd:22, name:'Kolos',        d:'Żelazna ściana z dwoma działami.', rar:3 },
  zryw:   { kind:'sup', cd:28, name:'Zryw',    ico:'zryw', d:'Leczy wojsko o 50% i przyspiesza je na 9 s.', rar:1 },
  ostrzal:{ kind:'sup', cd:36, name:'Ostrzał', ico:'ostrzal', aim:true, r:92,  d:'Szesnaście pocisków w okrąg.', rar:1 },
  nalot:  { kind:'sup', cd:46, name:'Nalot',   ico:'nalot', aim:true, r:92,  d:'Seria bomb wzdłuż drogi, przebija pancerz.', rar:2 },
  desant: { kind:'sup', cd:46, name:'Desant',  ico:'desant', aim:true, r:46,  d:'Drużyna na spadochronach, także za ich linię.', rar:2 },
  napalm: { kind:'sup', cd:44, name:'Napalm',  ico:'napalm', aim:true, r:88,  d:'Pas ognia przez 7 s, nic pod nim nie przejdzie.', rar:2 },
  oslona: { kind:'sup', cd:40, name:'Osłona',  ico:'oslona', d:'Przez 11 s wojsko dostaje o 60% mniej obrażeń.', rar:2 },
};
export const cardN = c => CARDS[c.id].kind === 'unit' ? CARDS[c.id].n[c.lvl - 1] : 0;
export const cardVk = c => 1 + 0.2*(c.lvl - 1);
const battleCard = c => { const D = CARDS[c.id]; return { id:c.id, type:c.id, kind:D.kind, n:D.kind === 'unit' ? cardN(c) : D.name, name:D.name, ico:D.ico, aim:D.aim, r:D.r, lvl:c.lvl, vk:cardVk(c), cost:D.cost || 0, cdMax:D.cd*(D.kind === 'sup' ? 1 - 0.1*(c.lvl - 1) : 1) }; };

/* -------------------------------- TROFEA ----------------------------------
   m — mnożniki (battle.addMods) · f — flaga zmieniająca zasadę · hp/gold — od razu. */
export const TROF = {
  busola:   { n:'Busola generała',   ico:'busola', d:'Zaczynasz bitwę z +60% kredytów.',                      m:{ start:1.6 } },
  bank:     { n:'Bank polowy',       ico:'bank', d:'Dochód w bitwie +20%.',                                  m:{ inc:1.2 } },
  chorag:   { n:'Chorągiew',         ico:'choragiew', d:'Punkty płacą o 60% więcej i zajmujesz je o 40% szybciej.', m:{ flag:1.6, capt:1.4 } },
  tryby:    { n:'Nowe tryby',        ico:'tryby', d:'Oddziały wracają o 25% szybciej i są o 8% tańsze.',      m:{ cdU:1.25, cost:0.92 } },
  radio:    { n:'Radiostacja',       ico:'radio', d:'Wsparcie wraca o 50% szybciej.',                         m:{ cdS:1.5 } },
  koszary:  { n:'Drugie koszary',    ico:'koszary', d:'Limit wojska +30%, na start +40 kredytów.',              m:{ cap:1.3, start:1.27 } },
  schron:   { n:'Schron sztabowy',   ico:'schron', d:'Sztab dostaje o 30% mniej obrażeń, także od rakiet.',     m:{ hqdef:0.7 } },
  helmy:    { n:'Stalowe hełmy',     ico:'helm', d:'Żołnierze +25% wytrzymałości.',                          m:{ 'hp:foot':1.25 } },
  amunicja: { n:'Amunicja smugowa',  ico:'amunicja', d:'Żołnierze +25% obrażeń.',                                m:{ 'dmg:foot':1.25 } },
  plyty:    { n:'Płyty reaktywne',   ico:'plyty', d:'Czołgi i kolosy dostają o 32% mniej obrażeń.',            m:{ 'take:arm':0.68 } },
  silniki:  { n:'Silniki turbo',     ico:'turbo', d:'Całe wojsko idzie o 15% i strzela o 6% szybciej.',        m:{ spd:1.15, rate:1.06 } },
  polityka: { n:'Tania produkcja',   ico:'metka', d:'Oddziały tańsze o 15%.',                                 m:{ cost:0.85 } },
  kronika:  { n:'Kronika wojenna',   ico:'kronika', d:'Bitwę zaczynasz od awansu, a w całej jest o jeden więcej.', f:1 },
  lupy:     { n:'Łowcy łupów',       ico:'lup', d:'Zabici zostawiają dwa razy więcej kredytów.',            m:{ loot:2 } },
  mlot:     { n:'Młot oblężniczy',   ico:'mlot', d:'Bastion dostaje o 100% więcej obrażeń, a jego odwody są o połowę mniejsze.', m:{ siege:2, odw:0.5 } },
  mapy:     { n:'Mapy sztabowe',     ico:'mapa', d:'Wsparcie o 40% silniejsze i wraca o 15% szybciej.',      m:{ sup:1.4, cdS:1.15 } },
  // te zmieniają zasady, więc są rzadsze i to na nich stoi pomysł na talię
  lancuch:  { n:'Łańcuch wybuchów',  ico:'wybuch', d:'Zniszczony pojazd wroga wybucha i rani wszystkich obok.', f:1, rar:2 },
  ostatni:  { n:'Ostatni granat',    ico:'granat', d:'Twój poległy zabiera ze sobą sąsiadów.',                  f:1, rar:2 },
  powrot:   { n:'Szpital polowy',    ico:'krzyz', d:'Co piąty poległy wraca na pole.',                         f:1, rar:2 },
  trzeci:   { n:'Podwójny rozkaz',   ico:'podwojny', d:'Co czwarte użycie karty wystawia podwójny oddział.',      f:1, rar:2 },
  szarza:   { n:'Trąbka szarży',     ico:'trabka', d:'Na rozkaz „Naprzód” +15% obrażeń i +20% tempa.',           f:1, rar:2 },
  okop:     { n:'Worki z piaskiem',  ico:'worki', d:'Na rozkaz „Trzymaj” wojsko dostaje o 25% mniej obrażeń.',   f:1, rar:2 },
  gotowe:   { n:'Wczesne rozpoznanie',ico:'rozpoznanie', d:'Wsparcie jest gotowe od pierwszej sekundy i wraca o 20% szybciej.', m:{ cdS:1.2 }, f:1, rar:2 },
  lowca:    { n:'Łowca maszyn',      ico:'lowca', d:'Całe wojsko +35% obrażeń przeciw pojazdom.',              f:1, rar:2 },
  rozpacz:  { n:'Ni kroku wstecz',   ico:'mur', d:'Kontratak po odpartym szturmie trwa dwa razy dłużej i daje 60 kredytów.', f:1, rar:2 },
  zdobycz:  { n:'Zdobyczne składy',  ico:'zdobycz', d:'Każdy zdobyty punkt daje od razu 35 kredytów.',           f:1, rar:2 },
  naprawa:  { n:'Ekipa remontowa',   ico:'klucz', d:'Sztab powoli naprawia się w trakcie bitwy.',              f:1, rar:2 },
};

/* --------------------------------- ZGRANIE --------------------------------
   Dwie karty, które razem robią coś więcej. Działa, gdy OBIE są w składzie (nie
   w odwodzie). Każdy oddział ma dokładnie dwóch partnerów, więc nagroda po bitwie
   to pytanie „co pasuje do tego, co mam”, a nie „co ma większą liczbę”.
   m — te same mnożniki, co w trofeach (battle.addMods).                        */
export const ZGRANIE = [
  { id:'klin',     u:['inf','tank'],   n:'Klin',              d:'Piechota bije o 15% mocniej, czołgi dostają o 15% mniej obrażeń.', m:{ 'dmg:inf':1.15, 'take:tank':0.85 } },
  { id:'lazaret',  u:['inf','med'],    n:'Punkt opatrunkowy', d:'Piechota i medycy +20% wytrzymałości.',                             m:{ 'hp:inf':1.2, 'hp:med':1.2 } },
  { id:'straz',    u:['med','ogn'],    n:'Straż ogniowa',     d:'Miotacze dostają o 20% mniej obrażeń, medycy wracają o 25% szybciej.', m:{ 'take:ogn':0.8, 'cdU:med':1.25 } },
  { id:'zelazo',   u:['ogn','kolos'],  n:'Ogień i żelazo',    d:'Miotacze i kolos biją o 15% mocniej.',                              m:{ 'dmg:ogn':1.15, 'dmg:kolos':1.15 } },
  { id:'oslona',   u:['kolos','rkt'],  n:'Za pancerzem',      d:'Rakietowcy biją o 15% mocniej, kolos dostaje o 15% mniej obrażeń.', m:{ 'dmg:rkt':1.15, 'take:kolos':0.85 } },
  { id:'lowcy',    u:['rkt','lazik'],  n:'Łowcy czołgów',     d:'Rakietowcy i łaziki strzelają o 12% szybciej.',                     m:{ 'rate:rkt':1.12, 'rate:lazik':1.12 } },
  { id:'kawaleria',u:['lazik','heli'], n:'Kawaleria',         d:'Łaziki i śmigłowce są tańsze o 15%.',                               m:{ 'cost:lazik':0.85, 'cost:heli':0.85 } },
  { id:'oko',      u:['heli','snip'],  n:'Oko w niebie',      d:'Śmigłowce i snajperzy strzelają o 15% szybciej.',                   m:{ 'rate:heli':1.15, 'rate:snip':1.15 } },
  { id:'obserwator',u:['snip','arty'], n:'Obserwator',        d:'Haubice i snajperzy biją o 15% mocniej.',                           m:{ 'dmg:arty':1.15, 'dmg:snip':1.15 } },
  { id:'nawala',   u:['arty','tank'],  n:'Przygotowanie ogniowe', d:'Haubice strzelają o 20% szybciej, czołgi jadą o 15% szybciej.', m:{ 'rate:arty':1.2, 'spd:tank':1.15 } },
];
export const zgrane = (u = R.u) => ZGRANIE.filter(z => z.u.every(id => u.includes(id)));
// z czym z obecnego składu zgra się ta karta (do podpowiedzi przy nagrodzie i w magazynie)
export const zgraSie = id => ZGRANIE.filter(z => z.u.includes(id)).map(z => ({ z, z2:z.u.find(x => x !== id) })).filter(o => R && R.u.includes(o.z2));

/* ------------------------------- KORPUSY ---------------------------------- */
export const KORPUS = [
  { id:'piechota', n:'Korpus piechoty',  d:'Dużo ludzi w stalowych hełmach. Dobry na początek.', u:['inf','rkt','lazik','tank'], s:['ostrzal'], r:'helmy',      need:0 },
  { id:'pancerny', n:'Korpus pancerny',  d:'Czołgi od razu na poziomie II i w lepszej blasze.', u:['inf','tank','rkt','ogn'],   s:['zryw'],    r:'plyty',   need:120, lvl:{ tank:2 } },
  { id:'desant',   n:'Korpus desantowy', d:'Szybkie uderzenia i niebo po Twojej stronie.',u:['ogn','lazik','snip','rkt'], s:['desant'],  r:'silniki', need:300 },
];
/* SŁAWA: każda wyprawa, także przegrana, przybliża następne odblokowanie. */
export const TOR = [
  { p:40,  t:'karta',  id:'oslona' }, { p:80,  t:'trofeum', id:'trzeci' }, { p:120, t:'korpus', id:'pancerny' }, { p:170, t:'karta', id:'heli' },
  { p:230, t:'trofeum', id:'lancuch' }, { p:300, t:'korpus', id:'desant' }, { p:380, t:'karta', id:'napalm' }, { p:470, t:'karta', id:'kolos' },
  { p:570, t:'trofeum', id:'powrot' }, { p:700, t:'trofeum', id:'ostatni' },
];
const LOCKED = new Set(TOR.filter(t => t.t !== 'korpus').map(t => t.id));

export function loadMeta(){ try { return { fame:0, runs:0, wins:0, best:0, ...JSON.parse(localStorage.getItem(META)) }; } catch (e) { return { fame:0, runs:0, wins:0, best:0 }; } }
const saveMeta = m => { try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) {} };
const open = id => !LOCKED.has(id) || (R && R.daily) || loadMeta().fame >= TOR.find(t => t.id === id).p;
export const korpusOpen = k => loadMeta().fame >= k.need || maPakiet();
const tor = () => maPakiet() ? TOR.filter(t => t.t !== 'korpus') : TOR;                 // z pakietem korpusy nie są już czymś do zdobycia
export const nastepne = f => tor().find(t => t.p > f);
const zdobyte = (f0, f1) => tor().filter(t => t.p > f0 && t.p <= f1);
/* Co daje obejrzana reklama (reklama.js). Zasady i limity są tutaj, żeby dało się je sprawdzić bez ekranu. */
export const korpusNaProbe = k => !korpusOpen(k) && (loadMeta().proba || {})[k.id] !== dzis();
export function wezNaProbe(id){ const m = loadMeta(); m.proba = { ...m.proba, [id]:dzis() }; saveMeta(m); }
/* Po wyprawie próbnej jedno pytanie o pakiet: tylko gdy dobrze poszło (wygrana albo co najmniej drugi front)
   i tylko dopóki ten korpus jest zamknięty. Zwraca korpus, o który pytamy, albo null. */
export function ofertaPoProbie(o){ const k = o.proba && (o.win || o.act >= 1) && KORPUS.find(x => x.id === o.proba); return k && !korpusOpen(k) ? k : null; }
export const mozeSzansa = () => !!R && !R.daily && !R.szansa;
export function padl(kr){ R.padl = { kills:kr.kills, t:kr.t, hq0:kr.hq0, last:kr.last ? 1 : 0 }; save(); }                 // przegrana jest zapisana, więc odświeżenie strony nie jest darmową drugą szansą
export function szansa(){ R.szansa = 1; R.padl = null; R.hp = Math.max(R.hp, Math.round(R.max*0.5)); save(); }
export const mozeKarty = () => !!R && !R.daily && !!R.reward && !(R.reward.trof && R.reward.trof.length) && R.inne !== R.act;
export function inneKarty(){ const r = R.reward, bylo = r.cards; R.inne = R.act; zZiarna(tu('inne'), () => { const L = offerCards(6).filter(id => !bylo.includes(id)); r.cards = [...L, ...bylo].slice(0, 3); }); save(); }
export function podwojSlawe(o){ if (o.x2 || !o.fame) return; const m = loadMeta(), f0 = m.fame; m.fame += o.fame; saveMeta(m);
  o.x2 = 1; o.fame *= 2; o.f1 = m.fame; o.got = [...o.got, ...zdobyte(f0, m.fame)]; }
export const torName = t => t.t === 'karta' ? 'karta ' + CARDS[t.id].name : t.t === 'trofeum' ? 'trofeum ' + TROF[t.id].n : KORPUS.find(k => k.id === t.id).n;

/* ---------------------------------- AKTY ---------------------------------- */
export const AKT = [
  { n:'Zielona Dolina', biom:'dolina', len:1260, niebo:0 },
  { n:'Piaski',         biom:'pustynia', len:1340, niebo:0.45 },
  { n:'Biała Północ',   biom:'zima', len:1420, niebo:-0.12 },
];
export const NODE = {
  walka:   { n:'Bitwa',      ico:'walka', d:'Zdobądź bastion. Nagroda: karta i żołd.' },
  elita:   { n:'Elita',      ico:'elita', d:'Silniejszy przeciwnik z cechą. Nagroda: trofeum, karta i większy żołd.' },
  obrona:  { n:'Obrona',     ico:'obrona', d:'Utrzymaj sztab do końca czasu. Nagroda: karta i żołd.' },
  sklep:   { n:'Magazyn',    ico:'magazyn', d:'Karty, trofea i naprawa za żołd.' },
  warsztat:{ n:'Warsztat',   ico:'warsztat', d:'Napraw sztab albo podnieś poziom karty.' },
  los:     { n:'Zdarzenie',  ico:'los', d:'Coś się dzieje na drodze.' },
  boss:    { n:'Boss',       ico:'boss', d:'Koniec frontu.' },
};
export const isFight = k => k === 'walka' || k === 'elita' || k === 'obrona' || k === 'boss';
const DZIEN_BOSS = [1.05, 1, 0.42];              // wytrzymałość bossa w rozkazie dnia: talia jest tam o jeden front młodsza
const ROWS = 3;
const PLAN = [ ['walka','walka','walka'], ['walka','los','walka'], ['elita','walka','sklep'], ['walka','obrona','los'], ['warsztat','elita','sklep'] ];
const KINDS = ['sztab','sklad','wieza','bateria','most'];
const DOCS = [['fala','fala','pancer'], ['fala','pancer','ogien'], ['fala','pancer','ogien','lot']];

function mapAct(act, bi = act, d0 = 0){                                   // bi: który boss · d0: o ile głębiej niż zwykle (rozkaz dnia)
  const cols = [], node = (kind, c, r) => { const depth = act*6 + c + d0, n = { kind, c, r, to:[] };
    if (isFight(kind)){ n.depth = depth; n.doc = pick(DOCS[act]); n.flags = shuffle(KINDS).slice(0, act ? 4 : 3);
      if (kind === 'elita') n.affix = pick(Object.keys(AFFIX)); if (kind === 'obrona') n.T = 110 + act*15;
      if (depth){ const id = pick(Object.keys(CELE).filter(k => (CELE[k].kind || ['walka', 'elita']).includes(kind))); n.cel = { id, p:CELE[id].p(depth) }; } }      // pierwsza bitwa ma tylko jedno zadanie
    return n; };
  PLAN.forEach((L, c) => { const k = shuffle(L); cols.push(k.map((x, r) => node(x, c, r))); });
  if (!act && !d0) cols[0].forEach(n => { n.doc = 'fala'; });                      // pierwsza bitwa wyprawy uczy, nie zaskakuje
  const boss = node('boss', PLAN.length, 0); boss.doc = bi === 1 ? 'lot' : 'pancer'; cols.push([boss]);
  // ścieżki: każdy węzeł prowadzi do sąsiedniego rzędu, nikt nie zostaje bez wejścia ani wyjścia, linie się nie krzyżują
  for (let c = 0; c < cols.length - 1; c++){ const A = cols[c], Z = cols[c+1];
    if (Z.length === 1){ A.forEach(n => n.to = [0]); continue; }
    A.forEach((n, r) => n.to.push(r));
    for (let r = 0; r < ROWS - 1; r++){ const x = los(); if (x < 0.38) A[r].to.push(r + 1); else if (x < 0.76) A[r+1].to.push(r); } }
  return cols;
}

/* ------------------------------ PRZEBIEG ---------------------------------- */
export let R = null;
export function newWyprawa(kid){
  const k = KORPUS.find(x => x.id === kid) || KORPUS[0], card = id => ({ id, lvl:(k.lvl && k.lvl[id]) || 1 }), seed = Math.random().toString(36).slice(2, 10);
  R = { v:V, seed, slad:[], korpus:k.id, act:0, at:null, hp:1000, max:1000, gold:30, cards:[...k.u, ...k.s].map(card), u:[...k.u], s:[...k.s], slotU:4, slotS:1,
        trof:k.r ? [k.r] : [], map:zZiarna(seed + ':mapa0', () => mapAct(0)), path:[], stat:{ won:0, kills:0, t:0, boss:0 }, fight:null, reward:null, shop:null, tip:0, proba:korpusOpen(k) ? 0 : 1 };
  save(); return R;
}
export function save(){ if (R) try { localStorage.setItem(R.daily ? KEYD : KEY, JSON.stringify(R)); } catch (e) {} }
const czytaj = key => { try { const r = JSON.parse(localStorage.getItem(key)); return r && r.v === V && r.map ? { seed:'stara', slad:[], ...r } : null; } catch (e) { return null; } };
export function load(){ return R = czytaj(KEY); }
export function drop(){ const k = R && R.daily ? KEYD : KEY; R = null; try { localStorage.removeItem(k); } catch (e) {} }

/* ------------------------------ ROZKAZ DNIA -------------------------------
   Jeden front dziennie, dla wszystkich ten sam: korpus, kraina, boss, trofea,
   mapa i nagrody liczą się z daty. Liczy się pierwsza próba, następne to trening.
   Wszystkie karty są w nim odblokowane, więc pokazuje też to, na co dopiero zbierasz. */
export const dzis = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const DZIEN_D = 3;                                                          // o tyle głębiej zaczyna się rozkaz: na starcie są już dwa trofea
export function rozkaz(d = dzis()){                                        // co jest dziś w rozkazie, bez zakładania wyprawy
  return zZiarna('rozkaz:' + d, () => { const k = pick(KORPUS), biom = rnd(3), boss = rnd(3), wolne = shuffle(Object.keys(TROF).filter(t => t !== k.r)); return { d, k, biom, boss, trof:[...(k.r ? [k.r] : []), ...wolne.slice(0, k.r ? 1 : 2)] }; }); }
export function newRozkaz(tren){
  const z = rozkaz(), k = z.k, seed = 'dzien-' + z.d;
  R = { v:V, seed, slad:[], daily:z.d, tren:tren ? 1 : 0, bi:z.boss, biom:z.biom, korpus:k.id, act:0, at:null, hp:1000, max:1000, gold:40, cards:[...k.u, ...k.s].map(id => ({ id, lvl:(k.lvl && k.lvl[id]) || 1 })), u:[...k.u], s:[...k.s], slotU:5, slotS:1,
        trof:z.trof, map:zZiarna(seed + ':mapa', () => mapAct(0, z.boss, DZIEN_D)), path:[], stat:{ won:0, kills:0, t:0, boss:0 }, fight:null, reward:null, shop:null, tip:0 };
  save(); return R;
}
export function loadRozkaz(){ R = czytaj(KEYD); if (R && R.daily !== dzis()) drop(); return R; }      // wczorajszy rozkaz przepadł
export const hasNormal = () => !!czytaj(KEY);
export const trwaRozkaz = () => { const r = czytaj(KEYD); return r && r.daily === dzis() ? r : null; };
export const wynikDnia = (d = dzis()) => (loadMeta().dni || {})[d] || null;
export function seria(){ const D = loadMeta().dni || {}, d = new Date(); let n = 0; const iso = () => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  if (!D[iso()]) d.setDate(d.getDate() - 1); while (D[iso()]){ n++; d.setDate(d.getDate() - 1); } return n; }
// front, na którym toczy się wyprawa, i jego boss: w rozkazie dnia wybiera je data
export const front = () => R.daily ? { ...AKT[R.biom], n:'Rozkaz dnia' } : AKT[R.act];
export const bossNr = () => R.daily ? R.bi : R.act;
export const ostatni = () => !!R.daily || R.act === 2;

export const node = () => R.at ? R.map[R.at[0]][R.at[1]] : null;
export function reachable(){ if (!R.at) return R.map[0].map((_, r) => [0, r]); const n = node(); if (!n.done) return [R.at];             // przerwana bitwa czeka: nie da się jej ominąć
  return n.to.map(r => [R.at[0] + 1, r]); }
export const canGo = (c, r) => reachable().some(q => q[0] === c && q[1] === r);
export function go(c, r){ const again = R.at && R.at[0] === c && R.at[1] === r; R.at = [c, r]; if (!again) R.path.push([c, r]); R.tip = 0; save(); return node(); }
export function nextAct(){ R.act++; R.at = null; R.path = []; R.map = zZiarna(R.seed + ':mapa' + R.act, () => mapAct(R.act)); save(); }

export const cardOf = id => R.cards.find(c => c.id === id);
export function gainCard(id){                     // nowa karta albo poziom wyżej; wolne miejsce w składzie zapełnia się samo
  const c = cardOf(id); if (c){ c.lvl = Math.min(3, c.lvl + 1); return c; }
  const n = { id, lvl:1 }; R.cards.push(n); const L = CARDS[id].kind === 'unit' ? 'u' : 's'; if (R[L].length < R[L === 'u' ? 'slotU' : 'slotS']) R[L].push(id); return n;
}
export function gainTrof(id){ if (!R.trof.includes(id)) R.trof.push(id); }
export const heal = k => { const h = R.hp; R.hp = Math.min(R.max, Math.round(R.hp + R.max*k)); return R.hp - h; };
// zamień kartę w składzie: `id` wchodzi w miejsce `out` (albo na wolne)
export function swap(id, out){ const L = CARDS[id].kind === 'unit' ? 'u' : 's', M = R[L === 'u' ? 'slotU' : 'slotS']; if (R[L].includes(id)) return; const i = R[L].indexOf(out); if (i >= 0) R[L][i] = id; else if (R[L].length < M) R[L].push(id); save(); }

/* Propozycje kart: posiadane (do poziomu III) i nowe; rzadsze wypadają częściej w dalszych aktach. */
export function offerCards(n = 3){
  const L = Object.keys(CARDS).filter(id => open(id) && !(cardOf(id) && cardOf(id).lvl >= 3)), out = [];
  const w = id => (cardOf(id) ? 1.25 : 1)*[0, 1, 0.75, 0.35][CARDS[id].rar]*(1 + R.act*0.25*(CARDS[id].rar - 1))*(CARDS[id].kind === 'sup' ? 0.75 : 1);
  while (out.length < n && L.length){ let s = 0; for (const id of L) s += w(id); let x = los()*s, i = 0; for (; i < L.length - 1; i++){ x -= w(L[i]); if (x <= 0) break; } out.push(L.splice(i, 1)[0]); }
  return out;
}
export const offerTrof = (n = 3) => shuffle(Object.keys(TROF).filter(id => open(id) && !R.trof.includes(id))).slice(0, n);

/* ------------------------------ BITWA Z WĘZŁA ----------------------------- */
const NAZWY = ['Czarny Las','Stary Młyn','Wzgórze 41','Cegielnia','Zimny Bród','Rozjazd','Kamieniołom','Latarnia','Tartak','Stacja nr 6','Wapiennik','Dwie Wieże','Suchy Jar','Wysoki Brzeg','Stara Kopalnia','Młyńska Grobla','Pusta Karczma','Kolejowa'];
export const miejsce = n => NAZWY[(n.c*3 + n.r + R.act*5) % NAZWY.length];
export function mission(n){
  const A = front(), boss = n.kind === 'boss', L = n.flags, k = L.length;
  return { id:'wyprawa-' + R.act + '-' + n.c + '-' + n.r, wyprawa:true, n:'', code:boss ? BOSS[bossNr()].n : miejsce(n), gen:'', biom:A.biom, niebo:n.kind === 'elita' ? -0.85 : A.niebo,
    grid:[3, 6], shape:'1', len:A.len + (boss ? 160 : 0), halfH:142, feats:feats({ ore:false, stance:5 }), money:0,
    roads:[{ n:'Trakt', y:0, bow:0, sect:L.map((kind, i) => ({ kind, n:'', f:0.17 + 0.66*(k > 1 ? i/(k - 1) : 0.5) })) }],
    enemy:{ base:[], bastion:Math.round(1700*(1 + n.depth*0.075)), doc:null, assault:true }, waves:null,
    goal:{ kind:n.kind === 'obrona' ? 'hold' : 'bastion', target:99 } };
}
export const spec = n => ({ act:R.act, bi:bossNr(), bk:R.daily ? DZIEN_BOSS[R.bi] : 1, depth:n.depth, kind:n.kind, doc:n.doc, affix:n.affix, T:n.T, cel:n.cel, zgrane:zgrane().map(z => z.id) });
export const deck = () => ({ u:R.u.map(id => battleCard(cardOf(id))), s:R.s.map(id => battleCard(cardOf(id))) });
export function trofMods(){ const m = {}, f = {}; for (const id of R.trof){ const T = TROF[id]; if (!T) continue; if (T.m) for (const k in T.m) m[k] = (m[k] || 1)*T.m[k]; if (T.f) f[id] = 1; }
  for (const z of zgrane()) for (const k in z.m) m[k] = (m[k] || 1)*z.m[k];                 // zgranie kart mówi tym samym językiem
  return { m, f }; }

export const ZOLD_CEL = 16;                                                                // żołd za cel dodatkowy: pół karty w magazynie
// po wygranej: żołd, propozycje kart i trofeów; zapis od razu, żeby odświeżenie strony niczego nie zgubiło
export function winFight(n, hp, kr){
  const cel = celWynik(), zalicz = cel && cel.st > 0;                                       // S.kr jeszcze stoi: pole liczy cel i najlepszy oddział
  R.hp = Math.max(1, Math.round(hp)); R.stat.won++; R.stat.kills += kr.kills; R.stat.t += kr.t; R.fight = null; if (cel){ R.stat.cel = (R.stat.cel || 0) + (zalicz ? 1 : 0); } slad(n, kr, true, zalicz);
  const g = n.kind === 'boss' ? 70 : n.kind === 'elita' ? 45 : 28; let gold;
  zZiarna(tu('nagroda'), () => { gold = g + rnd(9); R.reward = { gold, kind:n.kind, cards:offerCards(3), trof:n.kind === 'elita' || n.kind === 'boss' ? offerTrof(3) : null, cel:cel ? { id:cel.id, p:cel.p, ok:zalicz ? 1 : 0, g:ZOLD_CEL } : null, naj:najlepszy() }; }); R.gold += gold + (zalicz ? ZOLD_CEL : 0);
  if (n.kind === 'boss'){ R.stat.boss++; R.reward.heal = heal(0.45); if (R.act === 0) { R.slotU = 5; R.reward.slot = 'piąty oddział w składzie'; } if (R.act === 1){ R.slotS = 2; R.reward.slot = 'drugie wsparcie w składzie'; } }
  else R.reward.heal = heal(0.04);
  save(); return R.reward;
}
/* ŚLAD bitwy do podsumowania i do wyniku, który gracz wysyła znajomym:
   3 gładko · 2 z ranami (sztab stracił ponad 12%) · 1 ostatnia linia · 0 przegrana. */
const PKT = { walka:100, obrona:120, elita:180, boss:400 };
function slad(n, kr, win, cel){ const str = (kr.hq0 - R.hp)/R.max; R.slad.push(!win ? 0 : kr.last ? 1 : str > 0.12 ? 2 : 3); R.pkt = (R.pkt || 0) + (win ? PKT[n.kind] + Math.max(0, Math.round(90 - kr.t)) + (cel ? 40 : 0) : 0); }
export function przegrana(kr){ R.stat.kills += kr.kills; R.stat.t += kr.t; R.hp = 0; slad(node(), kr, false); }
/* Koniec wyprawy: sława liczy się z tego, jak daleko zaszła. */
export function finish(win){
  const m = loadMeta(), dz = R.daily, depth = R.act*6 + (R.at ? R.at[0] : 0), licz = !dz || !R.tren, f0 = m.fame, pkt = (R.pkt || 0) + (win ? Math.round(R.hp/2) : 0);
  const fame = !licz ? 0 : dz ? 10 + depth*4 + (win ? 35 : 0) : 6 + depth*6 + R.stat.boss*25 + (win ? 60 : 0);
  if (dz){ if (licz){ m.dni = { ...m.dni, [dz]:{ p:pkt, w:win ? 1 : 0, s:R.slad.join(''), h:Math.round(100*R.hp/R.max) } }; const L = Object.keys(m.dni).sort(); while (L.length > 60) delete m.dni[L.shift()]; } }
  else { m.runs++; if (win) m.wins++; m.best = Math.max(m.best, win ? 18 : depth); }
  m.fame += fame; saveMeta(m);
  const out = { daily:dz, tren:!!R.tren, pkt, slad:R.slad, hp:Math.round(100*R.hp/R.max), boss:bossNr(), biom:R.daily ? R.biom : R.act, win, fame, f0, f1:m.fame, depth, stat:R.stat, act:R.act, trof:R.trof, cards:R.cards, proba:R.proba ? R.korpus : '', got:zdobyte(f0, m.fame) };
  drop(); return out;
}

/* ---------------------------------- SKLEP --------------------------------- */
const PRICE = { 1:32, 2:44, 3:62 };
export function openShop(){
  if (!R.shop) zZiarna(tu('sklep'), () => { R.shop = { cards:offerCards(3).map(id => ({ id, p:Math.round(PRICE[CARDS[id].rar]*(0.9 + los()*0.2)) })), trof:offerTrof(2).map(id => ({ id, p:Math.round((TROF[id].rar === 2 ? 78 : 62)*(0.9 + los()*0.2)) })), fix:24 }; });
  save(); return R.shop;
}
export function buy(kind, i){
  const S = R.shop;
  if (kind === 'fix'){ if (R.gold < S.fix || R.hp >= R.max) return false; R.gold -= S.fix; heal(0.2); S.fix = Math.round(S.fix*1.6); }
  else { const it = S[kind][i]; if (!it || it.sold || R.gold < it.p) return false; R.gold -= it.p; it.sold = true; kind === 'cards' ? gainCard(it.id) : gainTrof(it.id); }
  save(); return true;
}

/* -------------------------------- ZDARZENIA -------------------------------
   Krótka scena i wybór, który coś kosztuje. `t` zwraca zdanie o skutku.       */
const lvlUp = () => { const L = R.cards.filter(c => c.lvl < 3); if (!L.length) return null; const c = pick(L); c.lvl++; return c; };
export const LOS = [
  { id:'wrak', n:'Wrak konwoju', d:'W rowie leży przewrócona ciężarówka z plombami intendentury. Słychać silniki, ktoś wraca po ładunek.', o:[
    { n:'Bierz wszystko', d:'+45 żołdu, sztab −8%', f:() => { R.gold += 45; R.hp = Math.max(1, R.hp - 80); return 'Zdążyliście. Ostrzelali was na odchodnym.'; } },
    { n:'Weź, co pod ręką', d:'+18 żołdu', f:() => { R.gold += 18; return 'Skrzynia konserw i kasa pancerna bez klucza. Klucz się znalazł.'; } } ] },
  { id:'mechanik', n:'Stary mechanik', d:'„Trzydzieści lat robiłem przy takich maszynach. Dajcie mi noc i coś ciepłego.”', o:[
    { n:'Zapłać mu', d:'−30 żołdu, losowa karta poziom wyżej', c:() => R.gold >= 30, f:() => { R.gold -= 30; const c = lvlUp(); return c ? CARDS[c.id].name + ' na poziomie ' + 'I'.repeat(c.lvl) + '.' : 'Obejrzał wszystko i oddał pieniądze. Nie było czego poprawiać.'; } },
    { n:'Niech załata sztab', d:'sztab +12%', f:() => { heal(0.12); return 'Do rana nie cieknie, nie skrzypi i nie dymi.'; } } ] },
  { id:'jency', n:'Jeńcy z depozytem', d:'Pluton oddaje broń pod warunkiem, że puścicie ich wolno. W zamian mówią, gdzie leży magazyn.', o:[
    { n:'Zgoda', d:'losowe trofeum, następna bitwa trudniejsza', f:() => { const t = offerTrof(1)[0]; if (t) gainTrof(t); R.curse = 1; return t ? 'Magazyn był tam, gdzie mówili: ' + TROF[t].n + '. Oni też zdążyli do swoich.' : 'Magazyn był pusty.'; } },
    { n:'Odeślij na tyły', d:'+15 żołdu', f:() => { R.gold += 15; return 'Meldunek przyjęty, premia wypłacona.'; } } ] },
  { id:'most', n:'Zerwany most', d:'Saperzy mówią: dwie godziny albo objazd przez bagno.', o:[
    { n:'Budujemy', d:'−20 żołdu, sztab +10%', c:() => R.gold >= 20, f:() => { R.gold -= 20; heal(0.1); return 'Dwie godziny snu dla reszty zrobiły swoje.'; } },
    { n:'Przez bagno', d:'sztab −6%, +25 żołdu', f:() => { R.hp = Math.max(1, R.hp - 60); R.gold += 25; return 'Znaleźliście tam więcej sprzętu, niż zostawiliście.'; } } ] },
  { id:'poligon', n:'Opuszczony poligon', d:'Cele stoją, amunicja leży w skrzyniach, a do następnej bitwy jest pół dnia.', o:[
    { n:'Ćwiczymy', d:'losowa karta poziom wyżej, sztab −7%', f:() => { R.hp = Math.max(1, R.hp - 70); const c = lvlUp(); return c ? CARDS[c.id].name + ' na poziomie ' + 'I'.repeat(c.lvl) + '. Jeden pocisk poszedł nie tam, gdzie miał.' : 'Wszyscy już umieją wszystko.'; } },
    { n:'Odpoczynek', d:'sztab +9%', f:() => { heal(0.09); return 'Cisza. Pierwszy raz od tygodnia.'; } } ] },
  { id:'handlarz', n:'Handlarz bez munduru', d:'Rozkłada na masce mapę i dwie skrzynie. „Bez pytań, bez rachunku.”', o:[
    { n:'Kup w ciemno', d:'−40 żołdu, losowe trofeum', c:() => R.gold >= 40, f:() => { R.gold -= 40; const t = offerTrof(1)[0]; if (t) gainTrof(t); return t ? 'W skrzyni: ' + TROF[t].n + '.' : 'Skrzynia była pusta, a on już za zakrętem.'; } },
    { n:'Odejdź', d:'nic się nie dzieje', f:() => 'Zwinął mapę i zniknął między domami.' } ] },
];
export const losFor = n => { if (!n.los) { n.los = zZiarna(tu('los'), () => pick(LOS)).id; save(); } return LOS.find(l => l.id === n.los); };
export const losuj = (l, i) => zZiarna(tu('wybor' + i), () => l.o[i].f());
export { VAL, SUP, STYLE, AFFIX, BOSS, CELE, celTxt };
