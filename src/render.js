/* =========================================================================
   FRONT — render świata na PixiJS + kamera (przewijanie / pinch-zoom).
   Pole rysuje Pixi; HUD jest w DOM (hud.js).

   Grafikę RYSUJE KOD (paint.js, ground.js) — budynki, jednostki, bastion,
   teren — a noc, okna i pożary robi mapa światła (light.js) z efektami
   (vfx.js). Plik PNG wpisany w assets.js dalej wygrywa z rysunkiem z kodu.

   Scena ma trzy piętra, bo nie wszystko wolno przyciemniać:
     worldRoot  — to, co OŚWIETLANE: teren, budynki, jednostki, dym
     (mapa światła mnożona przez piętro wyżej)
     glowRoot   — to, co ŚWIECI: okna, smugi, ogień, iskry (addytywnie)
     overRoot   — INFORMACJA: paski zdrowia, etykiety, siatka, linie rozkazów
   Informacja nie może gasnąć razem z nocą — pasek zdrowia w cieniu byłby
   nieczytelny dokładnie wtedy, kiedy jest potrzebny.
   ========================================================================= */

import * as PIXI from '../vendor/pixi.min.mjs';
import {
  CO, U, B, BASE_X, BASE_Y, CELL, COLS, ROWS, BASE_R, LANE_Y, BAS_X,
  STANCES, CAP_R, ORE_SIP, BAL, clamp, ringOf, cellAt, GRID_MAX_COLS, GRID_MAX_ROWS,
  corridorHalf, shapeId, fieldX1,
  roadY, roadHalf, roadCount, roadName, splitX, mergeX, fieldHalf, sectKind, ROAD_GAP, ROAD_W,
  FRONT_MAX
} from './config.js';
import { S, SECT, lineX } from './state.js';
import { buildTex, unitSheet, tex, tileTex, markTex, hasTiles, decorTex, hasDecor } from './assets.js';
import { shellMark } from './sim.js';
import { radarLvl, canUp, maxLvl, fits, canMove, fitsMoved, moveCost } from './buildings.js';
import { eTerrCtrl } from './sectors.js';
import { bEff, eHoldX, wavePlan } from './enemy.js';
import { hash2, vnoise, buildingArt, unitArt, bastionArt, outpostArt, oreArt, harvTex, texSource, TD } from './paint.js';
import { paintGround, paintPlaza } from './ground.js';
import { FX, initLight, beginLights, endLights, light, halo, spark } from './light.js';
import { initVfx, clearVfx, vfxStep, vfxDraw, puff, burn, fireAt } from './vfx.js';

export const app = new PIXI.Application();
// Prostokąt świata — LICZONY PER MISJA (measureWorld), nie stała. Mapa jest
// dużo większa od ekranu; to jest obszar, po którym kamera się przewija.
export const WV = { x:0, y:0, w:1170, h:356 };
export const cam = { zoom:1, min:0.2, max:3, panX:0, panY:0,
                     // 'front' = jedź za linią styku · 'base' = trzymaj bazę
                     // '' = wolne przewijanie (ustawia się samo po chwyceniu pola)
                     follow:'front', _init:false };

const TEAM_P = 0xa3c9ff, TEAM_E = 0xff6f5c;   // zabarwienie arkuszy Z PLIKU (rysunek z kodu ma barwy w palecie)
let worldRoot, glowRoot, overRoot;
// oświetlane
let groundLayer, plazaLayer, gGround, decalLayer, buildLayer, harvLayer, bastionLayer, deathLayer, unitLayer, smokeLayer;
// świecące (addytywne)
let emisLayer, fireLayer, gGlow;
// informacja (bez światła)
let gWorld, worldText, buildUi, gUnit, gOver, ghostG;
let groundKey = '', procKey = '', plazaKey = '';
let bastionView=null;
const now = () => performance.now();
const add = (parent, child) => { parent.addChild(child); return child; };

export async function initPixi(){
  await app.init({ background: '#06080a', antialias:false, resizeTo:window,
                   resolution: Math.min(2, window.devicePixelRatio||1), autoDensity:true });
  document.getElementById('stage').appendChild(app.canvas);
  const L = initLight(app);

  worldRoot   = add(app.stage, new PIXI.Container());
  groundLayer = add(worldRoot, new PIXI.Container());   // teren pod wszystkim
  plazaLayer  = add(worldRoot, new PIXI.Container());   // betonowy plac bazy
  gGround     = add(worldRoot, new PIXI.Graphics());    // ruda, ślady po poległych
  decalLayer  = add(worldRoot, new PIXI.Container());   // osmalenia po wybuchach
  buildLayer  = add(worldRoot, new PIXI.Container());   buildLayer.sortableChildren = true;
  harvLayer   = add(worldRoot, new PIXI.Container());   // harvestery nad budynkami
  bastionLayer= add(worldRoot, new PIXI.Container());
  deathLayer  = add(worldRoot, new PIXI.Container());   // ginące ciała pod żywymi
  unitLayer   = add(worldRoot, new PIXI.Container());   unitLayer.sortableChildren = true;
  smokeLayer  = add(worldRoot, new PIXI.Container());   // dym NAD jednostkami, oświetlany pożarem

  if (FX.light) app.stage.addChild(L.lightSpr);         // mapa światła × świat

  glowRoot  = add(app.stage, new PIXI.Container());
  emisLayer = add(glowRoot, new PIXI.Container());      // okna i lampy budynków
  glowRoot.addChild(L.haloRoot);                        // poświaty i iskry
  fireLayer = add(glowRoot, new PIXI.Container());      // języki ognia
  gGlow     = add(glowRoot, new PIXI.Graphics());       gGlow.blendMode = 'add';   // smugi, pociski, odpryski

  overRoot  = add(app.stage, new PIXI.Container());
  gWorld    = add(overRoot, new PIXI.Graphics());
  worldText = add(overRoot, new PIXI.Container());
  buildUi   = add(overRoot, new PIXI.Container());
  gUnit     = add(overRoot, new PIXI.Graphics());       // paski zdrowia i kontakty radarowe
  gOver     = add(overRoot, new PIXI.Graphics());
  ghostG    = add(overRoot, new PIXI.Graphics());

  if (FX.grain) app.stage.addChild(L.grain);

  initVfx({ smoke: smokeLayer, fire: fireLayer, decal: decalLayer });
  resizeCam();
  window.addEventListener('resize', resizeCam);
}

/* ------------------------------ KAFLE Z PLIKU ----------------------------
   Ścieżka dla arkusza od grafika (TILESETS w assets.js). Domyślnie nieużywana:
   bez pliku teren maluje kod (ground.js), patrz buildGround niżej.           */
/* Jak daleko od NAJBLIŻSZEGO traktu, w jego własnych połówkach szerokości:
   0 = oś, 1 = krawędź przejezdnego pola, dalej pobocze. Liczone po drogach,
   więc przy rozwidleniu każda ma własne otoczenie, a nie jedno wspólne.      */
function trackT(x, y){
  const END=fieldEnd(), x0=splitX(), x1=Math.min(mergeX(), END);
  const xc = Math.max(BASE_R, Math.min(END, x));
  let best = Infinity;
  const one = (cy, half) => { const d = Math.abs(y-cy)/Math.max(1, half); if (d<best) best=d; };
  if (!isFinite(x0) || roadCount()<2 || xc<x0 || xc>x1) one(AXIS(), corridorHalf(xc));
  else for (let i=0;i<roadCount();i++) one(roadY(i,xc), roadHalf(xc));
  if (x > END) best += (x-END)/300;            // za bastionem teren zarasta
  return best;
}

/* Jak daleko od OSI POLA w jego własnej połowie wysokości: 0 w osi, 1 na brzegu.
   Druga miara obok trackT, bo obie odpowiadają za co innego. trackT liczy
   w połówkach szerokości traktu — przy brzegu pola dochodzi do 4 i wszystko
   powyżej korytarza wychodziło lasem, w równych poziomych pasach. outerT skaluje
   się do CAŁEGO pola, więc trawa i las mają gdzie się rozłożyć.               */
function outerT(y){ return Math.abs(y - AXIS()) / Math.max(1, fieldHalf()); }

/* Rodzaj gruntu w danej kratce.

   TRAKT NIE JEST OSOBNĄ WARSTWĄ. Wcześniej ziemia szła jako pas przycięty maską
   do wielokąta korytarza — i było widać jego krawędź, ostrą jak wycinana nożem.
   Teraz o gruncie decyduje ODLEGŁOŚĆ OD OSI zaburzona szumem: ubita ziemia
   przechodzi w zarośla, te w trawę, a trawa w las. Granicy nie widać, bo jej
   nie ma — jest strefa przejścia szerokości kilku kafli.

   Szum jest z interpolacją (vnoise), bo `hash(gx>>2, gy>>2)` dawał kępy
   w postaci KWADRATÓW 4×4 z twardą krawędzią: na polu widać było szachownicę
   lasu i trawy, a nie las. Skały idą własnym kanałem, żeby nie siadały zawsze
   na obrzeżu lasu.                                                            */
