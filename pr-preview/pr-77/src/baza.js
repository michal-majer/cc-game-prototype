/* =========================================================================
   FRONT — WYPRAWA: BAZA MIĘDZY BITWAMI (dane, bez stanu)

   Gracz 24.12.2026: „Trochę łatwo - myślę czy wyprawa nie powinna mieć rozwoju bazy między misjami”, a po planie:
   „zależy mi na zwiększeniu limitu jednostek i pogłębianie strategii - więc musi być trudniej”.

   Pomiar przed budową: baza, która tylko dodaje procenty, podnosiła wygrane z 48% na 75%, czyli robiła odwrotnie, niż
   miała. Dlatego:
     · budynek OTWIERA rzecz, której bez niego nie ma (karty, poziom III, miejsca na polu), a nie dodaje procentów,
     · po bitwie jest JEDNA budowa i tylko za żołd, miejsc jest sześć, a rodzajów osiem: wybierasz kierunek,
     · wybierasz z TRZECH propozycji, nie z całej listy (gracz 26.12.2026: „dostajemy od razu wszystkie możliwości i w sumie
       nie wiadomo co wybrać”). Budynek wchodzi do losowania dopiero, gdy ma u gracza co robić (run.maSens),
     · budynki stoją na polu obok sztabu i wróg w nie bije. Zniszczony nie działa, dopóki go nie naprawisz,
     · WRÓG BUDUJE TAK SAMO, po jednym po każdej bitwie. Widać to na mapie, a wygrana elita to rajd, który burzy.

   Stan trzyma run.js (R.baza, R.wrog), skutki w bitwie są w battle.js, ekran w runui.js.
   ========================================================================= */

/* b — bryła (config.B i mesh3d.BLD3) · c, r — kratka na placu 5×6, sztab stoi na (2,2), wyjście dla wojska to kolumna 4,
   rzędy 2 i 3 · p — cena poziomu I i II w żołdzie · karty — bez tego budynku nie wypadają i nie działają · kogo — biernik do
   napisu przy dziale („w fabrykę za 5 s”) · po — po co to jest, w dwóch słowach · od — po ilu wygranych bitwach wchodzi do
   propozycji (domyślnie od razu) · d — co robi poziom I i II.                                                          */
export const BAZA = {
  koszary:   { n:'Koszary', po:'Więcej wojska na polu',      b:'barracks', c:4, r:0, ico:'koszary',  p:[35, 55], kogo:'koszary',     d:['Na polu mieszczą się 3 jednostki więcej.', 'Na polu mieszczą się kolejne 3 jednostki.'] },
  rafineria: { n:'Rafineria', po:'Więcej kredytów',    b:'refinery', c:0, r:0, ico:'kredyty',  p:[40, 60], kogo:'rafinerię',   d:['W bitwie dostajesz o 1 kredyt na sekundę więcej.', 'W bitwie dostajesz jeszcze 1 kredyt na sekundę.'] },
  fabryka:   { n:'Fabryka', po:'Ciężki sprzęt',      b:'factory',  c:2, r:0, ico:'tryby',    p:[40, 55], kogo:'fabrykę',     karty:['tank', 'arty', 'kolos'], d:['Otwiera ciężki sprzęt: czołg, haubicę i kolosa.', 'Każdą bitwę zaczynasz z jednym pojazdem na polu, za darmo.'] },
  lotnisko:  { n:'Lotnisko', po:'Lotnictwo',     b:'lotnisko', c:0, r:4, ico:'nalot',    p:[35, 50], kogo:'lotnisko',    karty:['heli', 'nalot', 'desant', 'napalm', 'zrzut'], d:['Otwiera lotnictwo: śmigłowiec, nalot, desant, napalm i zrzut.', 'Wróg nie robi już nalotów ani desantów.'] },
  dzialobitnia:{ n:'Działobitnia', po:'Stały ostrzał', od:2, b:'arty',   c:0, r:2, ico:'bateria',  p:[45, 60], kogo:'działobitnię', d:['Co 24 s ostrzeliwuje największą grupę wroga, gdziekolwiek stoi.', 'Strzela co 13 s.'] },
  laboratorium:{ n:'Laboratorium', po:'Mocniejsze karty', od:2, b:'lab',    c:2, r:4, ico:'wyzej',    p:[50, 60], kogo:'laboratorium', d:['Karty mogą wejść na poziom III.', 'W każdej bitwie masz o jeden awans więcej.'] },
  warsztat:  { n:'Warsztat', po:'Darmowe naprawy',     b:'workshop', c:3, r:4, ico:'klucz',    p:[35, 45], kogo:'warsztat',    d:['Po bitwie za darmo odbudowuje jeden zniszczony budynek, a sztab odzyskuje 5%.', 'Po bitwie odbudowuje wszystko, a sztab odzyskuje 10%.'] },
  gniazdo:   { n:'Gniazdo rakiet', po:'Osłona bazy', od:2, b:'rnest',  c:4, r:1, ico:'oslona',   p:[30, 45], kogo:'gniazdo rakiet',    d:['Zestrzeliwuje co trzeci pocisk, który leci w sztab albo w bazę, i strzela do każdego, kto podejdzie.', 'Zestrzeliwuje co drugi pocisk.'] },
};
export const MIEJSC = 6;                                                                  // tyle budynków mieści plac
export const PLAC = { cols:5, rows:6, hq:{ c:2, r:2 } };
const Z_KART = {}; for (const id in BAZA) for (const k of BAZA[id].karty || []) Z_KART[k] = id;
export const zBudynku = karta => Z_KART[karta] || null;                                    // który budynek otwiera tę kartę
export const naprawaCena = (id, l) => Math.round((BAZA[id].p[0] + (l > 1 ? BAZA[id].p[1]*0.5 : 0))*0.4);

/* Korpus zaczyna z jednym budynkiem: tym, bez którego jego karty by nie działały, a pozostali z tym, co do nich pasuje. */
export const NA_START = { piechota:'koszary', pancerny:'fabryka', desant:'lotnisko', ogniowy:'fabryka', karny:'warsztat' };

/* BAZA WROGA. Budynki stawia po kolei, w kolejności z ziarna frontu. Skutki: battle.bazaWroga.
   d — co to znaczy dla gracza · po — czym na to odpowiada elita (rajd) na mapie.                                       */
export const WROG = {
  koszary:   { n:'Koszary',    b:'barracks', ico:'koszary',  d:'Na polu mieszczą się ich 3 jednostki więcej i wystawiają je częściej.' },
  fabryka:   { n:'Fabryka',    b:'factory',  ico:'tryby',    d:'Wysyłają dużo więcej czołgów, haubic i kolosów.' },
  lotnisko:  { n:'Lotnisko',   b:'lotnisko', ico:'nalot',    d:'Naloty na Twoje wojsko i na bazę.' },
  bateria:   { n:'Ciężka bateria', b:'arty', ico:'bateria',  d:'Działa przy punktach biją o połowę mocniej, a w bazę dwa razy częściej.' },
  radar:     { n:'Radar',      b:'radar',    ico:'radar',    d:'Dużo częściej wysyłają to, co bije Twoje wojsko.' },
  umocnienia:{ n:'Umocnienia', b:'bunker',   ico:'mur',      d:'Punktów bronią większe załogi, a mur bastionu jest grubszy.' },
};
export const WROG_MAX = 5;
