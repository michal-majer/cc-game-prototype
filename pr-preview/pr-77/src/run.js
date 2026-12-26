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
import { RB, VAL, STYLE, AFFIX, BOSS, CELE, celTxt, celWynik, najlepszy } from './battle.js';
import { BAZA, WROG, WROG_MAX, MIEJSC, PLAC, NA_START, zBudynku, naprawaCena } from './baza.js';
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
   cost, cd — cena i odnowienie. Karta wystawia JEDNĄ jednostkę (uwaga gracza z 23.12.2026: „zawsze powinno
   spawnować po 1, chyba że umiejętności to zwiększają”). Poziom nie dokłada ludzi, tylko wzmacnia tego jednego:
   +35% wytrzymałości i ognia za stopień.
   Jednostka jest DROGA i mocna celowo (battle.KREPA): tania i słaba robiła z bitwy klikanie na wyścigi
   (19 kart na minutę).
   Hamuje cena, nie zegar: samo dwa razy dłuższe odnowienie dawało dalej 17.      */
export const CARDS = {
  inf:   { kind:'unit', cost:42, cd:6, name:'Piechur',     d:'Tani trzon frontu, zatrzymuje i zajmuje punkty.', rar:1 },
  rkt:   { kind:'unit', cost:90, cd:10, name:'Rakietowiec',   d:'Z daleka rozbija pancerz i śmigłowce.', rar:1 },
  lazik: { kind:'unit', cost:60, cd:9, name:'Łazik',       d:'Szybki; kosi piechotę, poluje na artylerię.', rar:1 },
  ogn:   { kind:'unit', cost:68, cd:11, name:'Miotacz',     d:'Z bliska pali całe grupy piechoty.', rar:1 },
  snip:  { kind:'unit', cost:110, cd:12, name:'Snajper',    d:'Bije ludzi i lotnictwo z ogromnej odległości.', rar:2 },
  med:   { kind:'unit', cost:60, cd:16, name:'Medyk',       d:'Idzie za strzelcami i stawia rannych na nogi.', rar:2 },
  tank:  { kind:'unit', cost:68, cd:13, name:'Czołg',       d:'Przyjmuje ogień, gniecie piechotę.', rar:1 },
  arty:  { kind:'unit', cost:100, cd:14, name:'Haubica',      d:'Bije przez pół pola, bastion też z daleka. Bezbronna z bliska.', rar:2 },
  heli:  { kind:'unit', cost:80, cd:17, name:'Śmigłowiec',    d:'Leci nad frontem, poluje na czołgi i haubice.', rar:3 },
  kolos: { kind:'unit', cost:90, cd:22, name:'Kolos',        d:'Żelazna ściana z dwoma działami.', rar:3 },
  zryw:   { kind:'sup', cd:26, name:'Zryw',    ico:'zryw', d:'Leczy wojsko o 75%. Przez 12 s jest ono szybsze i dostaje o 30% mniej obrażeń.', rar:1 },
  ostrzal:{ kind:'sup', cd:36, name:'Ostrzał', ico:'ostrzal', aim:true, r:92,  d:'Szesnaście pocisków w okrąg.', rar:1 },
  nalot:  { kind:'sup', cd:46, name:'Nalot',   ico:'nalot', aim:true, r:92,  d:'Seria bomb wzdłuż drogi, przebija pancerz.', rar:2 },
  desant: { kind:'sup', cd:58, name:'Desant',  ico:'desant', aim:true, r:46,  d:'Drużyna na spadochronach, także za ich linię.', rar:2 },
  napalm: { kind:'sup', cd:44, name:'Napalm',  ico:'napalm', aim:true, r:88,  d:'Pas ognia przez 7 s, nic pod nim nie przejdzie.', rar:2 },
  oslona: { kind:'sup', cd:40, name:'Osłona',  ico:'oslona', d:'Przez 11 s wojsko dostaje o 60% mniej obrażeń.', rar:2 },
  impuls: { kind:'sup', cd:36, name:'Impuls',  ico:'moc', aim:true, r:118, d:'Ogłusza na 5 s wszystkich w okręgu, a pojazdy uszkadza.', rar:2 },
  zrzut:  { kind:'sup', cd:50, name:'Zrzut',   ico:'zdobycz', d:'90 kredytów, a wszystkie oddziały są od razu gotowe.', rar:3 },
};
/* ------------------------------ SPECJALIZACJE -----------------------------
   Na poziomie II karta wybiera JEDNĄ z dwóch dróg i zostaje przy niej do końca
   wyprawy. Działa na wszystkich Twoich żołnierzy tego typu, także z desantu.
   To nie są „+10% czegoś”: każda albo wywołuje stan (płonie, namierzony, ogłuszony),
   albo z jakiegoś stanu żyje. Co z czym zagra, gracz odkrywa sam: ekran nigdzie tego
   nie podpowiada (uwaga gracza z 23.12.2026: „Buildy nie mogą być oczywiste”).
   Same skutki są w battle.js: trafiony(), krTake, krRate, krDeath.              */
