/* =========================================================================
   FRONT — render: kamera, teren i NAKŁADKA z informacją.

   Pole walki rysuje scena 3D (scene3d.js, three.js): bryły, cienie, światła,
   dym. Ten plik trzyma to, co jest wspólne i co jest informacją:
     · KAMERĘ — rzut równoległy pod kątem, opisany trzema wektorami ekranu
       (oś x świata, oś y świata, wysokość). Dzięki temu „świat → ekran" jest
       przekształceniem liniowym: wejście (tap w kratkę), minimapa i nakładka
       liczą się z tych samych trzech wektorów co scena,
     · NAKŁADKĘ 2D na PixiJS, w dwóch piętrach:
         groundRoot — leży NA ZIEMI (strefy celów, siatka bazy, linie rozkazów,
                      podgląd budowy); dostaje macierz rzutu, więc kładzie się
                      na teren tak samo jak on,
         uiRoot     — stoi PIONOWO na ekranie (paski zdrowia, etykiety,
                      znaczniki celów); pozycje liczone rzutem punktu.
   Informacja nie jest częścią sceny celowo: pasek zdrowia nie może gasnąć
   razem z nocą ani ginąć w dymie.
   ========================================================================= */

import { setEar } from './audio.js';
import { tr } from './i18n.js';
import * as PIXI from '../vendor/pixi.min.mjs';
import {
  CO, U, B, BASE_X, BASE_Y, CELL, COLS, ROWS, BASE_R, LANE_Y, LANE_HALF, zwezenie, BAS_X,
  STANCES, CAP_R, BAL, ORE, LINK, clamp, cellAt, GRID_MAX_COLS, GRID_MAX_ROWS,
  corridorHalf, shapeId, fieldX1,
  roadY, roadHalf, roadCount, roadName, splitX, mergeX, fieldHalf, sectKind, ROAD_GAP, ROAD_W,
  FRONT_MAX
, WAR, ORD
} from './config.js';
import { orderById, dropRange } from './orders.js';
import { isWar } from './campaign.js';
import { S, SECT, lineX } from './state.js';
import { shellMark, crack, RB_BAS, MUR_X } from './sim.js';
import { siteRate } from './harvesters.js';
import { I } from './icons.js';
import { linkAt, linkTo, linkOf, linkVal, linkText, placeText, roadBands, rankAt, roadAt, LINK_ICO, LINK_COL } from './layout.js';
import { radarLvl, canUp, maxLvl, oreBlocks, fits, canMove, fitsMoved, moveCost } from './buildings.js';
import { eTerrCtrl, sectDesc } from './sectors.js';
import { bEff, eHoldX, wavePlan } from './enemy.js';
import { buildHeights, controlMap, paintPlaza, groundProps, setZiarno } from './ground.js';
import { kombo, PUNKT, crackK, CIOS, dzialoXY, krCel, RB } from './battle.js';
import { HELI_H, VS, init3d, frame3d, setGround, setPlaza, clear3d, objZ } from './scene3d.js';
import { buildingModel } from './mesh3d.js';
import { UNIT_DIM } from './units3d.js';
import { wzrost, ranga } from './ataki3d.js';

export const app = new PIXI.Application();
// Prostokąt świata — LICZONY PER MISJA (measureWorld), nie stała. Mapa jest
// dużo większa od ekranu; to jest obszar, po którym kamera się przewija.
export const WV = { x:0, y:0, w:1170, h:356 };
export const cam = { zoom:1, min:0.2, max:3, panX:0, panY:0,
                     // 'front' = jedź za linią styku · 'base' = trzymaj bazę
                     // '' = wolne przewijanie (ustawia się samo po chwyceniu pola)
                     follow:'front', _init:false };

/* KĄT KAMERY. Patrzy z południowego zachodu i z góry: widać dachy oraz ściany
   południowe i zachodnie, własne wojsko od pleców, wroga od czoła. Dwa widoki:
     · iso   IZOMETRIA (domyślna): kratki to romby, a droga biegnie po przekątnej
             ekranu — przekątna jest najdłuższa, więc widać więcej pola z bliższa,
     · skos  dawny widok: droga prawie pozioma.
   Trzy wektory AX mówią, o ile pikseli przesuwa się punkt na ekranie, gdy w świecie
   przejdzie o jednostkę: na wschód (x), na południe (y), w górę (h).          */
const DEG = Math.PI/180;
export const VIEWS = { iso:{ yaw:45, pitch:36, name:'IZOMETRIA' }, skos:{ yaw:15, pitch:46, name:'SKOS' } };
const AX = { xx:1, xy:0, zx:0, zy:1, hy:-1 };
let YAW = 0, PITCH = 1, DET = 1;
export let viewId = 'iso';
function setAngle(yaw, pitch){
  YAW = yaw*DEG; PITCH = pitch*DEG;
  AX.xx = Math.cos(YAW); AX.xy = -Math.sin(YAW)*Math.sin(PITCH);
  AX.zx = Math.sin(YAW); AX.zy =  Math.cos(YAW)*Math.sin(PITCH);
  AX.hy = -Math.cos(PITCH); DET = AX.xx*AX.zy - AX.zx*AX.xy;
}
// zmiana widoku: punkt pod środkiem ekranu zostaje na miejscu, zoom liczy się od nowa
export function setView(id){
  const v = VIEWS[id] || VIEWS.iso, live = !!groundRoot, m = live && bandMid(), c = live && screenToWorld(m.x, m.y);
  viewId = VIEWS[id] ? id : 'iso'; setAngle(v.yaw, v.pitch);
  try { localStorage.setItem('front.view', viewId); } catch (e) {}
  if (live){ cam._init = false; resizeCam(); centerOn(c.x, c.y); clampCam(); }
}
{ let v = 'iso'; try { v = localStorage.getItem('front.view') || 'iso'; } catch (e) {}
  const q = new URLSearchParams(location.search).get('kat');          // ?kat=45,35 — próba innego kąta
  viewId = VIEWS[v] ? v : 'iso'; if (q) setAngle(...q.split(',').map(Number)); else setAngle(VIEWS[viewId].yaw, VIEWS[viewId].pitch); }
let camWas = null;                            // widok sprzed stawiania palcem (focusBase); null = zwykła kamera
let shx = 0, shy = 0;                         // drżenie ekranu (wstrząs)
// świat → ekran; h to wysokość nad ziemią
export function project(x, y, h = 0){
  return { x: cam.panX + shx + cam.zoom*(AX.xx*x + AX.zx*y), y: cam.panY + shy + cam.zoom*(AX.xy*x + AX.zy*y + AX.hy*h) };
}
// ekran → punkt NA ZIEMI
export function screenToWorld(px, py){
  const u = (px - cam.panX - shx)/cam.zoom, v = (py - cam.panY - shy)/cam.zoom;
  return { x: (u*AX.zy - v*AX.zx)/DET, y: (v*AX.xx - u*AX.xy)/DET };
}

let groundRoot, uiRoot;
let gWorld, gOver, ghostG;                      // na ziemi
let gMark, worldText, buildUi, gBars, gUnit;    // pionowo na ekranie
let basHp, basEff;
let procKey = '', plazaKey = '';
const now = () => performance.now();
const add = (parent, child) => { parent.addChild(child); return child; };

export async function initPixi(){
  const host = document.getElementById('stage');
  await app.init({ backgroundAlpha: 0, antialias: true, resizeTo: window,
                   resolution: Math.min(2, window.devicePixelRatio||1), autoDensity: true });
  app.canvas.style.position = 'absolute'; app.canvas.style.inset = '0';
  host.appendChild(app.canvas);
  init3d(host);                                 // płótno sceny idzie POD nakładkę

  groundRoot = add(app.stage, new PIXI.Container());
  gWorld = add(groundRoot, new PIXI.Graphics());
  gOver  = add(groundRoot, new PIXI.Graphics());
  ghostG = add(groundRoot, new PIXI.Graphics());
  uiRoot = add(app.stage, new PIXI.Container());
  gMark     = add(uiRoot, new PIXI.Graphics());
  gUnit     = add(uiRoot, new PIXI.Graphics());     // paski zdrowia i kontakty radarowe
  gBars     = add(uiRoot, new PIXI.Graphics());     // paski i poziomy budynków, bastion
  buildUi   = add(uiRoot, new PIXI.Container());    // etykiety stanu budynków
  worldText = add(uiRoot, new PIXI.Container());
  const txt = (o) => { const t = new PIXI.Text({ text:'', style:{ fontFamily:KROJ, fontSize:12, fontWeight:'700', stroke:{ color:'#0a1115', width:3, join:'round' }, ...o }, resolution:3 }); t.anchor.set(0.5); uiRoot.addChild(t); return t; };
  basHp = txt({ fill:'#c8d4d6' }); basEff = txt({ fill:CO.dim, fontWeight:'700' });

  resizeCam();
  window.addEventListener('resize', resizeCam);
}

/* Jak daleko od NAJBLIŻSZEGO traktu, w jego własnych połówkach szerokości:
   0 = oś, 1 = krawędź przejezdnego pola, dalej pobocze. Liczone po drogach,
   więc przy rozwidleniu każda ma własne otoczenie, a nie jedno wspólne.      */
/* Przy jednej drodze wszystkie trzy miary potrzebują od x tylko osi, szerokości i nachylenia. Teren pyta o nie setki tysięcy razy,
   kolumna po kolumnie, więc pamiętamy ostatni x. buildGround zeruje pamięć, bo na innej mapie ten sam x ma inną drogę.          */
const kolX = { x:NaN, jedna:false, a:0, h:1, a0:0, o:1, s:1, za:0 };
function kolumna(x){
  if (kolX.x === x) return kolX; const END=fieldEnd(), x0=splitX(), x1=Math.min(mergeX(), END), xc=Math.max(BASE_R, Math.min(END, x));
  kolX.x = x; kolX.jedna = !isFinite(x0) || roadCount()<2 || xc<x0 || xc>x1; kolX.a0 = AXIS(x); kolX.o = Math.max(1, S.kr ? (LANE_HALF + 20)*zwezenie(x) : fieldHalf());
  if (kolX.jedna){ const s=(AXIS(xc+6)-AXIS(xc-6))/12; kolX.a = AXIS(xc); kolX.h = Math.max(1, corridorHalf(xc)); kolX.s = Math.sqrt(1+s*s); kolX.za = x > END ? (x-END)/300 : 0; }
  return kolX;
}
function trackT(x, y){
  const K = kolumna(x); if (K.jedna) return Math.abs(y-K.a)/K.h + K.za;
  const END=fieldEnd(), xc = Math.max(BASE_R, Math.min(END, x));
  let best = Infinity;
  const one = (cy, half) => { const d = Math.abs(y-cy)/Math.max(1, half); if (d<best) best=d; };
  for (let i=0;i<roadCount();i++) one(roadY(i,xc), roadHalf(xc));
  if (x > END) best += (x-END)/300;            // za bastionem teren zarasta
  return best;
}

