/* =========================================================================
   FRONT — KONFIG / TABELE / STAŁE
   Wszystkie pokrętła balansu w jednym miejscu (jak sekcja CONFIG w oryginale).
   · const  — stałe niezmienne w trakcie gry
   · BAL    — te cztery liczby ruszają KARTY i resetuje resetTables()
   · B / U  — tablice budynków i jednostek; karty mutują ich pola (przez run),
              resetTables() przywraca je z migawek B0/U0 na starcie runu
   ========================================================================= */

// --- drobne utilsy ---
export const HEX   = s => (typeof s === 'number' ? s : parseInt(String(s).replace('#',''), 16));
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// --- wymiary / geometria ---
export const W = 1200, H = 680;
export const CELL = 52;
// Siatka bazy to DANE MISJI (misja 1 gra na mniejszej, misja 2 na ciaśniejszej).
// `let` + eksport = zywe wiazanie: importerzy widza zmiane bez zadnej przerobki.
// GRID_MAX pilnuje, zeby GEOMETRIA KORYTARZA (BASE_R, linie, sektory) NIE ruszala
// sie razem z siatka — mniejsza siatka to mniej kratek w tej samej bazie, nie inne pole.
export const GRID_MAX_COLS = 10, GRID_MAX_ROWS = 8;          // plac wojny; kampania gra na wycinku 7×6 i mniejszych
export let COLS = GRID_MAX_COLS, ROWS = GRID_MAX_ROWS;
export const LANE_Y = 332;
/* BAZA I PLAC WALKI TO JEDNA PLANSZA.
   BASE_R (krawędź bazy = wylot korytarza) zostaje STAŁE — od niego liczy się
   cała geometria pola (stanice, sektory, bastion), więc nie może jeździć razem
   z siatką. Ale POZYCJA SIATKI już musi: przy 6 kolumnach baza kończyła się na
   352, a korytarz zaczynał na 404 — pięćdziesiąt dwa piksele CZARNEJ PRZERWY
   między własnym barakiem a drogą, którą idzie wróg. Tak samo w pionie: trzy
   wiersze rysowały się od 176 w dół, czyli baza wisiała NAD osią drogi.
   Siatka kotwiczy się więc PRAWĄ KRAWĘDZIĄ do wylotu korytarza i ŚRODKIEM do
   jego osi — mniejsza siatka to mniej kratek dosuniętych do frontu, nie baza
   odsunięta w pustkę. */
export const BASE_R = 40 + GRID_MAX_COLS*CELL;       // 560 — stale, niezalezne od COLS
export let BASE_X = BASE_R - COLS*CELL;
export let BASE_Y = LANE_Y - (ROWS*CELL)/2;
export const FRONT_MIN = BASE_R;

/* ============================ ŚWIAT / KORYTARZ ===========================
   MAPA JEST DUŻO WIĘKSZA OD EKRANU I PRZEWIJANA. Dlatego długość korytarza
   NIE jest stałą — jest DANĄ MISJI (`len` w missions.js), a wszystkie punkty
   na korytarzu podane są UŁAMKAMI jego długości, nie pikselami.

   Bez tego każda zmiana rozmiaru mapy znaczyłaby ręczne przeliczanie stanic,
   sektorów, progów kształtu, linii wroga i kamery — czyli pięciu miejsc
   naraz, za każdym razem. Teraz jest jedna liczba w danych misji.

   Co jest UŁAMKIEM (skaluje się z mapą):
     · stanice (STANCES.f) · progi kształtu (SHAPES[].f) · pozycje sektorów
     · promień przejmowania (CAP_R) · smycz łowcy (HUNT_LEASH)
   Co zostaje W PIKSELACH (warstwa taktyczna, NIE skalujemy):
     · zasięgi broni i rozmiary jednostek — w nich zakodowane są KONTRY
       (patrz komentarz przy tabeli U); przeskalowanie ich rozjechałoby
       wszystkie luki między jednostkami
     · ENGAGE_BAND, CONTACT, BAS_RANGE — liczone względem zasięgów

   `let` + eksport = żywe wiązanie: importerzy widzą nowe wartości bez żadnej
   przeróbki, a setField() jest jedynym miejscem, które je liczy.            */

const LEN_REF  = 760;    // dawna długość pola — odniesienie dla skal poniżej
const HALF_REF = 130;    // dawna połowa wysokości korytarza

export let FIELD_LEN = LEN_REF;      // długość korytarza w px (dana misji)
export let LANE_HALF = HALF_REF;     // połowa wysokości korytarza
export let BAS_X     = BASE_R + FIELD_LEN - 46;
export let FRONT_MAX = BAS_X - 30;
export let EHOLD_X   = BAS_X - 110;
export let CAP_R     = 118;          // promień przejmowania mini-sztabu
export let HUNT_LEASH = 150;         // jak daleko za linię łowca goni zwierzynę
export let LANE_SHIFT = 90;          // px/s przy przerzucie MIĘDZY torami
export let SPD_MUL   = 1;            // mnożnik marszu — patrz niżej

// Punkt na korytarzu z ułamka jego długości (0 = skraj bazy, 1 = bastion).
export const atF = f => BASE_R + FIELD_LEN * f;
export const fieldX1 = () => BASE_R + FIELD_LEN;

/* SPD_MUL — mnożnik PRĘDKOŚCI MARSZU, nie zasięgów.
   Na dużo większej mapie sam przemarsz zjadłby misję: przy dawnych 26 px/s
   piechota szłaby przez pole misji 6 blisko dwie minuty w jedną stronę.
   Skalujemy WSZYSTKIE jednostki JEDNAKOWO, więc relacje między nimi (łazik
   najszybszy, artyleria najwolniejsza) i wszystkie kontry zostają nietknięte —
   zmienia się wyłącznie czas dojścia.

   Wykładnik PODLINIOWY (0.6), nie 1.0, i to jest sedno: przy 1.0 czas przejścia
   byłby identyczny jak na starej mapie, czyli większa mapa nie dawałaby NICZEGO
   poza ładniejszym widokiem. Przy 0.6 pole ×4 daje marsz ~1,7× dłuższy — mapa
   realnie JEST większa, a nie jest slalomem przez pustkę.
   To jest pokrętło tempa: podnieś do 1.0 = krótsze marsze, zejdź do 0.3 = dłuższe. */
const SPD_EXP = 0.6;

// Wysokosc WSPOLNEGO korytarza. Nie zalezy juz od liczby drog: drogi maja
// wlasna szerokosc (ROAD_W) i wlasne osie (ROAD_GAP), a gardlo i lej sa ciasne
// z definicji — to one bramkuja wejscie.
export const halfForShape = () => 150;

export function setField(len, halfH, kr){      // kr: bitwa wyprawy trzyma strefę punktu i tempo marszu mimo dłuższej drogi (`strefa`, `tempo`)
  FIELD_LEN = clamp(len|0, 400, 20000);
  LANE_HALF = clamp(halfH|0 || HALF_REF, 80, 900);
  BAS_X     = BASE_R + FIELD_LEN - 46;
  FRONT_MAX = BAS_X - 30;
  EHOLD_X   = BAS_X - 110;
  const kLen  = FIELD_LEN / LEN_REF;
  const kHalf = LANE_HALF / HALF_REF;
  // Promień mini-sztabu rośnie PODLINIOWO i ma sufit: przy skali liniowej na polu
  // 3 200 px wychodziło 420 px, czyli strefa na trzecią część mapy — sąsiednie
  // sektory zachodziłyby na siebie i „stanie w sektorze" przestałoby być miejscem.
  CAP_R      = Math.round(clamp(118 * Math.pow(kLen, 0.6), 90, (kr && kr.strefa) || 240));
  HUNT_LEASH = Math.round(150 * Math.pow(kLen, 0.6));
  LANE_SHIFT = Math.round(110 * Math.max(1, ROAD_GAP/300));
  SPD_MUL    = +Math.pow(kr && kr.tempo ? Math.min(kLen, kr.tempo/LEN_REF) : kLen, SPD_EXP).toFixed(3);
  // progi kształtu liczą się z ułamków — jedno miejsce, jeden raz
  for (const zs of Object.values(SHAPES)) for (const z of zs) z.x = atF(z.f);
  // Stanice: najpierw ułamkowe, potem liczone OD BASTIONU, na końcu środek.
  for (const st of STANCES) if (st.f != null) st.x = atF(st.f);
  // „Artyleria dosięga bastionu" — z ZASIĘGU artylerii, z marginesem na to, że
  // jednostka stoi trochę za linią. Bierzemy wartość z tabeli U, więc jeśli
  // kiedyś ruszysz U.arty.range, stanica pojedzie razem z nią.
  const reach = Math.max(60, ((U && U.arty ? U.arty.range : 175) - 25));
  for (const st of STANCES){
    if (st.fromBase != null) st.x = BASE_R + st.fromBase;
    else if (st.fromEnd === 0)   st.x = BAS_X;
    else if (st.fromEnd)    st.x = Math.max(atF(0.3), BAS_X - reach);
  }
  const iMid = STANCES.findIndex(st=>st.mid);
  if (iMid > 0) STANCES[iMid].x = (STANCES[iMid-1].x + STANCES[iMid+1].x)/2;
}

let HQ_TU = null;      // kratka sztabu podana w misji (wyprawa: baza.PLAC), gdy ma stać gdzie indziej niż zwykle
export function setGrid(cols, rows, hq){
  HQ_TU = hq || null;
  COLS = clamp(cols|0, 2, GRID_MAX_COLS);
  ROWS = clamp(rows|0, 2, GRID_MAX_ROWS);
  // Siatka dosuwa się do wylotu korytarza i siada na jego osi — patrz BASE_X.
  BASE_X = BASE_R - COLS*CELL;
  BASE_Y = LANE_Y - (ROWS*CELL)/2;
}