export const SPEC = {
  inf:   [ { n:'Butelki zapalające', ico:'napalm',   d:'Co drugi strzał piechoty podpala cel i jednego obok.', d3:'cel i trzech obok' },
           { n:'Pospolite ruszenie', ico:'wojsko',   d:'Karta wystawia dwóch piechurów, ale każdy jest o 40% słabszy.', d3:'słabszy już tylko o 20%', n2:1, m3:{ 'hp:inf':1.33, 'dmg:inf':1.33 }, m:{ 'hp:inf':0.6, 'dmg:inf':0.6 } } ],
  rkt:   [ { n:'Znacznik',           ico:'lowca',    d:'Rakieta namierza cel i dwóch obok.', d3:'cel i czterech obok' },
           { n:'Ładunek wstrząsowy', ico:'moc',      d:'Rakieta ogłusza pojazd na 1,8 s.', d3:'ogłusza na 3,2 s' } ],
  lazik: [ { n:'Rabusie',            ico:'lup',      d:'Zabici przez łaziki płacą cztery razy tyle.', d3:'siedem razy tyle' },
           { n:'Dobijanie',          ico:'pocisk',   d:'Łaziki biją 2,4 raza mocniej w płonących i ogłuszonych.', d3:'4 razy mocniej' } ],
  ogn:   [ { n:'Lepka mieszanka',    ico:'napalm',   d:'Kogo dosięgnie miotacz, ten płonie dalej.', d3:'pali dwa razy mocniej' },
           { n:'Pełny zbiornik',     ico:'wybuch',   d:'Poległy miotacz wybucha i podpala wrogów obok.', d3:'wybuch dwa razy silniejszy' } ],
  snip:  [ { n:'Smuga na celu',      ico:'lowca',    d:'Snajper namierza cel i dwóch obok.', d3:'cel i czterech obok' },
           { n:'Meldunek',           ico:'radio',    d:'Każdy zabity przez snajpera skraca czekanie na wsparcie o 4 s.', d3:'o 8 s' } ],
  med:   [ { n:'Zastrzyk',           ico:'turbo',    d:'Leczony strzela o 40% szybciej.', d3:'o 90% szybciej' },
           { n:'Nosze',              ico:'krzyz',    d:'Dopóki medyk żyje, co trzeci poległy żołnierz wraca na pole.', d3:'wraca co drugi' } ],
  tank:  [ { n:'Kadłub w ziemi',     ico:'mur',      d:'Czołg okopuje się, gdy tylko stanie, także w natarciu. Okopany strzela dwa razy szybciej.', d3:'trzy razy szybciej' },
           { n:'Desant na pancerzu', ico:'wojsko',   d:'Z rozbitego czołgu wyskakuje piechur.', d3:'wyskakuje dwóch' } ],
  arty:  [ { n:'Pociski zapalające', ico:'napalm',   d:'Trafieni pociskiem haubicy płoną.', d3:'pali dwa razy mocniej' },
           { n:'Według współrzędnych', ico:'mapa',   d:'Haubice najpierw biją namierzonych: 3 razy mocniej i z o połowę większej odległości.', d3:'5 razy mocniej' } ],
  heli:  [ { n:'Reflektor',          ico:'lowca',    d:'Śmigłowiec namierza cel i dwóch obok.', d3:'cel i czterech obok' },
           { n:'Wolna droga',        ico:'naprzod',  d:'Każdy zabity przez śmigłowiec skraca czekanie na oddziały o 4 s.', d3:'o 8 s' } ],
  kolos: [ { n:'Ruchoma osłona',     ico:'oslona',   d:'Wojsko obok kolosa dostaje o 35% mniej obrażeń.', d3:'o 55% mniej' },
           { n:'Części zamienne',    ico:'klucz',    d:'Każda śmierć w pobliżu, także wroga, naprawia kolosa o 10%.', d3:'o 20%' } ],
};
/* SŁOWNIK: co znaczy słowo użyte w opisie. Tylko definicja, bez rady, co z czym łączyć. */
export const SLOWA = [
  { re:/podpal|pło(nie|ną)|płomieni/i, n:'Płonie', d:'traci zdrowie przez 6 s.' },
  { re:/namierz/i,                    n:'Namierzony', d:'przez 8 s dostaje o 60% więcej obrażeń od wszystkiego.' },
  { re:/ogłusz/i,                     n:'Ogłuszony', d:'stoi i nie strzela.' },
  { re:/podpal|pło(nie|ną)|płomieni|namierz|ogłusz/i, n:'Dwa stany naraz', d:'obrażenia ×2,2, a przy trzech ×3,5.' },
  { re:/okop/i,                       n:'Okopany', d:'dostaje o 26% mniej obrażeń. Trzeba na to sekundy bez ruchu na rozkazie „Trzymaj”.' },
  { re:/weteran|belk/i,               n:'Weteran', d:'zdobywa belki za zabitych: więcej zdrowia i obrażeń za każdą.' },
  { re:/rezerw/i,                     n:'Rezerwa', d:'niewydane kredyty, próg co 50. Każdy pełny próg przyspiesza dochód.' },
  { re:/szturm/i,                     n:'Szturm', d:'atak co najmniej czterech jednostek wroga naraz.' },
];
export const slowa = L => SLOWA.filter(w => L.some(t => w.re.test(t)));
export const droga = c => c.sp && SPEC[c.id] ? SPEC[c.id][c.sp - 1] : null;                  // wybrana specjalizacja karty
export const cardN = c => CARDS[c.id].kind === 'unit' ? 1 + ((droga(c) || {}).n2 || 0) : 0;
export const cardVk = c => 1 + RB.LVK*(c.lvl - 1);
const battleCard = c => { const D = CARDS[c.id]; return { id:c.id, type:c.id, kind:D.kind, n:D.kind === 'unit' ? cardN(c) : D.name, sp:c.sp || 0, name:D.name, ico:D.ico, aim:D.aim, r:D.r, lvl:c.lvl, vk:cardVk(c), cost:D.cost || 0, cdMax:D.cd*(D.kind === 'sup' ? 1 - 0.1*(c.lvl - 1) : 1) }; };

/* -------------------------------- TROFEA ----------------------------------
   m — mnożniki (battle.addMods) · f — flaga zmieniająca zasadę
   gdy — czego trzeba w talii, żeby trofeum mogło cokolwiek zrobić (GDY niżej): bez tego
         nie jest proponowane. Nie mówi graczowi, że pasuje; po prostu nie podsuwa śmieci. */