/* Jak daleko od OSI POLA w jego własnej połowie wysokości: 0 w osi, 1 na brzegu.
   Druga miara obok trackT, bo obie odpowiadają za co innego. trackT liczy
   w połówkach szerokości traktu — przy brzegu pola dochodzi do 4 i wszystko
   powyżej korytarza wychodziło lasem, w równych poziomych pasach. outerT skaluje
   się do CAŁEGO pola, więc trawa i las mają gdzie się rozłożyć.               */
function outerT(x, y){ const K = kolumna(x); return Math.abs(y - K.a0)/K.o; }      // na krętej drodze wzgórza idą za jej osią, a w przełęczy podchodzą bliżej

/* Ta sama odległość w JEDNOSTKACH świata: po niej shader kładzie asfalt i koleiny. */
function roadD(x, y){
  const K = kolumna(x); if (K.jedna) return Math.abs(y - K.a)/K.s;
  const END=fieldEnd(), x0=splitX(), x1=Math.min(mergeX(), END), xc=Math.max(BASE_R, Math.min(END, x));
  let best=Infinity;
  for (let i=0;i<roadCount();i++){ const s=(roadY(i,Math.min(x1,xc+6))-roadY(i,Math.max(x0,xc-6)))/12; best=Math.min(best, Math.abs(y-roadY(i,xc))/Math.sqrt(1+s*s)); }
  return best;
}

/* ------------------------------ TEREN ------------------------------------
   Liczony RAZ na mapę (klucz: misja + kształt + obwiednia świata): rzeźba,
   mapa sterująca dla shadera gruntu i lista obiektów, które na nim stoją.
   Plac bazy ma własny klucz, bo siatka rośnie w kampanii.                    */
const GROUND_M = 470, GROUND_FADE = 170;
/* Zdjęcie terenu na radar: ta sama mapa, którą dostaje shader gruntu, pomalowana
   czterema barwami. `radar.v` rośnie, gdy zmienia się mapa.                  */
export const radar = { cv:null, x:0, y:0, w:1, h:1, v:0 };
function paintRadar(c){
  const cv = document.createElement('canvas'); cv.width = c.w; cv.height = c.h;
  const g = cv.getContext('2d'), id = g.createImageData(c.w, c.h), o = id.data, d = c.data;
  for (let k = 0; k < d.length; k += 4){
    const gr = d[k]/255, ro = d[k+1]/255, li = d[k+2]/255, di = Math.max(0, 1 - gr - ro - li), as = d[k+3]/255*160 < c.road.x + 3 ? 1 : 0;
    const f = 0.90 + 0.16*(((k*2654435761) >>> 24)/255);
    for (let i = 0; i < 3; i++) o[k+i] = as ? [96,100,104][i] : f*(gr*[74,92,44][i] + ro*[112,104,92][i] + li*[44,54,34][i] + di*[132,104,70][i]);
    o[k+3] = 255;
  }
  g.putImageData(id, 0, 0);
  Object.assign(radar, { cv, x:c.x, y:c.y, w:c.w*c.step, h:c.h*c.step, v:radar.v + 1 });
}
function buildGround(){
  const biome = (S.mission && S.mission.biom) || 'dolina';
  const key = biome+'|'+(S.mission?S.mission.id+(S.mission.ziarno||''):'-')+'|'+shapeId()+'|'+fieldEnd()
            + '|' + Math.round(WV.x)+','+Math.round(WV.y)+','+Math.round(WV.w)+','+Math.round(WV.h);
  if (key !== procKey){
    procKey = key; kolX.x = NaN;
    const t0 = now();
    // plac liczony na NAJWIĘKSZĄ siatkę: okolica bazy zostaje czysta, zanim baza urośnie
    const yard = { x: BASE_R - GRID_MAX_COLS*CELL, y: LANE_Y - GRID_MAX_ROWS*CELL/2, w: GRID_MAX_COLS*CELL, h: GRID_MAX_ROWS*CELL };
    // płasko ma być pod bazą i pod twierdzą; reszta terenu poza drogami się wznosi
    const fh = Math.max(130, corridorHalf(BAS_X)) + 60;
    const env = { biome, x:WV.x, y:WV.y, w:WV.w, h:WV.h, margin:GROUND_M, fade:GROUND_FADE, trackT, outerT,
                  roadD, startX:BASE_R, endX:fieldEnd(), yard, relief:true, axisY:LANE_Y,
                  flats:[ { x:yard.x-30, y:yard.y-30, w:yard.w+60, h:yard.h+60 }, { x:BAS_X-70, y:LANE_Y-fh, w:330, h:fh*2 } ] };
    env.char = (S.mission && S.mission.char) || ''; env.roadY = AXIS; env.roadHalf = corridorHalf; setZiarno(S.mission && S.mission.ziarno);
    buildHeights(env); const props = groundProps(env);
    const ctrl = controlMap(env); setZiarno(0); setGround(env, ctrl, props); paintRadar(ctrl);
    if (location.search.includes('debug')) console.log('[teren] '+props.length+' obiektów, '+Math.round(now()-t0)+' ms');
  }
  const pkey = COLS+'x'+ROWS+'|'+Math.round(BASE_X)+','+Math.round(BASE_Y);
  if (pkey !== plazaKey){
    plazaKey = pkey;
    const p = paintPlaza(COLS, ROWS);
    setPlaza(p, BASE_X - p.pad, BASE_Y - p.pad);
  }
}

/* ================================= KAMERA ================================
   Mapa jest DUŻO WIĘKSZA OD EKRANU i przewijana. Kamera jest OKNEM:
     · domyślny zoom pokazuje Twoją drogę i zapowiedź sąsiednich,
     · zoom OUT sięga do całego pola (cam.min) — to wybór gracza, nie stan domyślny,
     · kamera SAMA JEDZIE ZA FRONTEM (cam.follow); chwycenie pola przełącza ją
       w tryb wolny, a ⌖ FRONT / ⌂ BAZA wracają do prowadzenia.
   cam.panX/panY to przesunięcie ekranu, cam.zoom — skala; kąt siedzi w AX.    */
/* Pasmo, w którym mieszka pole walki. MIERZONE Z DOM, nie zgadywane liczbami:
   HUD zawija się inaczej na każdej szerokości (na telefonie pasek górny bierze
   dwa wiersze), a zgadywane 96/66 px raz było za mało, raz za dużo — panele
   nachodziły na siebie i na pole. Górna granica to spód paska górnego, dolna
   to szczyt dolnego stosu (minimapa → suwak → pasek budowy). Na szerokim ekranie
   prawy bok zajmuje panel dowodzenia: pole ma wtedy `fw` szerokości, nie całe `sw`. */
