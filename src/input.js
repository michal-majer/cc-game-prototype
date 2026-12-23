/* =========================================================================
   FRONT — wejście: dotyk/mysz na polu (pan / pinch / tap), przyciski HUD,
   klawiatura, kursory i przewijanie mapy. Tap na kratkę = buduj / ulepsz /
   rozbierz (zależnie od trybu). Oddziałami się nie steruje: gracz ustawia linię.
   ========================================================================= */

import { B, ROWS, COLS, CO, BASE_X, BASE_Y, CELL, BAL, SALV_CAP, cellAt, cellsOf } from './config.js';
import { S, say } from './state.js';
import { boom, resumeAudio, setMuted, isMuted } from './audio.js';
import { explode } from './effects.js';
import { app, cam, clampCam, screenToWorld, freeCam, setFollow, zoomAt, edge, setView, viewId, panTo, podKur } from './render.js';
import { KURSORY, initKursory } from './kursor.js';
import { ostatni } from './lektor.js';
import { fits, canMove, moveCost } from './buildings.js';
import { buildAt, moveTo, upgrade, repair, sell, placeTo, placeCenter, onGhost, pickBuilding, initPlace } from './place.js';
import { setStance, toggleStance, setArmyLane } from './sim.js';
import { isCampaign, isWar } from './campaign.js';
import { showMenu } from './menu.js';
import { takeCard } from './cards.js';
import { toast, syncOverlays } from './hud.js';
import { newRun } from './game.js';
import { aimK } from './battle.js';
import { runKey, onRunScreen } from './runui.js';
import { pressOrder, aimTap, initOrders } from './ordersui.js';
import { ORDERS } from './orders.js';

const qs = id => document.getElementById(id);

function worldTap(px,py){
  if (S.state!=='play') return;
  const w=screenToWorld(px,py);
  if (S.kr){ if (S.aim){ const why=aimK(w.x,w.y); if (why) toast(why); } return; }      // wyprawa: na polu tylko się celuje
  if (aimTap(w.x,w.y)) return;                 // rozkaz w ręku: tapnięcie wskazuje cel, nie kratkę
  // duch w ręku: stuknięcie przenosi go w to miejsce (stuknięcie w samego ducha nic nie robi)
  if (S.place){ if (!onGhost(px,py)) placeTo(w.x,w.y); return; }
  // palec celuje w bryłę, nie w kratkę pod nią
  const near = S.touch ? pickBuilding(px,py) : null, cell = near ? { c:near.c, r:near.r } : cellAt(w.x,w.y);
  if (!cell && !S.sel) S.upSel=null;
  if (!cell){ if (S.sel==='MOVE') S.moveSel=null; return; }
  const {c,r}=cell, g=S.grid[r][c], hit=near||g.b;

  /* PRZESUŃ — dwa tapnięcia: chwyć budynek, wskaż kratkę. Ciasna siatka ma
     wymuszać PLANOWANIE, ale nie karać za pomyłkę bardziej niż za złą
     strategię: jedna elektrownia w złym miejscu potrafiła zamknąć jedyne
     miejsce na rafinerię i zakleszczyć całą misję.                          */
  if (S.sel==='MOVE'){
    if (!S.moveSel){
      const b=hit;
      if (!b) return;
      if (!canMove(b)){ toast(b.type==='hq' ? 'Sztabu nie przesuniesz' : 'Jeszcze się buduje'); return; }
      S.moveSel=b; say('Przenosisz: '+B[b.type].name+' za '+moveCost(b)+' kr. Wskaż kratkę.','warn');
      return;
    }
    const b=S.moveSel;
    // Odkładamy TYLKO po tapnięciu w kratkę-kotwicę. „Dowolna własna kratka”
    // zjadała przesunięcie o jedno pole — a to najczęstsza korekta, jaka jest.
    if (c===b.c && r===b.r){ S.moveSel=null; return; }
    moveTo(b,c,r);
    return;
  }
  if (S.sel==='SELL'){
    if (!g.b && g.seam){
      const salv=Math.floor(Math.min(g.ore, SALV_CAP)*BAL.CLEAR_SALV);   // zaoranie płaci max z SALV_CAP — bez farmy z odrośniętych żył
      S.money+=salv; if (S.stat) S.stat.inc.zlom+=salv; g.ore=0; g.seam=false;
      say(salv>0?'Żyła zaorana, +'+salv+' kr.':'Żyła zaorana, już nie odrośnie','warn');
      explode(BASE_X+(c+0.5)*CELL, BASE_Y+(r+0.5)*CELL, 18, CO.ore,'puff'); boom(0.2); S.shake=Math.max(S.shake,4);
      return;
    }
    if (hit) sell(hit);
    return;
  }
  if (S.sel==='REPAIR'){ if (hit) repair(hit); return; }
  if (!S.sel){
    const b=hit;
    if (!b){ S.upSel=null; return; }        // tap w puste pole → zamknij panel budynku
    if (S.upSel!==b || S.touch){ S.upSel=b; return; }   // 1. tap: pokaż panel; na dotyku ulepsza tylko przycisk, bo palec trafia dwa razy przypadkiem
    upgrade(b);                              // 2. klik w ten sam budynek: potwierdź
    return;
  }
  // budowa myszą; na dotyku stawia przycisk POSTAW (place.js)
  if (!buildAt(S.sel,c,r)){
    let kill=0; for (const [cc,rr] of cellsOf(S.sel,c,r)) if (rr>=0&&rr<ROWS&&cc>=0&&cc<COLS&&S.grid[rr][cc].seam) kill++;
    if (kill && !fits(S.sel,c,r)) toast('Tu jest żyła rudy');
  }
}