function groundSet(gx, gy, T){
  const x = gx*T + T/2, y = gy*T + T/2;
  // Drobna oktawa ma STRZĘPIĆ brzegi stref, nie przerzucać typu z kratki na kratkę —
  // przy większej wadze trawa i zarośla migotały na przemian i wracała szachownica.
  const n = vnoise(gx/6.5, gy/6.5)*0.82 + vnoise(gx/2.6, gy/2.6)*0.18 - 0.5;
  if (trackT(x, y) + n*0.85 < 0.95) return 'ziemia';        // ubity trakt
  /* ŚRODEK POLA MA BYĆ GŁADKI. Zarośla, skały i las to kafle-scenki: ułożone
     przez całe pobocze robią papkę, w której nie widać ani jednostek, ani
     terenu. Trzymamy je na obrzeżu, a to, co ma przyciągać oko bliżej walki,
     kładzie warstwa ozdób — pojedynczymi obiektami na czystej trawie. Głazy
     przestały być gruntem i są dziś obiektem (decor 'glaz'), więc środek pola
     obsługuje JEDEN zestaw: sąsiedztwo dwóch różnych gruntów samo w sobie
     rysuje granicę kratki, choćby oba były bez szwów.                        */
  const v = outerT(y) + n*0.80;
  if (v < 0.84) return 'trawa';                             // środek pola: JEDEN grunt
  if (v < 0.96) return 'krzaki';                            // pas przejściowy pod las
  // Rama pola: skalne obrzeże przeplatane drzewostanem. Różnica tonu czyta się
  // tu jako urozmaicenie terenu, a nie jako krata — bo jest na skraju, nie pod walką.
  return vnoise(gx/5.0 + 91, gy/5.0 + 57) > 0.58 ? 'kamien' : 'las';
}

function buildGroundTiles(){
  const key = (S.mission?S.mission.id:'-')+'|'+shapeId()+'|'+COLS+'x'+ROWS+'|'+fieldEnd()
            + '|' + Math.round(WV.x)+','+Math.round(WV.y)+','+Math.round(WV.w)+','+Math.round(WV.h)
            + '|' + Math.round(BASE_X)+','+Math.round(BASE_Y);   // siatka kotwiczy się do korytarza, więc jej pozycja też jest zmienna
  if (key === groundKey) return;
  groundKey = key;
  groundLayer.removeChildren().forEach(c=>c.destroy());
  if (!hasTiles('ziemia')) return;

  const T = CELL;                                  // kafel rysowany w skali kratki bazy
  /* Kafel kładziony jest z OBROTEM I ODBICIEM dobranym po pozycji. Bez tego
     dziewięć wariantów w równym rytmie 52 px daje rozpoznawalny deseń — oko
     wyłapuje powtarzającą się sylwetkę kępy i pole znowu czyta się jako krata,
     choć tony krawędzi już się zgadzają. Osiem ułożeń z tych samych dziewięciu
     kafli to 72 różne widoki za darmo. Krawędzie są ujednolicone w kafle.py,
     więc obrót nie psuje styków.                                            */
  const put = (t, x, y, turn=true) => {
    const sp = new PIXI.Sprite(t);
    sp.width = T; sp.height = T;
    if (turn){
      const h = hash2(Math.round(x/T)*7, Math.round(y/T)*13);
      sp.anchor.set(0.5);
      sp.x = x + T/2; sp.y = y + T/2;
      sp.rotation = (h & 3) * Math.PI/2;
      if (h & 4) sp.scale.x = -sp.scale.x;
    } else { sp.x = x; sp.y = y; }
    groundLayer.addChild(sp); return sp;
  };

  // 1) TEREN — cała obwiednia świata z zapasem jednego kafla, żeby przy odjeździe
  //    kamery nie było widać, gdzie mapa się urywa.
  const gx0 = Math.floor((WV.x - T) / T), gx1 = Math.ceil((WV.x + WV.w + T) / T);
  const gy0 = Math.floor((WV.y - T) / T), gy1 = Math.ceil((WV.y + WV.h + T) / T);
  for (let gy = gy0; gy <= gy1; gy++)
    for (let gx = gx0; gx <= gx1; gx++)
      put(tileTex(groundSet(gx, gy, T), gx, gy), gx*T, gy*T);

  /* 2) ŚLADY WALKI — leje, wraki i pożary rozsypane po trakcie, gęściej im bliżej
     bastionu. To one mówią, że tędy się już przetaczało; bez nich pole jest równą
     płachtą ziemi na całej długości. Rozstawiane po tej samej kratce co grunt,
     więc wracają w to samo miejsce po powrocie z menu.                        */
  const marks = [markTex('lej'), markTex('wrak'), markTex('ogien')].filter(Boolean);
  if (marks.length){
    const END = fieldEnd();
    for (let gy = gy0; gy <= gy1; gy++){
      for (let gx = gx0; gx <= gx1; gx++){
        const x = gx*T + T/2, y = gy*T + T/2;
        if (x < BASE_R + 3*T || x > END) continue;         // nie zaśmiecaj wyjścia z bazy
        if (trackT(x, y) > 0.80) continue;                 // znacznik ma leżeć NA trakcie
        const far = Math.min(1, (x - BASE_R) / Math.max(1, END - BASE_R));
        const h = hash2(gx, gy*31 + 5);
        if ((h % 100) >= 4 + 13*far) continue;             // rzadko z przodu, gęsto przy bastionie
        const sp = put(marks[(h >>> 9) % marks.length], gx*T, gy*T, false);
        sp.alpha = 0.92;
      }
    }
  }

  /* 3) OZDOBY — krzaki i głazy na poboczu, zapory i złom na trakcie.

     Rozstawiane POJEDYNCZO, nie kaflowane: każdy obiekt dostaje własną skalę,
     przesunięcie wewnątrz kratki i odbicie. Dzięki temu nie układają się
     w rytm siatki, a pole zyskuje to, czego gładki grunt dać nie może —
     punkty zaczepienia dla oka. Wszystko po tej samej funkcji mieszającej co
     grunt, więc wracają na swoje miejsce po powrocie z menu.                  */
  if (hasDecor('krzak') || hasDecor('zapora')){
    const END = fieldEnd();
    const baseL = BASE_X - T, baseR = BASE_X + COLS*T + T;
    const baseT = BASE_Y - T, baseB = BASE_Y + ROWS*T + T;
    for (let gy = gy0; gy <= gy1; gy++){
      for (let gx = gx0; gx <= gx1; gx++){
        const x = gx*T, y = gy*T, cx = x + T/2, cy = y + T/2;
        if (cx > baseL && cx < baseR && cy > baseT && cy < baseB) continue;   // plac zostaje pusty
        const h = hash2(gx*3 + 11, gy*5 + 29);
        const onTrack = trackT(cx, cy) < 1.0;
        let kind, chance;
        if (onTrack){
          if (cx < BASE_R + 2*T || cx > END) continue;
          const far = Math.min(1, (cx - BASE_R) / Math.max(1, END - BASE_R));
          chance = 4 + 12*far;                      // im bliżej bastionu, tym więcej śladów
          kind = (h & 1) ? 'zapora' : 'zlom';
        } else {
          const v = outerT(cy);
          chance = 16 + 30*Math.min(1, v);          // pobocze gęstnieje ku ramie
          kind = ((h >>> 3) % 3) ? 'krzak' : 'glaz';
        }
        if ((h % 100) >= chance) continue;
        const t = decorTex(kind, (h >>> 7) % 8);
        if (!t) continue;
        const sp = new PIXI.Sprite(t);
        const sz = T * (0.60 + ((h >>> 11) % 100)/100 * 0.55);
        sp.width = sz; sp.height = sz;
        sp.anchor.set(0.5);
        sp.x = cx + (((h >>> 17) % 100)/100 - 0.5) * T * 0.55;
        sp.y = cy + (((h >>> 23) % 100)/100 - 0.5) * T * 0.55;
        if (h & 2) sp.scale.x = -sp.scale.x;         // odbicie, ale NIE obrót: obiekt ma pion
        groundLayer.addChild(sp);
      }
    }
  }

  // 4) BAZA — betonowy plac pod siatką, na wierzchu terenu
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++)
    put(tileTex('skala', c+900, r+900), BASE_X + c*T, BASE_Y + r*T, false);
}


/* ------------------------------ TEREN Z KODU -----------------------------
   Budowany RAZ na misję (klucz: misja + kształt + obwiednia świata), nie co
   klatkę. Plac bazy ma własny klucz, bo siatka rośnie w trakcie kampanii —
   wtedy przemalowujemy mały plac, a nie całą mapę.                          */
const GROUND_M = 150;                 // zapas dookoła świata, gasnący w czerń
function dropLayer(layer){ layer.removeChildren().forEach(c => c.destroy({ texture:true, textureSource:true })); }
function canvasSprite(canvas, x, y, layer){
  const sp = new PIXI.Sprite(new PIXI.Texture({ source: texSource(canvas, false) })); sp.x = x; sp.y = y; layer.addChild(sp); return sp;
}
function buildGround(){
  if (hasTiles('ziemia')){ procKey = plazaKey = ''; return buildGroundTiles(); }
  const key = (S.mission?S.mission.id:'-')+'|'+shapeId()+'|'+fieldEnd()
            + '|' + Math.round(WV.x)+','+Math.round(WV.y)+','+Math.round(WV.w)+','+Math.round(WV.h);
  if (key !== procKey){
    procKey = key; groundKey = '';
    dropLayer(groundLayer);
    const t0 = now();
    // plac liczony na NAJWIĘKSZĄ siatkę: okolica bazy zostaje czysta, zanim baza urośnie
    const yard = { x: BASE_R - GRID_MAX_COLS*CELL, y: LANE_Y - GRID_MAX_ROWS*CELL/2, w: GRID_MAX_COLS*CELL, h: GRID_MAX_ROWS*CELL };
    const chunks = paintGround({ x:WV.x, y:WV.y, w:WV.w, h:WV.h, margin:GROUND_M, trackT, outerT,
                                 startX:BASE_R, endX:fieldEnd(), yard });
    for (const ch of chunks) canvasSprite(ch.canvas, ch.x, ch.y, groundLayer);
    if (location.search.includes('debug')) console.log('[teren] '+chunks.length+' płócien, '+Math.round(now()-t0)+' ms');
  }
  const pkey = COLS+'x'+ROWS+'|'+Math.round(BASE_X)+','+Math.round(BASE_Y);
  if (pkey !== plazaKey){
    plazaKey = pkey;
    dropLayer(plazaLayer);
    const p = paintPlaza(COLS, ROWS);
    canvasSprite(p.canvas, BASE_X - p.pad, BASE_Y - p.pad, plazaLayer);
  }
}