function bandRect(){
  const sw=app.screen.width, sh=app.screen.height;
  if (S.kr){ const a=document.getElementById('krtop'), b=document.getElementById('krbot');      // pasek i karty wyprawy
    const top=(a && a.offsetHeight ? a.offsetHeight : 60)+2, bot=b && b.offsetTop ? b.offsetTop-4 : sh-170;
    return { sw, sh, fw:sw, top, bandH:Math.max(60, bot-top) }; }
  const tb=document.getElementById('topbar'), mm=document.getElementById('minimap');
  const top  = (tb && tb.offsetHeight ? tb.offsetHeight : 66) + 4;
  const sd=document.getElementById('side'), side = sd ? sd.offsetWidth : 0, sl=document.getElementById('stance-slider');
  const pb=document.getElementById('place'), placing = S.place && pb && pb.offsetTop;      // przy stawianiu palcem dół ekranu to pasek POSTAW
  const botY = placing ? pb.offsetTop - 4 : side ? (sl && sl.offsetTop ? sl.offsetTop - 6 : sh - 12) : (mm && mm.offsetTop ? mm.offsetTop - 8 : sh - 180);
  return { sw, sh, fw: sw - side, top, bandH: Math.max(60, botY - top) };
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
// ogranicza wysokość korytarza, ale na telefonie samo „wypełnij pasmo w pionie"
// dawało 10% mapy na ekranie. Wtedy wygrywa szerokość.
const TAC_W = () => S.kr ? (app.screen.width < 700 ? 410 : 720) : app.screen.width < 700 ? 950 : 1150;      // na wąskim ekranie bliżej: inaczej widać skraj świata
// środek pasma gry (ekran) i punkt świata, który pod nim leży
function bandMid(){ const {fw, top, bandH}=bandRect(); return { x: fw/2, y: top + bandH/2, sw: fw, bandH }; }
function centerOn(wx, wy){
  const m = bandMid();
  cam.panX = m.x - cam.zoom*(AX.xx*wx + AX.zx*wy);
  cam.panY = m.y - cam.zoom*(AX.xy*wx + AX.zy*wy);
}
export function resizeCam(){
  measureWorld();
  const {fw: sw, bandH}=bandRect();
  // obwiednia świata na ekranie przy zoomie 1 (świat leży skosem)
  const spanX = WV.w*AX.xx + WV.h*AX.zx, spanY = WV.w*Math.abs(AX.xy) + WV.h*AX.zy;
  const zFill = bandH / (WV.h*AX.zy);          // cała wysokość świata w paśmie
  const zAll  = Math.min(sw/spanX, bandH/spanY);
  // Zoom domyślny: Twoja droga i ZAPOWIEDŹ sąsiednich. Wszystkie trzy naraz robią
  // z jednostek piksele, a jedna odcina informację, że obok toczy się druga walka.
  const zRoad = roadCount()>1 ? bandH / ((ROAD_GAP*1.2 + ROAD_W)*AX.zy) : zFill;
  // w izometrii pas terenu leży po przekątnej: dalszy odjazd pokazywałby głównie pustkę obok mapy
  cam.min = Math.max(Math.min(zAll*0.9, zFill*0.8), bandH/1480*clamp((YAW/DEG - 15)/30, 0, 1));
  cam.max = clamp(zFill*2.8, 2.6, 4);
  // `camBase` — misja bez pola do oglądania (misja 1 to sama rozbudowa bazy)
  const zBase = bandH / (ROWS*CELL*1.7*AX.zy + COLS*CELL*Math.abs(AX.xy));
  // na niskim ekranie (telefon poziomo) o zoomie decyduje plac budowy: ma się zmieścić cały
  const zPlac = bandH*1.06 / (ROWS*CELL*AX.zy + COLS*CELL*Math.abs(AX.xy));
  if (!cam._init){ cam.zoom = S.camBase ? zBase : S.kr ? Math.min(zFill*1.5, sw/(TAC_W()*AX.xx)) : Math.min(zRoad, sw/(TAC_W()*AX.xx), zPlac); cam._init=true; }
  cam.zoom = clamp(cam.zoom, cam.min, cam.max);
  clampCam();
}
/* Kamera nie wyjeżdża poza świat: punkt pod środkiem pasma gry zostaje w jego
   prostokącie, z zapasem na to, ile świata mieści się od środka do krawędzi.  */
export function clampCam(){
  cam.zoom = clamp(cam.zoom, cam.min, cam.max);
  const m = bandMid(), c = screenToWorld(m.x + shx, m.y + shy);          // bez drżenia: wstrząs nie może przesuwać kamery
  // stawianie palcem: baza leży w rogu świata, a ma stać na środku ekranu — pilnujemy tylko, żeby nie zgubić placu
  if (camWas){ const x = clamp(c.x, BASE_X, BASE_X + COLS*CELL), y = clamp(c.y, BASE_Y, BASE_Y + ROWS*CELL); if (x !== c.x || y !== c.y) centerOn(x, y); return; }
  // im bardziej skośny widok, tym mniejszy zapas: rogi ekranu patrzą w inne miejsca niż jego boki
  const iso = clamp((YAW/DEG - 15)/30, 0, 1);
  const hx = (m.sw/2)/(cam.zoom*AX.xx)*(0.82 - 0.46*iso), hy = (m.bandH/2)/(cam.zoom*AX.zy)*(0.78 - 0.50*iso);
  const cx = WV.w <= hx*2 ? WV.x + WV.w/2 : clamp(c.x, WV.x + hx, WV.x + WV.w - hx);
  const cy = WV.h <= hy*2 ? WV.y + WV.h/2 : clamp(c.y, WV.y + hy, WV.y + WV.h - hy);
  if (Math.abs(cx - c.x) > 0.01 || Math.abs(cy - c.y) > 0.01) centerOn(cx, cy);
}

/* WYPRAWA: kamera trzyma się NASZEJ czołówki, a nie środka między wojskami. Na dłuższej planszy ten środek był przez
   pierwsze sekundy pustą drogą i gracz nie widział nikogo. Patrzymy trochę przed pierwszego, a gdy nikogo nie ma, na wyjście z bazy. */
function krWidok(){
  let p = null, e = null; for (const u of S.units){ if (u.hp <= 0) continue; if (u.side === 'p'){ if (!u.air && (p === null || u.x > p)) p = u.x; } else if (!u.tyl && (e === null || u.x < e)) e = u.x; }
  if (p === null) return e === null ? BASE_R + 130 : clamp(e - 90, BASE_R + 60, BASE_R + 130);
  return p + clamp(e === null ? 90 : (e - p)/2, -60, 90);
}
// Punkt, na którym kamera ma się trzymać w trybie prowadzonym.
function followPoint(){
  if (cam.follow==='base') return { x: BASE_X + COLS*CELL/2, y: BASE_Y + ROWS*CELL/2 };
  // Gdy gracz skupił armię na JEDNEJ drodze, kamera jedzie TĄ drogą.
  const r = (S.laneOrder != null && S.laneOrder >= 0) ? S.laneOrder : -1;
  if (S.kr && !S.bastion.dead){ const x = krWidok(); return { x, y:AXIS(x) }; }
  return { x: S.frontX, y: r >= 0 ? roadY(r, S.frontX) : AXIS(S.frontX) };
}
/* PRZEWIJANIE KRAWĘDZIĄ (jak w RTS-ach): kursor myszy przy lewej/prawej
   krawędzi okna przesuwa kamerę WZDŁUŻ POLA (oś x świata, nie ekranu —
   korytarz biegnie w prawo i lekko w górę, więc czysty ruch ekranowy
   zjeżdżałby z drogi). Ustawia input.js; -1 lewo · 0 nic · +1 prawo,
   `k` 0..1 = jak głęboko w pasie krawędzi (bliżej brzegu = szybciej).   */
export const edge = { dir:0, k:0 };
const EDGE_SPD = 1100;                       // px ekranu na sekundę przy samym brzegu
function edgeScroll(dt){
  if (!edge.dir || S.state==='menu') return;
  cam.follow = '';                           // gracz przejął kamerę
  const wx = edge.dir * EDGE_SPD * (0.35 + 0.65*edge.k) * dt / (cam.zoom*AX.xx);
  cam.panX -= cam.zoom*AX.xx*wx; cam.panY -= cam.zoom*AX.xy*wx;
  clampCam();
}
let kamX = 0, kamB = null;
// Prowadzenie kamery — wygładzone, żeby front „niósł" widok, a nie szarpał nim.
function updateCam(dt){
  edgeScroll(dt);
  if (!cam.follow) return;
  const p = followPoint(), px = cam.panX, py = cam.panY, k = Math.min(1, dt*3.2);
  // wyprawa: gdy pada pierwszy w kolumnie, cel kamery przeskakuje do następnego, więc najpierw łagodzimy sam cel
  if (S.kr && cam.follow==='front'){ if (kamB !== S.kr){ kamB = S.kr; kamX = p.x; } kamX += (p.x - kamX)*Math.min(1, dt*2); p.x = kamX; p.y = AXIS(kamX); }
  centerOn(p.x, p.y);
  cam.panX = px + (cam.panX - px)*k; cam.panY = py + (cam.panY - py)*k;
  clampCam();
}
/* KAMERA MENU. Pod ekranem tytułowym gra pokaz, a kamera robi z niego kadr:
   wisi blisko nad linią styku i powoli się przesuwa. Punkt, na który patrzy,
   leży na 62% szerokości ekranu — lewą stronę zajmuje tytuł i przyciski.     */
let menuT = 0, menuX = null, menuY = 0;
function menuCam(dt){
  menuT += dt;
  const sw=app.screen.width, sh=app.screen.height, wide = sw > 700;
  const z = clamp(sh/610, 0.9, 2.3) * (wide ? 1 : 0.8);
  // tam, gdzie się strzela; gdy cisza — czoło naszej kolumny
  let hx = 0, hy = 0, hn = 0, lead = null;
  for (const u of S.units){ if (u.fireT > 0){ hx += u.x; hy += u.y; hn++; } if (u.side === 'p' && (!lead || u.x > lead.x)) lead = u; }
  const hot = hn >= 4 ? { x: hx/hn, y: hy/hn } : lead ? { x: lead.x - 40, y: lead.y } : { x: BASE_R + 240, y: LANE_Y };
  // pod twierdzą kadr przesuwa się ku murom, żeby baszty i reflektory były w obrazie
  const tx = Math.max(hot.x, Math.min(hot.x + 260, S.bastion.x - 240)) + Math.sin(menuT*0.06)*70;
  const siege = clamp((hot.x - (S.bastion.x - 1100))/300, 0, 1);      // pod murami kadr ciąży ku osi pola — tam stoi twierdza
  const ty = hot.y + (LANE_Y - hot.y)*0.5*siege + Math.sin(menuT*0.043 + 1.3)*50;
  if (menuX == null){ menuX = tx; menuY = ty; }
  const k = Math.min(1, dt*0.45);
  menuX += (tx - menuX)*k; menuY += (ty - menuY)*k;
  cam.zoom = z; cam.follow = ''; cam._init = false;          // po wyjściu z menu misja liczy zoom od nowa
  cam.panX = sw*(wide ? 0.66 : 0.5) - z*(AX.xx*menuX + AX.zx*menuY);
  cam.panY = sh*(wide ? 0.54 : 0.5) - z*(AX.xy*menuX + AX.zy*menuY);
}
// wywoływane z input.js: chwycenie pola przerywa prowadzenie
export function freeCam(){ cam.follow=''; }
/* STAWIANIE PALCEM (place.js): cały plac na ekranie, tak duży, jak się da.
   Po wyjściu kamera wraca dokładnie tam, gdzie była.                        */
export function focusBase(on){
  if (on){
    if (!camWas) camWas = { follow:cam.follow, panX:cam.panX, panY:cam.panY, zoom:cam.zoom };
    const {fw, bandH}=bandRect();
    cam.zoom = Math.min(fw*1.06/((COLS*AX.xx + ROWS*AX.zx)*CELL), bandH/((COLS*Math.abs(AX.xy) + ROWS*AX.zy)*CELL + 26));
    setFollow('base');
  } else if (camWas){
    const w = camWas; camWas = null; cam.zoom = w.zoom;
    if (w.follow) setFollow(w.follow); else { cam.follow=''; cam.panX = w.panX; cam.panY = w.panY; clampCam(); }
  }
}
export function setFollow(mode){
  cam.follow = mode;
  if (mode){ const p = followPoint(); centerOn(p.x, p.y); clampCam(); }    // skok bez animacji
}
// zoom wokół punktu ekranu (kółko, pinch): to, co było pod palcem, zostaje pod palcem
export function zoomAt(px, py, z){
  const w = screenToWorld(px, py);
  cam.zoom = clamp(z, cam.min, cam.max);
  cam.panX = px - shx - cam.zoom*(AX.xx*w.x + AX.zx*w.y);
  cam.panY = py - shy - cam.zoom*(AX.xy*w.x + AX.zy*w.y);
  clampCam();
}
/* Nowa misja = nowe pole: przelicz zoom i patrz NA BAZĘ. Przed pierwszą falą
   gracz tylko buduje; na pierwszej fali kamera sama przechodzi na front
   (autoFollowFront), o ile gracz nie wziął jej w swoje ręce. */
export function fitCam(keepZoom){
  // keepZoom — przejście MIĘDZY misjami: plansza rośnie, ale widok nie skacze.
  if (!keepZoom) cam._init=false;
  resizeCam();
  setFollow(S.kr ? 'front' : 'base');
}
export function autoFollowFront(){ if (cam.follow==='base') setFollow('front'); }

/* --------------------------- ODJAZD NA FRONT -----------------------------
   Misja 1 pokazuje samą bazę. Kiedy cel pada, kamera ODJEŻDŻA i odsłania
   korytarz: nagroda za tutorial jest widokiem tego, po co to wszystko było.
   p to 0..1 postępu odjazdu.                                                */
let outroZ0 = null;
export function outroStep(p){
  const {fw: sw, bandH}=bandRect();
  // Świat w misji bez fal kończy się zaraz za bazą — na czas odjazdu trzeba go
  // przeliczyć na pełny, inaczej clampCam trzyma kamerę przy drucie.
  if (outroZ0 == null){ outroZ0 = cam.zoom; cam.follow=''; measureWorld(); }
  const zEnd = Math.min(bandH / (WV.h*AX.zy), sw / (TAC_W()*AX.xx));
  const e = p*p*(3-2*p);                                   // smoothstep — bez szarpnięcia
  cam.zoom = outroZ0 + (zEnd - outroZ0) * e;
  const fx = BASE_X + COLS*CELL/2, fy = BASE_Y + ROWS*CELL/2;
  const tx = Math.min(FRONT_MAX, BASE_R + (BAS_X - BASE_R) * 0.45);
  centerOn(fx + (tx - fx)*e, fy + (LANE_Y - fy)*e);
  clampCam();
  if (p >= 1) outroZ0 = null;
}
// dla minimapy i przycinania: prostokąt świata obejmujący to, co widać w paśmie gry
export function viewport(){
  const {fw: sw, top, bandH}=bandRect(), quad=[];
  let x0=1e9, y0=1e9, x1=-1e9, y1=-1e9;
  for (const [px,py] of [[0,top],[sw,top],[sw,top+bandH],[0,top+bandH]]){
    const w = screenToWorld(px, py); quad.push(w);
    if (w.x<x0) x0=w.x; if (w.x>x1) x1=w.x; if (w.y<y0) y0=w.y; if (w.y>y1) y1=w.y;
  }
  return { x:x0, y:y0, w:x1-x0, h:y1-y0, quad };        // `quad` — te same rogi po kolei: kamera patrzy skosem
}
// przewiń tak, by dany punkt świata był na środku (klik w minimapę)
export function panTo(wx, wy){
  cam.follow='';
  if (wy == null){ const m = bandMid(); wy = screenToWorld(m.x, m.y).y; }
  centerOn(wx, wy);
  clampCam();
}
function applyCam(){
  shx = shy = 0;
  if (S.shake>0 && (S.state!=='play' || !S.speed)) S.shake=Math.max(0, S.shake-0.5);      // symulacja stoi, a wstrząs i tak ma zgasnąć
  if (S.shake>0){ shx=(Math.random()-0.5)*S.shake; shy=(Math.random()-0.5)*S.shake; }
  const z = cam.zoom;
  groundRoot.setFromMatrix(new PIXI.Matrix(z*AX.xx, z*AX.xy, z*AX.zx, z*AX.zy, cam.panX + shx, cam.panY + shy));
}

/* --------------------------- pula tekstów świata -------------------------
   Napisy stoją na ekranie PROSTO (nie kładą się na ziemi), ale są zaczepione
   w punkcie świata: pozycję daje rzut, wielkość — zoom. `h` podnosi punkt
   zaczepienia nad ziemię, `dy` przesuwa napis w pikselach świata.            */
const KROJ=['Saira Waska','Front Ikony','sans-serif'], SZAB=['Szablon','Saira Waska','sans-serif'];
const wtPool=[]; let wtN=0;
function wtBegin(){ wtN=0; }
// skala opisów: idzie za kamerą, ale z daleka (telefon) napis i ikona nie schodzą poniżej czytelnego rozmiaru
const uz = () => Math.max(cam.zoom, 1);
/* Napis na polu: wąska Saira (albo szablon) z ciemnym obrysem, więc czyta się na
   trawie, śniegu i betonie bez podkładki. Ikony z `I` idą w tym samym napisie.   */
function wt(str,x,y,size,color,o={}){
  let t=wtPool[wtN]; str=tr(str); size=Math.round(size*13)/10;                      // liczby w kodzie są sprzed zmiany kroju: wąska Saira jest o tyle drobniejsza
  if (!t){ t=new PIXI.Text({text:'',style:{fontFamily:KROJ,fontSize:size,fontWeight:'700',fill:color,stroke:{color:'#0a1115',width:size*0.26,join:'round'}}, resolution:3});
           worldText.addChild(t); wtPool.push(t); }
  const st=t.style, fam=o.szab?SZAB:KROJ;
  if (st.fontFamily!==fam) st.fontFamily=fam;
  if (st.fontSize!==size){ st.fontSize=size; st.stroke={color:'#0a1115',width:size*0.26,join:'round'}; }
  if (st.fill!==color) st.fill=color;
  if (t.text!==str) t.text=str;
  t.anchor.set(o.ax==null?0.5:o.ax, o.ay==null?0.5:o.ay);
  const p=project(x,y,o.h||0), z=uz();
  t.x=p.x+(o.dx||0)*z; t.y=p.y+(o.dy||0)*z; t.scale.set(z);
  t.alpha=o.alpha==null?1:o.alpha; t.visible=true;
  wtN++; return t;
}
function wtEnd(){ for(let i=wtN;i<wtPool.length;i++) wtPool[i].visible=false; }
// prostokąt PIONOWY na ekranie, zaczepiony w rzucie punktu P; wymiary w pikselach świata
const sRect = (g, P, dx, dy, w, h) => g.rect(P.x + dx*cam.zoom, P.y + dy*cam.zoom, w*cam.zoom, h*cam.zoom);
// napis z podkładką: czytelny na betonie, rudzie i dachach
function tag(str, x, y, size, col, o={}){
  const t=wt(str, x, y, size, col, o), P=project(x,y,o.h||0), w=t.width/uz()+7, h=size*1.75;
  plyta(o.g||gBars, P, w, h, o.dy||0, o.fill||'#101a20', o.edge);
}
// tabliczka ze ściętymi rogami, ta sama sylwetka co panele: w pikselach świata, wyśrodkowana w P
function plyta(g, P, w, h, dy, fill, edge, c=Math.min(w,h)*0.26, z=uz()){
  const x0=P.x-w/2*z, x1=P.x+w/2*z, y0=P.y+(dy-h/2)*z, y1=P.y+(dy+h/2)*z, k=c*z;
  g.poly([x0+k,y0, x1-k,y0, x1,y0+k, x1,y1-k, x1-k,y1, x0+k,y1, x0,y1-k, x0,y0+k]).fill({color:fill, alpha:0.88}).stroke({width:Math.max(1,1.1*z), color:edge||'#5d7683', alpha:edge?1:0.7});
}

/* ------------------------ świat: strefy/cele/linie ----------------------- */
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
const AXIS = x => roadCount() < 2 && x != null ? roadY(0, x) : LANE_Y;      // przy jednej drodze to jej oś (w wyprawie bywa kręta)
function drawWorld(){
  const g=gWorld; g.clear();
  const m=gMark; m.clear();
  if (S.kr) return drawKr(g, m);
  const fh=fieldHalf(), ly=LANE_Y-fh, lh=fh*2;

  drawCorridor(g);

  // Strefa przejmowania celu: same NAROŻNIKI na ziemi (pełna ramka przecinała pole
  // prostokątami); zajęta dostaje lekkie wypełnienie w barwie właściciela.
  for (const q of SECT){
    const cy = secY(q), hh = secH(q);
    const K = sectKind(q.kind);
    const col = q.own===1 ? CO.warn : q.own===-1 ? CO.red : null;
    if (col) g.rect(q.x-CAP_R, cy-hh, CAP_R*2, hh*2).fill({color:col, alpha:0.07});
    brackets(g, q.x-CAP_R, cy-hh, CAP_R*2, hh*2, 16, {width:2, color:col||K.col, alpha:col?0.75:0.45});
  }
  if (!S.bastion.dead && S.bastion.target) g.rect(BAS_X-40,ly,80,lh).fill({color:CO.red, alpha:0.07});
  // LINIA FRONTU: kreska na ziemi (scena dokłada nad nią świecącą kurtynę) i tabliczka
  if (!S.bastion.dead && S.state!=='menu'){
    const fx=S.frontX, ch=corridorHalf(fx);
    g.rect(fx-1, LANE_Y-ch, 2, ch*2).fill({color:CO.red, alpha:0.6});
    const P=project(fx, LANE_Y-ch, 34);
    plyta(m, P, 42, 14, 0, '#5a1710', CO.red);
    wt('FRONT', fx, LANE_Y-ch, 8, '#ffe3dc', {szab:true, h:34});
  }

  /* ZNACZNIK CELU: mała tarcza nad budowlą — ikona rodzaju, obrys w barwie
     właściciela, łuk postępu przejmowania. Nazwa i zysk pojawiają się dopiero
     z bliska; z daleka mówi za nie budowla i jej światło.                    */
  const MH=74, z=uz();
  for (const q of SECT){
    // CEL JEST ZAWSZE ROZPOZNANY. Radar ukrywa SKŁAD FAL wroga, nie ukształtowanie
    // terenu — a wybór drogi ma być decyzją podjętą Z WIEDZĄ, co na której jest.
    const K = sectKind(q.kind);
    const col = q.own===1 ? CO.warn : q.own===-1 ? CO.red : K.col;
    const qy = objZ(q), P = project(q.x, qy, MH), f = Math.abs(q.cap)/100;
    plyta(m, P, 23, 23, 0, q.own===1?'#5c420c':q.own===-1?'#5a1710':'#131e25', col);
    if (f>0.01 && f<0.995){
      const a0=-Math.PI/2, a1=a0+f*Math.PI*2*(q.cap>=0?1:-1);
      m.moveTo(P.x+Math.cos(a0)*15.5*z, P.y+Math.sin(a0)*15.5*z).arc(P.x, P.y, 15.5*z, a0, a1, q.cap<0)
       .stroke({width:2.4*z, color:q.cap>=0?CO.warn:CO.red});
    }
    wt(I[K.ico], q.x, qy, 12, q.own?'#ffffff':col, {h:MH});
    if (cam.zoom >= 0.6){
      wt(q.n, q.x, qy, 9, '#f2f6f2', {h:MH, dy:-20});
      wt(sectDesc(q), q.x, qy, 8, q.own===1?CO.warn:K.col, {h:MH, dy:20});
    }
  }

  const ec=eTerrCtrl();
  if (ec>0.02){
    const ex=BAS_X-ec*(BAS_X-BASE_R);
    g.rect(ex-1,ly,2,lh).fill({color:CO.red, alpha:0.30});
    wt('Ich teren '+Math.round(ec*100)+'%', ex, ly, 8, '#ff9d8a', {h:14});
  }

  const massed = S.eStance==='hold' ? S.units.filter(u=>u.side==='e').length : 0;
  if (massed>0){
    const hx = eHoldX();
    dashV(g, hx, ly, ly+lh, CO.red, 0.4);
    wt('Zbierają siły: '+massed, hx, ly+lh, 8, '#ff9d8a', {dy:7});
  }
  const stN = (S.mission && S.mission.feats) ? (S.mission.feats.stance||0) : STANCES.length;
  if (stN >= 2 && S.si < stN-1){
    const LX=lineX();
    dashV(g, LX, ly, ly+lh, CO.ok, 0.5);
    wt('Linia: '+STANCES[S.si].n.toLowerCase(), LX, ly+lh, 8, CO.ok, {dy:7});
  }
  drawBaseGrid(g);
}
/* Krawędź przejezdnego pola. Grunt niesie malowany teren, ale kształt pola ma
   być WIDAĆ (gracz czyta przepustowość z terenu, nie z komunikatu), więc zostaje
   cienki, przygaszony obrys każdej drogi.                                    */
// `on` — droga, na którą gracz posłał całą armię (przyciski po prawej, Z/X/C/V): świeci, żeby rozkaz było widać w polu
function drawBand(g, poly, on){ if (on) g.poly(poly).stroke({width:2.5, color:CO.warn, alpha:0.7}); }
// cztery narożniki prostokąta (ramię L) — lekka ramka strefy
function brackets(g, x, y, w, h, L, st){
  g.moveTo(x, y+L).lineTo(x, y).lineTo(x+L, y).moveTo(x+w-L, y).lineTo(x+w, y).lineTo(x+w, y+L)
   .moveTo(x+w, y+h-L).lineTo(x+w, y+h).lineTo(x+w-L, y+h).moveTo(x+L, y+h).lineTo(x, y+h).lineTo(x, y+h-L).stroke(st);
}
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
    drawBand(g, bandPoly(x0, x1, 18, x=>roadY(i,x), roadHalf), S.laneOrder === i);
  if (x1 < END)
    drawBand(g, bandPoly(x1, END, 22, AXIS, corridorHalf));                         // lej
  // nazwa drogi u jej wlotu — rozkaz „całość na GÓRNĄ" musi mieć odpowiednik w polu
  for (let i=0;i<roadCount();i++){
    const lx = x0 + (x1-x0)*0.10;
    const on = S.laneOrder === i;
    wt('Droga '+roadName(i).toLowerCase() + (on ? ': cała armia' : ''), lx, roadY(i, lx) - roadHalf(lx), 9, on ? CO.warn : '#e2eaea', {alpha:on ? 1 : 0.7, dy:-7});
  }
}
let siteKey='', siteVal=0;
const LINKED = t => isWar() && B[t].fp[0]*B[t].fp[1]===1;           // ikony w kratkach tylko dla 1×1; większe czytają premię spod kursora
/* POLE WYPRAWY: punkty, linia frontu i linia rozkazu. Mniej napisów niż w partii,
   bo tu się patrzy na walkę, a nie na gospodarkę.                              */