export const TROF = {
  busola:   { n:'Busola generała',   ico:'busola', d:'Zaczynasz bitwę z +60% kredytów.',                      m:{ start:1.6 } },
  bank:     { n:'Bank polowy',       ico:'bank', d:'Dochód w bitwie +15%.',                                  m:{ inc:1.15 } },
  chorag:   { n:'Chorągiew',         ico:'choragiew', d:'Punkty płacą o 60% więcej i zajmujesz je o 40% szybciej.', m:{ flag:1.6, capt:1.4 } },
  tryby:    { n:'Nowe tryby',        ico:'tryby', d:'Oddziały wracają o 20% szybciej i są o 5% tańsze.',      m:{ cdU:1.2, cost:0.95 } },
  radio:    { n:'Radiostacja',       ico:'radio', d:'Wsparcie wraca o 35% szybciej.',                         m:{ cdS:1.35 } },
  koszary:  { n:'Drugie koszary',    ico:'koszary', d:'Na polu mieszczą się 2 jednostki więcej, na start +40 kredytów.', m:{ cap:2, start:1.27 } },
  schron:   { n:'Schron sztabowy',   ico:'schron', d:'Sztab dostaje o 30% mniej obrażeń, także od dział przy punktach.',     m:{ hqdef:0.7 } },
  helmy:    { n:'Stalowe hełmy',     ico:'helm', d:'Żołnierze +25% wytrzymałości.',                          m:{ 'hp:foot':1.25 } },
  amunicja: { n:'Amunicja smugowa',  ico:'amunicja', d:'Żołnierze +20% obrażeń, a każdy zabity namierzony skraca czekanie na oddziały o 3 s.', m:{ 'dmg:foot':1.2 }, f:1 },
  plyty:    { n:'Płyty reaktywne',   ico:'plyty', d:'Czołgi i kolosy dostają o 32% mniej obrażeń.',            m:{ 'take:arm':0.68 }, gdy:'arm' },
  silniki:  { n:'Silniki turbo',     ico:'turbo', d:'Całe wojsko idzie o 15% i strzela o 6% szybciej.',        m:{ spd:1.15, rate:1.06 } },
  polityka: { n:'Tania produkcja',   ico:'metka', d:'Oddziały tańsze o 12%.',                                 m:{ cost:0.88 } },
  kronika:  { n:'Kronika wojenna',   ico:'kronika', d:'Bitwę zaczynasz od awansu, a w całej jest o jeden więcej.', f:1 },
  lupy:     { n:'Łowcy łupów',       ico:'lup', d:'Zabici zostawiają dwa razy więcej kredytów.',            m:{ loot:2 } },
  mlot:     { n:'Młot oblężniczy',   ico:'mlot', d:'Bastion dostaje o 100% więcej obrażeń, a jego odwody są o połowę mniejsze.', m:{ siege:2, odw:0.5 } },
  mapy:     { n:'Mapy sztabowe',     ico:'mapa', d:'Wsparcie o 60% silniejsze i wraca o 15% szybciej.',      m:{ sup:1.6, cdS:1.15 } },
  // te zmieniają zasady, więc są rzadsze i to na nich stoi pomysł na talię
  lancuch:  { n:'Łańcuch wybuchów',  ico:'wybuch', d:'Zniszczony pojazd wroga wybucha i rani wszystkich obok.', f:1, rar:2 },
  ostatni:  { n:'Ostatni granat',    ico:'granat', d:'Twój poległy zabiera ze sobą sąsiadów.',                  f:1, rar:2 },
  powrot:   { n:'Szpital polowy',    ico:'krzyz', d:'Co czwarty poległy wraca na pole.',                         f:1, rar:2 },
  trzeci:   { n:'Podwójny rozkaz',   ico:'podwojny', d:'Co piąte użycie karty wystawia dwa razy więcej jednostek.',      f:1, rar:2 },
  szarza:   { n:'Trąbka szarży',     ico:'trabka', d:'Na rozkaz „Naprzód” +30% obrażeń i +20% tempa.',           f:1, rar:2 },
  okop:     { n:'Worki z piaskiem',  ico:'worki', d:'Okopane wojsko strzela o 30% szybciej, a na rozkaz „Trzymaj” dostaje o 35% mniej obrażeń.',   f:1, rar:2 },
  gotowe:   { n:'Wczesne rozpoznanie',ico:'rozpoznanie', d:'Wsparcie jest gotowe od pierwszej sekundy i wraca o 20% szybciej.', m:{ cdS:1.2 }, f:1, rar:2 },
  lowca:    { n:'Łowca maszyn',      ico:'lowca', d:'Całe wojsko +40% obrażeń przeciw pojazdom, a za każdego zabitego namierzonego dostajesz 12 kredytów.',              f:1, rar:2 },
  rozpacz:  { n:'Ni kroku wstecz',   ico:'mur', d:'Kontratak po odpartym szturmie trwa dwa razy dłużej i daje 140 kredytów.', f:1, rar:2 },
  zdobycz:  { n:'Zdobyczne składy',  ico:'zdobycz', d:'Każdy zdobyty punkt daje od razu 60 kredytów.',           f:1, rar:2 },
  naprawa:  { n:'Ekipa remontowa',   ico:'klucz', d:'Sztab powoli naprawia się w trakcie bitwy.',              f:1, rar:2 },
  // te żyją ze stanów na polu, z kolejności kart, z poległych, z kasy albo z ran sztabu (skutki w battle.js)
  zarzewie: { n:'Zarzewie',          ico:'napalm', d:'Kto ginie w płomieniach, wybucha: rani i podpala sąsiadów.',             f:1, rar:2, gdy:'ogien' },
  termit:   { n:'Termit',            ico:'wybuch', d:'Płonący dostają o 100% więcej obrażeń od wszystkiego.',   f:1, rar:2, gdy:'ogien' },
  odlamki:  { n:'Przekazany cel',    ico:'lowca', d:'Namierzeni dostają o 70% więcej obrażeń, a zabity przekazuje namierzenie trzem najbliższym.', f:1, rar:2, gdy:'cel' },
  przewod:  { n:'Krótkie spięcie',   ico:'lacznosc', d:'Każdy zabity ogłuszony skraca czekanie na wsparcie o 10 s.', f:1, rar:2, gdy:'ogl' },
  krew:     { n:'Żołd wdów',         ico:'slawa', d:'Za każdego Twojego poległego dostajesz 15 kredytów.',     f:1, rar:2 },
  kapital:  { n:'Kasa pancerna',     ico:'bank', d:'Każdy pełny próg rezerwy to +20% obrażeń całego wojska.',  f:1, rar:2 },
  musztra:  { n:'Musztra',           ico:'trabka', d:'Po 8 s na jednym rozkazie zmiana rozkazu daje wojsku 6 s ognia szybszego o 70%.', f:1, rar:2 },
  zwiad:    { n:'Zwiad',             ico:'radar', d:'Atak wroga widzisz o 5 s wcześniej, a co trzeci, duży rzut jest o 15% mniejszy.', f:1 },
  miny:     { n:'Pole minowe',       ico:'granat', d:'Szturm wchodzi na miny: jest ogłuszony na 2,5 s i ranny o 35%.', f:1, rar:2 },
  garstka:  { n:'Garstka',           ico:'gwiazda', d:'Gdy masz na polu najwyżej 4 jednostki, biją o 80% mocniej.', f:1, rar:2 },
  tasma:    { n:'Taśma produkcyjna', ico:'tryby', d:'Ta sama karta drugi raz z rzędu jest o 15% tańsza, trzeci o 30%, aż do 60%.', f:1, rar:2 },
  mieszanka:{ n:'Trzy bronie',       ico:'podwojny', d:'Trzy różne karty z rzędu: trzecia za pół ceny i od razu znów gotowa.', f:1, rar:2 },
  echo:     { n:'Echo',              ico:'radio', d:'Każde wsparcie działa drugi raz po 3 s, z pełną siłą.',  f:1, rar:2 },
  gwardia:  { n:'Stara gwardia',     ico:'wyzej', d:'Poległy weteran oddaje belki najbliższemu.',              f:1, rar:2 },
  skarbiec: { n:'Skarbiec',          ico:'sklad', d:'Rezerwa ma pięć progów zamiast trzech, a każdy wymaga tylko 35 kredytów.',                  f:1, rar:2 },
  drugafala:{ n:'Miejscowi',         ico:'punkt', d:'Każdy zdobyty punkt wystawia od razu piechura.',  f:1, rar:2 },
  noz:      { n:'Nóż na gardle',     ico:'uwaga', d:'Im słabszy sztab, tym mocniej bije wojsko: do +110% obrażeń.', f:1, rar:2 },
  weksel:   { n:'Weksel',            ico:'metka', d:'Gdy brakuje kredytów, resztę ceny oddziału płaci sztab swoją wytrzymałością.', f:1, rar:2 },
};
const moze = (id, i) => { const c = cardOf(id); return !!c && (!c.sp || c.sp === i); };
const GDY = {
  ogien: () => ['inf', 'ogn', 'arty'].some(id => moze(id, 1)) || moze('ogn', 2) || !!cardOf('napalm'),
  cel:   () => ['rkt', 'snip', 'heli'].some(id => moze(id, 1)),
  ogl:   () => moze('rkt', 2) || !!cardOf('impuls') || !!cardOf('kolos') || R.trof.includes('miny'),
  arm:   () => !!cardOf('tank') || !!cardOf('kolos'),
};

/* ------------------------------- KORPUSY ---------------------------------- */
/* Wyprawa zaczyna się od DWÓCH oddziałów (uwaga gracza z 23.12.2026: „Może nie powinniśmy
   zaczynać z 4 jednostkami a 2-3?”). Trzeci dobierasz przed pierwszą bitwą, resztę składu
   budujesz z nagród. Korpus daje więc tylko zalążek talii i jedno trofeum, a nie gotowca. */