/* ================================= KAMERA ================================
   Mapa jest DUŻO WIĘKSZA OD EKRANU i przewijana. To zmienia rolę kamery:
   dawniej dobierała zoom tak, by ZMIEŚCIĆ CAŁE POLE — co przy polu 3 200 px
   znaczyłoby, że jednostki mają kilka pikseli i nic nie widać.

   Teraz kamera jest OKNEM:
     · domyślny zoom wypełnia pasmo W PIONIE (cały korytarz widać od góry
       do dołu), a w poziomie się przewija — to jest „zoom taktyczny",
     · zoom OUT sięga do całego pola (cam.min), żeby dało się rzucić okiem
       na całość, ale to jest wybór gracza, nie stan domyślny,
     · kamera SAMA JEDZIE ZA FRONTEM (cam.follow), bo na dużej mapie gracz
       inaczej gubi walkę; chwycenie pola przełącza ją w tryb wolny,
       a przyciski ⌖ FRONT / ⌂ BAZA wracają do prowadzenia.

   Bez prowadzenia kamery duża mapa jest karą, nie funkcją: baza jest po lewej,
   walka po prawej, a gracz musiałby przewijać w tę i we w tę przy każdej fali. */
/* Pasmo, w którym mieszka pole walki. MIERZONE Z DOM, nie zgadywane liczbami:
   HUD zawija się inaczej na każdej szerokości (na telefonie pasek górny bierze
   dwa wiersze), a zgadywane 96/66 px raz było za mało, raz za dużo — panele
   nachodziły na siebie i na pole. Górna granica to spód paska górnego, dolna
   to szczyt dolnego stosu (minimapa → suwak → pasek budowy).                  */
function bandRect(){
  const sw=app.screen.width, sh=app.screen.height;
  const tb=document.getElementById('topbar'), mm=document.getElementById('minimap');
  const top  = (tb && tb.offsetHeight ? tb.offsetHeight : 66) + 4;
  const botY = (mm && mm.offsetTop ? mm.offsetTop - 8 : sh - 180);
  return { sw, sh, top, bandH: Math.max(60, botY - top) };
}
// prawa krawędź świata (koniec korytarza + margines na przyczółek)
export const fieldEnd = () => fieldX1() + 60;

// Zmierz prostokąt świata bieżącej misji: baza + korytarz + marginesy.
// Korytarz bywa wyższy niż siatka bazy (trzy tory) albo niższy (jeden tor),
// więc bierzemy obwiednię obu.
function measureWorld(){
  const fh = fieldHalf();
  const top = Math.min(BASE_Y - 28, LANE_Y - fh - 44);
  const bot = Math.max(BASE_Y + ROWS*CELL + 28, LANE_Y + fh + 44);
  WV.x = BASE_X - 28;
  WV.y = top;
  /* MISJA BEZ FAL KOŃCZY ŚWIAT ZARAZ ZA BAZĄ. W misji 1 korytarz jest pusty
     i nic z niego nie przyjdzie, więc pozwalanie kamerze jechać przez 1300 px
     czerni to zapraszanie do szukania czegoś, czego nie ma. Świat kończy się
     kawałek za drutem — do odjazdu na front (outroStep) i tak liczymy zEnd
     osobno, więc finał misji dalej pokazuje całe pole.                       */
  const plan = wavePlan();
  const pusto = plan && plan.length === 0 && !S.outro;   // w odjeździe świat wraca pełny
  // Za bastionem jest ZAPLECZE: twierdza ma czworobok murów i kominy, a nie
  // samą fasadę na krawędzi mapy — kamera musi mieć gdzie za nią zajrzeć.
  const kraniec = pusto ? BASE_R + 140 : fieldEnd() + 200;
  WV.w = Math.max(400, kraniec - WV.x);
  WV.h = Math.max(200, bot - top);
}

// Ile świata ma być widać w POZIOMIE na starcie. Na szerokim ekranie zoom
// ogranicza wysokość korytarza (widać go całego), ale na telefonie samo
// „wypełnij pasmo w pionie" dawało 380 px świata na ekranie — 10% mapy, czyli
// gracz nie widzi nawet sąsiedniego toru. Wtedy wygrywa szerokość.
const TAC_W = 1150;
export function resizeCam(){
  measureWorld();
  const {sw, bandH}=bandRect();
  const zFill = bandH / WV.h;                  // cały świat w pionie
  const zAll  = Math.min(sw / WV.w, zFill);    // całe pole na ekranie (na dużej mapie: mało)
  // Zoom domyślny: Twoja droga i ZAPOWIEDŹ sąsiednich. Pokazywanie wszystkich
  // trzech naraz (zFill) robi z jednostek piksele, a pokazywanie jednej odcina
  // informację, że obok toczy się druga walka.
  const zRoad = roadCount()>1 ? bandH / (ROAD_GAP*1.8 + ROAD_W) : zFill;
  cam.min = Math.min(zAll * 0.85, zFill);
  cam.max = Math.max(zFill * 2.8, 2.2);
  // `camBase` — misja bez pola do oglądania (misja 1 to sama rozbudowa bazy).
  // Domyślny zoom liczony pod korytarz zostawiał trzy czwarte ekranu pustego.
  const zBase = bandH / (ROWS*CELL * 1.55);
  if (!cam._init){ cam.zoom = S.camBase ? zBase : Math.min(zRoad, sw / TAC_W); cam._init=true; }
  cam.zoom = clamp(cam.zoom, cam.min, cam.max);
  clampCam();
}
export function clampCam(){
  const {sw, top, bandH}=bandRect();
  cam.zoom = clamp(cam.zoom, cam.min, cam.max);
  const cw=WV.w*cam.zoom, ch=WV.h*cam.zoom;
  if (cw<=sw) cam.panX = (sw-cw)/2 - WV.x*cam.zoom;
  else cam.panX = clamp(cam.panX, sw-cw-WV.x*cam.zoom, -WV.x*cam.zoom);
  if (ch<=bandH) cam.panY = top + (bandH-ch)/2 - WV.y*cam.zoom;
  else cam.panY = clamp(cam.panY, top+bandH-ch-WV.y*cam.zoom, top-WV.y*cam.zoom);
}

// Punkt, na którym kamera ma się trzymać w trybie prowadzonym.
function followPoint(){
  if (cam.follow==='base') return { x: BASE_X + COLS*CELL/2, y: BASE_Y + ROWS*CELL/2 };
  // Gdy gracz skupił armię na JEDNEJ drodze, kamera jedzie TĄ drogą. „Całość na
  // górną" jest wtedy jednym rozkazem, a nie rozkazem plus szukaniem jej wzrokiem.
  const r = (S.laneOrder != null && S.laneOrder >= 0) ? S.laneOrder : -1;
  return { x: S.frontX, y: r >= 0 ? roadY(r, S.frontX) : LANE_Y };
}
// Prowadzenie kamery — wygładzone, żeby front „niósł" widok, a nie szarpał nim.
function updateCam(dt){
  if (!cam.follow) return;
  const {sw, top, bandH}=bandRect();
  const p = followPoint();
  const k = Math.min(1, dt*3.2);
  cam.panX += ((sw/2 - p.x*cam.zoom) - cam.panX) * k;
  cam.panY += ((top + bandH/2 - p.y*cam.zoom) - cam.panY) * k;
  clampCam();
}
// wywoływane z input.js: chwycenie pola przerywa prowadzenie
export function freeCam(){ cam.follow=''; }
export function setFollow(mode){
  cam.follow = mode;
  if (mode){                      // skok bez animacji, żeby przycisk działał od razu
    const {sw, top, bandH}=bandRect();
    const p = followPoint();
    cam.panX = sw/2 - p.x*cam.zoom;
    cam.panY = top + bandH/2 - p.y*cam.zoom;
    clampCam();
  }
}
/* Nowa misja = nowe pole: przelicz zoom i patrz NA BAZĘ.
   Na dużej mapie to nie kosmetyka: przed pierwszą falą gracz nic nie robi poza
   budowaniem, a buduje w bazie — kamera ustawiona na front pokazywałaby wtedy
   pusty kawałek korytarza, a siatkę trzymałaby za ekranem. Na pierwszej fali
   kamera sama przechodzi na front (autoFollowFront), o ile gracz nie wziął jej
   w swoje ręce. */
export function fitCam(keepZoom){
  // keepZoom — przejście MIĘDZY misjami: plansza rośnie, ale widok nie skacze.
  // Przy wejściu z menu zoom liczy się od zera, bo pole może być inne o rząd.
  if (!keepZoom) cam._init=false;
  resizeCam();
  setFollow('base');
}
// Woła sim przy pierwszej fali. Nie nadpisuje decyzji gracza: jeśli sam przewinął
// pole albo wybrał ⌂ BAZA po starcie, zostaje jak chciał.
export function autoFollowFront(){ if (cam.follow==='base') setFollow('front'); }