function drawKr(g, m){
  const z=cam.zoom, t=now(), MH=70;
  for (const q of SECT){
    const cy=secY(q), hh=secH(q), col=q.own===1?CO.blue:q.own===-1?CO.red:'#dfe6e8', P0=PUNKT[q.kind];
    g.rect(q.x-CAP_R*0.72, cy-hh, CAP_R*1.44, hh*2).fill({color:col, alpha:q.own?0.07:0.035});
    brackets(g, q.x-CAP_R*0.72, cy-hh, CAP_R*1.44, hh*2, 16, {width:2, color:col, alpha:q.own?0.7:0.4});
    if (q.pop>0){ q.pop=Math.max(0,q.pop-0.02); g.circle(q.x, cy, 40+240*(1-q.pop)).stroke({width:3*q.pop, color:col, alpha:q.pop*0.7}); }
    const qy=objZ(q), P=project(q.x, qy, MH), f=Math.abs(q.cap)/100;
    if (q.spal){ wt(I.wybuch+' spalone', q.x, qy, 9, '#c9b9a6', {h:MH-20}); continue; }
    plyta(m, P, 23, 23, 0, q.own===1?'#154a80':q.own===-1?'#6b1c12':'#131e25', q.own===1?'#8cc6ff':q.own===-1?'#ff9a83':'#cfdcdf');
    if (f>0.01 && f<0.995){ const a0=-Math.PI/2; m.moveTo(P.x, P.y-15.5*z).arc(P.x,P.y,15.5*z,a0,a0+f*Math.PI*2).stroke({width:2.6*z, color:q.cap>=0?CO.blue:CO.red}); }
    wt(I[P0.ico], q.x, qy, 12, '#ffffff', {h:MH});
    if (cam.zoom>=0.4) wt(P0.n, q.x, qy, 9, '#f2f6f2', {h:MH, dy:-20});
    if (cam.zoom>=0.4) wt(q.own===-1?P0.ws:P0.ks, q.x, qy, 8, q.own===1?'#a9d8ff':q.own===-1?'#ffb4a2':'#dfe6e8', {h:MH, dy:20});      // co ten budynek robi i dla kogo
    if (q.des>0){ const n=S.kr.dy&&S.kr.dy.q===q?S.kr.dy.t:0, a=0.5+0.5*Math.sin(t/110); g.circle(q.x, roadY(0,q.x), 62+10*a).stroke({width:3, color:CO.red, alpha:0.45+0.45*a}); wt(I.desant+(n>0?' desant za '+Math.ceil(n)+' s':' odbij!'), q.x, qy, 10, a>0.5?'#ffffff':'#ff9a83', {h:MH, dy:-33}); }
    if (q.own===-1 && !S.kr.endT){ const d=dzialoXY(q), s=Math.ceil(S.kr.dz[q.x]||0), c=q.nasi>0;      // zegar działa: ile zostało do strzału w sztab
      const co=krCel(q); wt(c?'działo milczy':'w '+co+' za '+s+' s', d.x, d.y, 9, c?'#a8e6b4':s<=4&&(t/200|0)%2?'#ffffff':co==='sztab'?'#ff9a83':'#ffd24a', {h:46}); }
  }
  for (const b of S.buildings) if (b.baza && Object.values(S.kr.dzB).includes(b)) { const a=0.5+0.5*Math.sin(t/160); m.circle(b.x, b.y, 64).stroke({width:2.5, color:CO.warn, alpha:0.25+0.45*a}); }      // ten budynek jest na celowniku
  if (S.bastion.target && !S.bastion.dead){ const x=BAS_X-MUR_X-RB_BAS.range, h=corridorHalf(x);      // dotąd sięgają działa bastionu
    const Y0=AXIS(x); for (let y=Y0-h; y<Y0+h; y+=22) g.moveTo(x,y).lineTo(x,Math.min(Y0+h,y+11));
    g.stroke({width:2.5, color:CO.red, alpha:0.5}); wt('Zasięg bastionu', x, Y0+h, 8, '#ff9a83', {dy:8});
    const K=S.kr; if (K.dzM!=null && !K.endT){ const s=Math.ceil(K.dzM), c=K.murN>0;      // działo bastionu (battle.dzialoMuru): bije w sztab, gdy pod murem nie ma naszych
      wt(c?'działo milczy':'w sztab za '+s+' s', BAS_X-MUR_X, Y0, 11, c?'#a8e6b4':s<=4&&(t/200|0)%2?'#ffffff':'#ff9a83', {h:96});
      if (!c){ const x2=BAS_X-RB.OBL.hq.r, h2=corridorHalf(x2), Y2=AXIS(x2); for (let y=Y2-h2; y<Y2+h2; y+=22) g.moveTo(x2,y).lineTo(x2,Math.min(Y2+h2,y+11)); g.stroke({width:2.5, color:'#a8e6b4', alpha:0.7}); wt('Dojdź tu, a działo zamilknie', x2, Y2+h2, 9, '#a8e6b4', {dy:8}); } } }
  if (S.kr.eQ && !S.kr.endT && S.units.some(u => u.lin && u.hp>0)){ const x=S.kr.eLine-14, h=corridorHalf(x), Y0=AXIS(x);      // tu stoją okopani
    for (let y=Y0-h; y<Y0+h; y+=12) g.moveTo(x,y).lineTo(x,Math.min(Y0+h,y+6)); g.stroke({width:3, color:CO.red, alpha:0.75}); wt('Wróg trzyma linię', x, Y0+h, 9, '#ff9a83', {dy:8}); }
  /* ZBIÓRKA (battle.dowodca): wróg zbiera się za linią albo za murem. Łuk dookoła znaku mówi, jak blisko do ataku. */
  const zb=S.kr.zb; if (zb && !S.kr.endT && (zb.mur || !S.units.some(u => u.lin && u.hp>0))){ const x=zb.mur?BAS_X-6:zb.x, y=AXIS(x)-(zb.mur?0:corridorHalf(x)*0.45), P=project(x,y,MH-16), a0=-Math.PI/2, blisko=zb.k>0.75&&(t/220|0)%2;
    if (!zb.mur) g.ellipse(x, AXIS(x), 96, corridorHalf(x)*0.72).stroke({width:2.5, color:CO.red, alpha:blisko?0.85:0.45});
    plyta(m, P, 27, 27, 0, blisko?'#a02a1c':'#6b1c12', '#ff9a83'); m.moveTo(P.x, P.y-17.5*z).arc(P.x, P.y, 17.5*z, a0, a0+Math.max(0.02,zb.k)*Math.PI*2).stroke({width:3*z, color:'#ffd04a'});
    wt(String(zb.n), x, y, 14, '#ffffff', {h:MH-16}); wt(zb.mur?'Czekają za murem':'Zbierają się do ataku', x, y, 9.5, blisko?'#ffffff':'#ffb4a2', {h:MH-16, dy:-23}); }
  if (S.kr.stance<2){ const x=lineX(), h=corridorHalf(x), c=S.kr.stance?CO.ok:CO.warn, d=(t/40)%12;
    const Y0=AXIS(x); for (let y=Y0-h-d; y<Y0+h; y+=12) g.moveTo(x,Math.max(Y0-h,y)).lineTo(x,Math.max(Y0-h,Math.min(Y0+h,y+6)));
    g.stroke({width:3, color:c, alpha:0.75}); wt(S.kr.stance?'Trzymamy tu linię':'Cofamy się tutaj', x, Y0+h, 9, c, {dy:8}); }
}
const aimShape = (g, x, y) => { const c=S.kr.sup[S.kr.aimI]; return c.id==='nalot' ? g.roundRect(x-NAL_W/2, y-NAL_H/2, NAL_W, NAL_H, 30) : c.id==='napalm' ? g.roundRect(x-110, y-56, 220, 112, 50) : g.circle(x, y, c.r); };
function drawBaseGrid(g){
  // Siatka jest przygaszona, dopóki nic nie trzymasz — plac ma własne płyty.
  // Z narzędziem w ręku świeci mocniej, bo wtedy pytasz właśnie o kratki.
  const ga = (S.state==='play' && S.sel) ? 0.5 : 0.05;
  for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){
    const x=BASE_X+c*CELL, y=BASE_Y+r*CELL, cell=S.grid[r][c];
    g.rect(x+0.5,y+0.5,CELL-1,CELL-1).stroke({width:1,color:'#9fb3ba', alpha:ga});
    // z budynkiem w ręku wolna kratka mówi, jaką premię daje sąsiad (layout.js)
    if (S.sel && B[S.sel] && LINKED(S.sel) && !cell.b && !oreBlocks(cell)){ const e=linkAt(S.sel,c,r,null,true); let i=0; for (const k in LINK_ICO) if (e[k]>0) wt(I[LINK_ICO[k]], x+CELL/2, y+CELL/2, 13, LINK_COL[k], {h:2, dx:(i++)*15-4}); }
    // Żyłę rysuje scena (kryształów tyle, ile zasobu); napis tylko wtedy, gdy kratka się zwolniła.
    if (cell.seam && !cell.b && !oreBlocks(cell)) wt('wyczerpana', x+CELL/2, y+CELL/2, 6, '#e2eaea', {h:4, alpha:0.8});
  }
  g.rect(BASE_X-0.5,BASE_Y-0.5,COLS*CELL+1,ROWS*CELL+1).stroke({width:1.5,color:'#9fb3ba', alpha:(S.state==='play' && S.sel) ? 0.5 : 0.16});
}