/* SZTAB. Na dużym placu stoi w środku, nie pod ścianą: jego działa (330 px) sięgają
   wtedy bramy, a za plecami zostają trzy kolumny bezpiecznego zaplecza.        */
export const hqCell = () => HQ_TU ? { ...HQ_TU } : COLS>=9 ? { c:3, r:Math.floor(ROWS/2)-1 } : { c:0, r:Math.min(2, ROWS-2) };
// kratki, na których nie może leżeć ruda: sztab z obejściem (mały plac: całe dwie kolumny)
export const hqZone = (c, r) => { const h = hqCell(); return COLS>=9 ? c>=h.c-1 && c<=h.c+2 && r>=h.r-1 && r<=h.r+2 : c<2; };

/* Stanice. Dwie pierwsze to UŁAMKI korytarza, dwie ostatnie liczą się OD BASTIONU
   — i to nie jest niekonsekwencja, tylko jedyny sposób, żeby ich nazwy nie kłamały.

   NACISK znaczy „artyleria dosięga BASTIONU". To jest ODLEGŁOŚĆ, nie miejsce:
   zasięg artylerii (175 px) jest warstwą taktyczną i NIE skaluje się z mapą.
   Przy ułamku 0.77 na polu 760 px wychodziło 129 px do bastionu (dosięgała),
   ale na polu 3 600 px już 782 px — artyleria nie dosięgała niczego, opis stanicy
   był nieprawdą, a razem z nim znikała odpowiedź na zakorkowany lej w misji 6.

   ŚRODEK liczy się jako PUNKT MIĘDZY PRZEDPOLEM A NACISKIEM, żeby na długiej
   mapie nie zostawał martwy odcinek między trzecim i czwartym stopniem suwaka. */
export const STANCES = [
  // OBRONA liczona OD BAZY, nie ułamkiem pola — symetrycznie do NACISKU, który
  // liczy się od bastionu. Ułamek znaczył, że na dłuższej mapie „obrona" odsuwa
  // się od bazy: na polu 1300 linia stała 104 px za krawędzią bazy, na 3600
  // byłaby kilkaset px w polu, poza zasięgiem własnych dział. Obrona ma znaczyć
  // „przy drucie, pod gniazdami", niezależnie od rozmiaru mapy.
  // 40 → 16: „pod działami bazy" ma znaczyć PRZY DRUCIE. Czterdzieści pikseli
  // za krawędzią siatki czytało się jako wyjście w pole — żołnierz stał sam,
  // krok przed własnym gniazdem, zamiast na jego wysokości.
  {n:'Obrona',    fromBase:16, x:0, d:'pod własnymi gniazdami'},
  {n:'Przedpole', f:0.25, x:0, d:'przed bazą, poza osłoną'},
  {n:'Środek',    mid:true, x:0, d:'ziemia niczyja'},
  {n:'Nacisk',    fromEnd:true, x:0, d:'artyleria dosięga bastionu'},
  {n:'Natarcie',  fromEnd:0, x:0, d:'wszystko na bastion'},
];

/* ============================ DROGI (tory) ===============================
   Korytarz nie jest jedna rura z pasami. To KILKA NIEZALEZNYCH DROG, ktore
   rozchodza sie za waskim gardlem przy bazie i zbiegaja w leju przed bastionem:

          /-- DROGA GORNA ---- [MOST] --------- [BATERIA] --\
   BAZA -|--- DROGA SRODKOWA ------- [SKLAD] ---------------|-- LEJ -- BASTION
          \-- DROGA DOLNA -- [RAFINERIA] -- [WIEZA] -------/

   Trzy rzeczy, ktore to musi spelniac — i one wymuszaja caly ten model:

   1. KAZDA DROGA MA SWOJE CELE. Gorna i dolna maja INNE budynki do zajecia,
      z innym zyskiem (kredyty / moc / kratki / radar / oslabienie bastionu).
      Bez tego wybor drogi jest wyborem geometrii, a nie decyzja.
   2. DROGI SA OD SIEBIE ODDALONE. Nie trzy cienkie pasy w jednym pasie, a
      osobne trakty z pustka miedzy nimi (ROAD_GAP). Walka na gornej NIE
      przelewa sie na dolna — inaczej „rozdziel sily" nic nie znaczy.
   3. DROGI MOGA BYC ROZNEJ DLUGOSCI. Luk (`bow`) wybrzusza droge na zewnatrz,
      wiec przemarsz nia jest realnie dluzszy: dluzsza droga za lepszy cel to
      koszt alternatywny, a nie tylko inny kolor.

   PRZYDZIAL DO DROGI JEST ROZKAZEM. u.lane to numer drogi i gracz zmienia go
   dowolnie, w kazdej chwili: rozdziela armie po rowno, sciaga wszystko na
   jedna, przerzuca w trakcie walki. To jest ta sama klasa decyzji co suwak
   linii — tyle ze w poprzek, nie w glab.

   Przy jednej drodze wszystko to jest no-opem i symulacja chodzi jak dotad.  */

// f = prog strefy jako ULAMEK dlugosci korytarza · n = ile drog
// h = polowa wysokosci WSPOLNEGO korytarza (gardlo/lej) jako ulamek LANE_HALF.
// h < 1 to LEJ: przewagi liczebnej nie da sie wprowadzic naraz. PRZEPUSTOWOSC
// LEJA to glowne pokretlo misji 6 — HP bastionu rusza sie OSTATNIE.
export const SHAPES = {
  '1':     [{ f: 1.1,  n: 1, h: 1,    x:0 }],               // jedna droga na calej dlugosci (Swiat II)
  '1-3-1': [{ f: 0.18, n: 1, h: 0.62, x:0 },                // przy bazie — waskie gardlo
            { f: 0.82, n: 3, h: 1,    x:0 },                // rozwidlenie — trzy osobne drogi
            { f: 1.1,  n: 1, h: 0.38, x:0 }],               // LEJ przed bastionem
  '1-2-1': [{ f: 0.18, n: 1, h: 0.62, x:0 },                // rezerwa: ksztalt drugiego swiata
            { f: 0.82, n: 2, h: 1,    x:0 },
            { f: 1.1,  n: 1, h: 0.38, x:0 }],
};
let SHAPE = '1';
export const shapeId = () => SHAPE;
export function setShape(id){ SHAPE = SHAPES[id] ? id : '1'; }

/* Opis drog bieżącej misji. Ustawia campaign.applyRoads z danych misji.
     n    — nazwa (trafia na przyciski rozkazu i minimape)
     y    — przesuniecie od osi w jednostkach ROAD_GAP (-1 / 0 / +1)
     bow  — luk na zewnatrz w ulamku ROAD_GAP (0 = prosto, 0.4 = spory objazd)
     sect — cele NA TEJ DRODZE: {kind, f} gdzie f to ulamek DLUGOSCI DROGI     */
export let ROADS = [{ n:'Korytarz', y:0, bow:0, sect:[] }];
export let ROAD_GAP = 300;      // odstep miedzy osiami drog (px)
export let ROAD_W   = 150;      // szerokosc jednej drogi (px)
export function setRoads(list, gap, w){
  ROADS = (list && list.length) ? list : [{ n:'Korytarz', y:0, bow:0, sect:[] }];
  ROAD_GAP = clamp(gap|0 || 300, 120, 900);
  ROAD_W   = clamp(w|0   || 150, 60,  500);
}
export const roadCount = () => ROADS.length;
export const roadName  = i => (ROADS[i] ? ROADS[i].n : 'Korytarz');

// strefa ksztaltu obejmujaca x (pierwszy prog wiekszy od x wygrywa)
export function zoneAt(x){
  const zs = SHAPES[SHAPE];
  for (const z of zs) if (x < z.x) return z;
  return zs[zs.length-1];
}
export const lanesAt = x => zoneAt(x).n;
export const maxLanes = () => Math.max(roadCount(), SHAPES[SHAPE].reduce((m,z)=>Math.max(m,z.n), 1));

/* ROZWIDLENIE i ZBIEG — gdzie drogi sie rozchodza i gdzie wracaja do jednego
   korytarza. To progi ksztaltu, wiec „gdzie sie rozdziela" i „gdzie jest lej"
   to jedna dana, nie dwie, ktore moglyby sie rozjechac.                       */
export function splitX(){
  const zs = SHAPES[SHAPE];
  for (let i=0;i<zs.length;i++) if (zs[i].n > 1) return i>0 ? zs[i-1].x : BASE_R;
  return Infinity;                       // jedna droga — nie ma rozwidlenia
}
export function mergeX(){
  const zs = SHAPES[SHAPE];
  for (let i=0;i<zs.length;i++) if (zs[i].n > 1) return zs[i].x;
  return Infinity;
}
/* Gdzie zaczyna sie LEJ — prog pierwszej strefy WEZSZEJ od poprzedniej.
   Uzywa tego AI wroga: bez tego wrog masowal sie w samym gardle i robil KOREK,
   ktorego nie da sie przebic (pomiar: fala 46, bastion 0%). Lej ma bramkowac
   wejscie GRACZA, a nie byc darmowa twierdza wroga.                           */
export function narrowStart(){
  const zs = SHAPES[SHAPE];
  for (let i=1;i<zs.length;i++){
    const h = zs[i].h == null ? 1 : zs[i].h, hp = zs[i-1].h == null ? 1 : zs[i-1].h;
    if (h < hp) return zs[i-1].x;
  }
  return Infinity;
}