/* --------------------------- ODJAZD NA FRONT -----------------------------
   Misja 1 pokazuje samą bazę, bo tylko o niej jest. Kiedy cel pada, kamera
   ODJEŻDŻA i odsłania korytarz: nagroda za tutorial jest widokiem tego, po co
   to wszystko było, a nie okienkiem z oceną. p to 0..1 postępu odjazdu.      */
let outroZ0 = null;
export function outroStep(p){
  const {sw, top, bandH}=bandRect();
  // Świat w misji bez fal kończy się zaraz za bazą — na czas odjazdu trzeba go
  // przeliczyć na pełny, inaczej clampCam trzyma kamerę przy drucie.
  if (outroZ0 == null){ outroZ0 = cam.zoom; cam.follow=''; measureWorld(); }
  const zEnd = Math.min(bandH / WV.h, sw / TAC_W);
  const e = p*p*(3-2*p);                                   // smoothstep — bez szarpnięcia
  cam.zoom = outroZ0 + (zEnd - outroZ0) * e;
  const fx = BASE_X + COLS*CELL/2, fy = BASE_Y + ROWS*CELL/2;
  const tx = Math.min(FRONT_MAX, BASE_R + (BAS_X - BASE_R) * 0.45);
  const px = fx + (tx - fx) * e, py = fy + (LANE_Y - fy) * e;
  cam.panX = sw/2 - px*cam.zoom;
  cam.panY = top + bandH/2 - py*cam.zoom;
  clampCam();
  if (p >= 1) outroZ0 = null;
}
// dla minimapy: widoczny wycinek świata w px świata
export function viewport(){
  const {sw, top, bandH}=bandRect();
  return { x:(0-cam.panX)/cam.zoom, y:(top-cam.panY)/cam.zoom,
           w:sw/cam.zoom, h:bandH/cam.zoom };
}
// przewiń tak, by dany punkt świata był na środku (klik w minimapę)
export function panTo(wx, wy){
  const {sw, top, bandH}=bandRect();
  cam.follow='';
  cam.panX = sw/2 - wx*cam.zoom;
  if (wy != null) cam.panY = top + bandH/2 - wy*cam.zoom;
  clampCam();
}
function applyCam(){
  let sx=0, sy=0;
  if (S.shake>0){ sx=(Math.random()-0.5)*S.shake; sy=(Math.random()-0.5)*S.shake; }
  // trzy piętra sceny jadą razem: świat, świecenie i informacja
  for (const r of [worldRoot, glowRoot, overRoot]){ r.scale.set(cam.zoom); r.x = cam.panX + sx; r.y = cam.panY + sy; }
}
export function screenToWorld(px,py){
  return { x:(px - worldRoot.x)/cam.zoom, y:(py - worldRoot.y)/cam.zoom };
}

/* --------------------------- pula tekstów świata ------------------------- */
const wtPool=[]; let wtN=0;
function wtBegin(){ wtN=0; }
function wt(str,x,y,size,color,o={}){
  let t=wtPool[wtN];
  if (!t){ t=new PIXI.Text({text:'',style:{fontFamily:'monospace',fontSize:size,fill:color}});
           worldText.addChild(t); wtPool.push(t); }
  const st=t.style;
  if (st.fontSize!==size) st.fontSize=size;
  const f = o.bold?'700':'400'; if (st.fontWeight!==f) st.fontWeight=f;
  if (st.fill!==color) st.fill=color;
  if (t.text!==str) t.text=str;
  t.anchor.set(o.ax==null?0.5:o.ax, o.ay==null?0.5:o.ay);
  t.x=x; t.y=y; t.alpha=o.alpha==null?1:o.alpha; t.visible=true; t.rotation=o.rot||0;
  wtN++;
}
function wtEnd(){ for(let i=wtN;i<wtPool.length;i++) wtPool[i].visible=false; }

/* ------------------------ świat: siatka/sektory/linie -------------------- */
function dashV(g,x,y0,y1,color,alpha){
  for (let y=y0;y<y1;y+=12){ g.moveTo(x,y).lineTo(x,Math.min(y1,y+6)); }
  g.stroke({width:2,color,alpha});
}
// Cel siedzi NA SWOJEJ DRODZE — pozycja policzona raz w campaign.applyRoadObjectives.
const secY = q => (q.y != null ? q.y : LANE_Y);
const secH = q => roadHalf(q.x);
/* Pasmo wzdłuż DOWOLNEJ osi: górna krawędź w prawo, dolna w lewo. Jeden helper
   obsługuje gardło, każdą drogę osobno i lej — dzięki temu kształt pola jest
   WIDAĆ (gracz czyta przepustowość z terenu, nie z komunikatu), a rozwidlenie
   i zbieg biorą się same z tego, że roadY na końcach wraca do wspólnej osi.  */
function bandPoly(x0, x1, step, yFn, hFn){
  const top=[], bot=[];
  const put=x=>{ const y=yFn(x), h=hFn(x); top.push(x,y-h); bot.push(x,y+h); };
  for (let x=x0; x<x1; x+=step) put(x);
  put(x1);
  const out=top.slice();
  for (let i=bot.length-2;i>=0;i-=2) out.push(bot[i], bot[i+1]);
  return out;
}
const AXIS = () => LANE_Y;
/* Światła sceny, które nie należą do żadnego obiektu: chłodna poświata nad
   bazą (żeby dało się budować) i flary nad linią styku (żeby dało się patrzeć
   na walkę). Reszta — okna, ruda, bastion, pożary — przychodzi z obiektów.   */
function sceneLights(){
  light(BASE_X + COLS*CELL/2, BASE_Y + ROWS*CELL/2, 440, 0x5a6c92, 0.9);
  if (S.wave > 0 && !S.bastion.dead)
    light(S.frontX, LANE_Y, 360, 0x8c7c68, 0.6, Math.max(200, fieldHalf()*1.15));
}

function drawWorld(){
  const g=gWorld; g.clear();
  const gg=gGround; gg.clear();
  wtBegin();
  const fh=fieldHalf(), ly=LANE_Y-fh, lh=fh*2;

  drawCorridor(g);

  // Sektor torowy siedzi w SWOIM torze — jego pole i marker liczą się tylko tam.
  for (const q of SECT){
    const cy = secY(q), hh = secH(q);
    const K = sectKind(q.kind);
    const col = q.own===1 ? CO.warn : q.own===-1 ? CO.red : null;
    if (col){ g.rect(q.x-CAP_R, cy-hh, CAP_R*2, hh*2).fill({color:col, alpha:0.10}); }
    else { g.rect(q.x-CAP_R, cy-hh+0.5, CAP_R*2, hh*2-1).stroke({width:1,color:K.col, alpha:0.30}); }
    // cel świeci barwą właściciela — z daleka widać, czyj jest
    light(q.x, cy, 96, q.own===1 ? 0xe8b23a : q.own===-1 ? 0xd8301e : 0x8c98a8, q.own ? 0.6 : 0.35);
  }
  if (!S.bastion.dead && S.bastion.target) g.rect(BAS_X-40,ly,80,lh).fill({color:CO.red, alpha:0.08});
  /* LINIA FRONTU — czerwona, świecąca, z tabliczką. Na dużej mapie to ona mówi,
     gdzie się teraz bije; cienka biała kreska ginęła w terenie.               */
  if (!S.bastion.dead){
    const fx=S.frontX, ch=corridorHalf(fx), y0=LANE_Y-ch;
    gGlow.rect(fx-1, y0, 2, ch*2).fill({color:0xff4a3a, alpha:0.9});
    halo(fx, LANE_Y, 10, 0xff3a2a, 0.5, ch*1.05);
    light(fx, LANE_Y, 50, 0xff5a40, 0.4, ch*1.1);
    g.roundRect(fx-20, y0-16, 40, 12, 2).fill({color:'#0b0f10', alpha:0.85});
    g.roundRect(fx-19.5, y0-15.5, 39, 11, 2).stroke({width:1, color:CO.red, alpha:0.9});
    wt('FRONT', fx, y0-10, 8, '#ffd9d2', {bold:true});
  }

  const MS_W=30, MS_H=34;
  for (const q of SECT){
    // CEL JEST ZAWSZE ROZPOZNANY. Radar ukrywa SKŁAD FAL wroga, nie ukształtowanie
    // terenu — a wybór drogi ma być decyzją podjętą Z WIEDZĄ, co na której jest.
    // Ukrycie tego za radarem zamieniłoby „którą drogą" w rzut monetą.
    const K = sectKind(q.kind);
    const col = q.own===1 ? CO.warn : q.own===-1 ? CO.red : K.col;
    // Etykiety celu trzymają się JEGO drogi — drogi są oddalone, więc opisy
    // sąsiadów nie mają jak na siebie nachodzić.
    const qy = secY(q), lane = q.road>=0;
    const mx=q.x-MS_W/2, my=qy-MS_H/2;
    const yName = lane ? qy-MS_H/2-16 : qy-secH(q)-16;
    const yBar  = lane ? qy-MS_H/2-11 : qy-secH(q)-12;
    const yInfo = lane ? qy+MS_H/2+15 : qy-secH(q)-26;
    g.roundRect(mx,my,MS_W,MS_H,3).fill({color:'#0d1215', alpha:0.9});
    g.roundRect(mx,my,MS_W,MS_H,3).fill({color:col, alpha:q.own?0.30:0.10});
    g.roundRect(mx+0.5,my+0.5,MS_W-1,MS_H-1,3).stroke({width:q.own?2:1,color:col});
    g.rect(mx+3,my+3,MS_W-6,3).fill(col);
    wt(K.ico, q.x, qy, 14, q.own?col:K.col, {bold:true});
    wt(q.n, q.x, yName, 9, q.own?col:'#9fb0b5', {bold:true});
    const bw=64, bx=q.x-bw/2, by=yBar;
    g.rect(bx,by,bw,5).fill('#0b0f10');
    const f=Math.abs(q.cap)/100*(bw/2);
    if (q.cap>=0) g.rect(q.x,by,f,5).fill(CO.warn); else g.rect(q.x-f,by,f,5).fill(CO.red);
    g.rect(q.x,by,1,5).fill(CO.gridHi);
    // ZYSK tego celu widać zawsze — to on jest powodem, żeby wybrać tę drogę
    wt(K.desc, q.x, yInfo, 8, q.own===1?CO.warn:K.col, {bold:q.own===1, alpha:q.own===1?1:0.9});
  }

  const ec=eTerrCtrl();
  if (ec>0.02){
    const ex=BAS_X-ec*(BAS_X-BASE_R);
    g.rect(ex-1,ly,2,26).fill({color:CO.red, alpha:0.55});
    wt('ICH TEREN '+Math.round(ec*100)+'%', ex+42, ly+7, 9, CO.red, {bold:true, ax:0.5});
    g.rect(ex+5,ly+15,76,5).fill('#000000');
    g.rect(ex+5,ly+15,76*(S.eTerrBank/100),5).fill(CO.red);
  }

  const massed = S.eStance==='hold' ? S.units.filter(u=>u.side==='e').length : 0;
  if (massed>0){
    const hx = eHoldX();
    dashV(g, hx, ly, ly+lh, CO.red, 0.4);
    wt('TRZYMAJĄ TEREN — '+massed, hx, ly-17, 8, CO.red);
  }
  const stN = (S.mission && S.mission.feats) ? (S.mission.feats.stance||0) : STANCES.length;
  if (stN >= 2 && S.si < stN-1){
    const LX=lineX();
    dashV(g, LX, ly, ly+lh, CO.ok, 0.45);
    wt('LINIA — '+STANCES[S.si].n, LX, ly-4, 8, CO.ok);
  }

  // ślady po poległych: ciemne plamy NA ziemi (oświetlane jak teren)
  for (const c of S.corpses) gg.rect(c.x-c.s/2,c.y-c.s/2,c.s,c.s*0.6).fill({color:'#120f0d', alpha:0.5});

  drawBaseGrid(g, gg);
  wtEnd();
}
/* Krawędź przejezdnego pola. Grunt niesie teraz malowany teren, ale kształt
   pola ma być WIDAĆ (gracz czyta przepustowość z terenu, nie z komunikatu),
   więc zostaje cienki, przygaszony obrys każdej drogi.                       */