export const KORPUS = [
  { id:'piechota', n:'Korpus piechoty',  d:'Piechurzy od razu na poziomie II i w stalowych hełmach. Dobry na początek.', u:['inf','ogn'],   s:['ostrzal'], r:'helmy',   need:0, lvl:{ inf:2 } },
  { id:'pancerny', n:'Korpus pancerny',  d:'Czołgi i łaziki od razu na poziomie II, a czołgi także w lepszej blasze.', u:['tank','lazik'], s:['zryw'], r:'plyty', need:120, lvl:{ tank:2, lazik:2 } },
  { id:'desant',   n:'Korpus desantowy', d:'Snajperzy i łaziki od razu na poziomie II i niebo po Twojej stronie.', u:['lazik','snip'], s:['desant'], r:'silniki', need:300, lvl:{ snip:2, lazik:2 } },
  { id:'ogniowy',  n:'Korpus ogniowy',   d:'Rakietowcy i haubice od razu na poziomie II. Biją z daleka, z bliska są bezbronni.', u:['rkt','arty'], s:['ostrzal'], r:'mapy', need:520, lvl:{ rkt:2, arty:2 } },
  { id:'karny',    n:'Kompania karna',   d:'Nikt nie płaci im żołdu. Gdy brakuje kredytów, płaci sztab.', u:['inf','lazik'], s:['zryw'], r:'weksel', need:1000 },
];
/* SŁAWA: każda wyprawa, także przegrana, przybliża następne odblokowanie. */
export const TOR = [
  { p:40,  t:'karta',  id:'oslona' }, { p:80,  t:'trofeum', id:'trzeci' }, { p:120, t:'korpus', id:'pancerny' }, { p:170, t:'karta', id:'heli' },
  { p:230, t:'trofeum', id:'lancuch' }, { p:300, t:'korpus', id:'desant' }, { p:380, t:'karta', id:'napalm' }, { p:470, t:'karta', id:'kolos' },
  { p:520, t:'korpus', id:'ogniowy' }, { p:570, t:'trofeum', id:'powrot' }, { p:640, t:'trofeum', id:'miny' }, { p:700, t:'trofeum', id:'ostatni' },
  { p:780, t:'trofeum', id:'garstka' }, { p:860, t:'karta', id:'impuls' }, { p:930, t:'trofeum', id:'tasma' }, { p:1000, t:'korpus', id:'karny' },
  { p:1100, t:'trofeum', id:'echo' }, { p:1230, t:'trofeum', id:'gwardia' }, { p:1380, t:'trofeum', id:'drugafala' }, { p:1550, t:'karta', id:'zrzut' },
  { p:1750, t:'trofeum', id:'mieszanka' }, { p:2000, t:'trofeum', id:'noz' }, { p:2300, t:'trofeum', id:'skarbiec' }, { p:2700, t:'trofeum', id:'weksel' },
];
const LOCKED = new Set(TOR.filter(t => t.t !== 'korpus').map(t => t.id));

export function loadMeta(){ try { return { fame:0, runs:0, wins:0, best:0, ...JSON.parse(localStorage.getItem(META)) }; } catch (e) { return { fame:0, runs:0, wins:0, best:0 }; } }
const saveMeta = m => { try { localStorage.setItem(META, JSON.stringify(m)); } catch (e) {} };
const open = id => !LOCKED.has(id) || (R && R.daily) || loadMeta().fame >= TOR.find(t => t.id === id).p;
export const korpusOpen = k => loadMeta().fame >= k.need || maPakiet();
const tor = () => maPakiet() ? TOR.filter(t => t.t !== 'korpus') : TOR;                 // z pakietem korpusy nie są już czymś do zdobycia
export const nastepne = f => tor().find(t => t.p > f);
// jedyne miejsce, w którym przybywa sławy poza końcem wyprawy (zadania i medale: kariera.js)
export function dodajSlawe(n){ const m = loadMeta(), f0 = m.fame; m.fame += n; saveMeta(m); return { f0, f1:m.fame, got:zdobyte(f0, m.fame) }; }
export const zDnia = (s, f) => zZiarna(s, () => f(rnd));                              // rzut, który danego dnia jest dla wszystkich ten sam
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
export function inneKarty(){ const r = R.reward, bylo = r.cards; R.inne = R.act; zZiarna(tu('inne'), () => { r.cards = [...offerCards(3, { bez:bylo }), ...bylo].slice(0, 3); }); save(); }
/* LOSUJ OD NOWA za żołd: gracz, który czegoś szuka, ma za co szukać. Drożeje z każdym razem przy tej samej nagrodzie. */
export const cenaLosu = () => { const r = R.reward; return r ? (r.trof && r.trof.length ? 18 : 10)*(1 + (r.prz || 0)) : 0; };
export function przelosuj(){
  const r = R.reward, c = cenaLosu(); if (!r || R.gold < c) return false;
  R.gold -= c; r.prz = (r.prz || 0) + 1;
  zZiarna(tu('los' + r.prz), () => { if (r.trof && r.trof.length){ const L = offerTrof(3, { bez:r.trof }); r.trof = [...L, ...r.trof].slice(0, 3); } else { const L = offerCards(3, { bez:r.cards }); r.cards = [...L, ...r.cards].slice(0, 3); } });
  save(); return true;
}
export function podwojSlawe(o){ if (o.x2 || !o.fame) return; const m = loadMeta(), f0 = m.fame; m.fame += o.fame; saveMeta(m);
  o.x2 = 1; o.fame *= 2; o.f1 = m.fame; o.got = [...o.got, ...zdobyte(f0, m.fame)]; }
export const torName = t => t.t === 'karta' ? 'karta ' + CARDS[t.id].name : t.t === 'trofeum' ? 'trofeum ' + TROF[t.id].n : KORPUS.find(k => k.id === t.id).n;