/* Polowa wysokosci WSPOLNEGO korytarza (gardlo przy bazie i lej przed
   bastionem). ZWEZENIE JEST STOPNIOWE, nie skokowe: liczba drog jest
   dyskretna, ale szerokosc przechodzi lagodnie przez pas TAPER — lej ma
   sciskac coraz mocniej w miare podchodzenia, a nie ciac pole pionowa sciana.
   Gracz czyta z pola, ile jeszcze ma miejsca, i to JEST mechanika misji 6.    */
const TAPER_F = 0.07;
/* TEREN WYPRAWY (run.TEREN). Jedna droga może się wić i zwężać:
     os — kolejne punkty osi [ułamek długości, odchylenie w px]; między nimi łagodny łuk,
          a przy bazie i pod murem droga wraca na środek, bo tam stoją sztab i brama,
     zw — [od, do, ile]: na tym odcinku droga ma tylko `ile` zwykłej szerokości.        */
const luk = t => (1 - Math.cos(clamp(t, 0, 1)*Math.PI))/2;
function osY(os, x){
  const f = (x - BASE_R)/FIELD_LEN; let a = os[0]; if (f <= a[0]) return a[1];
  for (let i = 1; i < os.length; i++){ const b = os[i]; if (f < b[0]) return a[1] + (b[1] - a[1])*luk((f - a[0])/(b[0] - a[0])); a = b; }
  return a[1];
}
export function zwezenie(x){ const z = ROADS[0] && ROADS[0].zw; if (!z) return 1; const f = (x - BASE_R)/FIELD_LEN, w = 0.07; return 1 - (1 - z[2])*Math.min(luk((f - z[0] + w)/w), luk((z[1] + w - f)/w)); }
export function corridorHalf(x){
  const zs = SHAPES[SHAPE];
  let i = zs.length - 1;
  for (let k = 0; k < zs.length; k++) if (x < zs[k].x){ i = k; break; }
  const h  = zs[i].h == null ? 1 : zs[i].h;
  if (i === 0) return LANE_HALF * h * zwezenie(x);
  const hPrev = zs[i-1].h == null ? 1 : zs[i-1].h;
  if (hPrev === h) return LANE_HALF * h;
  const start = zs[i-1].x, band = FIELD_LEN * TAPER_F;
  const t = clamp((x - start) / band, 0, 1);
  return LANE_HALF * (hPrev + (h - hPrev) * t);
}

/* Os drogi `i` w miejscu x.

   W gardle i w leju wszystkie drogi sa TA SAMA osia (LANE_Y) — tam jest jeden
   korytarz. Miedzy rozwidleniem a zbiegiem rozchodza sie na swoje wysokosci,
   a luk (`bow`) wypycha je jeszcze dalej w polowie drogi. Rozejscie i zbieg
   sa WYGLADZONE (sinus), zeby droga byla traktem, a nie zlamana kreska —
   jednostka ma nia jechac, a nie skakac na progach.                           */
export function roadY(i, x){
  const r = ROADS[i] || ROADS[0]; if (r && r.os) return LANE_Y + osY(r.os, x);
  if (!r || !r.y && !r.bow) return LANE_Y;
  const x0 = splitX(), x1 = mergeX();
  if (!isFinite(x0) || x <= x0 || x >= x1) return LANE_Y;
  const t = clamp((x - x0) / Math.max(1, x1 - x0), 0, 1);
  const open = Math.sin(t * Math.PI);            // 0 na koncach, 1 w srodku
  const ramp = Math.min(1, open * 2.2);          // szybkie rozejscie, potem plaskowyz
  const dir  = r.y === 0 ? (r.bow >= 0 ? 1 : -1) : Math.sign(r.y);
  return LANE_Y + (r.y * ROAD_GAP) * ramp + dir * (r.bow || 0) * ROAD_GAP * open;
}
// Polowa szerokosci PRZEJEZDNEJ drogi w miejscu x. Poza rozwidleniem to
// wspolny korytarz (gardlo/lej), wiec liczy sie corridorHalf.
export function roadHalf(x){
  const x0 = splitX(), x1 = mergeX();
  if (!isFinite(x0) || x <= x0 || x >= x1) return corridorHalf(x);
  // Wygladzone wejscie i wyjscie: droga rozszerza sie z gardla i zwiera w lej,
  // zeby trakt nie zaczynal sie pionowym progiem.
  const band = Math.max(40, (x1-x0)*0.10);
  const t = Math.min(1, Math.min(x-x0, x1-x)/band);
  return corridorHalf(x) + (ROAD_W/2 - corridorHalf(x)) * t;
}
// Calkowity pionowy zasieg pola (do kamery, renderu i minimapy).
export function fieldHalf(){
  let m = LANE_HALF;
  for (let i=0;i<ROADS.length;i++){
    const r = ROADS[i];
    const reach = r.os ? LANE_HALF + Math.max(...r.os.map(p => Math.abs(p[1]))) : Math.abs(r.y||0)*ROAD_GAP + Math.abs(r.bow||0)*ROAD_GAP + ROAD_W/2;
    if (reach > m) m = reach;
  }
  return m + 20;
}
// Punkt na DRODZE z ulamka jej dlugosci (0 = rozwidlenie, 1 = zbieg w leju).
export function roadPointX(f){
  const x0 = splitX(), x1 = mergeX();
  if (!isFinite(x0)) return atF(clamp(f,0,1));
  return x0 + (x1 - x0) * clamp(f, 0, 1);
}

// --- zgodność: dawne nazwy używane przez render/sim ---
export const laneCY   = (lane, n, x) => roadY(lane, x);
export const laneHalf = (n, x) => roadHalf(x);

// Przerzut MIEDZY drogami (LANE_SHIFT) skaluje sie z odstepem drog — dalsza
// droga to dluzsza przeprawa w poprzek, ale ten sam koszt w sekundach.

/* ======================== CELE NA DROGACH ================================
   „Gorna i dolna droga maja INNE budynki do zajecia" — wiec cel nie jest jednym
   rodzajem punktu, ktory zawsze placi kredytami. Kazdy rodzaj daje CO INNEGO,
   i to dopiero czyni wybor drogi decyzja, a nie wyborem koloru:

     kredyty  — najprostszy zysk, skaluje wszystko
     moc      — odblokowuje budynki, ktore inaczej nie zmieszcza sie w sieci
     kratki   — jedyny sposob na wiecej miejsca w bazie (zlew na kredyty)
     ruda     — bogate złoże: harvestery jeżdżą do niego, póki trzymasz cel
     radar    — widzisz sklad fal, czyli mozesz kontrowac zamiast reagowac
     oslabia  — tnie produkcje wroga; jedyna rzecz, ktora zmniejsza nacisk

   Dzieki temu „rozdziel sily" i „skup sie na jednej drodze" sa realnymi,
   roznymi planami: dwie drogi po kredyty to inna partia niz jedna po radar
   i oslabienie. Nowy rodzaj celu to wpis tutaj + jedna gałąź w sectors.js.  */
export const SECT_KINDS = {
  sztab:   { name:'Mini-sztab', ico:'gwiazda', col:'#e8b23a', give:'kredyty', val:5,    desc:'+5 kr./s' },
  most:    { name:'Most',       ico:'most', col:'#4dd0d0', give:'moc',     val:10,   desc:'+10 mocy' },
  zloze:   { name:'Złoże',      ico:'ruda', col:'#ffc04a', give:'ruda',    val:0,    desc:'bogata żyła rudy' },
  sklad:   { name:'Skład',      ico:'sklad', col:'#5fd18a', give:'kratki',  val:1,    desc:'+2 kolumny kratek' },
  wieza:   { name:'Wieża',      ico:'radar', col:'#c9a2e8', give:'radar',   val:1,    desc:'+1 poziom radaru' },
  bateria: { name:'Bateria',    ico:'bateria', col:'#d98a4d', give:'oslabia', val:0.25, desc:'ich fale słabsze o 25%' },
};
export const sectKind = k => SECT_KINDS[k] || SECT_KINDS.sztab;

// --- AI wroga ---
export const EARTY_CAP = 3;
export const EPUSH_R  = 1.35;
export const EHOLD_R  = 0.85;
// Minimalna MASA jednostek, przy której wróg w ogóle rozważa szturm „z cierpliwości"
// (bez przewagi sił). Poniżej — trzyma linię i kontestuje mini-sztaby zamiast
// nadziewać garstkę na bazę. Szturm z PRZEWAGI (r > EPUSH_R) działa niezależnie.
export const EPUSH_MIN = 8;
export const EPATIENCE = 110;
export const EPAT_MASS = 70;
export const ESCOUT    = 3;
// Od której fali wywiad wroga uruchamia KONTRY (rakiety na czołgi, łaziki na piechotę,
// piechota na rakiety, kontrbateria). Wcześniej wróg buduje wyłącznie z kolejki doktryny,
// więc początek partii to walka piechoty, a nie pojazdy w drugiej fali.
export const ECOUNTER_FROM = 5;
export const ETHINK    = 2;
export const ECOMMIT   = 26;
export const ESHELLED  = 55;

export const CO = {
  bg:'#0f1315', dirt:'#1a2022', grid:'#232c2f', gridHi:'#2f3b3f', laneEdge:'#39474b',
  ore:'#c9a227', oreDark:'#8a6f1a',
  blue:'#4d9de0', blueD:'#2a5f8a', red:'#e05252', redD:'#8a2f2f',
  txt:'#c8d4d6', dim:'#66787c', warn:'#e8b23a', ok:'#5fd18a',
  panel:'#161c1e', panelHi:'#202a2d', power:'#e8b23a',
  crt:'#7de08a', crtDim:'#2f5c39', crtBg:'#0a0f0b', intel:'#c9a2e8', lock:'#39474b'
};