function drawBand(g, poly){ g.poly(poly).stroke({width:1.5, color:CO.laneEdge, alpha:0.42}); }
/* Pole to GARDŁO → osobne DROGI → LEJ. Drogi rysują się jako niezależne trakty
   z pustką między nimi, bo takie mają być: walka na górnej nie ma przelewać się
   na dolną, inaczej „rozdziel siły" nic nie znaczy.                           */
function drawCorridor(g){
  const END=fieldEnd(), x0=splitX(), x1=Math.min(mergeX(), END);
  if (!isFinite(x0) || roadCount()<2){
    drawBand(g, bandPoly(BASE_R, END, 26, AXIS, corridorHalf));
    return;
  }
  drawBand(g, bandPoly(BASE_R, x0, 22, AXIS, corridorHalf));                        // gardło
  for (let i=0;i<roadCount();i++)                                                  // drogi
    drawBand(g, bandPoly(x0, x1, 18, x=>roadY(i,x), roadHalf));
  if (x1 < END)
    drawBand(g, bandPoly(x1, END, 22, AXIS, corridorHalf));                         // lej
  // nazwa drogi u jej wlotu — rozkaz „całość na GÓRNĄ" musi mieć odpowiednik w polu
  for (let i=0;i<roadCount();i++){
    const lx = x0 + (x1-x0)*0.10;
    wt(roadName(i), lx, roadY(i, lx) - roadHalf(lx) - 12, 11, '#9fb0b5', {bold:true, alpha:0.8});
  }
}
function drawBaseGrid(g, gg){
  // Siatka jest przygaszona, dopóki nic nie trzymasz — plac ma własne płyty.
  // Z narzędziem w ręku świeci mocniej, bo wtedy pytasz właśnie o kratki.
  const ga = (S.state==='play' && S.sel) ? 0.38 : 0.10;
  const pulse = 0.85 + 0.15*Math.sin(now()/520);
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
    const x=BASE_X+c*CELL, y=BASE_Y+r*CELL, cell=S.grid[r][c];
    g.rect(x+0.5,y+0.5,CELL-1,CELL-1).stroke({width:1,color:CO.gridHi, alpha:ga});
    if (cell.seam && !cell.b){
      const f=cell.ore/BAL.ORE_MAX;
      /* Żyła to złote kryształy. ZASOBNOŚĆ czyta się z blasku: pełna świeci
         i rzuca światło na plac, wyczerpana szarzeje i gaśnie.               */
      const png = markTex('ruda');
      if (png){
        gg.texture(png, 0xffffff, x+3, y+3, CELL-6, CELL-6);
        if (f<1) gg.rect(x+3,y+3,CELL-6,CELL-6).fill({color:CO.bg, alpha:0.28*(1-f)});
      } else {
        const o = oreArt(hash2(c*7+1, r*13+5));
        const v = Math.round(105 + 150*f), e = Math.round(150*f*pulse);
        gg.texture(o.tex, (v<<16)|(v<<8)|Math.round(v*(0.7+0.3*f)), x+3, y+3, CELL-6, CELL-6);
        if (e > 6) gGlow.texture(o.emis, (e<<16)|(e<<8)|e, x+3, y+3, CELL-6, CELL-6);
      }
      light(x+CELL/2, y+CELL/2+2, 48, 0xffc850, 0.6*f);
      if (cell.pull){
        const net = cell.ore - (cell.prevOre==null?cell.ore:cell.prevOre);   // odrost − wydobycie w tej klatce
        if (f>=0.97)        wt('▲ PEŁNA',        x+CELL/2, y+CELL-6, 6, CO.ok);   // odrost utrzymuje żyłę na maksie
        else if (net>1e-6)  wt('▲ ODRASTA',      x+CELL/2, y+CELL-6, 6, CO.ok);   // odrost > wydobycie — rośnie
        else if (f<=0.03)   wt('SĄCZY +'+ORE_SIP, x+CELL/2, y+CELL-6, 6, CO.ok);
        else                wt('SCHYŁEK',        x+CELL/2, y+CELL-6, 6, CO.red);  // wydobycie > odrost — spada
      } else if (f<0.995){
        g.rect(x+7,y+CELL-11,CELL-14,4).fill('#000000');
        g.rect(x+7,y+CELL-11,(CELL-14)*f,4).fill(CO.ore);
        wt('▲ '+Math.round(f*100)+'%', x+CELL/2, y+CELL-15, 6, CO.warn);
      }
    }
  }
  g.rect(BASE_X-0.5,BASE_Y-0.5,COLS*CELL+1,ROWS*CELL+1).stroke({width:1,color:CO.gridHi, alpha:0.55});
}

/* -------------------------------- budynki --------------------------------
   Budynek to trzy rzeczy na trzech piętrach sceny: bryła (oświetlana),
   okna (świecą, dopóki jest prąd) i nakładka z etykietą i paskami. Symulacja
   zna tylko `b._view` i woła na nim destroy() — dlatego widok sprząta po
   sobie także okna i nakładkę.                                              */
