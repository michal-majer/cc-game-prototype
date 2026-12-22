/* =========================================================================
   FRONT — wejście: dotyk/mysz na polu (pan / pinch / tap), przyciski HUD,
   klawiatura. Tap na kratkę = buduj / ulepsz / rozbierz (zależnie od trybu).
   ========================================================================= */

import { B, CELL, BASE_X, BASE_Y, ROWS, COLS, CO, SELL_BACK, REPAIR_FRAC, SALV_CAP, BAL, cellAt, cellsOf, clamp } from './config.js';
import { S, say } from './state.js';
import { boom, resumeAudio, setMuted, isMuted } from './audio.js';
import { explode } from './effects.js';
import { app, cam, clampCam, screenToWorld, freeCam, setFollow, zoomAt, edge, setView, viewId } from './render.js';
import { fits, unlocked, canUp, upCost, mkBuilding, recalcPower, clearCells,
         canMove, moveCost, moveBuilding, investedIn, fitsMoved } from './buildings.js';
import { setStance, toggleStance, setArmyLane } from './sim.js';
import { isCampaign, isWar } from './campaign.js';
import { showMenu } from './menu.js';
import { takeCard } from './cards.js';
import { toast, syncOverlays } from './hud.js';
import { newRun } from './game.js';
import { pressOrder, aimTap, initOrders } from './ordersui.js';

const qs = id => document.getElementById(id);

// ulepszenie budynku — wołane z drugiego tapnięcia i z przycisku ULEPSZ w panelu
function doUpgrade(b){
  if (b && (b.build||0)>0){ toast('W BUDOWIE'); return; }
  if (!b || !canUp(b)){ toast('MAKS. POZIOM'); return; }
  const cost=upCost(b);
  if (S.money<cost){ say('BRAK ŚRODKÓW — '+cost+' kr.','warn'); toast('BRAK ŚRODKÓW — '+cost+' kr.'); return; }
  S.money-=cost; b.lvl++;
  say('ULEPSZONO — '+B[b.type].name+' '+'I'.repeat(b.lvl),'good');
  b.flash=1; explode(b.x,b.y,10,B[b.type].col,'puff'); boom(0.1); recalcPower();
}