// --- ruda / bastion / ekonomia ---
// BASE_INCOME — darmowy trickle bez żadnego budynku. Był 3 (podłoga „nigdy nie
// spłukany"), przez co ekonomia sama się niosła. 2 = ledwie oddech; żeby rosnąć
// MUSISZ sięgnąć po rudę albo teren.
export const BASE_INCOME = 2;
/* =============================== RUDA (22.12.2026) ===========================
   Pomiar starej rudy (60 układów): nietknięta żyła odrastała 5/s, a harvester brał
   9/s z całego pola, więc przy jednej rafinerii ruda ROSŁA od kopania (1031 → 4048),
   a dwie rafinerie III dawały mniej (17 kr/s) niż dwie I (20 kr/s). Po pierwszej
   minucie nie było żadnej decyzji, a ulepszenie szkodziło. Teraz:
     · kredyty WOŻĄ harvestery: kurs = dojazd + kopanie + powrót + zrzut, więc
       rafineria daleko od żyły zarabia mniej,
     · żyły w bazie są SKOŃCZONE: więcej harvesterów to szybszy zarobek i szybszy
       koniec. Wyjałowiona sączy REGEN i wolno ją zabudować,
     · na froncie leżą BOGATE ZŁOŻA (pole `ore` przy celu w missions.js): kto trzyma
       cel, tego harvestery tam jeżdżą. Wróg w pobliżu je zawraca albo niszczy.   */
export const ORE = {
  SPD:95, MINE:4.4, DUMP:1.4,      // px/s · s kopania · s zrzutu
  LOAD:35,                         // kr. na kurs z żyły w bazie (przy rafinerii ≈ 4,7 kr./s na wóz)
  MIN:12,                          // tyle musi być w żyle, żeby było po co jechać
  THIN:45,                         // poniżej: żyła wyjałowiona, kratkę wolno zabudować
  REGEN:0.6,                       // odrost żyły w bazie /s — podłoga, z której da się wrócić
  START:0.7,                       // z jaką częścią ORE_MAX startuje żyła
  F_REGEN:5, F_SLOTS:3, F_SAFE:170,// złoże na froncie: odrost /s · ile wozów naraz · wróg bliżej = odwrót
  SHAFT:1.2,                       // dalekie złoże kopie szyb na miejscu: krotność `rate` złoża w kr./s
  HP:260, HIT:70, DPS:11,          // wóz w polu: wytrzymałość · z ilu px wróg go razi · obrażenia/s na jednego wroga
  RESPAWN:14,                      // s, zanim rafineria wystawi nowy wóz za zniszczony
};
export const BAS_HP    = 2200;   // twardszy: nie da się wygrać szybką dekapitacją, front trwa dłużej
export const BAS_DMG   = 34;
export const BAS_RANGE = 150;
export const BAS_RATE  = 0.8;
export const BAS_SPL_R = 35;
export const BAS_SPL_N = 3;
export const WAVE_TIME = 24;     // 30 → 24 (21.12.2026): armia ma płynąć, a limit zaopatrzenia (WAR.CAP) pilnuje, żeby nie zalała pola
export const TERR_MAX  = 9;      // 3/sektor (było 5): teren to DODATEK do rudy — trzy sektory = jeden harvester; sektory dalej się opłacają przez karę dla wroga
// ETERR_SEC — co ile sekund WSZYSTKIE trzy zajęte sektory dokładają wrogowi budynek
// (jeden sektor: 3× wolniej). 65 → 120 (14.09.2026): przy 65 s wróg dostawał budynek
// co dwie fale za samo trzymanie terenu i partia zamieniała się w kulę śniegową.
export const ETERR_SEC = 120;
// Bonus wroga za trzymane mini-sztaby. Gracz z sektorów bierze KREDYTY (TERR_MAX),
// wróg nie używa kasy — jego nagrodą jest SIŁA: każdy zajęty sztab podbija obrażenia
// CAŁEJ jego polowej armii o ETERR_ATK (druga noga obok przyspieszonej rozbudowy z
// eTerrBank). Wróg bierze sztaby POJEDYŃCZO i z każdego rośnie w siłę — snowball, który
// KARZE oddanie terenu i nagradza kontestowanie: 3 sektory = +3 dmg każdej jednostce.
// Płasko (jak karty gracza). 2 → 1 (14.09.2026): przy +6 piechota wroga (9→15) razem
// z szybszą rozbudową z sektorów nie dawała się odbić. Chcesz zdusić bonus — odbij sztab.
export const ETERR_ATK = 1;
export const SELL_BACK = 0.5;
// PRZESUNIĘCIE budynku: ułamek wartości i tyle sekund budowy. Ma być tanie
// względem rozbiórki (50% straty) i drogie względem darmowego cofnięcia —
// planowanie zostaje decyzją, ale pomyłka nie jest wyrokiem na całą misję.
export const MOVE_FRAC = 0.25, MOVE_SEC = 3;
/* ----------------------------- FORMACJA ----------------------------------
   UKŁAD BARAKÓW W BAZIE = SZYK ODDZIAŁU W POLU. Kolumna baraku mówi, jak
   GŁĘBOKO stoi jego żołnierz (prawa kolumna = pierwsza linia), wiersz — gdzie
   w poprzek drogi. Dzięki temu „2 – 1" znaczy coś naprawdę: wysunięty żołnierz
   jest najbliżej wroga, więc to on zbiera ogień (wybór celu bierze NAJBLIŻSZEGO),
   a dwóch z tyłu strzela zza niego.

   Obie liczby są SUFITAMI, nie krokiem na kratkę: szyk ma czytać się tak samo
   na siatce 6×3 (misja 1) i 7×6 (finał), a przede wszystkim ma mieścić się
   w zasięgach broni.

   CAŁA KOPERTA SZYKU MUSI ZMIEŚCIĆ SIĘ W NAJKRÓTSZYM ZASIĘGU. Pierwsze liczby
   (34 w głąb, 40 w poprzek) tego nie spełniały: żołnierz ze skraju stał 40 px
   od osi drogi przy zasięgu piechoty 39, a po przekątnej 52 — więc nie dosięgał
   tego, z kim bił się sąsiad, i szyk zamiast wspierać się nawzajem rozłaził się
   na osobne walki. Teraz przekątna to ~29 px, z zapasem pod 39: szyk widać,
   ale każdy w nim strzela do tego samego celu.                               */
/* WOJNA (2026-12-22): te same liczby na placu 10×8 dawały różnicę, której nikt nie
   widział. Zasięgi są dziś ×1.4 dłuższe, a tylny rząd podchodzi do walki, w którą
   wszedł pierwszy (sim: ENGAGE_BAND liczony od LINII, nie od własnego miejsca),
   więc szyk może być szeroki bez rozpadania się na osobne pojedynki.           */
export const FORM_DEPTH = { base:24, war:74 }, FORM_SPREAD = { base:16, war:58 };

/* SĄSIEDZTWO: zaplecze wzmacnia budynki, których DOTYKA (także po skosie). Premie
   sumują się do sufitu. Reguły i podgląd: layout.js.
     prod   ułamek wojska więcej na falę        vet    belki doświadczenia (jak poziom budynku)
     range  dłuższy zasięg dział bazy           cover  mniej obrażeń                          */
export const LINK = {
  power:   { k:'prod',  v:0.15 },
  reactor: { k:'prod',  v:0.30 },
  lab:     { k:'vet',   v:2 },
  radar:   { k:'range', v:0.30 },
  bunker:  { k:'cover', v:0.35 },
  rnest:   { k:'cover', v:0.35 },
};
export const LINK_MAX = { prod:0.45, vet:2, range:0.30, cover:0.35 };
/* --------------------- ŻOŁD: kredyty MIĘDZY misjami ----------------------
   Baza przechodzi między misjami w całości, KREDYTY nie. Pełny portfel robił
   z następnej misji formalność: z misji 1 wychodziło się z ~1500 kredytów, za
   które w pierwszej sekundzie misji 2 stawiało się cztery gniazda i ulepszenie
   — i nie trzeba było już ekonomii, czyli dokładnie tego, czego misja uczy.
   Zostaje ŻOŁD: ułamek oszczędności do sufitu, jako premia za gospodarność,
   a nie jako przepustka. Właściwym startem jest `money` z danych misji.      */
export const CARRY_FRAC = 0.15, CARRY_CAP = 150;
/* --------------------------- TEMPO WALKI ---------------------------------
   Jedno pokrętło na to, JAK DŁUGO trwa starcie. Mnoży PRZERWĘ MIĘDZY STRZAŁAMI
   wszystkiego, co strzela — jednostek, dział bazy, bastionu. Dzięki temu każda
   relacja zostaje nietknięta: kontry siedzą w obrażeniach, pancerzu i zasięgu,
   a nie w kadencji, więc wydłużenie jej u WSZYSTKICH jednakowo rozciąga każdy
   pojedynek w tym samym stopniu.

   Czemu nie HP: podbicie życia jednostkom zmienia ich relację do budynków
   (te mają własne HP), a podbicie wszystkiego naraz to ta sama operacja
   okrężną drogą. Kadencja jest jedyną liczbą wspólną dla obu stron.
   1.0 = jak było · wyżej = wolniej i czytelniej · niżej = młynek.           */