/* ------------------------- informacja nad obiektami ----------------------
   Bryły stawia scena; tu jest tylko to, co gracz musi przeczytać: stan budynku
   (napis pojawia się, gdy coś jest NIE TAK — w budowie, bez prądu, bez złoża),
   poziomy, paski wytrzymałości. Nazwy typów zniknęły z pola: budynek poznaje
   się po bryle i kolorze dachu, a pasek budowy ma te same miniatury.          */
function drawBuildingsUi(){
  const g=gBars, t=now();
  for (const b of S.buildings){
    const d=B[b.type], md=buildingModel(b.type), H=(md?md.h:30)+7;
    const building=(b.build||0)>0, hf=Math.max(0,b.hp/b.maxHp), P=project(b.x, b.y, H);
    let label='', lcol=CO.warn;
    if (building) label='Budowa '+Math.ceil(b.build)+' s';
    else if (b.brown){ label=I.moc+' brak prądu'; lcol=CO.red; }
    else if (b.type==='silo' && b.powered){ const left=ORD.SILO-(b.charge||0); label = I.glowica+(left>0 ? ' '+Math.ceil(left)+' s' : ' gotowa (R)'); lcol = left>0 ? CO.warn : '#ff9a80'; }
    else if (b.type==='hq' && b.lvl>1){ label='Sztab +'+Math.round((b.lvl-1)*BAL.HQ_STEP*100)+'%'; lcol='#c8d4d6'; }
    else if (b.type==='refinery'){
      const w=S.harv.filter(h=>h.ref===b);
      if (w.length && w.every(h=>h.state==='idle')){ label='Harvestery stoją, brak rudy'; lcol=(t%700<350)?CO.warn:'#c39a3a'; }
    }
    let y=0;                                           // kolejne wiersze idą w górę od dachu
    if (label){
      tag(label, b.x, b.y, 8.5, lcol, {h:H, dy:-7});
      y=-17;
    }
    if (b.type!=='hq' && b.lvl>1){
      const n=maxLvl();
      for (let i=0;i<n;i++){
        sRect(g,P,-n*3+i*6,y-7,5,5).fill({color:'#06090b', alpha:0.8});
        sRect(g,P,-n*3+i*6+1,y-6,3,3).fill(i<b.lvl ? CO.warn : '#3a454a');
      }
      y-=9;
    }
    // premie od sąsiadów: ikona nad dachem, żeby dobry układ było widać bez klikania
    if (!building && isWar()){ const e=linkOf(b), ks=Object.keys(LINK_ICO).filter(k=>e[k]>0);
      ks.forEach((k,i)=>{ plyta(g, {x:P.x+(i-(ks.length-1)/2)*15*uz(), y:P.y}, 13.5, 13.5, y-6.5, '#101a20', LINK_COL[k]); wt(I[LINK_ICO[k]], b.x, b.y, 7.5, LINK_COL[k], {h:H, dx:(i-(ks.length-1)/2)*15, dy:y-6.5}); });
      if (ks.length) y-=15; }
    if (b.hp<b.maxHp || building){
      const bw=Math.min(d.fp[0]*CELL-12, 64), f=building ? (b.buildMax>0 ? 1-b.build/b.buildMax : 1) : hf;
      sRect(g,P,-bw/2-1,y-6,bw+2,5).fill('#000000');
      sRect(g,P,-bw/2,y-5,bw*f,3).fill(building ? CO.warn : hf>0.5?CO.ok : hf>0.25?CO.warn : CO.red);
    }
    if (b.flash>0) b.flash-=0.06;
  }
}
function drawBastionUi(){
  const b=S.bastion, plan=wavePlan(), g=gBars, z=cam.zoom;
  basHp.visible=false; basEff.visible=false;
  /* MISJA BEZ FAL NIE MA PRZYCZÓŁKA. Misja 1 to sama rozbudowa bazy — nikt
     stamtąd nie wyjdzie, więc nie zapowiadamy przeciwnika, którego nie ma.   */
  if (plan && plan.length===0 && !b.target) return;
  const P=project(b.x+(b.target?70:14), b.y, b.target?104:48);
  const put=(t,str,col,dy)=>{ t.visible=true; str=tr(str); if (t.text!==str) t.text=str; if (t._c!==col){ t._c=col; t.style.fill=col; }
                              t.x=P.x; t.y=P.y+dy*z; t.scale.set(z); };
  if (b.dead){ put(basEff,'Zdobyty',CO.ok,0); return; }
  if (S.kr && !b.target) return;
  // Misje 1–5: to nie bastion, tylko PRZYCZÓŁEK — punkt, z którego startują fale.
  if (!b.target){ put(basEff,'Ich przyczółek',CO.red,0); return; }
  const hf=Math.max(0,b.hp/b.maxHp);
  plyta(g, P, 92, 13, -0.5, '#0b1216', '#ff8a70', 3, cam.zoom);
  sRect(g,P,-43,-4,86,7).fill('#3a0f0a');
  sRect(g,P,-43,-4,86*hf,7).fill(CO.red); sRect(g,P,-43,-4,86*hf,2.2).fill({color:'#ffffff', alpha:0.32});
  if (S.kr) for (const th of RB.ODWODY) sRect(g,P,-43+86*th-0.7,-5,1.6,9).fill('#000000');       // progi, na których bastion zamyka bramy
  if (S.kr && b.shield>0){ sRect(g,P,-44,-6,88,11).stroke({width:1.5,color:'#8fd0ff'}); put(basEff,'Osłona '+Math.ceil(b.shield)+' s','#8fd0ff',-16); return; }
  if (S.kr){ const k=crackK(); if (k>1.15) put(basEff,'Mury pękają ×'+k.toFixed(1),CO.warn,-16); return; }
  const war=isWar();
  if (war) for (const th of WAR.PHASES) sRect(g,P,-43+86*th-0.7,-5,1.6,9).fill('#000000');       // progi, na których rzucą odwody
  const eff=Math.round(bEff()*100);
  if (war && b.shield>0){ sRect(g,P,-44,-6,88,11).stroke({width:1.5,color:'#8fd0ff'}); put(basEff,'Osłona '+Math.ceil(b.shield)+' s','#8fd0ff',-16); }
  else if (war && crack()>1) put(basEff,'Mury pękają ×'+crack().toFixed(1),CO.warn,-16);
  else if (eff<100) put(basEff, 'Produkcja '+eff+'%', CO.ok, -16);       // rozbijany bastion słabnie — to jest nagroda, więc ją widać
  if (S.raidPay>0.5){ S.raidShow=Math.min(90, S.raidShow+S.raidPay); S.raidPay=0; }
  S.raidShow*=0.965;
}
/* Paski zdrowia i kontakty radarowe całej armii w JEDNEJ grafice. Prostokąty
   zbierane są kolorami i wypełniane czterema wywołaniami, nie tysiącem.       */