/* Przewijanie krawędzią — tylko MYSZ (palec przy brzegu to nie zamiar
   przewijania), na wszystkie cztery strony. Słuchamy na oknie, bo HUD leży nad
   canvasem. Nad przyciskiem ani nad panelem nie przewijamy, chyba że kursor stoi
   na samym brzegu okna: kto dojechał do ściany, ten chce jechać dalej. Kursor poza
   oknem albo utrata fokusu zatrzymuje kamerę.                                  */
const EDGE_PX = 16, AIM_LIFT = 52;
function initEdgeScroll(){
  const stop = () => { edge.mx = edge.my = 0; };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons || S.state !== 'play'){ stop(); return; }
    const w = innerWidth, h = innerHeight, x = e.clientX, y = e.clientY, el = e.target.closest ? e.target : null;
    if (el && el.closest('.overlay:not(.hidden), #kr:not(.hidden)')){ stop(); return; }
    const brzeg = x <= 3 || y <= 3 || x >= w - 5 || y >= h - 4;
    if (!brzeg && el && el.closest('button, .hud, #krbot, #krtop')){ stop(); return; }
    const k = d => d >= EDGE_PX ? 0 : 0.45 + 0.55*(1 - Math.max(0, d)/EDGE_PX);
    edge.mx = k(w - 1 - x) - k(x); edge.my = k(h - 1 - y) - k(y);
  });
  document.addEventListener('mouseleave', stop);
  addEventListener('blur', () => { stop(); klaw.clear(); edge.kx = edge.ky = 0; });
}
// strzałki przewijają mapę, dopóki są wciśnięte; działają też w bitwie wyprawy
const klaw = new Set(), STRZ = { ArrowLeft:[-1, 0], ArrowRight:[1, 0], ArrowUp:[0, -1], ArrowDown:[0, 1] };
function strzalka(e, w){
  if (!STRZ[e.code]) return false;
  if (w) klaw.add(e.code); else klaw.delete(e.code);
  edge.kx = edge.ky = 0; for (const k of klaw){ edge.kx += STRZ[k][0]; edge.ky += STRZ[k][1]; }
  return S.state === 'play' && !S.demo && !onRunScreen();
}

/* KURSOR nad polem mówi, co zrobi kliknięcie: zaznaczy budynek, postawi, rozbierze,
   naprawi, wskaże cel rozkazu. Nad oddziałami zostaje zwykła strzałka, bo oddziałom
   się nie rozkazuje. Przewijanie krawędzią zmienia kursor na całym ekranie.     */