function ensureBuildingView(b){
  if (b._view) return b._view;
  const d=B[b.type], png=buildTex(b.type), art = png ? null : buildingArt(b.type);
  const v=new PIXI.Container();
  v.art=art;
  v.spr=new PIXI.Sprite(png || art.tex); v.addChild(v.spr);
  if (art){
    v.spr.scale.set(art.sc);
    v.em=new PIXI.Sprite(art.emis); v.em.scale.set(art.sc); v.em.blendMode='add'; emisLayer.addChild(v.em);
  } else v.spr.anchor.set(0.5);
  v.ui=new PIXI.Container(); buildUi.addChild(v.ui);
  v.g=new PIXI.Graphics(); v.ui.addChild(v.g);
  v.lab=new PIXI.Text({text:d.short, style:{fontFamily:'monospace',fontSize:8,fontWeight:'700',fill:'#c8d4d6'}});
  v.lab.anchor.set(0.5,1); v.ui.addChild(v.lab);
  const base=v.destroy.bind(v);
  v.destroy=(o)=>{ if (v.em) v.em.destroy(); v.ui.destroy({children:true}); base(o); };
  buildLayer.addChild(v); b._view=v; return v;
}
function drawBuildings(dt){
  const t=now();
  for (const b of S.buildings){
    const v=ensureBuildingView(b), d=B[b.type], a=v.art;
    const [w,h]=d.fp, R={x:BASE_X+b.c*CELL, y:BASE_Y+b.r*CELL, w:w*CELL, h:h*CELL};
    const pulse = b.brown && (t%600<300);
    const building = (b.build||0)>0;
    const on = b.powered && !building;
    v.zIndex = R.y + R.h;                               // bryły zasłaniają się rzędami
    if (a){ v.spr.x=R.x-a.ox; v.spr.y=R.y-a.oy; v.em.x=v.spr.x; v.em.y=v.spr.y; }
    else {
      v.spr.x=R.x+R.w/2; v.spr.y=R.y+R.h/2;
      v.spr.scale.set(Math.min((R.w-6)/v.spr.texture.width,(R.h-6)/v.spr.texture.height));
    }
    v.spr.tint = building ? 0x55667a : (b.powered ? 0xffffff : (pulse ? 0xc08080 : 0x8a7474));
    v.spr.alpha = building ? 0.6 : 1;
    if (b.flash>0){ halo(b.x, b.y, Math.max(R.w,R.h)*0.75, 0xffffff, b.flash*0.55); b.flash-=0.06; }
    if (a){
      /* OKNA ŚWIECĄ, DOPÓKI JEST PRĄD. Przeciążenie widać z drugiego końca
         mapy: baza gaśnie, a okna przeciążonego budynku mrugają na czerwono. */
      v.em.visible = on || (b.brown && !building);
      v.em.tint = b.brown ? 0xff4a3a : 0xffffff;
      v.em.alpha = b.brown ? (pulse ? 0.7 : 0.08) : 0.9 + 0.1*Math.sin(t/340 + b.id*1.7);
      if (on){
        for (const [lx,ly,lr,lc,la] of a.lights) light(R.x+lx, R.y+ly, lr*1.25, lc, la);
        if (a.lights[0]) halo(R.x+a.lights[0][0], R.y+a.lights[0][1]-4, a.lights[0][2]*0.5, a.lights[0][3], 0.16);   // łuna u wejścia
        for (const [sx,sy] of a.smoke) if (Math.random() < dt*1.5)
          puff(R.x+sx, R.y+sy, {r0:3, r1:11, life:2.6, a:0.26, tint:0xaab2ba, vy:-15});
        if (a.dish){                                   // omiatająca wiązka radaru
          const ang=(t/900 + b.id) % 6.2832, cx=R.x+a.dish[0], cy=R.y+a.dish[1];
          gGlow.moveTo(cx,cy).arc(cx,cy,26,ang,ang+0.55).lineTo(cx,cy).fill({color:0x4de8f0, alpha:0.16});
        }
      } else if (b.brown && pulse) light(b.x, b.y, 60, 0xff3020, 0.5);
    }
    // uszkodzenia: dym poniżej 60% wytrzymałości, pożar poniżej 30%
    const hf = b.hp/b.maxHp;
    if (!building && hf < 0.6){
      if (Math.random() < dt*(3.2 - hf*4)) puff(b.x + (Math.random()-0.5)*R.w*0.5, b.y - 6, {r0:4, r1:15, life:2.2, a:0.5});
      if (hf < 0.3) fireAt(b.x + (b.id%3-1)*8, b.y - 4, 5, dt);
    }

    // --- nakładka: etykieta, poziomy, paski ---
    v.g.clear();
    let label=d.short, lcol='#aebbc0';
    if (building){ label='W BUDOWIE '+Math.ceil(b.build)+'s'; lcol=CO.warn; }
    else if (b.brown){ label='PRZECIĄŻENIE'; lcol=CO.red; }
    else if (b.type==='hq' && b.lvl>1){ label='SZTAB +'+Math.round((b.lvl-1)*BAL.HQ_STEP*100)+'%'; }
    else if (b.type==='refinery'){
      let seams=0; for (const [cc,rr] of ringOf(b.type,b.c,b.r)) if (S.grid[rr][cc].seam) seams++;
      if (seams===0){ label='BEZ ZŁOŻA'; lcol=(t%700<350)?CO.warn:'#8a6f2a'; }
    }
    if (v.lab.text!==label) v.lab.text=label;
    if (v._lcol!==lcol){ v._lcol=lcol; v.lab.style.fill=lcol; }
    v.lab.x=R.x+R.w/2; v.lab.y=R.y+R.h-2;
    const lw=Math.min(R.w-4, label.length*5.2+8);
    v.g.rect(R.x+R.w/2-lw/2, R.y+R.h-12, lw, 11).fill({color:'#06090b', alpha:0.62});
    if (b.type!=='hq' && (b.lvl>1 || canUp(b))){
      for (let i=0;i<maxLvl();i++){
        v.g.rect(R.x+R.w-9-i*6, R.y+4, 5, 5).fill({color:'#06090b', alpha:0.7});
        v.g.rect(R.x+R.w-8-i*6, R.y+5, 3, 3).fill(i<b.lvl ? CO.warn : '#3a454a');
      }
    }
    if (b.hp<b.maxHp){
      v.g.rect(R.x+5,R.y+1,R.w-10,4).fill('#000000');
      v.g.rect(R.x+6,R.y+2,(R.w-12)*Math.max(0,hf),2).fill(hf>0.5?CO.ok : hf>0.25?CO.warn : CO.red);
    }
    if (building){                                   // pasek postępu budowy (środek kafla)
      const p = b.buildMax>0 ? 1-b.build/b.buildMax : 1;
      v.g.rect(R.x+5, R.y+R.h/2-3, R.w-10, 5).fill('#000000');
      v.g.rect(R.x+5, R.y+R.h/2-3, (R.w-10)*p, 5).fill(CO.warn);
    }
  }
}

/* -------------------------------- bastion --------------------------------
   Twierdza zamyka lej i świeci na czerwono na pół pola. Im bardziej rozbita,
   tym więcej pożarów na basztach — pasek zdrowia mówi ile, ogień mówi że.   */
function dropBastion(){
  if (!bastionView) return;
  if (bastionView.em) bastionView.em.destroy();
  bastionView.ui.destroy({children:true}); bastionView.destroy({children:true});
  bastionView=null;
}
function drawBastion(dt){
  const b=S.bastion, plan=wavePlan();
  /* MISJA BEZ FAL NIE MA PRZYCZÓŁKA. Misja 1 to sama rozbudowa bazy — nikt
     stamtąd nie wyjdzie, więc zapowiadanie przeciwnika, którego w tej misji
     nie ma, byłoby kłamstwem.                                               */
  const kind = (plan && plan.length===0 && !b.target) ? '' : (b.target ? 'bastion' : 'outpost');
  const half = Math.max(60, corridorHalf(b.x));
  const png = kind==='bastion' ? tex('bastion') : null;
  const key = kind + (kind==='bastion' ? Math.max(130, Math.round(half/8)*8) : '') + (png?'png':'');
  if (!bastionView || bastionView.key!==key){
    dropBastion();
    const v=bastionView=new PIXI.Container(); v.key=key; bastionLayer.addChild(v);
    v.art = !kind || png ? null : (kind==='bastion' ? bastionArt(half) : outpostArt());
    if (png){ v.spr=new PIXI.Sprite(png); v.spr.anchor.set(0.5); v.spr.scale.set(200/Math.max(png.height,1)); v.addChild(v.spr); }
    else if (v.art){
      v.spr=new PIXI.Sprite(v.art.tex); v.spr.scale.set(v.art.sc); v.addChild(v.spr);
      v.em=new PIXI.Sprite(v.art.emis); v.em.scale.set(v.art.sc); v.em.blendMode='add'; emisLayer.addChild(v.em);
    }
    v.ui=new PIXI.Container(); overRoot.addChildAt(v.ui, overRoot.getChildIndex(gUnit));
    v.g=new PIXI.Graphics(); v.ui.addChild(v.g);
    v.hp=new PIXI.Text({text:'', style:{fontFamily:'monospace',fontSize:9,fill:'#c8d4d6'}}); v.hp.anchor.set(0.5); v.ui.addChild(v.hp);
    v.eff=new PIXI.Text({text:'', style:{fontFamily:'monospace',fontSize:9,fontWeight:'700',fill:CO.dim}}); v.eff.anchor.set(0.5); v.ui.addChild(v.eff);
  }
  const v=bastionView, a=v.art, g=v.g; g.clear();
  v.hp.visible=false; v.eff.text='';
  if (!kind) return;
  const ox = a ? b.x - a.cx : b.x, oy = a ? b.y - a.cy : b.y;
  if (a){ v.spr.x=ox; v.spr.y=oy; v.em.x=ox; v.em.y=oy; } else if (v.spr){ v.spr.x=b.x; v.spr.y=b.y; }
  const top = b.y - (a ? a.cy : 100);
  if (b.dead){
    if (v.spr) v.spr.tint=0x4a4442;
    if (v.em) v.em.visible=false;
    if (a) for (const [fx,fy] of a.fires) fireAt(ox+fx, oy+fy, 7, dt);
    v.eff.text='ZDOBYTY'; v.eff.style.fill=CO.ok; v.eff.x=b.x; v.eff.y=top-8;
    return;
  }
  if (v.spr) v.spr.tint=0xffffff;
  if (a){
    v.em.visible=true; v.em.alpha=0.85+0.15*Math.sin(now()/260);
    for (const [lx,ly,lr,lc,la] of a.lights) light(ox+lx, oy+ly, lr, lc, la);
    for (const [sx,sy] of a.smoke) if (Math.random() < dt*2.2) puff(ox+sx, oy+sy, {r0:5, r1:20, life:3.4, a:0.4, vy:-20});
  }
  light(b.x+40, b.y, 640, 0xb02016, 0.6, Math.max(340, half*2.4));       // czerwona łuna nad ich stroną pola
  if (b.flash>0) halo(b.x, b.y, 90, 0xffffff, Math.min(1,b.flash)*0.5, half);
  // Misje 1–5: to nie bastion, tylko PRZYCZÓŁEK — punkt, z którego startują fale.
  // Bez paska HP, żeby gracz nie szukał celu, którego nie ma.
  if (!b.target){
    v.eff.text='ICH PRZYCZÓŁEK'; v.eff.style.fill=CO.red; v.eff.x=b.x; v.eff.y=top-4;
    return;
  }
  const hf=Math.max(0,b.hp/b.maxHp);
  if (a){                                               // pożary rosną z uszkodzeniami
    const n=a.fires.length;
    for (let i=0;i<n;i++) if (1-hf > (i+0.6)/(n+0.6)) fireAt(ox+a.fires[i][0], oy+a.fires[i][1], 6, dt);
  }
  g.rect(b.x-41,top-9,82,9).fill('#000000');
  g.rect(b.x-40,top-8,80*hf,7).fill(CO.red);
  v.hp.visible=true; v.hp.text=Math.max(0,Math.ceil(b.hp))+' / '+b.maxHp;
  v.hp.x=b.x; v.hp.y=top-16;
  const eff=Math.round(bEff()*100);
  v.eff.text='ICH PRODUKCJA '+eff+'%'; v.eff.style.fill=eff<100?CO.ok:'#9fb0b5';
  v.eff.x=b.x; v.eff.y=top-27;
  if (S.raidPay>0.5){ S.raidShow=Math.min(90, S.raidShow+S.raidPay); S.raidPay=0; }
  S.raidShow*=0.965;
}