const uiH = u => UNIT_DIM[u.type][0]*(S.kr ? VS(u.type) : 1.3)*wzrost(u) + (u.air ? HELI_H : 0);      // wysokość paska: nad bryłą, u śmigłowca nad kadłubem w powietrzu
/* PASEK ŻYCIA W WYPRAWIE. Jednostek jest mało, więc każda ma swój pasek przez cały czas.
   Niebieski to nasz, czerwony to wróg, tak samo jak sztab i bastion na górze ekranu.
   Kreska to zawsze tyle samo zdrowia, więc DŁUGOŚĆ mówi, kto jest twardy, a ramka, kto jest
   lepszy (stal: poziom II, złoto: III). Biały ogon to życie stracone przed chwilą.
   Zielony błysk: medyk leczy. Tarcza z boku: okopany.                              */
const KRESKA = 75, PSTAL = '#cfe6f2', PZLOTO = '#ffd257';
let pasT = 0;
function pasekKr(g, u, z, dt){
  const p=u.side==='p', f=clamp(u.hp/u.maxHp,0,1), q=u._pz || (u._pz={ d:f, l:f, t:0, b:0 });
  if (f<q.l-0.001){ q.t=0.28; q.b=1; } q.l=f; q.b=Math.max(0,q.b-dt*7);
  if ((q.t-=dt)<=0) q.d-=dt*1.2; if (q.d<f) q.d=f;
  const n=clamp(Math.round(u.maxHp/KRESKA),2,u.boss?16:11), P=project(u.x,u.y,uiH(u)+5), m=clamp(z,0.75,1.5)*(u.boss?1.5:1);
  const w=(11+3.3*n)*m, h=(f<0.999||u.boss ? 4.2 : 3)*m*(1+0.22*q.b), x=P.x-w/2, y=P.y-h/2, sk=h*0.34, r=ranga(u);
  const bryla=(a,b,o,c,al=1)=>g.poly([x+w*a+sk-o, y-o, x+w*b+sk+o, y-o, x+w*b-sk+o, y+h+o, x+w*a-sk-o, y+h+o]).fill({color:c, alpha:al});
  const os=p&&S.kr.shield>0; if (os||r||u.elite) bryla(0,1,2.1, os?'#8fe0ff':r>1||!p?(p?PZLOTO:'#ffae5c'):PSTAL);
  bryla(0,1,1.1,'#070b0e',0.92);
  const kol = p ? (f>0.5?'#4fb2ff':f>0.25?'#ffc53d':'#ff8a3a') : '#ff4a3c', c = q.b>0.55?'#ffffff':p&&u.healT>0?'#6dffa8':kol, s=0.9/w;      // s: szczelina między kreskami
  for (let i=0;i<n;i++){ const a=i/n+(i?s:0), b=(i+1)/n-(i<n-1?s:0); if (q.d>a&&q.d>f) bryla(Math.max(a,f),Math.max(Math.max(a,f),Math.min(b,q.d)),0,'#fff2cf',0.95); if (f>a) bryla(a,Math.min(b,f),0,c); }
  if (u.dug>=1.2){ const X=x-sk-6.4*m, Y=P.y, k=3.6*m; for (const [e,cc] of [[1.1,'#070b0e'],[0,p?'#8dffb6':'#ffc2a8']]) g.poly([X-k-e,Y-k-e, X+k+e,Y-k-e, X+k+e,Y+k*0.25, X,Y+k*1.35+e, X-k-e,Y+k*0.25]).fill(cc); }
  if (!p && S.kr){ const k=kombo(u); if (k>1) wt('×'+String(k).replace('.', ','), u.x, u.y, k>3?15:12, k>3?'#fff0b0':'#ffd04a', {h:uiH(u)+5, dy:-13}); }      // dwa stany naraz: tyle razy więcej bierze teraz ten cel
  if (p) for (let i=0;i<(u.rank||0);i++){ const Y=y-(3.4+i*3.2)*m, k=3.6*m; g.poly([P.x-k,Y, P.x,Y-k*0.62, P.x+k,Y, P.x+k,Y+1.7*m, P.x,Y-k*0.62+1.7*m, P.x-k,Y+1.7*m]).fill(PZLOTO); }
}
function drawUnitsUi(){
  const rl=radarLvl(), g=gUnit, z=cam.zoom; g.clear();
  const blip = 0.55 + 0.35*Math.sin(now()/160);
  const bg=[], ok=[], warn=[], red=[], blips=[], vet=[];
  const t=now(), dt=Math.min(0.1,(t-pasT)/1000); pasT=t;
  for (const u of S.kr ? [...S.units].sort((a,b)=>a.y-b.y) : S.units){          // bliższy na wierzchu
    const s=U[u.type].sz, p=u.side==='p';
    if (!(p || u.nearT>0 || rl>=1)) continue;          // radar I: widać ich kształty na całym polu
    if (!(p || u.seenT>0)){                            // KONTAKT RADAROWY: coś tam jest, nie wiesz co
      const P=project(u.x,u.y,6); blips.push(P.x, P.y, s*0.95*z); continue;
    }
    if (S.kr){ if (u.hp>0) pasekKr(g,u,z,dt); continue; }
    // belki weterana (doktryna GWARDIA): tyle żółtych kresek nad jednostką, ile ma stopni
    if (p && u.rank>0){ const V=project(u.x,u.y,uiH(u)+9); for (let i=0;i<u.rank;i++) vet.push(V.x-3.2*z, V.y-i*3.1*z, 6.4*z, 1.7*z); }
    const f=Math.max(0,u.hp/u.maxHp);
    if (f>=0.999) continue;                             // pasek pojawia się dopiero u rannego — zdrowa armia nie zasłania pola
    const P=project(u.x,u.y,uiH(u)+3), bw=Math.max(s*2.2,9)*z*(u.boss?2.2:1), bh=Math.max(2,1.8*z);
    bg.push(P.x-bw/2-1, P.y-1, bw+2, bh+2);
    (f>0.5?ok : f>0.25?warn : red).push(P.x-bw/2, P.y, bw*f, bh);
  }
  const fill=(a,c)=>{ if (!a.length) return; for (let i=0;i<a.length;i+=4) g.rect(a[i],a[i+1],a[i+2],a[i+3]); g.fill(c); };
  fill(bg,{color:'#0b0f10', alpha:0.85}); fill(ok,CO.ok); fill(warn,CO.warn); fill(red,CO.red); fill(vet,'#ffd45a');
  for (let i=0;i<blips.length;i+=3){ const x=blips[i], y=blips[i+1], k=blips[i+2];
    g.poly([x,y-k, x+k,y, x,y+k, x-k,y]).fill({color:CO.red, alpha:0.22*blip}).stroke({width:1, color:CO.red, alpha:blip}); }
}
// ZAPOWIEDŹ OSTRZAŁU — bez niej to podatek losowy, z nią decyzja:
// ewakuować tor (przerzut rozkazem) czy przyjąć i odbudować. Leży na ziemi.
/* ZRZUT i KONWÓJ na nakładce. Zrzut: zielona tarcza z łukiem czasu, który
   mu został — ta sama konwencja co cele na drogach. Konwój: znacznik nad
   pierwszą ciężarówką, żeby było widać, DOKĄD jechać, zanim widać sam konwój. */