/* ---------------------------------- AKTY ---------------------------------- */
export const AKT = [
  { n:'Zielona Dolina', biom:'dolina', len:1480, niebo:0 },
  { n:'Piaski',         biom:'pustynia', len:1560, niebo:0.45 },
  { n:'Biała Północ',   biom:'zima', len:1640, niebo:-0.12 },
];
export const NODE = {
  walka:   { n:'Bitwa',      ico:'walka', d:'Zdobądź bastion. Nagroda: karta i żołd.' },
  elita:   { n:'Elita',      ico:'elita', d:'Silniejszy przeciwnik z cechą. Nagroda: trofeum, karta i większy żołd, a wróg traci jeden budynek.' },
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

/* TEREN BITWY. Uwaga gracza z 23.12.2026: „3 mapki takie same, wygląda jak powtórka tego samego” i „dłuższa plansza
   musiałaby być”; po zagraniu jeszcze raz: „może jednak dłuższa plansza?”, więc wszystkie urosły o jedną trzecią. Każda bitwa toczy się teraz na innym polu: dl — ile razy dłuższe od miary krainy (AKT.len), k — ile
   punktów, os i zw — zakręty i zwężenie (config.osY, zwezenie), zal — ile razy mocniejsze załogi, char — co stoi
   przy drodze (ground.CHAR). Sąsiednie kolumny mapy nigdy nie mają tego samego terenu.                              */
export const TEREN = {
  trakt:    { n:'Trakt',       d:'Prosta droga przez pola, trzy punkty.', dl:1.72, k:3, char:'pole' },
  zakole:   { n:'Zakole',      d:'Droga wije się przez gęsty las, trzy punkty.', dl:1.84, k:3, char:'las', os:[[0.08,0],[0.32,-105],[0.62,105],[0.86,0]] },
  przelecz: { n:'Przełęcz',    d:'W środku droga jest dwa razy węższa i mało kto zmieści się obok siebie. Trzy punkty.', dl:1.75, k:3, char:'skaly', zw:[0.36,0.66,0.5] },
  miasto:   { n:'Miasteczko',  d:'Krótka droga między ruinami. Tylko dwa punkty, za to mocno obsadzone.', dl:1.42, k:2, zal:1.45, char:'ruiny', os:[[0.12,0],[0.42,60],[0.8,0]] },
  rownina:  { n:'Równina',     d:'Najdłuższa droga i aż cztery punkty.', dl:2.15, k:4, zal:0.85, char:'step' },
  luk:      { n:'Wielki łuk',  d:'Droga obchodzi wzgórze szerokim łukiem, trzy punkty.', dl:1.9, k:3, char:'wzgorze', os:[[0.06,0],[0.48,-135],[0.88,0]] },
  twierdza: { n:'Przedpole',   d:'Zryta pociskami ziemia przed kwaterą bossa.', dl:1.55, k:3, char:'front' },
};
const TERENY = Object.keys(TEREN).filter(t => t !== 'twierdza');
export const terenId = n => n.kind === 'boss' ? 'twierdza' : TEREN[n.ter] ? n.ter : TERENY[(n.c*3 + n.r + (n.c >> 1) + R.act) % TERENY.length];      // zapis sprzed terenów też dostaje różne pola
export const teren = n => TEREN[terenId(n)];
export const punkty = n => n.flags.slice(0, teren(n).k);

function mapAct(act, bi = act, d0 = 0){                                   // bi: który boss · d0: o ile głębiej niż zwykle (rozkaz dnia)
  const cols = [], node = (kind, c, r) => { const depth = act*6 + c + d0, n = { kind, c, r, to:[] };
    if (isFight(kind)){ n.depth = depth; n.doc = pick(DOCS[act]); n.flags = shuffle(KINDS).slice(0, 4);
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
  // tereny na końcu, żeby ich losowanie nie przestawiło reszty mapy; przesunięcie c>>1 pilnuje, by na żadnej ścieżce ten sam nie wracał od razu
  const T = shuffle(TERENY); if (!act && !d0){ const i = T.indexOf('trakt'); [T[1], T[i]] = [T[i], T[1]]; }      // pierwsza bitwa nowego gracza: prosta droga
  cols.forEach((L, c) => L.forEach((n, r) => { if (isFight(n.kind) && n.kind !== 'boss') n.ter = T[(c*3 + r + (c >> 1)) % T.length]; }));
  return cols;
}

/* ------------------------------ PRZEBIEG ---------------------------------- */
export let R = null;
export function newWyprawa(kid, bezDoboru){                              // bezDoboru: pierwsza gra w życiu idzie prosto do bitwy, trzeci oddział jest jej pierwszą nagrodą
  const k = KORPUS.find(x => x.id === kid) || KORPUS[0], card = id => ({ id, lvl:(k.lvl && k.lvl[id]) || 1 }), seed = Math.random().toString(36).slice(2, 10);
  R = { v:V, seed, slad:[], korpus:k.id, act:0, at:null, hp:1000, max:1000, gold:30, cards:[...k.u, ...k.s].map(card), u:[...k.u], s:[...k.s], slotU:4, slotS:1, dob:bezDoboru ? 0 : 1, spec:[],
        trof:k.r ? [k.r] : [], baza:bazaNaStart(k), bud:0, map:zZiarna(seed + ':mapa0', () => mapAct(0)), path:[], stat:{ won:0, kills:0, t:0, boss:0 }, fight:null, reward:null, shop:null, tip:0, proba:korpusOpen(k) ? 0 : 1, nowy:bezDoboru ? 1 : 0 };
  wrogFront(); doWyboru(); rozpisz(); save(); return R;
}
export function save(){ if (R) try { localStorage.setItem(R.daily ? KEYD : KEY, JSON.stringify(R)); } catch (e) {} }
const czytaj = key => { try { const r = JSON.parse(localStorage.getItem(key)); return r && r.v === V && r.map ? { seed:'stara', slad:[], ...r } : null; } catch (e) { return null; } };
export function load(){ R = czytaj(KEY); if (R) dosyp(); return R; }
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
  R = { v:V, seed, slad:[], daily:z.d, tren:tren ? 1 : 0, bi:z.boss, biom:z.biom, korpus:k.id, act:0, at:null, hp:1000, max:1000, gold:40, cards:[...k.u, ...k.s].map(id => ({ id, lvl:(k.lvl && k.lvl[id]) || 1 })), u:[...k.u], s:[...k.s], slotU:5, slotS:1, dob:2, spec:[],
        trof:z.trof, baza:bazaNaStart(k), bud:1, map:zZiarna(seed + ':mapa', () => mapAct(0, z.boss, DZIEN_D)), path:[], stat:{ won:0, kills:0, t:0, boss:0 }, fight:null, reward:null, shop:null, tip:0 };
  wrogFront(); doWyboru(); rozpisz(); save(); return R;
}
export function loadRozkaz(){ R = czytaj(KEYD); if (R && R.daily !== dzis()) drop(); if (R) dosyp(); return R; }      // wczorajszy rozkaz przepadł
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
export function nextAct(){ R.act++; R.at = null; R.path = []; R.map = zZiarna(R.seed + ':mapa' + R.act, () => mapAct(R.act)); wrogFront(); rozpisz(); save(); }

export const cardOf = id => R.cards.find(c => c.id === id);
const podniesK = c => { c.lvl = Math.max(c.lvl, Math.min(maxPoz(), c.lvl + 1)); doWyboru(); return c; };
export function gainCard(id){                     // nowa karta albo poziom wyżej; wolne miejsce w składzie zapełnia się samo
  const c = cardOf(id); if (c) return podniesK(c);
  const n = { id, lvl:1 }; R.cards.push(n); const L = CARDS[id].kind === 'unit' ? 'u' : 's'; if (R[L].length < R[L === 'u' ? 'slotU' : 'slotS']) R[L].push(id); return n;
}
// karty na poziomie II, które czekają na wybór drogi (także z zapisu sprzed specjalizacji)
function doWyboru(){ R.spec = R.cards.filter(c => SPEC[c.id] && c.lvl >= 2 && !c.sp).map(c => c.id); }
export function wezDroge(i){ const c = cardOf(R.spec[0]); if (c) c.sp = i; doWyboru(); save(); }
/* DOBÓR: przed pierwszą bitwą trzeci oddział, jeden z trzech (w rozkazie dnia dwa razy). */
export function dobor(){ if (!R.dob) return null; if (!R.dobor){ R.dobor = zZiarna(R.seed + ':dobor' + R.dob, () => offerCards(3, { nowe:1 })); save(); } return R.dobor; }
export function wezDobor(id){ if (!R.dob || !R.dobor.includes(id)) return; gainCard(id); R.dob--; R.dobor = null; save(); }
export function gainTrof(id){ if (!R.trof.includes(id)) R.trof.push(id); }
export const heal = k => { const h = R.hp; R.hp = Math.min(R.max, Math.round(R.hp + R.max*k)); return R.hp - h; };
// zamień kartę w składzie: `id` wchodzi w miejsce `out` (albo na wolne)
export function swap(id, out){ const L = CARDS[id].kind === 'unit' ? 'u' : 's', M = R[L === 'u' ? 'slotU' : 'slotS']; if (R[L].includes(id)) return; const i = R[L].indexOf(out); if (i >= 0) R[L][i] = id; else if (R[L].length < M) R[L].push(id); save(); }

/* Propozycje kart: posiadane (do poziomu III) i nowe; rzadsze wypadają częściej w dalszych aktach.
   Dopóki w składzie jest wolne miejsce, co najmniej dwie propozycje to nowe oddziały, a gdy talia
   nie ma czym bić pancerza, jedna z nich to potrafi. Losowość ma zmieniać plany, a nie je zamykać.
     pewna — ta karta ma być wśród propozycji (zapowiedź z mapy) · bez — tych nie · nowe — same nowe oddziały */
const PANC = ['rkt', 'heli', 'arty'];
export function offerCards(n = 3, { pewna, bez = [], nowe } = {}){
  const nowa = id => CARDS[id].kind === 'unit' && !cardOf(id), L = Object.keys(CARDS).filter(id => open(id) && dostepna(id) && !bez.includes(id) && !(cardOf(id) && cardOf(id).lvl >= maxPoz()) && (!nowe || nowa(id))), out = [];
  const w = id => (cardOf(id) ? 1.25 : 1)*[0, 1, 0.75, 0.35][CARDS[id].rar]*(1 + R.act*0.25*(CARDS[id].rar - 1))*(CARDS[id].kind === 'sup' ? 0.75 : 1);
  const bierz = f => { const P = f ? L.filter(f) : L; if (!P.length || out.length >= n) return; let s = 0; for (const id of P) s += w(id); let x = los()*s, i = 0; for (; i < P.length - 1; i++){ x -= w(P[i]); if (x <= 0) break; } out.push(P[i]); L.splice(L.indexOf(P[i]), 1); };
  if (pewna) bierz(id => id === pewna);
  if (R.u.length < R.slotU){ if (![...R.u, ...out].some(id => PANC.includes(id))) bierz(id => nowa(id) && PANC.includes(id)); while (out.length < n && out.filter(nowa).length < 2 && L.some(nowa)) bierz(nowa); }
  while (out.length < n && L.length) bierz();
  return shuffle(out);
}
export function offerTrof(n = 3, { pewna, bez = [] } = {}){
  const L = shuffle(Object.keys(TROF).filter(id => open(id) && !R.trof.includes(id) && !bez.includes(id) && (!TROF[id].gdy || GDY[TROF[id].gdy]())));
  const p = pewna && TROF[pewna] && !R.trof.includes(pewna) ? [pewna] : [];
  return shuffle([...p, ...L.filter(id => id !== p[0])].slice(0, n));
}
/* CO LEŻY NA MAPIE. Każda bitwa i elita pokazuje jedną rzecz, która na pewno będzie wśród nagród.
   Wybór drogi jest wtedy wyborem talii, a nie rzutem monetą między trzema ikonami miecza. */
function rozpisz(){
  zZiarna(R.seed + ':lupy' + R.act, () => { for (const kol of R.map){ const B = kol.filter(n => n.kind === 'walka' || n.kind === 'obrona' || n.kind === 'elita'); if (!B.length) continue;
    const K = offerCards(B.length), T = offerTrof(B.length); for (const n of B){ const id = n.kind === 'elita' ? T.pop() : K.pop(); if (id) n.nag = n.kind === 'elita' ? { t:id } : { c:id }; } } });
}
// zapowiedź z węzła, o ile gracz może ją jeszcze wziąć
export const zapowiedz = n => { const g = n.nag; return !g ? null : g.t ? (TROF[g.t] && !R.trof.includes(g.t) ? g : null) : CARDS[g.c] && dostepna(g.c) && !(cardOf(g.c) && cardOf(g.c).lvl >= maxPoz()) ? g : null; };

/* ---------------------------------- BAZA -----------------------------------
   Dane i powody: baza.js. R.baza: id → { l:poziom, z:1 gdy w gruzach } · R.bud: jest jeszcze budowa po tej bitwie ·
   R.ofB: trzy propozycje na tę budowę · R.bylB: te, których gracz ostatnio nie wziął ·
   R.wrog: { q:kolejka budów wroga, stoi:[...], spal:[...] } na bieżący front.                                       */
const bazaNaStart = k => ({ [NA_START[k.id] || 'koszary']:{ l:1, z:0 } });
export const stoi = id => R.baza[id] && !R.baza[id].z ? R.baza[id].l : 0;
export const wGruzach = id => !!(R.baza[id] && R.baza[id].z);
const dostepna = id => { const b = zBudynku(id); return !b || !!stoi(b); };                 // kart z budynku, którego nie masz albo który leży, nikt nie proponuje
export const bezBud = id => { const b = zBudynku(id); return b && wGruzach(b) ? b : null; };      // budynek w gruzach, przez który karta milczy
export const maxPoz = () => stoi('laboratorium') ? 3 : 2;
export const wolneMiejsca = () => MIEJSC - Object.keys(R.baza).length;
export const cenaBud = id => { const b = R.baza[id]; return !b ? BAZA[id].p[0] : b.z ? naprawaCena(id, b.l) : b.l < 2 ? BAZA[id].p[1] : 0; };
export function czemuNie(id){ const b = R.baza[id];
  if (b && !b.z && b.l > 1) return 'Najwyższy poziom';
  if (!b && !wolneMiejsca()) return 'Plac jest pełny';
  if (!(b && b.z) && !R.bud) return 'Następna budowa po bitwie';
  if (!(b && b.z) && !ofertaBud().includes(id)) return 'Nie ma go w tych propozycjach';
  return R.gold < cenaBud(id) ? 'Brakuje ' + (cenaBud(id) - R.gold) + ' żołdu' : ''; }
/* TRZY PROPOZYCJE na jedną budowę. Wchodzi tylko to, co coś u gracza zmieni, najwyżej jedno ulepszenie, dopóki są nowe budynki, i co
   najmniej jedna rzecz, na którą go stać. Niewzięte trafiają na koniec kolejki, więc w dwóch budowach widać prawie wszystko. Gdy gracz nie buduje, te same
   propozycje czekają do następnej bitwy: oszczędzanie na konkretny budynek ma sens, a pomijanie nie jest losowaniem od nowa. */
const mozna = id => { const b = R.baza[id]; return b ? !b.z && b.l < 2 : wolneMiejsca() > 0; };
const maSens = id => { const n = Object.keys(R.baza).length, b = R.baza[id]; if (R.stat.won < (BAZA[id].od || 0)) return false;
  if (b) return n > 1 || R.stat.won > 1;                                                    // pierwsza budowa wybiera kierunek, a nie wzmacnia to, co już stoi
  return id === 'laboratorium' ? R.cards.some(c => c.lvl > 1) : id === 'warsztat' ? !!R.stat.zb : true; };
export function ofertaBud(){
  if (!R.bud) return []; const stara = (R.ofB || []).filter(mozna); if (R.ofB && stara.length >= Math.min(3, Object.keys(BAZA).filter(mozna).length)) return stara;
  zZiarna(R.seed + ':oferta' + R.stat.won, () => { const byl = R.bylB || [], q = shuffle(Object.keys(BAZA).filter(id => mozna(id) && !stara.includes(id))).sort((x, y) => maSens(y) - maSens(x) || byl.includes(x) - byl.includes(y));
    const nowe = q.filter(id => !R.baza[id] && maSens(id)), up = q.filter(id => R.baza[id] && maSens(id)), L = [...stara];
    const wez = (z, ile) => { for (const id of z){ if (ile < 1 || L.length > 2) return; if (!L.includes(id)){ L.push(id); ile--; } } };
    if (!L.some(id => R.baza[id])) wez(up, 1); wez(nowe, 3); wez(up, 3); wez(q, 3);
    if (!L.some(id => cenaBud(id) <= R.gold)){ const t = [...nowe, ...up].find(id => !L.includes(id) && cenaBud(id) <= R.gold); if (t) L[L.length - 1] = t; }
    R.ofB = L.sort((x, y) => !!R.baza[x] - !!R.baza[y]); });
  save(); return R.ofB;
}
export const mozeBudowac = () => ofertaBud().some(id => cenaBud(id) <= R.gold);
export const bazaCzeka = () => !!R && Object.keys(BAZA).some(id => !czemuNie(id));
export const kartyBud = id => (BAZA[id].karty || []).filter(k => open(k) && !(cardOf(k) && cardOf(k).lvl >= maxPoz()));      // co z niego może wyjść od razu
/* Nowy budynek, wyższy poziom albo naprawa. Budynek, który otwiera karty, od razu daje jedną z nich do wyboru. */
export function buduj(id){
  if (!BAZA[id] || czemuNie(id)) return false; const b = R.baza[id]; R.gold -= cenaBud(id);
  if (b && b.z) b.z = 0; else { R.bud = 0; R.bylB = R.ofB.filter(x => x !== id); R.ofB = null; if (b) b.l = 2; else { R.baza[id] = { l:1, z:0 }; const L = kartyBud(id); if (L.length) zZiarna(R.seed + ':bud' + id, () => { R.wydane = { b:id, L:shuffle(L).slice(0, 3) }; }); } }
  save(); return true;
}
export function wezWydane(id){ if (!R.wydane || !R.wydane.L.includes(id)) return; gainCard(id); R.wydane = null; save(); }
const bazaDoBitwy = () => { const s = {}, brak = []; for (const id in R.baza) R.baza[id].z ? brak.push(id) : s[id] = R.baza[id].l; return { stoi:s, brak }; };
/* WRÓG BUDUJE. Kolejkę zna ziarno frontu; na dalszych frontach i dla kogoś, kto już wygrywał, coś stoi od początku.
   Każda elita to rajd na jeden, z góry znany budynek: burzy go albo nie pozwala go postawić. */
function wrogFront(){
  zZiarna(R.seed + ':wrog' + R.act, () => { const q = shuffle(Object.keys(WROG)), ile = R.daily ? 0 : R.nowy && !R.act ? 0 : R.act + (weteran() >= 0.5 ? 1 : 0); R.wrog = { q, stoi:q.slice(0, ile), spal:[] };
    R.map.forEach((kol, c) => { for (const n of kol) if (n.kind === 'elita') n.rajd = q[Math.min(q.length - 1, ile + (c < 3 ? 0 : 2) + rnd(2))]; }); });
}
export const nastepnyWroga = () => R.wrog.stoi.length >= WROG_MAX ? null : R.wrog.q.find(id => !R.wrog.stoi.includes(id) && !R.wrog.spal.includes(id)) || null;
export const rajd = n => n.rajd && WROG[n.rajd] && !R.wrog.spal.includes(n.rajd) ? n.rajd : null;
/* Po wygranej: co straciliśmy, co odbudował warsztat, co spalił rajd i co wróg w tym czasie postawił. */
function bazaPoBitwie(n, kr){
  const zm = { str:[], odb:[] }; for (const id of kr.zburz || []) if (R.baza[id]){ R.baza[id].z = 1; zm.str.push(id); R.stat.zb = (R.stat.zb || 0) + 1; }
  const w = stoi('warsztat'); if (w){ zm.nap = w > 1 ? 0.1 : 0.05; for (const id of Object.keys(R.baza)) if (R.baza[id].z && (w > 1 || !zm.odb.length)){ R.baza[id].z = 0; zm.odb.push(id); } }
  if (rajd(n)){ zm.rajd = n.rajd; zm.przed = R.wrog.stoi.includes(n.rajd) ? 0 : 1; R.wrog.spal.push(n.rajd); R.wrog.stoi = R.wrog.stoi.filter(id => id !== n.rajd); }
  if (n.kind !== 'boss'){ const x = nastepnyWroga(); if (x){ R.wrog.stoi.push(x); zm.wrog = x; } }
  R.bud = 1; R.budW = 0; return zm;
}
/* Zapis sprzed bazy (24.12.2026): każdy budynek, bez którego karty gracza by nie działały, już stoi. */
function dosyp(){
  if (!R.baza){ R.baza = bazaNaStart({ id:R.korpus }); for (const c of R.cards){ const b = zBudynku(c.id); if (b && !R.baza[b]) R.baza[b] = { l:1, z:0 }; if (c.lvl > 2) R.baza.laboratorium = { l:1, z:0 }; } R.bud = 1; }
  if (!R.wrog) wrogFront();
  R.slotU = Math.max(R.slotU, R.act ? 6 : R.stat.won >= SLOT5 ? 5 : 4);
  doWyboru();
}

/* ------------------------------ BITWA Z WĘZŁA ----------------------------- */
const NAZWY = ['Czarny Las','Stary Młyn','Wzgórze 41','Cegielnia','Zimny Bród','Rozjazd','Kamieniołom','Latarnia','Tartak','Stacja nr 6','Wapiennik','Dwie Wieże','Suchy Jar','Wysoki Brzeg','Stara Kopalnia','Młyńska Grobla','Pusta Karczma','Kolejowa'];
export const miejsce = n => NAZWY[(n.c*3 + n.r + R.act*5) % NAZWY.length];
export function mission(n){
  const A = front(), boss = n.kind === 'boss', T = teren(n), L = punkty(n), k = L.length, len = Math.round(A.len*T.dl), p0 = 480/len, p1 = 0.965 - 330/len;      // od ostatniego punktu do muru jest 330 px przedpola: działa bastionu nie sięgają punktu
  const zi = kostka(R.seed + ':pole:' + R.act + '.' + n.c + '.' + n.r), pora = [0, 0.32, -0.34][(n.c + n.r*2 + R.act) % 3];                                                  // własny układ drzew, skał i wzgórz oraz własna pora dnia
  return { id:'wyprawa-' + R.act + '-' + n.c + '-' + n.r, wyprawa:true, n:'', code:boss ? BOSS[bossNr()].n : miejsce(n), gen:'', biom:A.biom, niebo:n.kind === 'elita' ? -0.85 : A.niebo + pora, ziarno:1 + (zi()*9000 | 0), char:T.char, teren:{ id:terenId(n), n:T.n, d:T.d }, zaloga:T.zal || 1, strefa:176, tempo:1650,
    grid:[PLAC.cols, PLAC.rows], sztab:PLAC.hq, shape:'1', len, halfH:142, feats:feats({ ore:false, stance:5 }), money:0,
    roads:[{ n:'Trakt', y:0, bow:0, os:T.os, zw:T.zw, sect:L.map((kind, i) => ({ kind, n:'', f:p0 + (p1 - p0)*(k > 1 ? i/(k - 1) : 0.5) })) }],
    enemy:{ base:[], bastion:Math.round(2520*(1 + n.depth*0.15)), doc:null, assault:true }, waves:null,
    goal:{ kind:n.kind === 'obrona' ? 'hold' : 'bastion', target:99 } };
}
/* DOŚWIADCZENIE KONTA (battle RB.WET). Do 0,2 dochodzi się samym graniem, resztę dają wyłącznie WYGRANE wyprawy: sława rośnie też
   od przegranych, a trudniej ma mieć ten, kto wygrywa, nie ten, kto długo próbuje. Po jednej 0,55, po dwóch 0,9, od czterech 1,5. */
export const weteran = () => { const m = loadMeta(); return Math.min(1.5, Math.min(0.2, m.fame/500) + (m.wins || 0)*0.35); };
export const spec = n => ({ act:R.act, bi:bossNr(), bk:R.daily ? DZIEN_BOSS[R.bi] : 1, depth:n.depth, kind:n.kind, doc:n.doc, affix:n.affix, T:n.T, cel:n.cel, nowy:R.nowy && !R.stat.won ? 1 : 0, wet:R.daily ? 0.2 : weteran(), baza:bazaDoBitwy(), wrog:R.wrog.stoi, znaja:R.znaja });      // rozkaz dnia jest dla wszystkich ten sam
export const deck = () => ({ u:R.u.map(id => battleCard(cardOf(id))), s:R.s.map(id => battleCard(cardOf(id))) });
export function trofMods(){ const m = {}, f = {}; for (const id of R.trof){ const T = TROF[id]; if (!T) continue; if (T.m) for (const k in T.m) m[k] = (m[k] || 1)*T.m[k]; if (T.f) f[id] = 1; }
  for (const c of R.cards){ const D = droga(c); if (!D) continue; f['s_' + c.id] = c.sp; if (c.lvl >= 3) f['m_' + c.id] = 1; if (D.m) for (const k in D.m) m[k] = (m[k] || 1)*D.m[k]; if (D.m3 && c.lvl >= 3) for (const k in D.m3) m[k] = (m[k] || 1)*D.m3[k]; }      // specjalizacje mówią tym samym językiem
  return { m, f }; }

const ZOLD = { walka:28, obrona:28, elita:45, boss:70 };
/* MIEJSCA W SKŁADZIE (gracz 25.12.2026: „limit 4 jednostek to za mało, przy drugiej części wyprawy jest dość nudno”). Były cztery przez cały
   pierwszy front i pięć do końca. Teraz piąte otwiera trzecia wygrana, a szóste pierwszy boss: w połowie wyprawy jest z czego odpowiadać. */
const SLOT5 = 3;
/* ROZPOZNALI: wróg pamięta, czym graliśmy w poprzednich bitwach (udział w wydanych kredytach, ostatnia waży połowę), i pierwsze rzuty
   dobiera pod to. Kto gra w kółko tym samym, ten dostaje kontrę od pierwszej minuty. */
const rozpoznaja = (z, u) => { let w = 0; for (const t in u || {}) w += u[t]; if (!w) return z; const o = {}; for (const t of new Set([...Object.keys(z || {}), ...Object.keys(u)])){ const v = Math.round(100*((z ? 0.5*(z[t] || 0) : 0) + (z ? 0.5 : 1)*(u[t] || 0)/w))/100; if (v >= 0.05) o[t] = v; } return o; };
export const rozpoznane = () => Object.entries(R.znaja || {}).filter(([, v]) => v >= 0.25).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t]) => t);
export const ZOLD_CEL = 16;                                                                // żołd za cel dodatkowy: pół karty w magazynie
// po wygranej: żołd, propozycje kart i trofeów; zapis od razu, żeby odświeżenie strony niczego nie zgubiło
export function winFight(n, hp, kr){
  const cel = celWynik(), zalicz = cel && cel.st > 0;                                       // S.kr jeszcze stoi: pole liczy cel i najlepszy oddział
  R.hp = Math.max(1, Math.round(hp)); R.stat.won++; R.stat.kills += kr.kills; R.stat.t += kr.t; R.fight = null; if (cel){ R.stat.cel = (R.stat.cel || 0) + (zalicz ? 1 : 0); } slad(n, kr, true, zalicz);
  const g = ZOLD[n.kind] || ZOLD.walka, zm = bazaPoBitwie(n, kr); let gold;
  zZiarna(tu('nagroda'), () => { gold = g + rnd(9); R.reward = { gold, kind:n.kind, cards:offerCards(3, { pewna:n.nag && n.nag.c }), trof:n.kind === 'elita' || n.kind === 'boss' ? offerTrof(3, { pewna:n.nag && n.nag.t }) : null, cel:cel ? { id:cel.id, p:cel.p, ok:zalicz ? 1 : 0, g:ZOLD_CEL } : null, naj:najlepszy(), baza:zm }; }); R.gold += gold + (zalicz ? ZOLD_CEL : 0);
  if (n.kind === 'boss'){ R.stat.boss++; R.reward.heal = heal(0.45); if (R.act === 0){ R.slotU = 6; R.reward.slot = 'szósty oddział w składzie'; } if (R.act === 1){ R.slotS = 2; R.reward.slot = 'drugie wsparcie w składzie'; } }
  else { R.reward.heal = heal(0.04 + (zm.nap || 0)); if (R.slotU < 5 && R.stat.won >= SLOT5){ R.slotU = 5; R.reward.slot = 'piąty oddział w składzie'; } }
  R.znaja = rozpoznaja(R.znaja, kr.uzyte);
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
  const out = { daily:dz, tren:!!R.tren, pkt, slad:R.slad, hp:Math.round(100*R.hp/R.max), boss:bossNr(), biom:R.daily ? R.biom : R.act, win, fame, f0, f1:m.fame, depth, stat:R.stat, act:R.act, trof:R.trof, cards:R.cards, korpus:R.korpus, proba:R.proba ? R.korpus : '', got:zdobyte(f0, m.fame) };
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
const lvlUp = () => { const L = R.cards.filter(c => c.lvl < maxPoz()); if (!L.length) return null; return podniesK(pick(L)); };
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
export { VAL, STYLE, AFFIX, BOSS, CELE, celTxt, BAZA, WROG, MIEJSC };