export const TTK_MUL = 1.6;
// Naprawa budynku: koszt = udział brakującego HP × wartość × REPAIR_FRAC.
// Symetria ze złomem (scrap 50% wartości / naprawa 50% brakującej wartości) —
// późną grą to STAŁY sink: utrzymanie ostrzeliwanego frontu kosztuje kredyty.
export const REPAIR_FRAC = 0.5;
// Zaoranie żyły płaci najwyżej z SALV_CAP rudy/kratkę — koniec z „odczekaj aż
// odrośnie do 450 i zaorz na fortunę". Młode pole (≤~140/kratkę) i tak jest niżej.
export const SALV_CAP = 140;
// Czas budowy budynku = koszt / BUILD_DIV, ograniczony do [BUILD_MIN, BUILD_MAX] s.
// Budynek w budowie jest MARTWY (bez mocy, dochodu, produkcji, ognia) — gotówka nie
// zamienia się w działającą bazę na pstryknięcie. Niżej BUILD_DIV = wolniej.
// 35 (było 50): elektrownia 3 s → rafineria 7 s → fabryka 11 s → ciężka fabr. 16 s.
export const BUILD_DIV = 35, BUILD_MIN = 2, BUILD_MAX = 16;
export const MAXLVL    = 3;
export const RAID_PAY  = 0.4;
export const HQ_COST   = 350;
export const START_MONEY = 250;  // = koszt rafinerii: zawsze stać na jedną (karty otwarcia nadpisują)
export const CAP_RATE  = 6;   // wolniejsze przejmowanie (~17 s) → sektor to trwały bój, nie pstryknięcie
// CAP_R (promień mini-sztabu) skaluje się z długością pola — patrz setField.

// --- BALANS RUCHOMY (karty + resetTables) ---
// EBUILD_EVERY: co ile fal wróg dokłada budynek. Niżej = szybsza eskalacja.
// 0.85 (~1,18 budynku/falę): 0.7 zaostrzono pod snowball sztabu (gracz mnożył CAŁĄ
// armię i wygrywał każde starcie). Odkąd sztab nie mnoży już armii — a jej skalowanie
// idzie z rzadszych, płaskich kart — ta eskalacja robiła się zbyt duszna. Powrót do
// 0.85 domyka pętlę: wróg wciąż rośnie od startu, ale gracz nadąża torem kart.
export const BAL = { ORE_MAX:650, CLEAR_SALV:0.4, HQ_STEP:0.07, EBUILD_EVERY:0.85 };

/* ============================ WOJNA MAS (gra dowolna) =====================
   Pomiar z 21.12.2026 (bot, 24 partie): każda była jednostronna. W wygranych
   wróg miał szczytowo 5–7 jednostek i sztab stał na 100%, w przegranych baza
   znikała cała. Powód: kto wygrał pierwsze starcie, ten zachowywał wojsko i już
   tylko rósł. Cztery rzeczy trzymają teraz linę napiętą:
     · MASS i CAP — wojska jest dwa razy więcej, ale obie strony mają SUFIT
       zaopatrzenia; przy pełnym liczy się skład, kontry i rozkazy, nie liczba,
     · wróg ZBROI SIĘ POD CIEBIE (GROW, ARMS) — buduje szybciej, gdy masz więcej,
       i zwalnia, gdy leżysz,
     · bastion pada w FAZACH — na każdym progu wypuszcza odwody,
     · zapłata za zabitych (BOUNTY) — broniący się pod własną bazą też zarabia.
   Kampania tego nie widzi: wszystko pyta o `isWar()` (campaign.js).          */
export const WAR = {
  MASS:2,                                                // jednostek z budynku na jedną z tabeli
  CAP:100, E_CAP:0.84, CAP_ESC:0.004, RESERVE:40, E_RESERVE:70,                                   // limit zaopatrzenia na polu · jaką jego część ma wróg (+ za stopień eskalacji) · ile czeka w odwodzie
  SUP:{ inf:1, rkt:1, lazik:1.5, tank:2, arty:2, kolos:4 },   // ciężki sprzęt daje WIĘCEJ siły na punkt: przy pełnym limicie opłaca się technika
  RANK:{ inf:1, rkt:2, lazik:3, arty:4, tank:5, kolos:6 },       // kto pierwszy wychodzi z odwodu i kto w nim zostaje, gdy brak miejsca
  VET:0.12,                                              // poziom budynku: +12% HP i ognia jego ludzi (bez tego przy limicie ulepszenia nic by nie dawały)
  IDLE:20,                                               // s: wróg z pełnym odwodem dłużej nie stoi, tylko rusza (enemy.js)
  GAP:0.4,                                               // s między żołnierzami z jednego budynku: strumień, nie salwa
  BOUNTY:{ inf:3, rkt:5, lazik:8, tank:14, arty:14, kolos:32 },
  GROW0:0.5, GROW1:0.012,  GROW_ESC:0.015,                               // budynków wroga na falę: baza + przyrost z numerem fali
  E_BASE:24, E_BASE_ESC:0.5, E_MODERN:4, GROW_TO:30,      // sufit bazy wroga (+ za stopień eskalacji) · co tyle fal wymienia najstarszy budynek na nowy · fala, od której tempo już nie rośnie
  ARMS:[0.3, 2.2],                                       // widełki wyścigu zbrojeń (iloraz wartości armii do potęgi 0,75: gdy leżysz, wróg prawie staje)
  EHP:0.02,                                              // co rozkaz ze sztabu (od DRAFT) wróg: +2% wytrzymałości
  DRAFT:4,                                               // karta co tyle fal
  PHASES:[0.66, 0.33], SHIELD:9, SHIELD_K:0.15,          // progi bastionu · s osłony · ile obrażeń wtedy przechodzi
  BAS:{ dmg:44, range:215, splR:44, splN:5 },            // działa bastionu: obrońca ma przewagę u siebie
  SALLY:{ near:460, min:10, k:0.5, max:60 },             // oblegany zbiera siły za murem i wychodzi KUPĄ: min + k × zaopatrzenie oblegających
  COMEBACK:{ base:22, k:0.8 },                           // odwody na progu bastionu: base + k × zaopatrzenie gracza
  HOME:{ base:12, k:0.35 },                              // to samo dla Twojego sztabu: garnizon rusza na odsiecz, a odblokowane rozkazy są od razu gotowe
  /* MURY PĘKAJĄ: od tej fali bastion i sztab dostają z każdą falą więcej obrażeń.
     Jednakowo dla obu stron — kto wtedy prowadzi, ten kończy, zamiast stać pod
     bramą kwadrans (pomiar: 90 naszych pod murami od 4. do 17. minuty).
     A PRZEDTEM SĄ TWIERDZĄ: partia ma trwać 15–30 minut, a jedno przegrane starcie
     w T1 otwierało bazę i kończyło ją w piątej. Do fali `from` mury obu baz (bastion
     i wszystkie Twoje budynki) przyjmują tylko ułamek obrażeń — od `base` do pełnych
     — a działa sztabu i bastionu biją mocniej, od 1+`gun` w dół do zwykłej siły.
     Początek jest więc walką o pole, nie o szybkie ścięcie sztabu.             */
  CRACK:{ from:43, per:0.35, base:0.12, pow:4, gun:1.6 },     // pow: mury miękną dopiero pod koniec — szersze pole i czołgi brały bastion w 10. minucie
  /* RUDA NA CAŁĄ PARTIĘ: żyły liczone pod kwadrans kończyły się w 12. minucie, dochód
     spadał z 18 do 7 kr./s i reszta partii była powolną porażką (pomiar 22.12.2026). */
  ORE_MAX:1200, REGEN:0.9,
  /* ROZCIĄGNIĘTE LINIE: im dalej front od własnej bazy, tym mniejszą armię da się
     tam utrzymać — do tylu mniej limitu pod samą bazą wroga. Jednakowo dla obu stron.
     Bez tego przegrane starcie znaczyło sześć minut pod własnym sztabem i koniec
     (pomiar 22.12.2026); teraz obrońca ma z czego odepchnąć. Gaśnie, gdy pękają mury. */
  LINE:0.4, LINE_FADE:12,
  FINAL:51,                                              // od tej fali (ok. 21. minuty) wróg już tylko szturmuje: partia ma mieć koniec
  /* OSTRZAŁ OBLĘŻNICZY: od tej fali co falę obrywa baza, na której połowie stoi front —
     `hit` życia sztabu albo bastionu, z każdą falą o `step` więcej. Bez niego co piąta
     partia stała w miejscu do 40. minuty, bo nikt nie dochodził do murów. */
  SIEGE:{ from:53, hit:0.04, step:0.015 },
  MAIN:0.65, MAIN_FROM:3,                                // rozwidlenia: tyle fali idzie JEDNĄ drogą (zmienia ją co 2 fale)
  ESC_HP:0.02,                                           // eskalacja: +2% wytrzymałości wroga za stopień (sama liczba kończy się na limicie)
  RAID:0.12,                                             // kredyty za obrażenia bastionu (kampania: RAID_PAY)
};
// Budynki muszą nadążyć za dwukrotnie większym wojskiem. Woła game.js PO resetTables,
// więc nic nie przecieka do kampanii ani do następnej partii.
export function tuneWar(){
  BAL.ORE_MAX = WAR.ORE_MAX;
  for (const k in TECH.HP) B[k].hp = TECH.HP[k]/1.4;
  for (const k in B) if (k!=='hq') B[k].hp = Math.round(B[k].hp*1.4);
  B.hq.hp = 2600; B.hq.atk.dmg = 42;
  B.bunker.atk.dmg = 11; B.rnest.atk.dmg = 42;
  for (const k in TECH.COST) B[k].cost = TECH.COST[k];
  for (const k in TECH.BUILD) B[k].bt = TECH.BUILD[k];
  for (const k in TECH.REQ) B[k].req = TECH.REQ[k];
}