/* ------------------------------- jednostki -------------------------------
   Widok jednostki to JEDEN sprite z arkuszem klatek — z kodu (unitArt) albo
   z pliku (unitSheet), animowany tą samą ścieżką. Paski zdrowia i kontakty
   radarowe rysują się zbiorczo w gUnit: jedna grafika na całą armię.        */
function ensureUnitView(u){
  if (u._view) return u._view;
  const png = unitSheet(u.type), sh = png || unitArt(u.type, u.side);
  const v=new PIXI.Sprite(sh.clips[Object.keys(sh.clips)[0]][0]);
  v.sheet=sh; v.anchor.set(sh.anchor[0], sh.anchor[1]);
  v._sc = sh.proc ? sh.sc : (U[u.type].sz*2.9)/Math.max(sh.fw,1);
  v._clip=null; v._fi=0; v._ft=0; v._done=false;
  if (!sh.proc) v.tint = u.side==='p' ? TEAM_P : TEAM_E;
  unitLayer.addChild(v); u._view=v; return v;
}
// dobór klipu animacji po stanie jednostki: strzela > idzie > stoi
function pickClip(sh, u){
  const c=sh.clips;
  if (u.fireT>0 && c.shoot) return c.shoot;
  if (u.moveT>0 && c.walk)  return c.walk;
  return c.idle || c.walk || c.shoot;
}
function animSheet(v, u, dt){
  const clip=pickClip(v.sheet, u);
  if (clip!==v._clip){ v._clip=clip; v._fi=0; v._ft=0; v._done=false; }
  if (!v._done){
    v._ft += dt;
    const step=1/(clip.fps||8);
    while (v._ft>=step){
      v._ft-=step; v._fi++;
      if (v._fi>=clip.length){
        if (clip.once){ v._fi=clip.length-1; v._done=true; break; }
        v._fi=0;
      }
    }
  }
  v.texture = clip[v._fi];
}
function drawUnits(dt){
  const rl=radarLvl(), g=gUnit; g.clear();
  const blip = 0.55 + 0.35*Math.sin(now()/160);
  for (const u of S.units){
    const v=ensureUnitView(u), s=U[u.type].sz, p=u.side==='p';
    const vis   = p || u.nearT>0 || rl>=1;   // radar I: widać ich kształty na całym polu
    const known = p || (u.seenT>0);          // rozpoznanie typu: w zwarciu (każdy poziom) lub wszędzie (radar II)
    v.visible = vis && known;
    if (!vis) continue;
    if (!known){
      // KONTAKT RADAROWY: wiesz, że coś tam jest i jak duże — nie wiesz co.
      const k=s*0.95;
      g.poly([u.x,u.y-k, u.x+k,u.y, u.x,u.y+k, u.x-k,u.y]).fill({color:CO.red, alpha:0.22*blip})
       .stroke({width:1, color:CO.red, alpha:blip});
      continue;
    }
    const dir=p?1:-1;
    v.x=u.x; v.y=u.y; v.zIndex=u.y;
    v.scale.set(v._sc*dir, v._sc);
    animSheet(v, u, dt);
    if (u.muzT>0){                             // błysk z lufy: iskra + światło na ziemi
      const a=Math.min(1,u.muzT/0.16), m=v.sheet.muz || [s*1.25, 0];
      const mx=u.x+dir*m[0], my=u.y+m[1];
      spark(mx, my, (5+s*1.5)*(0.7+0.5*a), 0xffd98a, a);
      light(mx, my, 30+s*5, 0xffc878, 0.8*a);
    }
    if (u.flash>0){ halo(u.x, u.y-s*0.4, s*2.4+3, 0xffffff, u.flash*0.5); u.flash-=0.06; }
    // pasek zdrowia nad głową — zawsze widoczny
    const f=Math.max(0, u.hp/u.maxHp), bw=Math.max(s*2.4, 9), bx=u.x-bw/2, by=u.y-s*1.6-8;
    g.rect(bx-0.6,by-0.6,bw+1.2,3.2).fill({color:'#0b0f10', alpha:0.85});
    g.rect(bx,by,bw*f,2).fill(f>0.5?CO.ok : f>0.25?CO.warn : CO.red);
  }
}

/* ------------------------------ animacja śmierci ------------------------- */
// Jednorazowe ciało odgrywające klip „die" w miejscu zgonu, potem zanika.
// Zasilane z S.deaths (sim tylko zgłasza zgon — bez zmian w kolizjach/celowaniu).
const deathFx=[];
function spawnDeath(rec){
  const sh=unitSheet(rec.type) || unitArt(rec.type, rec.p?'p':'e'), clip=sh && sh.clips.die;
  if (!clip) return;
  const s=U[rec.type].sz, spr=new PIXI.Sprite(clip[0]);
  if (sh.proc){
    spr.anchor.set(sh.anchor[0], sh.anchor[1]); spr.scale.set(sh.sc*(rec.p?1:-1), sh.sc);
    spr.x=rec.x; spr.y=rec.y;
  } else {
    spr.anchor.set(0.5, 1);                                   // dół-środek: ciało na ziemi
    const sc=(s*3.0)/Math.max(clip[0].height,1);
    spr.scale.set(sc*(rec.p?1:-1), sc); spr.x=rec.x; spr.y=rec.y+s;
    spr.tint = rec.p?TEAM_P:TEAM_E;
  }
  deathLayer.addChild(spr);
  // wrak pojazdu zostaje na polu dłużej i przez chwilę płonie
  const wreck = !!sh.proc && !sh.foot;
  if (wreck) burn(rec.x, rec.y-2, 4+Math.random()*5, 2.5+s*0.35);
  deathFx.push({spr, clip, fi:0, ft:0, t:0, keep: wreck ? 9 : 1.4});
  if (deathFx.length>70){ const old=deathFx.shift(); old.spr.destroy(); }   // limit ciał na polu
  if (!wreck) for (let k=0;k<3;k++) puff(rec.x+(k-1)*3, rec.y+s*0.6, {r0:2, r1:6, life:0.6, a:0.3, tint:0x6a5e50, vx:(k-1)*10, vy:-5});
}
function drawDeaths(dt){
  if (S.deaths && S.deaths.length){ for (const r of S.deaths) spawnDeath(r); S.deaths.length=0; }
  for (let i=deathFx.length-1;i>=0;i--){
    const f=deathFx[i], clip=f.clip, fps=clip.fps||8; f.t+=dt;
    if (f.fi<clip.length-1){                            // przewiń klatki raz i zatrzymaj na trupie
      f.ft+=dt; const step=1/fps;
      while (f.ft>=step && f.fi<clip.length-1){ f.ft-=step; f.fi++; }
      f.spr.texture=clip[f.fi];
    }
    const hold=(clip.length-1)/fps + f.keep;           // trup LEŻY chwilę (jak na polu bitwy), potem zanika
    if (f.t>hold) f.spr.alpha=Math.max(0, 1-(f.t-hold)/0.9);
    if (f.t>hold+0.9){ f.spr.destroy(); deathFx.splice(i,1); }
  }
}