function worldTap(px,py){
  if (S.state!=='play') return;
  const w=screenToWorld(px,py);
  if (aimTap(w.x,w.y)) return;                 // rozkaz w ręku: tapnięcie wskazuje cel, nie kratkę
  const cell=cellAt(w.x,w.y);
  if (!cell){ if (S.sel==='MOVE') S.moveSel=null; return; }
  const {c,r}=cell, g=S.grid[r][c];

  /* PRZESUŃ — dwa tapnięcia: chwyć budynek, wskaż kratkę. Ciasna siatka ma
     wymuszać PLANOWANIE, ale nie karać za pomyłkę bardziej niż za złą
     strategię: jedna elektrownia w złym miejscu potrafiła zamknąć jedyne
     miejsce na rafinerię i zakleszczyć całą misję.                          */
  if (S.sel==='MOVE'){
    if (!S.moveSel){
      const b=g.b;
      if (!b) return;
      if (!canMove(b)){ toast(b.type==='hq' ? 'SZTABU NIE PRZESUNIESZ' : 'W BUDOWIE'); return; }
      S.moveSel=b; say('CHWYTASZ — '+B[b.type].name+' · wskaż kratkę · '+moveCost(b)+' kr.','warn');
      return;
    }
    const b=S.moveSel, cost=moveCost(b);
    // Odkładamy TYLKO po tapnięciu w kratkę-kotwicę. „Dowolna własna kratka”
    // zjadała przesunięcie o jedno pole — a to najczęstsza korekta, jaka jest.
    if (c===b.c && r===b.r){ S.moveSel=null; return; }
    if (S.money<cost){ toast('BRAK ŚRODKÓW — '+cost+' kr.'); return; }
    if (!fitsMoved(b,c,r)){ toast('TU SIĘ NIE ZMIEŚCI'); return; }
    S.money-=cost;
    moveBuilding(b,c,r);
    say('PRZENIESIONO — '+B[b.type].name+' · −'+cost+' kr.','good');
    explode(b.x,b.y,12,B[b.type].col,'puff'); boom(0.12);
    S.moveSel=null;
    return;
  }

  if (S.sel==='SELL'){
    if (!g.b && g.seam){
      const salv=Math.floor(Math.min(g.ore, SALV_CAP)*BAL.CLEAR_SALV);   // zaoranie płaci max z SALV_CAP — bez farmy z odrośniętych żył
      S.money+=salv; if (S.stat) S.stat.inc.zlom+=salv; g.ore=0; g.seam=false;
      say(salv>0?'ŻYŁA ZAORANA — ODZYSK '+salv+' kr.':'ŻYŁA ZAORANA — NIE ODROŚNIE','warn');
      explode(BASE_X+(c+0.5)*CELL, BASE_Y+(r+0.5)*CELL, 18, CO.ore,'puff'); boom(0.2); S.shake=Math.max(S.shake,4);
      return;
    }
    const b=g.b; if (!b) return;
    if (b.type==='hq'){ say('SZTABU NIE SPRZEDASZ','warn'); toast('SZTABU NIE SPRZEDASZ'); return; }
    const frac=clamp(b.hp/b.maxHp,0,1);          // uszkodzony budynek wart mniej przy rozbiórce: 50% z WARTOŚCI, nie z pełnego kosztu
    const back=Math.floor(investedIn(b)*SELL_BACK*frac); S.money+=back; if (S.stat) S.stat.inc.zlom+=back;
    const underC=(b.build||0)>0;
    say((underC?'ANULOWANO BUDOWĘ — ':'ROZEBRANO — ')+B[b.type].name+' · +'+back+' kr.','good');
    if (b._view){ b._view.destroy({children:true}); b._view=null; }
    clearCells(b); S.buildings.splice(S.buildings.indexOf(b),1);
    explode(b.x,b.y,16,CO.dim,'puff'); boom(0.14); S.shake=Math.max(S.shake,3); recalcPower();
    return;
  }
  if (S.sel==='REPAIR'){
    const b=g.b; if (!b) return;
    if ((b.build||0)>0){ toast('W BUDOWIE'); return; }
    if (b.hp>=b.maxHp){ toast('PEŁNE HP'); return; }
    const miss=1-clamp(b.hp/b.maxHp,0,1);
    const cost=Math.ceil(investedIn(b)*miss*REPAIR_FRAC);   // im bardziej uszkodzony, tym drożej
    if (S.money<cost){ say('BRAK ŚRODKÓW — '+cost+' kr.','warn'); toast('BRAK ŚRODKÓW — '+cost+' kr.'); return; }
    S.money-=cost; b.hp=b.maxHp; b.flash=1;
    say('NAPRAWIONO — '+B[b.type].name+' · −'+cost+' kr.','good');
    explode(b.x,b.y,12,CO.ok,'puff'); boom(0.12);
    return;
  }
  if (!S.sel){
    const b=g.b;
    if (!b){ S.upSel=null; return; }        // tap w puste pole → zamknij panel ulepszenia
    if (S.upSel!==b){ S.upSel=b; return; }   // 1. tap: pokaż panel (co ulepszy i za ile)
    doUpgrade(b);                            // 2. tap w ten sam budynek: potwierdź
    return;
  }
  // budowa
  if (fits(S.sel,c,r)){
    if (!unlocked(S.sel)){ S.sel=null; return; }
    if (S.money<B[S.sel].cost){ say('BRAK ŚRODKÓW','warn'); toast('BRAK ŚRODKÓW'); return; }
    S.money-=B[S.sel].cost; mkBuilding(S.sel,c,r);
    say('ROZPOCZĘTO BUDOWĘ — '+B[S.sel].name,'good'); boom(0.15); recalcPower();
  } else {
    let kill=0; for (const [cc,rr] of cellsOf(S.sel,c,r)) if (rr>=0&&rr<ROWS&&cc>=0&&cc<COLS&&S.grid[rr][cc].seam) kill++;
    if (kill) toast('KRATKA ZAJĘTA PRZEZ ŻYŁĘ');
  }
}

/* Przewijanie krawędzią — tylko MYSZ (palec przy brzegu to nie zamiar
   przewijania). Słuchamy na oknie, bo HUD leży nad canvasem. Nad przyciskiem
   ani nad panelem HUD (pasek budowy, suwak, górny pasek) nie przewijamy. Kursor poza oknem albo
   utrata fokusu zatrzymuje kamerę. Wyjątek: panel dowodzenia stoi NA prawej
   krawędzi okna, więc jego ostatnie piksele też przewijają w prawo.          */
const EDGE_PX = 18;
function initEdgeScroll(){
  const stop = () => { edge.dir = 0; edge.k = 0; };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || e.buttons){ stop(); return; }
    const w = innerWidth, x = e.clientX, brzeg = x >= w - 9 && e.target.closest && e.target.closest('#side');
    if (!brzeg && e.target.closest && e.target.closest('button, .hud, #menu:not(.hidden)')){ stop(); return; }
    if (x <= EDGE_PX){ edge.dir = -1; edge.k = 1 - Math.max(0, x)/EDGE_PX; }
    else if (x >= w - 1 - EDGE_PX){ edge.dir = 1; edge.k = 1 - Math.max(0, w - 1 - x)/EDGE_PX; }
    else stop();
  });
  document.addEventListener('mouseleave', stop);
  addEventListener('blur', stop);
}