// --- rozkazy generała (orders.js) ---
export const ORD = {
  FIRST:0.4,                                             // z jakim naładowaniem startuje rozkaz świeżo odblokowany budynkiem
  SECT:0.12, BEHIND:0.5,                                 // +12% tempa ładowania za sektor · +50%, gdy wróg ma wyraźną przewagę
  SILO:160,                                              // s ładowania głowicy
  E_FROM:14, E_EVERY:72, E_WARN:2.6,                      // naloty wroga: od fali · co ile s · zapowiedź
  E_BASE_FROM:20, E_BASE_DMG:55, AA:0.4, AA_R:210,       // co drugi nalot idzie na bazę: od fali · obrażenia bomby · ile bomb strąca gniazdo rakietowe (do dwóch) i z jakiej odległości
  E_SILO_FROM:38, E_SILO:120,                            // jego silos: od fali · ładowanie (staje, gdy bijesz bastion)
};

/* TECHNOLOGIA (gra dowolna). Pomiar z 22.12.2026: laboratorium stało w 3:25,
   kolosy w 4:13 — całe drzewko mijało, zanim T1 zdążyło coś znaczyć. Teraz są
   trzy progi, każdy otwiera JEDEN budynek, drogi i długo stawiany:
     T1  start       piechota, rakiety, łaziki, gniazdo KM    poziom budynków do II
     T2  RADAR       czołgi, reaktor, gniazdo rakietowe       poziom do III
     T3  LABORATORIUM  artyleria, kolosy, silos               poziom do IV
   Każdy próg daje też rozkaz (orders.js). Wróg idzie tą samą drabiną, tylko
   liczoną falami (E_T2, E_T3), więc żadna strona nie wyprzedza drugiej o epokę. */
export const TECH = {
  TIER:{ rnest:2, factory:2, reactor:2, lab:2, arty:3, heavy:3, silo:3 },      // reszta to T1; radar i lab stoją na końcu SWOJEGO progu
  GATE:{ 2:'radar', 3:'lab' },
  COST:{ radar:1500, factory:500, lab:3000, arty:700, heavy:1000, silo:1800 },
  BUILD:{ radar:130, factory:28, reactor:25, lab:200, arty:35, heavy:45, silo:60 },   // s budowy; reszta liczy się z ceny (BUILD_DIV)
  HP:{ radar:800, lab:1000 },                            // próg technologii nie może paść od jednego nalotu (liczba końcowa)
  REQ:{ rnest:['radar'] },
  CAP:{ 1:-40, 2:-20, 3:0 },                             // limit armii rośnie z progiem: 60 / 80 / 100, u wroga tak samo
  E_T2:14, E_T3:30,                                       // fale, od których wróg stawia fabryki i baterie · ciężkie fabryki
};
export const tierOf = t => TECH.TIER[t] || 1;

// --- budynki ---
export const B = {
  hq:      {name:'Sztab',        short:'Sztab', fp:[2,2], cost:0,   hp:1500, col:'#7fb3d9', sup:4, req:[],
            atk:{dmg:30, range:330, rate:0.65}, desc:'Jego działa bronią całej bazy.'},
  power:   {name:'Elektrownia',  short:'Prąd',  fp:[1,1], cost:100, hp:200,  col:'#e8b23a', sup:6, req:[],
            desc:'Daje 6 mocy. Postawiona przy baraku albo fabryce dokłada 15% wojska.'},
  refinery:{name:'Rafineria',    short:'Raf.',  fp:[2,2], cost:250, hp:250,  col:'#5fd18a', drn:2, req:[],
            desc:'Dwa harvestery wożą rudę. Im bliżej żyły, tym szybciej. Każde ulepszenie to kolejny wóz.'},
  barracks:{name:'Barak',        short:'Barak', fp:[1,1], cost:150, hp:200,  col:'#6fa8dc', drn:2, req:[],
            unit:'inf', count:1, desc:'Wystawia piechotę.'},
  // cost 300→340: „łatwo wielu mieć" — każda rura pluje elitarną rakietą co falę,
  // więc 3–4 wyrzutnie robiły blob, który sam wygrywał każde starcie z pancerką.
  // Rakieta zostaje odpowiedzią na pancerz, ale stawianie ich ŚCIANY ma boleć budżet,
  // a nie być domyślnym otwarciem na wszystko.
  rocket:  {name:'Wyrzutnia',    short:'Wyrz.', fp:[1,2], cost:340, hp:180,  col:'#9b7fd4', drn:2, req:[],
            unit:'rkt', count:1, desc:'Rakiety przebijają pancerz i biją czołgi dwa razy mocniej.'},
  // DZIAŁKO jest CZĘŚCIĄ BAZY — stoi na kratce i konkuruje o miejsce z rafinerią
  // i barakiem. To jest cała jego cena: nie kredyty, a plan. Osobne stanowiska
  // przed bazą (próbowane 15.09) zdejmowały tę decyzję i zostawiały samo
  // „kliknij, gdy masz 180 kredytów". Zamiast nich jest PRZESUŃ (patrz input.js):
  // planujesz, a pomyłkę da się poprawić za część wartości.
  /* PIERWSZE DZIAŁKO JEST ZWYKŁYM DZIAŁKIEM. Przez chwilę jedynym gniazdem na
     pasku było GNIAZDO RAKIETOWE — czyli gracz dostawał odpowiedź na pancerz,
     zanim zobaczył pierwszy pojazd, a misja 2 („barak czy gniazdo?") uczyła
     wyboru między piechotą a bronią przeciwpancerną. Gniazdo KM bije SZYBKO
     i płasko: na piechotę świetne, na łazika (pancerz 3) już ledwo — więc
     łazik w misji 2 naprawdę coś znaczy, a rakiety przychodzą wtedy, kiedy
     jest na co (patrz rnest).                                                */
  // SERIA MAŁYCH POCISKÓW, nie jeden duży — i to jest cała różnica między
  // gniazdem KM a rakietowym. Pancerz jest PŁASKĄ redukcją (dmgTo), więc tnie
  // najmocniej broń bijącą często i słabo: 7 → 4 na łaziku (pancerz 3), 7 → 2
  // na czołgu (5). Na piechotę KM jest najlepszym, co masz, na pancerz —
  // najgorszym. Dlatego pierwszy łazik w misji 2 naprawdę coś znaczy.
  bunker:  {name:'Gniazdo KM',    short:'Gniazdo',fp:[1,1], cost:180, hp:350,  col:'#8fa3a8', drn:1, req:[],
            desc:'Kosi piechotę, na pancerz za słabe. Sąsiednie budynki dostają o 35% mniej obrażeń.',
            atk:{dmg:7, range:200, rate:0.28}},
  rnest:   {name:'Gniazdo rakiet',  short:'Gn. rakiet',fp:[1,1], cost:260, hp:300,  col:'#9b7fd4', drn:2, req:['rocket'],
            desc:'Przebija pancerz i strąca bomby nad bazą. Sąsiednie budynki dostają o 35% mniej obrażeń.',
            atk:{dmg:26, range:250, rate:1.6, ap:true}},
  workshop:{name:'Warsztat',     short:'Warsz.',fp:[2,1], cost:200, hp:220,  col:'#d9a04d', drn:2, req:[],
            unit:'lazik', count:1},
  factory: {name:'Fabryka',      short:'Fabr.', fp:[2,2], cost:400, hp:300,  col:'#4d9de0', drn:3, req:['radar'],
            unit:'tank', count:1},
  lotnisko:{name:'Lotnisko',     short:'Lotn.', fp:[2,2], cost:450, hp:260,  col:'#5f9fd6', drn:3, req:['radar'],
            desc:'Tylko w wyprawie (baza.js): otwiera lotnictwo.'},
  radar:   {name:'Radar',        short:'Radar', fp:[1,2], cost:350, hp:220,  col:'#4dd0d0', drn:3, req:['refinery'],
            desc:'Pokazuje, kto stoi za ich linią. Na poziomie II zdradza skład następnej fali. Gniazdom obok daje 30% zasięgu.'},
  reactor: {name:'Reaktor',      short:'Reakt.',fp:[2,2], cost:500, hp:260,  col:'#f2d24b', sup:36, boom:120,
            req:['radar'], desc:'Daje 36 mocy, a barakowi albo fabryce obok 30% wojska. Zniszczony wybucha.'},
  lab:     {name:'Laboratorium', short:'Lab.',  fp:[1,2], cost:500, hp:260,  col:'#b0d04d', drn:3, req:['radar','factory'],
            desc:'Otwiera artylerię i kolosy oraz podnosi najwyższy poziom budynków. Barak i fabryka obok szkolą weteranów.'},
  arty:    {name:'Bateria dział', short:'Art.',  fp:[2,2], cost:500, hp:250,  col:'#d98a4d', drn:4, req:['lab'],
            unit:'arty', count:1, desc:'Haubice biją z daleka, odłamki ranią trzy cele naraz. Z bliska są bezbronne.'},
  heavy:   {name:'Ciężka fabryka', short:'C. fabr.',fp:[2,2], cost:700, hp:420,  col:'#3a7fc0', drn:5, req:['lab'],
            unit:'kolos', count:1},
  // SUPERBROŃ: nie strzela sama — ładuje głowicę, którą odpalasz rozkazem [R] (orders.js)
  silo:    {name:'Silos',        short:'Silos', fp:[2,2], cost:1200,hp:500,  col:'#e0604a', drn:6, req:['lab'],
            desc:'Co 160 s ładuje głowicę. Odpalasz ją rozkazem R.'},
};
// KOLEJNOŚĆ NA PASKU = KOLEJNOŚĆ, W JAKIEJ SIĘ TO POZNAJE. Prąd, ruda, ludzie,
// działko — dopiero potem rzeczy z wymaganiami. Rakiety (wyrzutnia i gniazdo
// rakietowe) stoją obok siebie, bo jedno odblokowuje drugie.
export const BAR = ['power','refinery','barracks','bunker','workshop','rocket','rnest',
             'radar','factory','reactor','lab','arty','heavy','silo'];