const STRONY = { '1,0':'e', '1,1':'se', '0,1':'s', '-1,1':'sw', '-1,0':'w', '-1,-1':'nw', '0,-1':'n', '1,-1':'ne' };
let ciagnie = false, kurBylo = '', kurStyl = '', stronaByla = '';
function kursorPola(){
  if (S.touch) return;
  const g = v => v > 0 ? 1 : v < 0 ? -1 : 0, str = S.state === 'play' && STRONY[g(edge.mx) + ',' + g(edge.my)] || '';
  if (str !== stronaByla){ stronaByla = str; document.documentElement.style.setProperty('--c-brzeg', str ? KURSORY[str] : ''); document.body.classList.toggle('brzeg', !!str); }
  const c = S.wmouse.over ? cellAt(S.wmouse.x, S.wmouse.y) : null, q = c && S.grid[c.r] && S.grid[c.r][c.c], b = q && q.b;
  let k = 'strz';
  if (S.state === 'play'){
    if (ciagnie) k = 'pan';
    else if (S.aim) k = 'cel';
    else if (S.sel === 'SELL') k = (b && b.type !== 'hq') || (q && !b && q.seam) ? 'sprz' : 'sprz0';
    else if (S.sel === 'REPAIR') k = b && b.hp < b.maxHp && !(b.build > 0) ? 'napr' : 'napr0';
    else if (S.sel === 'MOVE') k = 'przes';
    else if (S.sel) k = 'buduj';
    else if (podKur.b) k = 'wybor';
  }
  const st = app.canvas.style;                       // Pixi przy ruchu myszy wpisuje tu swój kursor, więc sprawdzamy, co naprawdę stoi
  if (k !== kurBylo || st.cursor !== kurStyl){ kurBylo = k; st.cursor = KURSORY[k]; kurStyl = st.cursor; }
}

// pole: pan / pinch / tap
function initPointer(){
  initKursory(); initEdgeScroll(); app.ticker.add(kursorPola);
  const el=app.canvas;
  const pts=new Map();
  let grabX=0, grabY=0, mode='', startX=0, startY=0, moved=false, pinchD=0, pinchZoom=1;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  /* PRAWY PRZYCISK: kliknięcie odkłada to, co w ręku, albo zamyka panel budynku,
     a przeciągnięcie przesuwa mapę. Niczego nie rozkazuje: wojskiem rządzi linia. */
  let prawy=null;
  const odloz=()=>{ if (S.aim || S.sel || S.moveSel){ S.aim=null; S.sel=null; S.moveSel=null; } else S.upSel=null; };

  el.addEventListener('pointerdown', e=>{
    if (e.button===2){ if (e.pointerType==='mouse' && !pts.size){ prawy={ x:e.offsetX, y:e.offsetY, m:false }; el.setPointerCapture(e.pointerId); } return; }
    resumeAudio();
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, {x:e.offsetX, y:e.offsetY});
    if (pts.size===1){ mode='maybe'; startX=e.offsetX; startY=e.offsetY; moved=false;
      if (S.touch && S.place && onGhost(startX,startY)){ mode='ghost'; const w=screenToWorld(startX,startY), q=placeCenter(); grabX=w.x-q.x; grabY=w.y-q.y; }
      else if (S.touch && S.aim) mode='aim'; }
    else if (pts.size===2){ mode='pinch';
      const [a,b]=[...pts.values()]; pinchD=dist(a,b); pinchZoom=cam.zoom; }
  });
  el.addEventListener('pointermove', e=>{
    const P=pts.get(e.pointerId); if (P){ P.x=e.offsetX; P.y=e.offsetY; }
    const w=screenToWorld(e.offsetX,e.offsetY);
    S.wmouse.x=w.x; S.wmouse.y=w.y; S.wmouse.over=true;
    if (prawy){
      if (!prawy.m && Math.hypot(e.offsetX-prawy.x, e.offsetY-prawy.y)>6){ prawy.m=true; freeCam(); ciagnie=true; }
      if (prawy.m){ cam.panX+=e.movementX||0; cam.panY+=e.movementY||0; clampCam(); }
      return;
    }
    if (mode==='pinch' && pts.size>=2){
      freeCam();                       // gracz chwycił pole — kamera przestaje prowadzić
      const [a,b]=[...pts.values()]; const nd=dist(a,b);
      const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      zoomAt(mid.x, mid.y, pinchZoom*(nd/(pinchD||1)));
      return;
    }
    // duch jedzie z palcem, ale zachowuje odstęp chwytu, więc palec go nie zasłania
    if (mode==='ghost'){ if (S.place) placeTo(w.x-grabX, w.y-grabY); return; }
    // rozkaz celowany: znacznik nad opuszką, odpala puszczenie palca; pole przesuwają dwa palce
    if (mode==='aim'){ if (Math.hypot(e.offsetX-startX,e.offsetY-startY)>8) moved=true; if (moved){ const q=screenToWorld(e.offsetX,e.offsetY-AIM_LIFT); S.wmouse.x=q.x; S.wmouse.y=q.y; } return; }
    if (mode==='maybe' || mode==='pan'){
      const dx=e.offsetX-startX, dy=e.offsetY-startY;
      if (!moved && Math.hypot(dx,dy)>8){ moved=true; mode='pan'; freeCam(); ciagnie=true; }
      if (mode==='pan'){ cam.panX+=e.movementX||0; cam.panY+=e.movementY||0; clampCam(); }
    }
  });
  const up=e=>{
    ciagnie=false;
    if (prawy){ if (e.button===2 || e.type==='pointercancel'){ if (!prawy.m && e.type==='pointerup' && S.state==='play') odloz(); prawy=null; } return; }
    if (mode==='maybe' && !moved && e.type==='pointerup'){ worldTap(startX,startY); }
    if (mode==='aim' && S.aim && e.type==='pointerup' && pts.size===1) worldTap(moved ? e.offsetX : startX, moved ? e.offsetY-AIM_LIFT : startY);
    pts.delete(e.pointerId);
    if (pts.size===0) mode='';
    else if (pts.size===1) mode='pan';
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', ()=>{ S.wmouse.over=false; });
  el.addEventListener('contextmenu', e=>e.preventDefault());      // menu przeglądarki nad polem tylko przeszkadza
  el.addEventListener('wheel', e=>{
    e.preventDefault();
    freeCam();
    zoomAt(e.offsetX, e.offsetY, cam.zoom*(e.deltaY<0?1.12:0.89));
  }, {passive:false});
}