/* ----------------------------- smugi + pociski + odpryski ---------------- */
const hexN = c => typeof c==='number' ? c : parseInt(String(c).replace('#',''),16);
function drawOver(dt){
  const g=gOver; g.clear();
  // ZAPOWIEDŹ OSTRZAŁU — bez niej to podatek losowy, z nią decyzja:
  // ewakuować tor (przerzut rozkazem) czy przyjąć i odbudować.
  const sm=shellMark();
  if (sm){
    const pulse=0.35+0.35*Math.sin(now()/90);
    g.circle(sm.x, sm.y, sm.r).fill({color:CO.red, alpha:0.10});
    g.circle(sm.x, sm.y, sm.r).stroke({width:2, color:CO.red, alpha:pulse});
    g.circle(sm.x, sm.y, sm.r*(1-Math.min(1,sm.t/3))).stroke({width:1, color:CO.warn, alpha:0.8});
    g.moveTo(sm.x-sm.r,sm.y).lineTo(sm.x+sm.r,sm.y)
     .moveTo(sm.x,sm.y-sm.r).lineTo(sm.x,sm.y+sm.r).stroke({width:1,color:CO.red,alpha:pulse});
    light(sm.x, sm.y, sm.r*2.2, 0xff3020, 0.35+pulse*0.5);
  }
  // SMUGI: barwna otoczka w kolorze strony, biały rdzeń. Addytywnie, więc
  // gęsty ogień sam z siebie rozjaśnia miejsce walki.
  const q=gGlow;
  for (const t of S.tracers){
    const a=Math.min(1,t.t/0.07), w=t.w||1;
    q.moveTo(t.x1,t.y1).lineTo(t.x2,t.y2).stroke({width:w+2.4, color:t.c, alpha:0.38*a});
    q.moveTo(t.x1,t.y1).lineTo(t.x2,t.y2).stroke({width:w*0.9, color:0xfff4d8, alpha:0.95*a});
    spark(t.x2, t.y2, 4+w*2, 0xffe0a0, 0.8*a);
  }
  for (const p of S.projs){
    const shell = !!U[p.src].spl;
    const col = p.side==='p' ? CO.blue : CO.red;
    const dx=p.tx-p.x, dy=p.ty-p.y, L=Math.hypot(dx,dy)||1;
    q.moveTo(p.x-dx/L*14, p.y-dy/L*14).lineTo(p.x,p.y).stroke({width: shell?3:2.2, color:0xff9a3a, alpha:0.7});
    q.circle(p.x, p.y, shell?3:2.2).fill({color: shell?0xfff0b0:hexN(col)});
    halo(p.x, p.y, shell?11:8, shell?0xffb050:hexN(col), 0.7);
    light(p.x, p.y, shell?44:30, 0xffb060, 0.5);
    if (Math.random() < dt*26) puff(p.x-dx/L*6, p.y-dy/L*6, {r0:1.5, r1:5, life:0.55, a:0.28, tint:0x8f8a84, vx:0, vy:-3});
  }
  for (const p of S.fx){
    q.rect(p.x-p.r/2,p.y-p.r/2,p.r,p.r).fill({color:p.c, alpha:Math.min(1,Math.max(0,p.life*2.4))});
  }
}
/* --------------------------------- podgląd budowy ------------------------ */
function drawGhost(){
  const g=ghostG; g.clear();
  if (S.state!=='play') return;
  const cell = S.wmouse.over ? cellAt(S.wmouse.x,S.wmouse.y) : null;
  /* PRZESUŃ: chwycony budynek świeci, a pod kursorem widać, czy się zmieści.
     Bez tego „dwa tapnięcia" byłyby zgadywaniem, co jest w ręku.            */
  if (S.sel==='MOVE'){
    const b=S.moveSel;
    if (b){
      const [bw,bh]=B[b.type].fp;
      g.rect(BASE_X+b.c*CELL+2, BASE_Y+b.r*CELL+2, bw*CELL-4, bh*CELL-4)
       .stroke({width:2, color:CO.warn, alpha:0.9});
      if (cell){
        const ok = fitsMoved(b,cell.c,cell.r) && S.money>=moveCost(b);
        for (let rr=cell.r; rr<cell.r+bh; rr++) for (let cc=cell.c; cc<cell.c+bw; cc++){
          const bad = cc<0||cc>=COLS||rr<0||rr>=ROWS ||
            (S.grid[rr]&&S.grid[rr][cc]&&(S.grid[rr][cc].ore>0||(S.grid[rr][cc].b&&S.grid[rr][cc].b!==b)));
          g.rect(BASE_X+cc*CELL+3, BASE_Y+rr*CELL+3, CELL-6, CELL-6)
           .fill({color:bad?CO.red:B[b.type].col, alpha:0.45});
        }
        g.rect(BASE_X+cell.c*CELL+1, BASE_Y+cell.r*CELL+1, bw*CELL-2, bh*CELL-2)
         .stroke({width:2, color: ok?B[b.type].col:CO.red});
      }
    } else if (cell){
      const bb=S.grid[cell.r][cell.c].b;
      if (bb) g.rect(BASE_X+bb.c*CELL+2, BASE_Y+bb.r*CELL+2,
                     B[bb.type].fp[0]*CELL-4, B[bb.type].fp[1]*CELL-4)
               .stroke({width:2, color: canMove(bb)?CO.warn:CO.dim});
    }
    return;
  }
  /* SZYK — podgląd przy stawianiu budynku, który WYSTAWIA jednostki. Kolumna
     kratki decyduje, jak głęboko stanie żołnierz, więc gracz musi to widzieć
     PRZED postawieniem, a nie wyczytać z zachowania armii. Prawa kolumna
     (najbliżej korytarza) świeci najmocniej i ma obwódkę: to pierwsza linia. */
  if (S.sel && B[S.sel] && B[S.sel].unit){
    for (let c=0;c<COLS;c++){
      const przod = COLS>1 ? c/(COLS-1) : 1;          // 0 = tył, 1 = pierwsza linia
      g.rect(BASE_X+c*CELL+1, BASE_Y+1, CELL-2, ROWS*CELL-2)
       .fill({color:CO.blue, alpha:0.04+0.26*przod});
    }
    g.rect(BASE_X+(COLS-1)*CELL+1, BASE_Y+1, CELL-2, ROWS*CELL-2)
     .stroke({width:2, color:CO.ok, alpha:0.75});
  }
  /* Warunek MUSI pytać o `B[S.sel]`, nie wyliczać trybów po nazwie. Stało tu
     `S.sel!=='SELL'`, więc przy włączonej NAPRAWIE (i każdym przyszłym trybie)
     leciało `B['REPAIR'].fp` → TypeError CO KLATKĘ, czyli martwy render.       */
  if (S.sel && B[S.sel] && cell){
    const d=B[S.sel], [w,h]=d.fp;
    const ok = fits(S.sel,cell.c,cell.r) && S.money>=d.cost;
    for (let rr=cell.r; rr<cell.r+h; rr++) for (let cc=cell.c; cc<cell.c+w; cc++){
      const bad = cc<0||cc>=COLS||rr<0||rr>=ROWS || (S.grid[rr]&&S.grid[rr][cc]&&(S.grid[rr][cc].ore>0||S.grid[rr][cc].b));
      g.rect(BASE_X+cc*CELL+3, BASE_Y+rr*CELL+3, CELL-6, CELL-6).fill({color:bad?CO.red:d.col, alpha:0.5});
    }
    g.rect(BASE_X+cell.c*CELL+1, BASE_Y+cell.r*CELL+1, w*CELL-2, h*CELL-2).stroke({width:2,color:ok?d.col:CO.red});
  } else if (S.sel==='SELL' && cell){
    const g0=S.grid[cell.r][cell.c];
    if (g0.b){ const R={x:BASE_X+g0.b.c*CELL,y:BASE_Y+g0.b.r*CELL,w:B[g0.b.type].fp[0]*CELL,h:B[g0.b.type].fp[1]*CELL};
      g.rect(R.x+2.5,R.y+2.5,R.w-5,R.h-5).stroke({width:2,color:g0.b.type==='hq'?CO.dim:CO.red}); }
    else if (g0.seam){ g.rect(BASE_X+cell.c*CELL+3,BASE_Y+cell.r*CELL+3,CELL-7,CELL-7).stroke({width:2,color:CO.warn}); }
  } else if (S.sel==='REPAIR' && cell){
    const bb=S.grid[cell.r][cell.c].b;
    if (bb){ const R={x:BASE_X+bb.c*CELL,y:BASE_Y+bb.r*CELL,w:B[bb.type].fp[0]*CELL,h:B[bb.type].fp[1]*CELL};
      g.rect(R.x+2.5,R.y+2.5,R.w-5,R.h-5).stroke({width:2,color: bb.hp<bb.maxHp?CO.ok:CO.dim}); }
  }
}

// czyści widoki jednostek/budynków (na starcie runu)
export function clearViews(){
  if (unitLayer) unitLayer.removeChildren().forEach(c=>c.destroy({children:true}));
  if (buildLayer) buildLayer.removeChildren().forEach(c=>c.destroy({children:true}));
  if (deathLayer) deathLayer.removeChildren().forEach(c=>c.destroy({children:true}));
  deathFx.length=0;
  clearVfx();
}

// harvestery: mała wywrotka widziana z góry; bursztynowa skrzynia = objuczony rudą
const harvPool=[];
function drawHarvesters(){
  let n=0;
  for (const h of S.harv){
    let sp=harvPool[n];
    if (!sp){ sp=new PIXI.Sprite(harvTex(false)); sp.anchor.set(0.5); sp.scale.set(1/TD); harvLayer.addChild(sp); harvPool.push(sp); }
    const loaded = h.state==='toBase' || h.state==='dumping';
    const a=h.ang||0, ca=Math.cos(a), sa=Math.sin(a);
    sp.texture=harvTex(loaded); sp.visible=true; sp.x=h.x; sp.y=h.y; sp.rotation=a;
    light(h.x+ca*10, h.y+sa*10, 22, 0xfff0c8, 0.55);                                    // reflektor
    if (h.state==='mining' && (now()%320<160)) spark(h.x+ca*7, h.y+sa*7, 5, 0xffc850, 0.9);   // iskry kopania
    n++;
  }
  for (let i=n;i<harvPool.length;i++) harvPool[i].visible=false;
}

// jedna klatka renderu świata
let _animLast = now();
export function renderFrame(){
  const t=now(), adt=Math.min(0.05,(t-_animLast)/1000); _animLast=t;  // dt do animacji i efektów (czas realny)
  updateCam(adt);
  applyCam();
  buildGround();
  const vp=viewport();
  beginLights(vp.x-80, vp.y-140, vp.w+160, vp.h+320);
  gGlow.clear();
  sceneLights();
  drawWorld();
  drawBuildings(adt);
  drawHarvesters();
  drawBastion(adt);
  drawDeaths(adt);
  drawUnits(adt);
  drawOver(adt);
  vfxStep(adt);
  vfxDraw();
  drawGhost();
  endLights(worldRoot, adt);
}