function drawTwistsUi(){
  const g=gBars, z=cam.zoom;
  for (const c of (S.crates||[])){
    const P=project(c.x,c.y,58), r=11*Math.max(0.75,Math.min(1.3,z)), left=Math.max(0,1-(c.t-2.4)/42.6);
    plyta(g, P, 23, 23, 0, '#0f3a22', '#58ff96');
    g.moveTo(P.x,P.y-r-5).arc(P.x,P.y,r+5,-Math.PI/2,-Math.PI/2+6.283*left).stroke({width:2,color:'#58ff96',alpha:0.9});
    g.moveTo(P.x,P.y+r+3).lineTo(P.x,P.y+r+16*z).stroke({width:1,color:'#58ff96',alpha:0.5});
    wt(I.desant,c.x,c.y,11,'#9dffc4',{h:58});
    if (z>=0.8) wt('Zrzut: '+c.loot.n.toLowerCase(),c.x,c.y,9,'#c4ffdc',{h:58,dy:-21});
  }
  let lead=null;
  for (const u of S.units) if (U[u.type].cargo && (!lead || u.x<lead.x)) lead=u;
  if (lead){
    const P=project(lead.x,lead.y,40), pulse=0.6+0.4*Math.sin(now()/140);
    g.poly([P.x,P.y+7, P.x-7,P.y-5, P.x+7,P.y-5]).fill({color:CO.warn,alpha:pulse});
    wt('Konwój',lead.x,lead.y,10,CO.warn,{h:40,dy:-14});
  }
}
/* ROZKAZY W DRODZE: pas nalotu i koło głowicy leżą na ziemi, zanim cokolwiek
   spadnie. Nasze bursztynowe, ich czerwone; obrys zbiega się do chwili uderzenia. */
const NAL_W = 260, NAL_H = 126;                     // tyle naprawdę trafia: 8 bomb co 25 px, każda r 42 (orders.js)
function strikeShape(g, kind, x, y, k=1){ if (kind==='nalot') g.roundRect(x-NAL_W*k/2, y-NAL_H*k/2, NAL_W*k, NAL_H*k, 30*k); else g.circle(x, y, orderById(kind).r*k); return g; }
/* CIOS BOSSA (battle.CIOS): pole wypełnia się od środka i gdy dojdzie do brzegu, spada.
   Nad nim jedna rada, ta sama co na przycisku rozkazu.                          */
function cios(g, q, f, pulse){
  const C=CIOS[q.cios], k=1-f;
  g.circle(q.x,q.y,q.r).fill({color:CO.red, alpha:0.16}).stroke({width:3, color:'#ff6a55', alpha:0.6+pulse*0.4});
  g.circle(q.x,q.y,q.r*k).fill({color:CO.red, alpha:0.24});
  wt(I.uwaga+' '+Math.max(0,q.t).toFixed(1), q.x, q.y, 15, '#ffd0c4', {});
  wt(C.t, q.x, q.y, 11, '#ffffff', {dy:20});
}
function drawStrikes(g){
  const pulse=0.55+0.35*Math.sin(now()/80);
  for (const q of (S.strikes||[])){
    const col=q.side==='p'?CO.warn:CO.red, f=Math.max(0, q.t/(q.T||1));
    if (q.cios){ cios(g, q, f, pulse); continue; }
    if (q.kind==='krag'){ for (const s of [1, 1+0.5*f]) g.circle(q.x,q.y,q.r*s).stroke({width:2.2, color:col, alpha:pulse}); continue; }
    strikeShape(g,q.kind,q.x,q.y).fill({color:col, alpha:q.side==='p'?0.12:0.2}).stroke({width:2.5, color:col, alpha:pulse});
    if (f>0) strikeShape(g,q.kind,q.x,q.y,1+0.7*f).stroke({width:1.5, color:col, alpha:0.7*(1-f)});
    if (q.t>0 && (q.side==='e' || q.kind==='glowica')) wt(I[q.kind==='glowica'?'glowica':'nalot']+' '+q.t.toFixed(1), q.x, q.y, 13, q.side==='p'?CO.warn:'#ff8a7a', {});
  }
  // zapłata: „+3" nad poległym tylko z bliska, „+36" z harvestera zawsze i większe
  for (const p of S.pops) if (p.ore || cam.zoom>=0.75) wt('+'+p.n, p.x, p.y, p.ore ? 9.5 : 7, p.ore ? '#ffd257' : CO.warn, {h:14+p.t*26, alpha:1-p.t/0.9});
  // wóz pod ogniem: pasek jak u jednostek
  for (const h of S.harv) if (h.hp<ORE.HP && h.x>BASE_R){ const P=project(h.x,h.y,20), f=Math.max(0,h.hp/ORE.HP); sRect(gBars,P,-12,0,24,4).fill('#000000'); sRect(gBars,P,-11,1,22*f,2).fill(f>0.5?CO.ok:f>0.25?CO.warn:CO.red); }
}
// CELOWANIE: kształt rozkazu pod kursorem; desant pokazuje też, dokąd sięga
function drawAim(g){
  if (S.kr){ if (!S.wmouse.over) return; const x=S.wmouse.x, y=S.wmouse.y; aimShape(g,x,y).fill({color:CO.warn, alpha:0.2}).stroke({width:2.5, color:CO.warn, alpha:0.95});
    g.moveTo(x-9,y).lineTo(x+9,y).moveTo(x,y-9).lineTo(x,y+9).stroke({width:1.5, color:CO.warn}); return; }
  const o=orderById(S.aim); if (!o) return;
  const x=S.wmouse.x, y=S.wmouse.y, H=fieldHalf();
  let ok=true;
  if (o.id==='desant'){ const [x0,x1]=dropRange(); ok = x>=x0 && x<=x1;
    g.rect(x0, LANE_Y-H, x1-x0, H*2).fill({color:CO.blue, alpha:0.06}).stroke({width:1.5, color:CO.blue, alpha:0.5}); }
  if (!S.wmouse.over) return;
  const col = !ok ? CO.red : o.id==='desant' ? CO.blue : CO.warn;
  strikeShape(g,o.id,x,y).fill({color:col, alpha:0.18}).stroke({width:2, color:col, alpha:0.95});
  g.moveTo(x-9,y).lineTo(x+9,y).moveTo(x,y-9).lineTo(x,y+9).stroke({width:1.5, color:col, alpha:0.95});
}
function drawOver(){
  const g=gOver; g.clear();
  drawStrikes(g);
  const sm=shellMark();
  if (!sm) return;
  const pulse=0.35+0.35*Math.sin(now()/90);
  g.circle(sm.x, sm.y, sm.r).fill({color:CO.red, alpha:0.14});
  g.circle(sm.x, sm.y, sm.r).stroke({width:2, color:CO.red, alpha:pulse});
  g.circle(sm.x, sm.y, sm.r*(1-Math.min(1,sm.t/3))).stroke({width:1.5, color:CO.warn, alpha:0.85});
  g.moveTo(sm.x-sm.r,sm.y).lineTo(sm.x+sm.r,sm.y)
   .moveTo(sm.x,sm.y-sm.r).lineTo(sm.x,sm.y+sm.r).stroke({width:1,color:CO.red,alpha:pulse});
}