// --- jednostki ---
export const U = {
  // ZASIĘGI BEZPOŚREDNIEGO OGNIA ×1.5 (inf/łazik/czołg/kolos/rkt): dawne 26–66 px
  // dawały „tulaninę" — jednostki biły się w kilkunastu pikselach, a wróg spoza
  // zasięgu farmił stojących. Skala ×1.5 zachowuje WSZYSTKIE luki (a więc kontry),
  // a walka czyta się jak strzelanina. Artyleria (175) BEZ zmian — osobna liga,
  // zależą od niej stanice (NACISK: „arty dosięga bastionu”).
  // DRUGI RAZ ×1.4 (2026-11-30): inf 39→55, rkt 84→118, czołg 54→76, łazik 45→63,
  // kolos 66→92. Przy starych liczbach walka wciąż szła „łeb w łeb", a podchodzący
  // tłum zbijał się w kupę. Proporcje (kontry, outrange rakiet) bez zmian; arty
  // (175, minR 60) dalej osobna liga. ENGAGE_BAND i CONTACT poszły razem z nimi.
  // UWAGA: komentarze niżej podają liczby SPRZED tej zmiany.
  inf:  {name:'Piechota',    hp:60,  dmg:9,  range:55,  spd:26, rate:0.75, sz:4,  strong:['rkt'], ab:{id:'granat', name:'Granat', cd:11, tell:0.5, desc:'Co 11 s odłamki ranią do trzech celów.'}},
  // dmg 15→12: DPS był za wysoki. Rakietowiec i tak przebija pancerz (ap) oraz
  // dostaje ×2 do pancernych (strong+COUNTER), więc bazowe 15 czyniło go zbyt
  // uniwersalnym młotem. 12 = ~10 DPS bazowo, ~21 vs pancerni — dalej specjalista.
  //   range 74→66, rate 1.15→1.2: rakieta była TANIM młotem na wszystko pancerne —
  //   masówka rakiet za nic kitowała czołgi (zasięg 74 vs 36) i STALOWA PIĘŚĆ sama
  //   się na nią nadziewała. Krótsze okno kitu + niższy DPS + droższa WYRZUTNIA
  //   (250→300) każą inwestować, zamiast zalewać rurami. Właściwa kara idzie z AI:
  //   enemy dosypuje teraz piechotę na masówkę rakiet (patrz eBuild) — a piechota
  //   przebija ×2 przez 50 HP rakietowca. Rakieta = specjalista od pancerza, nie
  //   uniwersalna odpowiedź na wszystko.
  //   range 99→84: masówka rakiet dalej rozjeżdżała pancerną doktrynę „za darmo".
  //   Rakieta ap+×2 przegrywa 1v1 w zwarciu (czołg ją kładzie w 2,5 s, ona jego w
  //   9,5 s) — CAŁA jej siła to OSTRZAŁ NA PODEJŚCIU: outrange + blob skupiający ogień.
  //   Przy 99 px każda rura wpychała ~1,1 darmowego strzału, nim czołg (54) czy kolos
  //   (66) w ogóle dosięgły; ściana wyrzutni topiła STALOWĄ PIĘŚĆ, zanim ta zdążyła
  //   oddać cios. 84 (baza 56 × 1.5, w konwencji zasięgów) wciąż PRZEBIJA pancerny
  //   zasięg — rola kontry nietknięta — ale ścina okno podejścia do ~0,7 strzału:
  //   pancerni realnie wymieniają ciosy, a blob rakiet płaci stratami za rozjazd.
  rkt:  {name:'Rakietowiec', hp:50,  dmg:12, range:118, spd:22, rate:1.2,  sz:4,  strong:['tank','kolos','lazik'], ap:true, proj:200, ab:{id:'salwa', name:'Salwa', cd:13, tell:0.6, desc:'Co 13 s trzy rakiety naraz.'}},
  tank: {name:'Czołg',       hp:190, dmg:19, range:76,  spd:34, rate:0.95, sz:8,  strong:['inf'], arm:5, ab:{id:'burzacy', name:'Pocisk burzący', cd:12, tell:0.6, desc:'Co 12 s strzał rani też sąsiadów celu.'}},
  // hp 90→110→125, +arm 3: łazik MA tępić piechotę (strong+COUNTER ×2), ale ginął
  // w zwarciu z gromadą, zanim ją przetrzebił. 1v1/2v1/3v1 miażdżył — problemem był
  // OSTRY KLIF: 3 żołnierzy sprzątał, przy 4 padał bez szans (pomiar: 100% → 0%).
  // Pancerz 3 to właściwa dźwignia: PŁASKA redukcja tnie głównie wiele słabych trafień
  // (piechota 9→6, −33%), a ciężkie ledwie drapie (czołg 19→16, −16%) — mocny na blob,
  // słaby na pancerne, zgodnie z rolą. Kontra rakietowca NIETKNIĘTA: rkt ma ap, który
  // ignoruje pancerz. +15 HP odbudowuje margines, by „4" było pewne, a „5" wciąż ponad
  // siły (pomiar po zmianie: 3/4 = 100%, 5 = 0%). `light`: mimo pancerza łazik NIE jest
  // „ciężki" — zachowuje pełną prędkość odwrotu (kit łowcy), patrz isHeavy.
  lazik:{name:'Łazik',       hp:125, dmg:11, range:63,  spd:55, rate:0.5,  sz:6,  strong:['arty','inf'], hunt:'arty', arm:3, light:true, ab:{id:'seria', name:'Seria', cd:10, tell:0.35, desc:'Co 10 s przez dwie sekundy strzela trzy razy szybciej.'}},
  arty: {name:'Artyleria',   hp:70,  dmg:24, range:175, spd:15, rate:3.0,  sz:7,  strong:[], spl:3, splR:34, minR:60, proj:150, ab:{id:'zapora', name:'Zapora ogniowa', cd:18, tell:0.8, desc:'Co 18 s trzy pociski wokół celu.'}},
  kolos:{name:'Kolos',       hp:430, dmg:32, range:92,  spd:21, rate:1.1,  sz:11, strong:['inf'], arm:6, ab:{id:'wstrzas', name:'Wstrząs', cd:15, tell:0.8, desc:'Co 15 s podwójna salwa ogłusza wszystko wokół celu.'}},
  /* JEDNOSTKI WYPRAWY (`run`): występują tylko w trybie WYPRAWA (battle.js).
     Partia i kampania ich nie znają, więc nie wchodzą do ikon kontr ani planów fal.
       heal   — medyk: leczy najbliższego rannego zamiast strzelać
       flame  — miotacz: pali wszystkich wokół celu, bez pocisku
       air    — śmigłowiec: leci nad wszystkim; trafi go tylko ten, kto ma `aa`    */
  snip: {name:'Snajper',     hp:44,  dmg:44, range:205, spd:23, rate:2.3,  sz:4,  strong:['inf','rkt','ogn','med'], ap:true, run:true},
  ogn:  {name:'Miotacz',     hp:125, dmg:7,  range:44,  spd:29, rate:0.30, sz:4,  strong:['inf','rkt','snip','med'], ap:true, flame:{ r:24, max:4 }, arm:1, run:true},
  med:  {name:'Medyk',       hp:80,  dmg:0,  range:120, spd:27, rate:9,    sz:4,  strong:[], heal:{ r:88, v:14 }, run:true},
  heli: {name:'Śmigłowiec',  hp:170, dmg:15, range:125, spd:50, rate:0.55, sz:9,  strong:['tank','arty','kolos'], air:true, light:true, run:true},
  // ciężarówka konwoju (twists.js): bez broni, jedzie do celu; przechwycona płaci
  ciez: {name:'Ciężarówka',  hp:150, dmg:0,  range:0,   spd:19, rate:9,    sz:7,  strong:[], cargo:true},
};
export const COUNTER   = 2.0;
/* UMIEJĘTNOŚCI (pole `ab` w tabeli U). Każdy typ ma JEDNĄ, odpalaną samoczynnie,
   gdy minie odnowienie i cel jest w zasięgu. Przed odpaleniem jednostka przez
   `tell` sekund ŁADUJE — to widać na polu (rosnąca poświata, pierścień), więc
   gracz wie, co zaraz się stanie i komu. Obie strony mają te same umiejętności:
   to warstwa widowiska i czytelności, nie przewaga jednej z armii.            */