function initButtons(){
  qs('stance-btn').addEventListener('click', ()=>{ resumeAudio(); toggleStance(); });
  qs('speed-btn').addEventListener('click', ()=>{ S.speed = S.speed>=3?1:S.speed+1; });
  // Na dużej, przewijanej mapie baza jest po lewej, a walka po prawej — bez tych
  // dwóch przycisków gracz przewijałby w tę i we w tę przy każdej fali.
  qs('cam-front').addEventListener('click', ()=>{ setFollow(cam.follow==='front'?'':'front'); });
  qs('cam-base').addEventListener('click',  ()=>{ setFollow(cam.follow==='base' ?'':'base');  });
  qs('cam-view').addEventListener('click', ()=>setView(viewId==='iso' ? 'skos' : 'iso'));
  qs('mute-btn').addEventListener('click', ()=>{ setMuted(!isMuted()); });
  // W kampanii ten przycisk wraca DO MENU (skąd widać postęp i można powtórzyć
  // misję od punktu kontrolnego); w grze dowolnej zostaje „NOWA" z potwierdzeniem.
  qs('new-btn').addEventListener('click', ()=>{
    if (isCampaign()){ showMenu(); return; }
    if (S.state!=='play'||S.newArm>0) newRun(); else S.newArm=3;
  });
  // rozkaz torowy — rozdziel siły albo ściągnij wszystko na jeden tor
  for (const b of qs('lanes').children)
    b.addEventListener('click', ()=>{ resumeAudio(); setArmyLane(+b.dataset.lane); });
  qs('ready').addEventListener('click', ()=>{ resumeAudio(); S.ready=true; syncOverlays(); });
  qs('end-btn').addEventListener('click', ()=>newRun());
  qs('end-copy').addEventListener('click', ()=>{
    const t=S.reportJSON||''; if (!t){ toast('Nie ma jeszcze raportu'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(t).then(()=>toast('Raport skopiowany'), ()=>toast('Nie udało się skopiować'));
    else toast('Nie ma dostępu do schowka');
  });
  qs('log-toggle').addEventListener('click', ()=>qs('log').classList.toggle('show'));
  qs('up-btn').addEventListener('click', ()=>{ resumeAudio(); upgrade(S.upSel); });
  // reszta tego, co można zrobić z budynkiem, w tym samym panelu: narzędzia z paska wymagały przewinięcia go do końca i trafienia drugi raz
  qs('up-move').addEventListener('click', ()=>{ const b=S.upSel; if (!canMove(b)){ toast('Jeszcze się buduje'); return; } S.upSel=null; S.sel='MOVE'; S.moveSel=b; });
  qs('up-fix').addEventListener('click', ()=>{ resumeAudio(); if (S.upSel) repair(S.upSel); });
  qs('up-sell').addEventListener('click', e=>{ const el=e.currentTarget, t=performance.now(); resumeAudio(); if (el._b===S.upSel && el._t>t){ el._b=null; if (S.upSel) sell(S.upSel); } else { el._b=S.upSel; el._t=t+4000; } });      // drugi klik w ciągu 4 s potwierdza
  qs('up-close').addEventListener('click', ()=>{ S.upSel=null; });

  addEventListener('keydown', e=>{
    if (S.state==='draft'){
      const i={Digit1:0,Digit2:1,Digit3:2}[e.code];
      if (i!==undefined && S.draft && S.draft[i]) takeCard(S.draft[i]);
      return;
    }
    if (strzalka(e, true)){ e.preventDefault(); return; }
    if (e.code==='KeyN' && ostatni && S.state==='play' && !S.demo && !onRunScreen()){ panTo(ostatni.x, ostatni.y); return; }      // skok tam, o czym mówił ostatni alarm
    if (runKey(e)) return;
    if (e.code==='Escape'){
      // Esc tylko odznacza. Wyjście do menu stawiało w tle pokaz i kasowało
      // partię bez pytania — w grze bez kampanii nie ma do czego wracać.
      S.sel=null; S.upSel=null; S.aim=null; S.moveSel=null;
    }
    if (e.code==='Space'){ e.preventDefault();
      if (S.state==='menu'){ resumeAudio(); newRun(); return; }
      if (S.state!=='play'){ if (!isCampaign()) newRun(); return; }
      if (!S.ready){ S.ready=true; syncOverlays(); return; }
      toggleStance(); return; }
    if (S.state!=='play') return;
    if (e.code==='Equal'||e.code==='NumpadAdd')  S.speed=Math.min(3,S.speed+1);
    if (e.code==='Minus'||e.code==='NumpadSubtract') S.speed=Math.max(1,S.speed-1);
    const n=+({Digit1:1,Digit2:2,Digit3:3,Digit4:4,Digit5:5}[e.code]||0);
    if (n) setStance(n-1);
    // Q/W/E/R to rozkazy generała (orders.js). Drogi: Z/X/C kierują całość na drogę, V rozdziela
    // po równo; w kampanii, gdzie rozkazów nie ma, zostają też pod starymi klawiszami.
    const O=(ORDERS.find(o=>e.code==='Key'+o.key)||{}).id;
    if (O && isWar()){ if (!e.repeat) pressOrder(O); }
    const L={KeyZ:0, KeyX:1, KeyC:2, KeyV:-1, ...(isWar() ? {} : {KeyQ:0, KeyW:1, KeyE:2, KeyR:-1})}[e.code];
    if (L!==undefined && !e.ctrlKey && !e.metaKey) setArmyLane(L);
    // kamera: F = za frontem, B = na bazę (duża mapa, dwa punkty zainteresowania)
    if (e.code==='KeyF') setFollow(cam.follow==='front'?'':'front');
    if (e.code==='KeyT') setView(viewId==='iso' ? 'skos' : 'iso');          // kąt kamery
    if (e.code==='KeyB' || e.code==='KeyH') setFollow(cam.follow==='base' ?'':'base');
  });
  addEventListener('keyup', e=>{ strzalka(e, false); });
}

export function initInput(){ initPointer(); initButtons(); initOrders(); initPlace(); }
export { worldTap };