// pole: pan / pinch / tap
function initPointer(){
  initEdgeScroll();
  const el=app.canvas;
  const pts=new Map();
  let mode='', startX=0, startY=0, moved=false, pinchD=0, pinchZoom=1;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

  el.addEventListener('pointerdown', e=>{
    if (e.button===2) return;                    // prawy tylko odkłada (contextmenu niżej)
    resumeAudio();
    el.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, {x:e.offsetX, y:e.offsetY});
    if (pts.size===1){ mode='maybe'; startX=e.offsetX; startY=e.offsetY; moved=false; }
    else if (pts.size===2){ mode='pinch';
      const [a,b]=[...pts.values()]; pinchD=dist(a,b); pinchZoom=cam.zoom; }
  });
  el.addEventListener('pointermove', e=>{
    const P=pts.get(e.pointerId); if (P){ P.x=e.offsetX; P.y=e.offsetY; }
    const w=screenToWorld(e.offsetX,e.offsetY);
    S.wmouse.x=w.x; S.wmouse.y=w.y; S.wmouse.over=true;
    if (mode==='pinch' && pts.size>=2){
      freeCam();                       // gracz chwycił pole — kamera przestaje prowadzić
      const [a,b]=[...pts.values()]; const nd=dist(a,b);
      const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      zoomAt(mid.x, mid.y, pinchZoom*(nd/(pinchD||1)));
      return;
    }
    if (mode==='maybe' || mode==='pan'){
      const dx=e.offsetX-startX, dy=e.offsetY-startY;
      if (!moved && Math.hypot(dx,dy)>8){ moved=true; mode='pan'; freeCam(); }
      if (mode==='pan'){ cam.panX+=e.movementX||0; cam.panY+=e.movementY||0; clampCam(); }
    }
  });
  const up=e=>{
    if (mode==='maybe' && !moved){ worldTap(startX,startY); }
    pts.delete(e.pointerId);
    if (pts.size===0) mode='';
    else if (pts.size===1) mode='pan';
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('pointerleave', ()=>{ S.wmouse.over=false; });
  el.addEventListener('contextmenu', e=>{ if (S.aim || S.sel){ e.preventDefault(); S.aim=null; S.sel=null; } });      // prawy przycisk: odłóż to, co w ręku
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
    const t=S.reportJSON||''; if (!t){ toast('BRAK RAPORTU'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(t).then(()=>toast('RAPORT SKOPIOWANY'), ()=>toast('NIE SKOPIOWANO'));
    else toast('BRAK SCHOWKA — RAPORT W KONSOLI');
  });
  qs('log-toggle').addEventListener('click', ()=>qs('log').classList.toggle('show'));
  qs('up-btn').addEventListener('click', ()=>{ resumeAudio(); doUpgrade(S.upSel); });
  qs('up-close').addEventListener('click', ()=>{ S.upSel=null; });

  addEventListener('keydown', e=>{
    if (S.state==='draft'){
      const i={Digit1:0,Digit2:1,Digit3:2}[e.code];
      if (i!==undefined && S.draft && S.draft[i]) takeCard(S.draft[i]);
      return;
    }
    if (e.code==='Escape'){
      // Esc tylko odznacza. Wyjście do menu stawiało w tle pokaz i kasowało
      // partię bez pytania — w grze bez kampanii nie ma do czego wracać.
      S.sel=null; S.upSel=null; S.aim=null;
    }
    if (e.code==='Space'){ e.preventDefault();
      if (S.state==='menu'){ resumeAudio(); newRun(); return; }
      if (S.state!=='play'){ if (!isCampaign()) newRun(); return; }
      if (!S.ready){ S.ready=true; syncOverlays(); return; }
      toggleStance(); return; }
    if (S.state!=='play') return;
    if (e.code==='Equal'||e.code==='NumpadAdd')  S.speed=Math.min(3,S.speed+1);
    if (e.code==='Minus'||e.code==='NumpadSubtract') S.speed=Math.max(1,S.speed-1);
    if (e.code==='ArrowRight') setStance(S.si+1);
    if (e.code==='ArrowLeft')  setStance(S.si-1);
    const n=+({Digit1:1,Digit2:2,Digit3:3,Digit4:4,Digit5:5}[e.code]||0);
    if (n) setStance(n-1);
    // Q/W/E/R to rozkazy generała (orders.js). Drogi: Z/X/C kierują całość na drogę, V rozdziela
    // po równo; w kampanii, gdzie rozkazów nie ma, zostają też pod starymi klawiszami.
    const O={KeyQ:'nalot', KeyW:'desant', KeyE:'zryw', KeyR:'glowica'}[e.code];
    if (O && isWar()){ if (!e.repeat) pressOrder(O); }
    const L={KeyZ:0, KeyX:1, KeyC:2, KeyV:-1, ...(isWar() ? {} : {KeyQ:0, KeyW:1, KeyE:2, KeyR:-1})}[e.code];
    if (L!==undefined && !e.ctrlKey && !e.metaKey) setArmyLane(L);
    // kamera: F = za frontem, B = na bazę (duża mapa, dwa punkty zainteresowania)
    if (e.code==='KeyF') setFollow(cam.follow==='front'?'':'front');
    if (e.code==='KeyT') setView(viewId==='iso' ? 'skos' : 'iso');          // kąt kamery
    if (e.code==='KeyB') setFollow(cam.follow==='base' ?'':'base');
  });
}

export function initInput(){ initPointer(); initButtons(); initOrders(); }
export { worldTap };