/* Co da to miejsce: rząd i droga (wojsko), premie od sąsiadów i linie do tych,
   których wesprze zaplecze. Wspólne dla stawiania i przenoszenia.              */
function drawLinks(g, t, c, r, skip){
  const [w,h]=B[t].fp, cx=BASE_X+(c+w/2)*CELL, cy=BASE_Y+(r+h/2)*CELL, e=linkAt(t,c,r,skip,true), lt=linkText(e);
  let dy=0; const put=(s,col)=>{ if (!S.place) tag(s, cx, cy, 9.5, col, {h:34, dy}); dy+=14.5; };
  if (B[t].unit) put(placeText(t,c,r), '#e6f2ff');
  if (lt) put(lt, LINK_COL.prod);
  for (const o of linkTo(t,c,r,skip)){ const L=LINK[t];
    g.moveTo(cx,cy).lineTo(o.x,o.y).stroke({width:3, color:LINK_COL[L.k], alpha:0.85});
    g.rect(BASE_X+o.c*CELL+3, BASE_Y+o.r*CELL+3, B[o.type].fp[0]*CELL-6, B[o.type].fp[1]*CELL-6).stroke({width:2, color:LINK_COL[L.k], alpha:0.9});
    tag(I[LINK_ICO[L.k]]+' '+linkVal(L.k,L.v), o.x, o.y, 9.5, LINK_COL[L.k], {h:30}); }
}

/* --------------------------------- podgląd budowy ------------------------ */
function drawGhost(){
  const g=ghostG; g.clear();
  if (S.state!=='play') return;
  if (S.aim){ drawAim(g); return; }
  const pl = S.place, cell = pl ? { c:pl.c, r:pl.r } : S.wmouse.over && !S.touch ? cellAt(S.wmouse.x,S.wmouse.y) : null;
  /* STAWIANIE PALCEM: wolne kratki świecą, a strzałki przy duchu mówią, że da się go ciągnąć. */
  if (pl){
    for (let r=0;r<ROWS;r++) for (let c=0;c<COLS;c++){ const q=S.grid[r][c]; if (q.b || oreBlocks(q)) continue;
      g.rect(BASE_X+c*CELL+3, BASE_Y+r*CELL+3, CELL-6, CELL-6).stroke({width:1.5, color:CO.ok, alpha:0.34}); }
    const [w,h]=B[pl.t].fp, x0=BASE_X+pl.c*CELL, y0=BASE_Y+pl.r*CELL, x1=x0+w*CELL, y1=y0+h*CELL, mx=(x0+x1)/2, my=(y0+y1)/2, d=11+3*Math.sin(now()/210), col=pl.ok?'#ffffff':CO.red;
    for (const [x,y,ux,uy] of [[x1,my,1,0],[x0,my,-1,0],[mx,y1,0,1],[mx,y0,0,-1]])
      g.moveTo(x+ux*d-uy*9-ux*7, y+uy*d-ux*9-uy*7).lineTo(x+ux*d, y+uy*d).lineTo(x+ux*d+uy*9-ux*7, y+uy*d+ux*9-uy*7).stroke({width:4, color:col, alpha:0.95});
  }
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
            (S.grid[rr]&&S.grid[rr][cc]&&(oreBlocks(S.grid[rr][cc])||(S.grid[rr][cc].b&&S.grid[rr][cc].b!==b)));
          g.rect(BASE_X+cc*CELL+3, BASE_Y+rr*CELL+3, CELL-6, CELL-6)
           .fill({color:bad?CO.red:B[b.type].col, alpha:0.45});
        }
        g.rect(BASE_X+cell.c*CELL+1, BASE_Y+cell.r*CELL+1, bw*CELL-2, bh*CELL-2)
         .stroke({width:2, color: ok?B[b.type].col:CO.red});
        if (isWar() && fitsMoved(b,cell.c,cell.r)) drawLinks(g, b.type, cell.c, cell.r, b);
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
    const war=isWar(), hot=cell && fits(S.sel,cell.c,cell.r), w=B[S.sel].fp[0];
    for (let c=0;c<COLS;c++){
      const przod = COLS>1 ? c/(COLS-1) : 1;          // 0 = tył, 1 = pierwsza linia
      g.rect(BASE_X+c*CELL+1, BASE_Y+1, CELL-2, ROWS*CELL-2)
       .fill({color:CO.blue, alpha:0.03+0.22*przod});
    }
    // rzędy szyku: podpis pod placem; pasy dróg: linia między nimi i nazwa przy bramie
    if (war){
      let last='';
      for (let c=0;c<COLS;c++){ const n=rankAt('barracks',c); if (n===last) continue; last=n;
        let e=c; while (e<COLS && rankAt('barracks',e)===n) e++;
        if (c) g.moveTo(BASE_X+c*CELL, BASE_Y).lineTo(BASE_X+c*CELL, BASE_Y+ROWS*CELL).stroke({width:1.5, color:CO.blue, alpha:0.6});
        tag(n, BASE_X+(c+e)/2*CELL, BASE_Y+ROWS*CELL+20, 8.5, hot && rankAt(S.sel,cell.c)===n ? CO.warn : '#9fc4e0'); }
      const band=roadBands();
      if (band.length>2) for (let i=0;i<band.length-1;i++){ const y0=BASE_Y+band[i]*CELL, y1=BASE_Y+band[i+1]*CELL;
        if (i) g.moveTo(BASE_X, y0).lineTo(BASE_X+COLS*CELL, y0).stroke({width:2.5, color:CO.ok, alpha:0.7});
        tag(roadName(i)+' '+I.dalej, BASE_X+COLS*CELL+40, (y0+y1)/2, 9.5, hot && roadAt(S.sel,cell.r)===i ? CO.warn : CO.ok, {h:4}); }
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
      const bad = cc<0||cc>=COLS||rr<0||rr>=ROWS || (S.grid[rr]&&S.grid[rr][cc]&&(oreBlocks(S.grid[rr][cc])||S.grid[rr][cc].b));
      g.rect(BASE_X+cc*CELL+3, BASE_Y+rr*CELL+3, CELL-6, CELL-6).fill({color:bad?CO.red:d.col, alpha:0.5});
    }
    g.rect(BASE_X+cell.c*CELL+1, BASE_Y+cell.r*CELL+1, w*CELL-2, h*CELL-2).stroke({width:2,color:ok?d.col:CO.red});
    if (isWar() && fits(S.sel,cell.c,cell.r)) drawLinks(g, S.sel, cell.c, cell.r, null);
    // RAFINERIA mówi, ile zarobi W TYM miejscu — odległość od żył to cała jej cena
    if (S.sel==='refinery' && fits(S.sel,cell.c,cell.r)){
      const k=cell.c+','+cell.r+','+S.harv.length+','+Math.floor(now()/500);
      if (k!==siteKey){ siteKey=k; siteVal=siteRate(cell.c,cell.r); }
      if (!S.place) tag('+'+siteVal.toFixed(1)+' kr./s', BASE_X+(cell.c+1)*CELL, BASE_Y+(cell.r+1)*CELL, 10, siteVal>8?CO.ok:siteVal>5?CO.warn:CO.red, {h:24});
    }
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

// czyści efekty i wraki (na starcie misji); bryły scena zdejmuje sama, gdy znikną ze stanu gry
export function clearViews(){ clear3d(); }

// jedna klatka: kamera → nakładka → scena
let _animLast = now();
export function renderFrame(){
  const t=now(), adt=Math.min(0.05,(t-_animLast)/1000); _animLast=t;  // dt do animacji i efektów (czas realny)
  const menu = S.state==='menu';
  if (menu) menuCam(adt); else { menuX = null; updateCam(adt); }
  applyCam();
  buildGround();
  // w menu zostaje sama scena: bez pasków, ramek i napisów
  groundRoot.visible = uiRoot.visible = !menu;
  if (!menu){
    wtBegin(); gBars.clear();
    drawWorld();
    if (!S.kr) drawBuildingsUi(); else for (const b of S.buildings){ if (b.flash>0) b.flash-=0.06; if (b.baza && b.hp<b.maxHp){ const P=project(b.x, b.y, (buildingModel(b.type)||{h:30}).h+9), w=52*cam.zoom, k=Math.max(0, b.hp/b.maxHp); gBars.rect(P.x-w/2-1.5, P.y-1.5, w+3, 8).fill({color:'#0b1215', alpha:0.85}).rect(P.x-w/2, P.y, w*k, 5).fill(k<0.4?CO.red:'#6fd0ff'); } }
    drawBastionUi();
    drawUnitsUi();
    drawTwistsUi();
    drawOver();
    drawGhost();
    wtEnd();
  }
  const {sw, sh, top, bandH}=bandRect(), c=screenToWorld(sw/2, sh/2);
  setEar(c.x, Math.abs(screenToWorld(sw, sh/2).x - c.x));      // słychać to, co widać
  frame3d({ sw, sh, zoom:cam.zoom, yaw:YAW, pitch:PITCH, gx:c.x, gy:c.y, menu,
            focusY: menu ? 0.5 : (top+bandH/2)/sh, focusH: menu ? 0.34 : (bandH/2)/sh*0.92 }, adt);
}