export const AB = {
  granat:  { mul:1.6, spl:3, splR:24, spd:125 },       // piechur: rzut lobem, odłamki
  salwa:   { mul:0.85, n:3 },                          // rakietowiec: trzy rakiety
  burzacy: { mul:1.5, side:0.75, r:28, max:3 },         // czołg: trafienie + rozprysk
  seria:   { dur:2.2, rate:0.34 },                     // łazik: chwilowo szybszy ogień
  zapora:  { mul:0.8, n:3, spread:34 },                // artyleria: trzy pociski wokół celu
  wstrzas: { mul:1.6, r:36, stun:1.3 },                // kolos: salwa + ogłuszenie
};
/* ŚLAD BRYŁY [pół długości, pół szerokości] — po nim jednostki się rozpychają.
   `sz` (promień z walki) jest dużo mniejszy od modelu: dwa kolosy stały 22 px od
   siebie, a każdy ma 52 px długości, więc armia zlewała się w jedną bryłę i nie
   dało się jej policzyć wzrokiem. Ślad jest PODŁUŻNY (pojazd stoi lufą do wroga),
   więc szyk robi się szeroki, a nie głęboki. Zasięgi broni są większe od sumy
   śladów każdej pary, więc nikt przez to nie traci możliwości strzału.        */
export const FOOT = { inf:[7.2,7.2], rkt:[7.2,7.2], lazik:[12.5,8.5], tank:[17,12], arty:[15,10], kolos:[25,16], ciez:[14,8], snip:[7.2,7.2], ogn:[7.2,7.2], med:[7.2,7.2], heli:[17,12] };
/* LUŹNY SZYK. Odstęp z FOOT mówi, jak blisko WOLNO stanąć; to mówi, gdzie każdy CHCE
   stać. Bez tego cały oddział celował w jeden punkt drogi (wróg dosłownie w jej oś)
   i rozpychanie robiło z niego zbitą kulę, w której strzelał co piąty.
     P     — nasi: rozrzut w poprzek wokół miejsca z układu bazy (ułamek połowy drogi)
     D     — nasi: rozrzut w głąb (px)
     E     — wróg: ułamek połowy drogi, na którym się rozkłada
     HALF  — jak blisko pobocza wolno zejść (ułamek połowy drogi)
     SIDE  — jak długo (s) zablokowany obchodzi kolegę, który już strzela
     GAP   — odstęp od swoich (× ślad z FOOT); od wroga zostaje mniejszy, żeby broń sięgała */
export const LOOSE = { P:0.86, D:80, E:0.90, HALF:0.92, SIDE:0.7, GAP:1.7 };
// Pasmo walki: jak daleko ZA LINIĄ trzymana jednostka podejdzie, by dosięgnąć
// wroga strzałem, zamiast stać jak słup pod ostrzałem dłuższego zasięgu. Kryje
// zwarcie z pancernymi (czołg 54, kolos 66 px), ale NIE pozwala gonić kitera
// (rkt 99, arty 175) przez całe pole — poza pasmem jednostka trzyma linię.
export const ENGAGE_BAND = 125;
// STREFA TRZYMANIA za linią: min + px na każdą Twoją jednostkę, z sufitem.
// 100 jednostek → 180 px; garstka → 40 px (szyk dalej czyta się jak linia).
export const HOLD_MIN = 30, HOLD_PER = 1.5, HOLD_MAX = 180;
export const BACK_MUL  = 0.4;
export const CONTACT = 125;
export const SEEN_HOLD = 2;
export const NOUP = ['lab','silo'];
// klasy dla osobnych ulepszeń gracza (karty): żołnierze vs opancerzeni
/* KONTRY — jedno źródło prawdy dla walki i dla interfejsu. `strong` w tabeli U
   daje ×COUNTER; to samo pole karmi ikony na kaflach i w planie szturmu, więc
   interfejs nie może obiecać kontry, której walka nie liczy.                  */
export const fighters = () => Object.keys(U).filter(k => !U[k].cargo && !U[k].run);
export const beats = t => ((U[t] && U[t].strong) || []).filter(k => !U[k].run);
export const fears = t => fighters().filter(k => beats(k).includes(t));
// budynek: produkcyjny dziedziczy kontry swojej jednostki; obrona stała z `ap`
// bije pancerz, a bez `ap` tylko to, co pancerza nie ma (pancerz zjada jej serie)
export const bBeats = b => { const d = B[b]; if (!d) return [];
  if (d.unit) return beats(d.unit);
  if (!d.atk || b === 'hq') return [];
  return fighters().filter(k => d.atk.ap ? !!U[k].arm : !U[k].arm); };
export const isSoldier = t => t==='inf' || t==='rkt' || t==='snip' || t==='ogn' || t==='med';
// czym da się trafić w śmigłowiec: broń ręczna, rakiety i lekkie działka; armaty czołgów i haubice nie sięgają
export const hitsAir = t => t==='inf' || t==='rkt' || t==='snip' || t==='lazik' || t==='heli';
export const isArmored = t => t==='tank' || t==='kolos';

// --- budynki wroga (skład fali) ---
export const EB = {
  barracks:{name:'Barak',        unit:'inf',  count:1},
  rocket:  {name:'Wyrzutnia',    unit:'rkt',  count:1},
  workshop:{name:'Warsztat',     unit:'lazik',count:1},
  factory: {name:'Fabryka',      unit:'tank', count:1},
  arty:    {name:'Bateria dział', unit:'arty', count:1, desc:'Odłamki ranią trzy cele. Strzela z daleka, z bliska jest bezbronna.'},
  heavy:   {name:'Ciężka fabryka', unit:'kolos',count:1},
};
// Pierwsze TRZY budynki każdej doktryny to baraki: początek partii ma być walką piechoty
// o mini-sztaby. Pojazdy i artyleria wchodzą od 4. budynku (~fala 5), gdy gracz ma już
// ekonomię i czym odpowiedzieć. Charakter doktryny zostaje — zmienia się tylko moment.
export const DOCTRINES = [
  { name:'Czerwona fala', tag:'Masa piechoty. Zaleją Cię liczbą.',
    hint:'Czołgi i gniazda KM koszą piechotę.',
    start:['barracks','barracks'],
    order:[['barracks'],['barracks'],['barracks'],['rocket'],['barracks'],
           ['barracks'],['factory'],['barracks'],['barracks'],['rocket'],
           ['barracks'],['factory'],['barracks'],['barracks'],['heavy']],
    late:['barracks','barracks','rocket','factory'] },
  { name:'Stalowa pięść', tag:'Doktryna pancerna. Czołgi od piątej fali.',
    hint:'Bez rakiet nie przebijesz pancerza.',
    start:['barracks'],
    order:[['barracks'],['barracks'],['barracks'],['factory'],['factory'],
           ['barracks'],['factory'],['factory'],['heavy'],['factory'],
           ['barracks'],['heavy'],['factory'],['factory'],['heavy']],
    late:['factory','heavy','workshop','barracks'] },
  { name:'Grad', tag:'Artyleria. Rozbiorą Cię z daleka.',
    hint:'Odłamki koszą zbite grupy. Łaziki dopadną baterie.',
    start:['barracks'],
    order:[['barracks'],['barracks'],['barracks'],['rocket'],['arty'],
           ['arty'],['workshop'],['barracks'],['arty'],['rocket'],
           ['workshop'],['arty'],['rocket'],['factory'],['heavy']],
    late:['arty','rocket','workshop','barracks'] },
];

// --- migawki do resetu (karty mutują U/B; bez tego statystyki przeciekają między runami) ---
const U0 = JSON.parse(JSON.stringify(U));
const B0 = JSON.parse(JSON.stringify(B));
export function resetTables(){
  for (const k in U0){ for (const f in U[k]) delete U[k][f]; Object.assign(U[k], U0[k]); }
  for (const k in B0){ for (const f in B[k]) delete B[k][f]; Object.assign(B[k], JSON.parse(JSON.stringify(B0[k]))); }   // głęboko: tuneWar rusza zagnieżdżone `atk`
  BAL.ORE_MAX=650; BAL.CLEAR_SALV=0.4; BAL.HQ_STEP=0.07; BAL.EBUILD_EVERY=0.85;
}

// --- czyste helpery siatki (bez stanu) ---
export const fpOf = t => B[t].fp;
export function cellsOf(t,c,r){
  const [w,h]=fpOf(t), out=[];
  for (let rr=r; rr<r+h; rr++) for (let cc=c; cc<c+w; cc++) out.push([cc,rr]);
  return out;
}
export function ringOf(t,c,r){
  const [w,h]=fpOf(t), out=[];
  for (let rr=r-1; rr<=r+h; rr++) for (let cc=c-1; cc<=c+w; cc++){
    if (rr>=r&&rr<r+h&&cc>=c&&cc<c+w) continue;
    if (rr<0||rr>=ROWS||cc<0||cc>=COLS) continue;
    out.push([cc,rr]);
  }
  return out;
}
// „ciężki" = kara do prędkości odwrotu (BACK_MUL): czołg/kolos/arty nie kitują.
// `light` wyłącza tę karę mimo pancerza — łazik jest opancerzony, ale wciąż to
// szybki wóz rozpoznawczy, który MA móc odskoczyć (kit łowcy artylerii).
export const isHeavy = d => !d.light && !!(d.arm || d.minR);
/* Polska liczba mnoga: 1 → forma pojedyncza, 2–4 → „few", reszta → „many",
   z wyjątkiem 12–14, które idą jak „many". Bez tego panel celu pisał
   „utrzymaj 2 dróg przez 4 fal", co czyta się jak tłumaczenie maszynowe.     */
export function pl(n, one, few, many){
  if (n === 1) return one;
  const d = n % 10, s = n % 100;
  return (d >= 2 && d <= 4 && !(s >= 12 && s <= 14)) ? few : many;
}
export const plObj = n => pl(n, 'budynek', 'budynki', 'budynków');
export function cellAt(px,py){
  const c=Math.floor((px-BASE_X)/CELL), r=Math.floor((py-BASE_Y)/CELL);
  return (c>=0&&c<COLS&&r>=0&&r<ROWS)?{c,r}:null;
}
