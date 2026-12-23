/* =========================================================================
   FRONT — HUD (DOM overlay). Wszystkie odczyty stanu → do #elementów.
   Pasek budowy, suwak linii, karty, dziennik, overlaye końca gry.
   ========================================================================= */

import {
  CO, B, U, BAR, STANCES, TERR_MAX, WAVE_TIME, EPATIENCE, EPAT_MASS, pl,
  beats, fears, bBeats, fighters, WAR, TECH, tierOf
} from './config.js';
import { S, say, SECT } from './state.js';
import { isMuted, tyk, sygnal } from './audio.js';
import { lektorTick, mow, zWiadomosci, pingi } from './lektor.js';
import { linkOf, linkText, placeText } from './layout.js';
import { incomeRate, oreStat, seamsAlive, fieldsOwned, shaftIncome } from './economy.js';
import { updatePlace, repairCost, sellBack } from './place.js';
import { terrIncome } from './sectors.js';
import { radarLvl, unlocked, reqText, canUp, upCost, upText, lvlGate, tier, canMove, moveCost } from './buildings.js';
import { eComp, eCompN, eRatio, wavePlan } from './enemy.js';
import { takeCard } from './cards.js';
import { setStance, setArmyLane, waveInterval } from './sim.js';
import { MIS, feat, isCampaign, isWar, goalText, goalNow, goalDone } from './campaign.js';
import { updateOrders } from './ordersui.js';
import { maxLanes, BASE_X, BASE_Y, BASE_R, CELL, COLS, ROWS, LANE_Y, LANE_HALF,
         fieldX1, CAP_R, roadCount, roadName, roadY, roadHalf, fieldHalf,
         sectKind, splitX, mergeX } from './config.js';
import { cam, viewport, panTo, fieldEnd, resizeCam, radar, viewId } from './render.js';
import { thumb3d, unitThumb3d, unitArt3d, isSquad } from './scene3d.js';
import { PDOC, pdoc, setPdoc } from './doctrine.js';
import { I, ic } from './icons.js';

// Miniatura budynku na kafel paska budowy — ten sam model 3D, który stanie na siatce,
// przycięty do samej bryły.
const thumbs = {};
function crop(src){
  if (!src) return '';
  const w = src.width, h = src.height, px = src.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y*w + x)*4 + 3] > 8){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return '';
  const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
  c.getContext('2d').drawImage(src, -x0, -y0);
  return c.toDataURL();
}
function thumb(t){ return t in thumbs ? thumbs[t] : (thumbs[t] = crop(thumb3d(t))); }
/* IKONY JEDNOSTEK I BUDYNKÓW jako klasy CSS (.ui-inf-e, .bi-rocket): obrazek
   renderuje się raz z modelu 3D, a potem wstawia się go samą nazwą klasy —
   plan szturmu i dymki przerysowują się często, więc nie wozimy w nich danych. */
let iconsReady = false;
export function ensureIcons(){
  if (iconsReady) return; iconsReady = true;
  let css = '';
  for (const t of Object.keys(U).filter(k => !U[k].cargo)) for (const sd of ['p', 'e']){ const u = crop(unitThumb3d(t, sd, 72)); if (u) css += `.ui-${t}-${sd}{background-image:url(${u})}`; }
  for (const t of BAR){ const u = thumb(t); if (u) css += `.bi-${t}{background-image:url(${u})}`; }
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
}
// duże portrety na karty wyprawy: po jednym na raz, żeby ekran nie czekał na wszystkie; do tego czasu karta pokazuje miniaturę
let artQ = null;
export function ensureArt(list){
  if (artQ) return; artQ = [...list]; const st = document.head.appendChild(document.createElement('style'));
  const next = () => { const t = artQ.shift(); if (!t) return; const u = crop(unitArt3d(t)), m = isSquad(t) ? crop(unitArt3d(t, 192, 1)) : '';      // .um: jeden żołnierz na małe kafle, drużyna byłaby tam nieczytelna
    if (u) st.append(`.ua-${t}${m ? '' : `, .um-${t}`}{background-image:url(${u}) !important}` + (m ? `.um-${t}{background-image:url(${m}) !important}` : '')); setTimeout(next, 30); };
  setTimeout(next, 30);
}
const put = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const uico = (t, sd = 'e') => `<i class="ui ui-${t}-${sd}" title="${U[t].name}"></i>`;
const bico = t => `<i class="ui bi-${t}" title="${B[t].name}"></i>`;

const qs = id => document.getElementById(id);
// rodzaj karty: barwa i ikona
const KART = { Wojsko:['#7cc0ff','wojsko'], Pancerz:['#a9c9e6','plyty'], Pojazdy:['#6fe0cf','tryby'], Zaplecze:['#ffb648','sklad'], Ruda:['#ffb648','ruda'], Baza:['#62dd93','kratki'], Wróg:['#ff8a70','lowca'], Rozkazy:['#ffc83d','zryw'], 'Żołnierze':['#7cc0ff','wojsko'] };
let logShown='', compShown='';

/* --------------------------- PANEL DOWODZENIA ----------------------------
   Szeroki ekran ma układ z klasycznych RTS-ów: prawy bok to radar, kredyty,
   słup mocy i siatka budowy, a pole walki dostaje całą wysokość okna. Telefon
   zostaje przy pasku na dole. To TE SAME elementy — przenosimy je między
   szufladami, więc nasłuchy i odczyty nie wiedzą, w którym układzie są.      */
const WIDE = matchMedia('(min-width:900px) and (min-height:521px)');
const TALL = matchMedia('(min-height:690px)');
let plain = false, krHud = null;                          // wyprawa ma własny pasek (runui.js), więc klasyczny HUD i boczny panel schodzą z ekranu
export const setKrHud = f => { krHud = f; };
export function setPlainHud(on){ if (plain === on) return; plain = on; document.body.classList.toggle('run', on); layoutSide(); resizeCam(); }
export const sideOn = () => WIDE.matches && !plain;
export function layoutSide(){
  const on = sideOn(), app = qs('app'), tb = qs('topbar');
  document.body.classList.toggle('cc', on);
  if (on){ qs('side-radar').append(qs('minimap')); qs('side-res').append(qs('cr-stat'), qs('pw-stat')); qs('side-build').append(qs('buildbar')); }
  else { tb.prepend(qs('cr-stat'), qs('army-stat'), qs('pw-stat')); app.append(qs('minimap'), qs('buildbar')); }
  const foot = on && TALL.matches; document.body.classList.toggle('cc-foot', foot); (foot ? qs('side-foot') : app).append(qs('intel'));      // wywiad schodzi do panelu, gdy jest na niego miejsce
}
for (const q of [WIDE, TALL]) q.addEventListener('change', () => { layoutSide(); resizeCam(); });
// słup mocy: wysokość to produkcja, kreska to pobór; gdy kreska wystaje nad słup, baza gaśnie
function updatePower(){
  const el = qs('pwv'), top = Math.max(24, S.supply, S.drain)*1.12, k = S.drain/Math.max(1, S.supply);
  el.firstElementChild.style.height = (S.supply/top*100).toFixed(1) + '%'; el.lastElementChild.style.bottom = (S.drain/top*100).toFixed(1) + '%';
  el.className = k > 1 ? 'bad' : k > 0.85 ? 'mid' : '';
  document.body.classList.toggle('bezpradu', S.offBrown > 0 && S.state === 'play');
}

/* LICZNIK KREDYTÓW nie skacze, tylko dobiega do stanu konta i tyka: słychać, że
   poszły pieniądze. Trwa to ułamek sekundy, a kafle i karty i tak patrzą na S.money. */
let krStan = null, krT = 0;
export function kredyty(){
  const t = performance.now(), dt = Math.min(0.1, (t - krT)/1000), d = S.money - (krStan ?? S.money); krT = t;
  if (krStan == null || Math.abs(d) < 1.5 || S.state !== 'play') krStan = S.money;
  else { krStan += Math.sign(d)*Math.min(Math.abs(d), Math.max(1, Math.abs(d)*Math.min(1, dt*9))); if (Math.abs(d) > 30) tyk(d > 0); }
  return String(Math.max(0, Math.floor(krStan)));
}

/* --------------------------- pasek budowy -------------------------------- */
/* DYMEK KAFLA. Kafel pokazuje ikonę i cenę; nazwa, pełny koszt i opis pojawiają
   się nad nim po najechaniu (mysz) albo po wybraniu (dotyk). Treść bierze się
   z tych samych pól kafla co dotąd, tylko nie leżą już na pasku.              */
let hoverTile = null;
function tileInfo(){
  const box=qs('tileinfo'), bar=qs('buildbar');
  const el = hoverTile || [...bar.children].find(e => e.classList.contains('on'));
  // gdy kursor jest już na polu, dymek schodzi z drogi: tam rządzi podgląd miejsca (render.drawLinks)
  if (!el || S.state!=='play' || (!hoverTile && S.wmouse.over && sideOn())){ box.classList.add('hidden'); if (!el) box._h = ''; return; }
  const t = s => { const n = el.querySelector(s); return n ? n.textContent : ''; };
  const kx = el.querySelector('.kx');
  const html = `<b>${t('.nm')}</b><div class="c">${t('.cost')}</div>` + (t('.desc') ? `<div class="d">${t('.desc')}</div>` : '')
             + (kx && sideOn() && !el.classList.contains('lock') ? kx.innerHTML : '') + (el.classList.contains('rec') ? '<div class="r">Dobra odpowiedź na następną falę</div>' : '');
  if (box._h !== html){ box.innerHTML = html; box._h = html; box._t = performance.now(); }
  if (S.place){ box.classList.add('hidden'); return; }                        // opis pokazuje pasek POSTAW
  // na telefonie dymek leży na polu: po chwili oddaje je pod stawianie (ponowne dotknięcie kafla pokazuje go znów)
  if (!sideOn() && performance.now() - box._t > 2800){ box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const r = el.getBoundingClientRect(), w = box.offsetWidth || 220;
  if (sideOn()){                                             // panel z prawej: dymek wychodzi w lewo, na pole
    box.style.left = (qs('side').getBoundingClientRect().left - w - 8) + 'px'; box.style.bottom = 'auto';
    box.style.top = Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, r.top)) + 'px';
    return;
  }
  box.style.top = 'auto';
  box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left)) + 'px';
  box.style.bottom = (window.innerHeight - r.top + 8) + 'px';
}
export function buildBar(){
  const bar=qs('buildbar'); bar.innerHTML=''; hoverTile=null;
  ensureIcons();
  bar.onmouseover = e => { hoverTile = e.target.closest('.tile'); };
  bar.onmouseleave = () => { hoverTile = null; };
  // Pasek pokazuje TYLKO to, co misja odblokowała. Misja 1 ma na nim dwa budynki,
  // nie trzynaście — odblokowania rozłożone na całą kampanię (FRONT.md §4.5).
  const list = MIS().unlock ? BAR.filter(t => MIS().unlock.includes(t)) : BAR;
  // gra dowolna: kafle stoją grupami T1 / T2 / T3, a nagłówek mówi, co otwiera próg
  let tr=0; const war=isWar(); bar.classList.toggle('tiers', war);
  for (const t of (war ? [...list].sort((a,b)=>tierOf(a)-tierOf(b)) : list)){
    if (war && tierOf(t)!==tr){ tr=tierOf(t); const h=document.createElement('div'); h.className='tier'; h.dataset.tier=tr; h.innerHTML=`<b>T${tr}</b><span></span><i></i>`; bar.appendChild(h); }
    const el=document.createElement('div'); el.className='tile'; el.dataset.type=t;
    el.innerHTML=`<span class="ico"></span><span class="nm"></span><span class="fp"></span>`+
                 `<span class="cost"></span><span class="desc"></span><span class="pr"></span><span class="own"></span><span class="clk"></span><span class="got">Gotowe</span>`;
    /* KONTRY NA KAFLU. W rogu: kogo to bije (ikony w barwie wroga) — decyzja
       „co postawić" ma się dać podjąć jednym spojrzeniem na pasek i plan szturmu.
       Pełny obraz (bije / boi się / umiejętność) jest w dymku.                  */
    const bt = bBeats(t), un = B[t].unit;
    if (bt.length){
      const ct=document.createElement('span'); ct.className='ct'; ct.innerHTML=bt.slice(0,3).map(k=>uico(k,'e')).join(''); el.appendChild(ct);
      const fr = un ? fears(un) : [], ab = un && U[un].ab;
      const kx=document.createElement('span'); kx.className='kx';
      kx.innerHTML = `<div class="k"><span>Bije</span>${bt.map(k=>uico(k,'e')).join('')}</div>`
                   + (fr.length ? `<div class="k"><span>Boi się</span>${fr.map(k=>uico(k,'e')).join('')}</div>` : '')
                   + (ab ? `<div class="a"><b>${ab.name}.</b> ${ab.desc}</div>` : '');
      el.appendChild(kx);
    }
    const pic = thumb(t);
    if (pic){ const i=document.createElement('span'); i.className='pic'; i.style.backgroundImage='url('+pic+')'; el.prepend(i); el.classList.add('haspic'); }
    el.addEventListener('click', ()=>onBuildTile(t));
    bar.appendChild(el);
  }
  bar.classList.toggle('tools', !!(feat('sell') || feat('move') || feat('repair')));
  if (feat('sell')){
  const sell=document.createElement('div'); sell.className='tile sell'; sell.dataset.type='SELL';
  sell.innerHTML=`<span class="ico">${I.rozbierz}</span><span class="nm">Rozbierz</span>`+
                 `<span class="cost warn">zwrot do 50%</span><span class="desc">Budynek zwraca połowę wartości, jeśli jest cały. Zaorana żyła zwraca 40%.</span>`;
  sell.addEventListener('click', ()=>{ S.sel = S.sel==='SELL'?null:'SELL'; S.upSel=null; });
  bar.appendChild(sell);
  }
  if (feat('move')){
  const mv=document.createElement('div'); mv.className='tile move'; mv.dataset.type='MOVE';
  mv.innerHTML=`<span class="ico">${I.przesun}</span><span class="nm">Przesuń</span>`+
               `<span class="cost warn">25% wartości</span>`+
               `<span class="desc">Wskaż budynek, a potem nową kratkę. W czasie przeprowadzki nie działa.</span>`;
  mv.addEventListener('click', ()=>{ S.sel = S.sel==='MOVE'?null:'MOVE'; S.upSel=null; S.moveSel=null; });
  bar.appendChild(mv);
  }
  if (feat('repair')){
  const rep=document.createElement('div'); rep.className='tile repair'; rep.dataset.type='REPAIR';
  rep.innerHTML=`<span class="ico">${I.klucz}</span><span class="nm">Napraw</span>`+
                `<span class="cost warn">cena zależy od uszkodzeń</span><span class="desc">Przywraca budynkowi pełną wytrzymałość.</span>`;
  rep.addEventListener('click', ()=>{ S.sel = S.sel==='REPAIR'?null:'REPAIR'; S.upSel=null; });
  bar.appendChild(rep);
  }
}
// Co idzie w NASTĘPNEJ fali i czym to bić. Zagrożenie = typ, który niesie co najmniej
// ćwierć siły fali; kafel jest „polecany", gdy jego jednostka albo broń ma na nie kontrę.
function nextThreats(){
  const plan = wavePlan();
  const comp = plan ? (S.wave < plan.length ? eCompN(S.wave+1) : null) : (radarLvl()>=2 ? eComp() : null);
  if (!comp) return [];
  const sila = k => comp[k]*(SILA_HP[k]||60), all = Object.keys(comp).reduce((s,k)=>s+sila(k), 0) || 1;
  return Object.keys(comp).filter(k => sila(k) >= all*0.25).sort((a,b)=>sila(b)-sila(a));
}
function updateBar(){
  const bar=qs('buildbar'), thr = nextThreats(), own = {}, wip = {};
  // ile czego stoi i jak daleko jest najbliższa budowa — zegar kręci się na samym kaflu
  for (const b of S.buildings){ own[b.type] = (own[b.type]||0) + 1; if (b.build > 0 && b.buildMax > 0) wip[b.type] = Math.max(wip[b.type]||0, 1 - b.build/b.buildMax); }
  for (const el of bar.children){
    if (el.dataset.tier){ updateTier(el, wip); continue; }
    const t=el.dataset.type;
    if (t==='SELL'){ el.classList.toggle('on', S.sel==='SELL'); continue; }
    if (t==='REPAIR'){ el.classList.toggle('on', S.sel==='REPAIR'); continue; }
    if (t==='MOVE'){ el.classList.toggle('on', S.sel==='MOVE'); continue; }
    const d=B[t], lock=!unlocked(t), afford=S.money>=d.cost;
    if (el._lk===true && !lock) mow('Nowe opcje budowy', 3, 8); el._lk=lock;
    el.classList.toggle('lock', lock);
    el.classList.toggle('rec', !lock && thr.length>0 && bBeats(t).includes(thr[0]));
    el.classList.toggle('poor', !lock && !afford);
    el.classList.toggle('on', S.sel===t);
    el.querySelector('.nm').textContent = d.name;
    const costEl=el.querySelector('.cost'), descEl=el.querySelector('.desc');
    { const pr = el.querySelector('.pr'); if (pr._l !== lock || pr._c !== d.cost){ pr._l = lock; pr._c = d.cost; pr.innerHTML = lock ? ic('klodka') : d.cost; } }
    el.querySelector('.own').textContent = own[t] ? '×'+own[t] : '';
    // skończona budowa: kafel przez chwilę miga napisem, jak w każdym C&C
    const wt = wip[t] != null; if (el._w && !wt && (own[t]||0) >= el._w){ el._g = performance.now() + 2600; } el._w = wt ? own[t] : 0;
    el.classList.toggle('gotowe', !wt && el._g > performance.now());
    el.classList.toggle('wip', wt); if (wip[t] != null) el.querySelector('.clk').style.setProperty('--p', Math.round(wip[t]*100)+'%');
    if (lock){ costEl.textContent='Najpierw postaw: '+reqText(t); costEl.style.color=''; descEl.textContent=d.desc||''; }
    else {
      const extra = d.sup?', daje '+d.sup+' mocy' : (d.drn?', bierze '+d.drn+' mocy':'');
      costEl.textContent = d.cost+' kr.'+extra;
      costEl.style.color = afford?'':CO.red;
      // Budynek wystawiający jednostki mówi wprost, że jego KRATKA to szyk —
      // inaczej reguła istnieje tylko w zachowaniu armii, czyli nie istnieje.
      let sub=d.desc||'';
      if (d.unit) sub='Co falę wystawia '+(d.count||1)*(isWar()?WAR.MASS:1)+'× '+U[d.unit].name.toLowerCase()+(isWar() ? '. Wiersz to '+(roadCount()>1?'droga':'flanka')+', kolumna to rząd w szyku.' : '. Kratka to miejsce w szyku.');
      descEl.textContent=sub;
    }
  }
  tileInfo();
}
// nagłówek progu: zamknięty → budynek, który go otwiera (albo postęp jego budowy); otwarty → tylko T1/T2/T3
function updateTier(el, wip){
  const n=+el.dataset.tier, gate=TECH.GATE[n], open=tier()>=n, p=wip[gate];
  const s = n===1 ? 'od początku' : open ? 'otwarty' : sideOn() ? 'otwiera go '+B[gate].name.toLowerCase() : B[gate].name, k = p!=null ? Math.round(p*100) : open ? 100 : 0;
  el.classList.toggle('open', open); el.classList.toggle('wip', p!=null);
  if (el.children[1].textContent!==s) el.children[1].textContent=s;
  if (el._k!==k){ el._k=k; el.style.setProperty('--p', k+'%'); }
}
function onBuildTile(t){
  if (!unlocked(t)){ toast('Najpierw postaw: '+reqText(t)); return; }
  S.sel = S.sel===t ? null : t; S.upSel=null;
}

/* --------------------------- suwak linii --------------------------------- */
export function buildStanceSlider(){
  const s=qs('stance-slider'); s.innerHTML='';
  const n = feat('stance') || 0;
  s.classList.toggle('hidden', n < 2);
  STANCES.slice(0, Math.max(0,n)).forEach((st,i)=>{
    const el=document.createElement('div'); el.className='seg';
    el.innerHTML=`<span class="sn">${st.n}</span><span class="sd"></span>`;
    el.addEventListener('click', ()=>setStance(i));
    s.appendChild(el);
  });
}
function updateStanceSlider(){
  const s=qs('stance-slider');
  const n = s.children.length;
  [...s.children].forEach((el,i)=>{
    const on=i===S.si, push=i===n-1 && n===STANCES.length;
    el.classList.toggle('on', on);
    el.classList.toggle('push', push);
    el.querySelector('.sd').textContent = on ? STANCES[i].d : '';
  });
}

/* ------------------------------- karty ----------------------------------- */
export function renderCards(){
  const row=qs('cards-row'); row.innerHTML='';
  qs('cards-title').textContent=S.draftT;
  qs('cards-sub').textContent=S.draftS;
  (S.draft||[]).forEach((c,i)=>{
    const [col, ico]=KART[c.k]||['#cfe0e6','gwiazda'];
    const el=document.createElement('button'); el.className='card'; el.style.setProperty('--k', col);
    el.innerHTML=`<span class="i">${ic(c.ico||ico)}</span><span class="k">${c.k}</span><span class="n">${c.n}</span><span class="d">${c.d}</span>${c.kto ? `<span class="kto">${c.kto.map(t => uico(t, 'p')).join('')}</span>` : ''}<span class="num">${i+1}</span>`;
    el.addEventListener('click', ()=>takeCard(c));
    row.appendChild(el);
  });
  S.draftAt = performance.now();                           // od tej chwili takeCard chwilę nie przyjmuje dotyku
  syncOverlays();
}
// elementy HUD-a, które w menu mają zniknąć razem z polem walki
const CHROME = ['side','topbar','place','intel','log','log-toggle','stance-slider','buildbar','objective','waveplan','lanes','minimap','orders','threat'];
export function syncOverlays(){
  const inMenu = S.state==='menu';
  for (const id of CHROME){ const el=qs(id); if (el) el.classList.toggle('off', inMenu); }
  qs('cards').classList.toggle('hidden', S.state!=='draft');
  const over = (S.state==='win'||S.state==='over');
  // W kampanii ekran końca robi menu (OCENA SZTABU) — stary raport runu zostaje
  // grze dowolnej, gdzie mierzy warianty i eskalację.
  qs('end').classList.toggle('hidden', !over || isCampaign() || !!S.kr);
  if (over && !isCampaign()){
    const win=S.state==='win';
    const t=qs('end-title'); t.textContent=win?'ZWYCIĘSTWO':'PORAŻKA'; t.className=win?'win':'lose';
    qs('end-reason').textContent=S.endReason;
    const mods = (S.run && S.run.mods.length) ? '. '+S.run.mods.map(m=>m.name).join(' i ') : '';
    qs('end-stats').textContent='Przeciwnik: '+S.doc.name+mods;
    const rep=qs('end-report');
    if (rep) rep.innerHTML = (S.report||[]).map(l => Array.isArray(l) ? `<div class="rep-k"><b>${l[0]}</b><small>${l[1]}</small></div>` : `<div class="rep-d">${l}</div>`).join('');
  }
  qs('ready').classList.toggle('hidden', !(S.state==='play' && !S.ready));
}

/* -------------------------------- MINIMAPA -------------------------------
   Mapa jest dużo większa od ekranu, więc gracz musi mieć CAŁOŚĆ na jednym
   pasku: gdzie stoi front, kto trzyma które mini-sztaby, gdzie jest jego baza
   i gdzie akurat patrzy kamera. Bez tego przewijanie jest zgadywaniem.

   Rysowane w 2D canvasie, nie w Pixi: minimapa należy do HUD-a, a HUD jest
   w DOM — dzięki temu nie wchodzi w kamerę świata ani w jej zoom.
   Klik / przeciągnięcie = przewiń tam (i zwolnij prowadzenie kamery).        */
let mmCv=null, mmCtx=null, szumCv=null, radBylo=-1, radT=-1e9;
// śnieg na ekranie radaru: jeden kwadrat szumu, za każdym razem przesunięty
function szum(g, w, h, a){
  if (!szumCv){ szumCv=document.createElement('canvas'); szumCv.width=szumCv.height=96; const c=szumCv.getContext('2d'), id=c.createImageData(96, 96); for (let i=0;i<id.data.length;i+=4){ const v=Math.random()*255|0; id.data[i]=v*0.8; id.data[i+1]=v; id.data[i+2]=v*0.86; id.data[i+3]=255; } c.putImageData(id, 0, 0); }
  const ox=Math.random()*96|0, oy=Math.random()*96|0; g.globalAlpha=a; for (let y=-oy;y<h;y+=96) for (let x=-ox;x<w;x+=96) g.drawImage(szumCv, x, y); g.globalAlpha=1;
}
export function initMinimap(){
  mmCv = qs('minimap'); if (!mmCv) return;
  mmCtx = mmCv.getContext('2d');
  const jump = e => {
    const r = mmCv.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left)/r.width));
    panTo(mmX2world(f), sideOn() ? LANE_Y + ((e.clientY - r.top)/r.height - 0.5)*mmHalf()/0.44 : LANE_Y);
  };
  let down=false;
  mmCv.addEventListener('pointerdown', e=>{ down=true; mmCv.setPointerCapture(e.pointerId); jump(e); });
  mmCv.addEventListener('pointermove', e=>{ if (down) jump(e); });
  mmCv.addEventListener('pointerup',   ()=>{ down=false; });
  mmCv.addEventListener('pointercancel',()=>{ down=false; });
}
// świat ↔ minimapa: pasek pokrywa BAZĘ i cały korytarz
const mmX0 = () => BASE_X - 20;
const mmX1 = () => fieldEnd();
const mmX2world = f => mmX0() + (mmX1()-mmX0())*f;
// ile świata mieści się w pół wysokości; radar w panelu jest prawie kwadratowy, więc jednej drogi nie rozciąga na całość
const mmHalf = () => Math.max(1, fieldHalf(), sideOn() ? (mmX1()-mmX0())*mmCv.clientHeight/Math.max(1, mmCv.clientWidth)*0.27 : 0);

function drawMinimap(){
  if (!mmCtx) return;
  const el = mmCv;
  /* Minimapa zarabia na siebie dopiero przy KILKU DROGACH — wtedy jest jedynym
     miejscem, gdzie widać, że obok toczy się druga walka. Przy jednej drodze
     (misje 1–3) pokazuje pasek z jedną kreską i zajmuje róg ekranu za darmo. */
  const warto = roadCount() > 1 || sideOn();
  el.classList.toggle('hidden', !warto);
  if (!warto) return;
  const wCss = el.clientWidth, hCss = el.clientHeight;
  if (!wCss || !hCss) return;
  const dpr = Math.min(2, window.devicePixelRatio||1);
  if (el.width !== Math.round(wCss*dpr) || el.height !== Math.round(hCss*dpr)){
    el.width = Math.round(wCss*dpr); el.height = Math.round(hCss*dpr);
  }
  const g = mmCtx;
  g.setTransform(dpr,0,0,dpr,0,0);
  g.clearRect(0,0,wCss,hCss);

  const x0=mmX0(), x1=mmX1(), sx = wCss/(x1-x0);
  const X = wx => (wx-x0)*sx;
  const midY = hCss/2;
  // pion skaluje się CAŁYM zasięgiem pola, żeby wszystkie drogi weszły na pasek
  const VH = mmHalf(), hy = v => midY + v*(hCss*0.44)/VH;

  g.fillStyle='#070b0c'; g.fillRect(0,0,wCss,hCss);
  // zdjęcie terenu pod spodem; drogi i cele rysują się na nim
  // bez radaru obraz jest blady i śnieży; postawiony radar włącza ekran jak stary telewizor (informacja jest ta sama)
  const rl = radarLvl() > 0 ? 1 : 0, bok = sideOn(); if (rl !== radBylo){ if (rl && radBylo === 0 && S.state === 'play'){ radT = performance.now(); sygnal('radar'); } radBylo = rl; }
  if (radar.cv){ const vy = VH/0.44/hCss; g.imageSmoothingEnabled = true; g.globalAlpha = bok && !rl ? 0.42 : 0.78; g.drawImage(radar.cv, X(radar.x), (radar.y - LANE_Y)/vy + midY, radar.w*sx, radar.h/vy); g.globalAlpha = 1; }
  // korytarz — jaśniejszy od tła, inaczej pasek jest czarnym prostokątem
  // Każda DROGA to osobny trakt na pasku — minimapa musi pokazywać, że są trzy
  // niezależne kierunki, bo to jest cała treść decyzji „rozdziel czy skup".
  g.fillStyle='rgba(150,132,104,.34)';
  const sxs=splitX(), mxs=Math.min(mergeX(), fieldX1());
  const seg = (xa,xb,yFn,hFn) => {
    const step=Math.max(8,(xb-xa)/60);
    for (let x=xa; x<xb; x+=step){
      const cy=yFn(x), h=Math.max(1.5, (hy(hFn(x))-hy(0)));
      g.fillRect(X(x), hy(cy-LANE_Y)-h, Math.max(1.5,step*sx+0.6), h*2);
    }
  };
  if (!isFinite(sxs) || roadCount()<2) seg(BASE_R, fieldX1(), ()=>LANE_Y, x=>roadHalf(x));
  else {
    seg(BASE_R, sxs, ()=>LANE_Y, x=>roadHalf(x));
    for (let i=0;i<roadCount();i++) seg(sxs, mxs, x=>roadY(i,x), x=>roadHalf(x));
    seg(mxs, fieldX1(), ()=>LANE_Y, x=>roadHalf(x));
  }
  // baza
  g.fillStyle='#3c5566';
  g.fillRect(X(BASE_X), hy(-LANE_HALF*0.7), Math.max(3, COLS*CELL*sx), hy(LANE_HALF*0.7)-hy(-LANE_HALF*0.7));
  // mini-sztaby: kolor = kto trzyma. Sektor TOROWY rysuje się w swoim torze,
  // inaczej trzy sektory środka zlewają się w jedną plamę.
  for (const q of SECT){
    const cy=(q.y!=null?q.y:LANE_Y)-LANE_Y, hh=Math.max(60, roadHalf(q.x)*1.5);
    g.fillStyle = q.own===1 ? CO.warn : q.own===-1 ? CO.red : sectKind(q.kind).col;
    g.globalAlpha = q.own ? 1 : 0.55;
    if (sideOn()){ g.globalAlpha = 1; g.fillStyle = '#0a0f11'; g.fillRect(X(q.x)-5, hy(cy)-5, 10, 10); g.fillStyle = q.own===1 ? '#5aa8ff' : q.own===-1 ? CO.red : '#d8dee0'; g.fillRect(X(q.x)-3.5, hy(cy)-3.5, 7, 7); continue; }
    g.fillRect(X(q.x)-Math.max(1.5,CAP_R*sx/2), hy(cy-hh), Math.max(3,CAP_R*sx), hy(cy+hh)-hy(cy-hh));
    g.globalAlpha = 1;
  }
  for (const c of (S.crates||[])){ g.fillStyle='#58ff96'; g.fillRect(X(c.x)-2.5, hy(c.y-LANE_Y)-2.5, 5, 5); }
  // przyczółek / bastion wroga
  if (S.bastion && !S.bastion.dead){
    g.fillStyle = CO.red;
    g.fillRect(X(S.bastion.x)-2, hy(-LANE_HALF*0.7), 4, hy(LANE_HALF*0.7)-hy(-LANE_HALF*0.7));
  }
  // jednostki jako punkty — jedyna rzecz, która mówi „walka jest TAM"
  for (const u of S.units){
    if (u.hp<=0) continue;
    g.fillStyle = u.side==='p' ? '#7dc0ff' : '#ff8a7a';
    g.fillRect(X(u.x)-1.2, hy(u.y-LANE_Y)-1.2, 2.6, 2.6);
  }
  // linia frontu
  g.fillStyle='#ffffff'; g.fillRect(X(S.frontX)-0.5, 0, 1.4, hCss);
  // okno widoku — to ono mówi graczowi, którą część mapy właśnie widzi
  const vp = viewport();
  g.strokeStyle = cam.follow ? CO.ok : '#dfe8ea';
  g.lineWidth = 1.4;
  if (!sideOn()){ g.strokeRect(X(vp.x)+0.7, 1.4, Math.max(8, vp.w*sx)-1.4, hCss-2.8); return; }
  g.beginPath(); for (const p of vp.quad) g.lineTo(X(p.x), hy(p.y - LANE_Y)); g.closePath(); g.stroke();       // kamera patrzy skosem, więc okno jest równoległobokiem
  // omiatanie radaru: jasna smuga raz na kilka sekund
  const sw = ((performance.now()/4200) % 1)*(wCss + 60) - 30, gr = g.createLinearGradient(sw - 34, 0, sw, 0); gr.addColorStop(0, 'rgba(120,255,190,0)'); gr.addColorStop(1, 'rgba(120,255,190,.20)');
  g.fillStyle = gr; g.fillRect(sw - 34, 0, 34, hCss);
  // PINGI: kwadrat zbiega się do miejsca, o którym mówi lektor (klawisz N przenosi tam kamerę)
  for (const p of pingi){ const a = (performance.now() - p.t)/1000; if (a > 5) continue;
    const r = a < 0.9 ? 6 + 46*(1 - a/0.9) : 6; if (a > 0.9 && Math.floor(a*5) % 2) continue;
    g.strokeStyle = p.zly ? '#ff5a3c' : '#7df0a6'; g.lineWidth = 2; g.strokeRect(X(p.x) - r, hy(p.y - LANE_Y) - r, r*2, r*2); }
  const w1 = (performance.now() - radT)/700; if (!rl) szum(g, wCss, hCss, 0.10);
  if (w1 < 1){ szum(g, wCss, hCss, 1 - w1); const k = Math.max(0.01, Math.min(1, w1*2.2))*hCss/2; g.fillStyle = '#04070a'; g.fillRect(0, 0, wCss, hCss/2 - k); g.fillRect(0, hCss/2 + k, wCss, hCss/2 - k); }
}

/* ------------------------- cel misji + rozkaz torowy ---------------------- */
function updateObjective(){
  const el=qs('objective');
  if (!isCampaign() || S.state==='menu'){ el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const [now, target] = goalNow(), done = goalDone();
  el.classList.toggle('done', done);
  // Zegar celu: ile fal zostało, zanim misja przepadnie. Bez tego licznika
  // „do 6. fali" jest regułą, o której gracz dowiaduje się dopiero po porażce.
  const before = (MIS().goal||{}).before;
  qs('obj-lbl').textContent = (before && !done)
    ? 'Cel. Zostało fal: '+Math.max(0, before - S.wave)
    : 'Cel misji '+MIS().n;
  qs('obj-lbl').style.color = (before && !done && before - S.wave <= 1) ? CO.bad : '';
  qs('obj-txt').textContent = goalText();
  qs('obj-bar').style.width = Math.min(100, target? 100*now/target : 0)+'%';
  qs('obj-bar').style.background = done ? CO.ok : CO.warn;
  // Cel osiągnięty, ale misja trwa, bo `after` jeszcze nie minęło. Bez tej
  // linijki gracz widzi „2 / 2" i nie wie, czemu nic się nie dzieje — a to
  // właśnie tu jest treść misji 4: nie zdobycie dróg, tylko ich utrzymanie.
  // Czasownik świadomie neutralny: kredytów się nie „trzyma", a dróg tak.
  const after = (MIS().goal||{}).after;
  qs('obj-num').textContent = done ? 'Osiągnięty'
    : (after && S.wave < after && target && now >= target) ? 'Zaliczy się od fali '+after
    : now+' / '+target;
}
/* --------------------------- PLAN SZTURMU --------------------------------
   Autorski plan fal jest OBIETNICĄ (patrz missions.js): „pierwsze dwie lekkie,
   szósta i ósma uderzą ciasno". Dopóki siedział wyłącznie w danych i w jednym
   zdaniu odprawy, gracz nie miał jak go użyć — a cała misja 2 polega na tym,
   żeby ROZBUDOWAĆ SIĘ NA CZAS. Bez widocznego kształtu szturmu „co teraz
   postawić" jest zgadywanką, a nie planem.

   SKŁAD odsłania się tak jak dotąd: fale minione, bieżąca i NAJBLIŻSZA są
   jawne, dalsze pokazują samą SIŁĘ. Radar II dalej ma za co brać pieniądze —
   kupuje dokładny skład zawczasu, a nie samą świadomość, że coś nadchodzi.  */
const SILA_HP = { inf:60, rkt:50, tank:190, lazik:125, arty:70, kolos:430 };
const bar = () => MIS().unlock ? BAR.filter(t => MIS().unlock.includes(t)) : BAR;
const silaFali = comp => Object.keys(comp).reduce((s,k)=>s + comp[k]*(SILA_HP[k]||60), 0);
let planShown = '';
function updateWavePlan(){
  const el = qs('waveplan'), plan = wavePlan();
  if (!plan || !plan.length || S.state==='menu'){ el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const jawne = radarLvl()>=2;
  const sily = plan.map((_,i)=>silaFali(eCompN(i+1)));
  const max = Math.max(1, ...sily);
  // Okno wokół bieżącej fali — przy czternastu falach cała drabinka zjadłaby
  // ekran, a i tak liczy się to, co dopiero idzie.
  const N = plan.length, WID = 9;
  let od = Math.max(0, Math.min(N-WID, S.wave-3)); if (N<=WID) od = 0;
  const doI = Math.min(N, od+WID);
  let html = '';
  for (let i=od;i<doI;i++){
    const n = i+1, comp = eCompN(n);
    const stan = n <= S.wave ? 'past' : n === S.wave+1 ? 'next' : '';
    // SZPIC liczony wobec SZCZYTU CAŁEGO PLANU, nie wobec poprzedniej fali.
    // „Większa od poprzedniej o jedną trzecią" zapalało się przy każdym wyjściu
    // z oddechu — a wtedy czerwone są trzy fale z sześciu i nie znaczą nic.
    // Tak zapalają się te dwie, które naprawdę zrobią różnicę.
    const skok = sily[i] >= max*0.6 ? ' spike' : '';
    // Bez radaru widać CO przyjdzie, ale nie ILE — a „w trzeciej są pojazdy"
    // to jest właśnie ta informacja, na której planuje się rozbudowę. Radar II
    // dokłada liczby, więc dalej ma za co brać pieniądze.
    let txt = (jawne || n <= S.wave+1)
      ? (Object.keys(comp).map(k=>`<span class="wu">${comp[k]}${uico(k,'e')}</span>`).join('') || 'nikt')
      : (Object.keys(comp).map(k=>uico(k,'e')).join('') || 'nikt');
    // przy NASTĘPNEJ fali: czym ją bić (budynki, które już wolno stawiać)
    if (stan === 'next'){
      const thr = nextThreats(), kon = thr.length ? bar().filter(t => unlocked(t) && bBeats(t).includes(thr[0])).slice(0,2) : [];
      if (kon.length) txt += `<span class="wk">${ic('cofnij')}${kon.map(bico).join('')}</span>`;
    }
    html += `<div class="wp-row ${stan}${skok}"><span class="wp-n">${n}</span>` +
            `<span class="wp-sila"><i style="width:${Math.round(100*sily[i]/max)}%"></i></span>` +
            `<span class="wp-txt">${txt}</span></div>`;
  }
  if (doI < N) html += `<div class="wp-row"><span class="wp-n"></span>` +
                       `<span class="wp-sila"></span><span class="wp-txt">i jeszcze ${N-doI}</span></div>`;
  if (html !== planShown){ qs('wp-rows').innerHTML = html; planShown = html; }
  qs('wp-lbl').textContent = 'Plan szturmu: ' + N + ' ' + pl(N,'fala','fale','fal');
}

/* Rozkaz DROGOWY. Pokazuje się tylko tam, gdzie dróg jest więcej niż jedna.
   Każdy przycisk nosi NAZWĘ drogi i jej cele — bo decyzja „którą drogą" jest
   decyzją o zysku (moc? kratki? radar? osłabienie?), a nie o kierunku.        */
function updateLanes(){
  const el=qs('lanes');
  const n = roadCount();
  if (n<2 || S.state!=='play'){ el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  [...el.children].forEach(b=>{
    const l=+b.dataset.lane;
    b.style.display = (l>=n && l>=0) ? 'none' : '';
    b.classList.toggle('on', S.laneOrder===l);
    if (l<0){ if (isWar()){ b.querySelector('.ln-n').textContent='Według bazy'; b.querySelector('.ln-s').textContent='wiersz to droga'; } else { b.querySelector('.ln-n').textContent='Rozdziel'; b.querySelector('.ln-s').textContent='po równo'; } return; }
    const own = SECT.filter(q=>q.road===l);
    const mine = own.filter(q=>q.own===1).length;
    b.querySelector('.ln-n').textContent = roadName(l);
    // zrzut na tej drodze albo zawał — to są powody, żeby ją wybrać (albo nie)
    const crate = (S.crates||[]).some(c=>c.road===l), quiet = (S.quiet||[]).includes(l);
    const h = (quiet ? '<span class="zawal">zawał</span>' : crate ? '<span class="zrzut">zrzut</span>' : '') + (own.length ? own.map(q=>ic(sectKind(q.kind).ico)).join('')+' '+mine+'/'+own.length : ''), ls = b.querySelector('.ln-s');
    if (ls._h !== h){ ls._h = h; ls.innerHTML = h; }
    b.classList.toggle('crate', crate);
    b.classList.toggle('done', own.length>0 && mine===own.length);
  });
}

/* WYBÓR DOKTRYNY — pasek nad przyciskiem GOTÓW, widoczny tylko przed pierwszą
   falą (kampania od misji 3 i gra dowolna). Jedno miejsce dla obu trybów:
   decyzję podejmuje się, patrząc już na pole i plan szturmu.                  */
let pdocShown = '';
function updatePdoc(){
  const el = qs('pdoc'); if (!el) return;
  const on = S.state==='play' && !S.ready && !!feat('doctrine');
  el.classList.toggle('hidden', !on);
  if (!on){ pdocShown = ''; return; }
  if (!el._b){ el._b = 1; el.addEventListener('click', e => { const b = e.target.closest('[data-pd]'); if (b){ setPdoc(b.dataset.pd); say('Doktryna: '+pdoc().name, 'good'); } }); }
  const cur = pdoc().id;
  if (cur === pdocShown) return;
  pdocShown = cur;
  el.innerHTML = `<div class="pd-h">Wybierz doktrynę</div><div class="pd-row">`
    + PDOC.map(d => `<button class="pd-b ${d.id===cur?'on':''}" data-pd="${d.id}"><b>${d.name}</b><i>${d.tag}</i></button>`).join('')
    + `</div><div class="pd-d">` + pdoc().lines.map(l => `<span>${l}</span>`).join('') + `</div>`;
}

/* ------------------------------- toast / log ----------------------------- */
/* Baner nadejścia fali — duże „FALA n" na środku pola, z podpisem, co idzie.
   Wywoływany z doWave, bo to jedyne miejsce, które wie, że fala WYSZŁA.      */
export function waveBanner(n, sub, title){
  if (S.demo) return;                                  // w pokazie pod menu baner wchodziłby na tytuł
  const el=qs('wavebanner');
  if (!el) return;
  el.innerHTML = `<span class="wb-n">${(title || 'Fala '+n).toUpperCase()}</span>`+(sub?`<span class="wb-s">${sub}</span>`:'');
  el.classList.remove('on'); void el.offsetWidth;    // restart animacji przy szybkich falach
  el.classList.add('on');
}
export function toast(msg){
  zWiadomosci(msg);
  const box=qs('toasts');
  const el=document.createElement('div'); el.className='toast'; el.textContent=msg;
  box.appendChild(el);
  setTimeout(()=>el.remove(), 2400);
  while (box.children.length>3) box.firstChild.remove();
}
function updateLog(){
  lektorTick();
  const el=qs('log');
  /* Meldunek jest ważny, kiedy przychodzi — potem ZNIKA. Każda linijka gaśnie
     po kilkunastu sekundach (animacja CSS; wiek idzie jako ujemne opóźnienie,
     więc przerysowanie listy niczego nie zapala od nowa). Najechanie na dziennik
     pokazuje go w całości.                                                    */
  const K={info:CO.crt, good:CO.ok, warn:CO.warn, bad:CO.red, intel:CO.intel}, tn=performance.now();
  const key = S.log.map(l=>l.kind+l.txt+l.n).join('|');
  if (key===logShown) return;
  logShown=key;
  el.innerHTML = S.log.map(l=>{
    if (l._n!==l.n){ l._n=l.n; l._b=tn; }                   // nowa albo powtórzona — zegar od zera
    return `<div class="ln" style="--k:${K[l.kind]||CO.crt};animation-delay:-${((tn-l._b)/1000).toFixed(2)}s">${l.txt+(l.n>1?' ×'+l.n:'')}</div>`;
  }).join('');
}

// Wysokość paska górnego trafia do CSS jako --top-h, żeby panele (wywiad, cel)
// wieszały się POD nim, a nie na zgadywanych 100 px. Na telefonie pasek zawija
// się w dwa wiersze i każda sztywna liczba była tam błędna.
let topHShown = -1;
function syncTopH(){
  const tb = qs('topbar'); if (!tb) return;
  const h = tb.offsetHeight;
  if (h && h !== topHShown){
    topHShown = h;
    document.documentElement.style.setProperty('--top-h', h + 'px');
  }
}

/* ------------------------------- pełny HUD ------------------------------- */
export function updateHUD(){
  if (S.kr && !S.demo){
    if (S.waveFlash){ waveBanner(0, S.waveFlash.sub, S.waveFlash.title); S.waveFlash=null; }
    if (krHud) krHud(); updateLog(); return; }
  syncTopH();
  // kredyty
  const ir=incomeRate(), ti=terrIncome();
  put(qs('cr'), kredyty());
  qs('cr-rate').textContent='+'+Math.round(ir+ti)+'/s';
  // Potencjał terenu liczy się z CELÓW NA DROGACH (ile kredytów dają te, których
  // nie trzymasz), nie ze stałej — bo każda misja ma inny zestaw celów.
  const pot = SECT.reduce((v,q)=> v + (sectKind(q.kind).give==='kredyty' ? sectKind(q.kind).val : 0), 0);
  const lost = Math.max(0, pot - ti);
  qs('cr-break').textContent='ruda '+Math.round(ir)+', teren '+Math.round(ti)+(lost>0?', do wzięcia '+Math.round(lost):'');
  // moc
  const over=S.offBrown>0;
  qs('pw').textContent=S.drain+' / '+S.supply;
  qs('pw').style.color = over?CO.bad:'';
  qs('pw-lbl').style.color = over?CO.bad:'';
  qs('pw-bar').style.width=(S.supply?Math.min(1,S.drain/S.supply)*100:0)+'%';
  qs('pw-bar').style.background = over?CO.bad:CO.power;
  qs('pw-note').textContent = over?(S.offBrown+' bez prądu'):'';
  // ruda w bazie: ile zostało i NA JAK DŁUGO, a gdy jej brak — dokąd po następną
  const os=oreStat(), of=S.oreStart?os.total/S.oreStart:0, low=of<0.3;
  qs('ore').textContent=Math.floor(os.total);
  qs('ore').style.color = low?CO.bad:'';
  qs('ore-bar').style.width=(Math.min(1,of)*100)+'%';
  qs('ore-bar').style.background = low?CO.bad:CO.ore;
  let note='', ncol=CO.dim;
  const own=fieldsOwned(), next=SECT.find(q=>q.oreMax && q.own!==1), szyby=Math.round(shaftIncome()), wozy=[os.front ? 'na froncie '+os.front+' '+pl(os.front,'wóz','wozy','wozów') : '', szyby ? 'szyb +'+szyby+'/s' : ''].filter(Boolean).join(', ');
  if (!S.buildings.some(b=>b.type==='refinery')){ note='postaw rafinerię przy żyle'; ncol=CO.bad; }
  else if (low && !own.length && next){ note='zajmij złoże: '+next.n; ncol=CO.bad; }
  else if (low){ note=wozy || (seamsAlive() ? 'zostały resztki' : 'żyły wyczerpane'); ncol=wozy?CO.ok:CO.warn; }
  else { const t=os.left; note=(t<900 ? 'starczy na '+Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0') : 'odrasta na bieżąco')+(wozy?', '+wozy:''); ncol=t<90?CO.warn:wozy?CO.ok:CO.dim; }
  qs('ore-note').textContent=note; qs('ore-note').style.color=ncol;
  // fala
  // Plan fal: pokazuj, ILE ICH ZOSTAŁO, a nie ile budynków ma wróg — przy
  // autorskim planie jego baza nic nie znaczy, a liczba fal do końca wszystko.
  const plan = wavePlan();
  const koniec = plan && S.wave >= plan.length;
  // Misja bez fal (misja 1 to sama rozbudowa bazy) nie pokazuje licznika fal —
  // „0 / 0" i „kontakt 0:00" to napisy o czymś, czego w tej misji nie ma.
  const bezFal = plan && plan.length === 0;
  qs('wave-stat').classList.toggle('hidden', bezFal);
  if (S.nuke){ S.nuke=0; const f=qs('flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }      // błysk głowicy
  if (S.waveFlash){ waveBanner(S.waveFlash.n, S.waveFlash.sub, S.waveFlash.title); S.waveFlash=null; }
  updatePdoc();
  qs('wave').textContent = plan ? S.wave+' / '+plan.length : S.wave;
  // Pasek do następnej fali — „ile jeszcze mam" widać teraz wzrokiem, nie
  // przez czytanie sekund obok czterech innych liczb.
  const dt0 = waveInterval();
  qs('wave-bar').style.width = (koniec ? 0 : Math.max(0, Math.min(1, 1 - S.timer/(dt0||1)))*100)+'%';
  qs('wave-bar').style.background = S.timer < 6 ? CO.bad : CO.warn;
  qs('timer').textContent = koniec ? 'to była ostatnia'
    : 'następna za 0:'+String(Math.max(0,Math.ceil(S.timer))).padStart(2,'0');
  qs('timer').style.color = koniec ? CO.ok : (S.timer<5?CO.bad:CO.dim);
  qs('ebase').textContent = plan
    ? (koniec ? 'więcej nie przyjdzie' : 'zostało fal: '+(plan.length-S.wave))
    : 'ich baza: '+S.eBase.length+' '+pl(S.eBase.length,'budynek','budynki','budynków');

  // wywiad — panel istnieje tylko w misjach, które dały radar (w 1–2 byłby ikoną)
  qs('intel').classList.toggle('hidden', !feat('radar'));
  const radar=radarLvl()>=2, comp=eComp();
  { const el = qs('intel-title'), h = ic('radar') + (radar ? S.doc.name+', fala '+(S.wave+1) : S.doc.name+(radarLvl()===1 ? '' : ', bez radaru')); if (el._h !== h){ el._h = h; el.innerHTML = h; } }
  qs('intel-title').style.color = radarLvl()?'':CO.bad;
  const compEl=qs('intel-comp');
  let compHTML;
  if (radar){
    const ks=Object.keys(comp);
    compHTML = ks.length ? ks.map(k=>`<span class="u">${uico(k,'e')}${comp[k]}</span>`).join('') : '';
  } else compHTML = '';                                    // bez radaru nie ma czego pokazać — więc nie ma linijki
  if (compHTML!==compShown){ compEl.innerHTML=compHTML; compShown=compHTML; }
  qs('intel-hint').textContent=S.doc.hint;
  const eN=S.units.filter(u=>u.side==='e').length, r=eRatio();
  const intent=qs('intel-intent');
  if (!radar){ intent.textContent=''; }
  else if (S.eStance==='push'){ intent.textContent='Szturmują: '+eN+' '+pl(eN,'jednostka','jednostki','jednostek'); intent.style.color=CO.bad; }
  else if (eN<6 && !S.bastion.dead){ intent.textContent='Ich strona jest pusta. Nacieraj!'; intent.style.color=CO.ok; }
  else if (r<0.75 && !S.bastion.dead){ intent.textContent='Masz przewagę ×'+(1/r).toFixed(1)+'. Nacieraj!'; intent.style.color=CO.ok; }
  else { const pat=EPATIENCE*Math.max(0.25,1-eN/(EPAT_MASS*(isWar()?WAR.MASS:1)));
    intent.textContent='Zbierają siły ('+eN+'), ruszą za '+Math.max(0,Math.ceil(pat-S.eHoldT))+' s';
    intent.style.color=S.eHoldT>pat*0.6?CO.warn:''; }
  // bieżące ulepszenia Twojej armii (karty)
  const pb=S.pBonus;
  const dn = pdoc().id!=='linia' ? pdoc().name : '';
  qs('intel-army').textContent = (pb.atkS||pb.armS||pb.atkA||pb.armA)
    ? 'Żołnierze: atak +'+pb.atkS+', pancerz +'+pb.armS+'. Pojazdy: atak +'+pb.atkA+', pancerz +'+pb.armA : (dn ? 'Doktryna: '+dn : '');

  // kontrolki
  const stN = feat('stance')||0;
  const push=stN>=2 && S.si===stN-1, sb=qs('stance-btn');
  sb.classList.toggle('hidden', stN < 2);
  sb.textContent=STANCES[S.si].n;
  sb.classList.toggle('push', push);
  put(qs('speed-btn').lastElementChild, S.speed+'×');
  qs('speed-btn').classList.toggle('on', S.speed>1);
  const armed=S.newArm>0;
  put(qs('new-btn').firstElementChild, isCampaign() ? I.menu : I.nowa); put(qs('new-btn').lastElementChild, isCampaign() ? 'Menu' : armed ? 'Na pewno?' : '');
  qs('new-btn').classList.toggle('on', armed);
  put(qs('mute-btn').firstElementChild, isMuted() ? I.cisza : I.glosnik);

  updatePlace();
  updatePower();
  updateBar();
  updateStanceSlider();
  updateLog();
  updateUpgradePanel();
  updateObjective();
  updateWavePlan();
  updateLanes();
  updateOrders();
  updateCamBtns();
  drawMinimap();
}

function updateCamBtns(){
  qs('cam-front').classList.toggle('on', cam.follow==='front');
  qs('cam-base').classList.toggle('on', cam.follow==='base');
  const vb=qs('cam-view'); if (vb.dataset.v!==viewId){ vb.dataset.v=viewId; vb.firstElementChild.textContent = viewId==='iso' ? I.izo : I.skos; }
}

/* ---- panel ulepszenia budynku (po tapnięciu; koszt + efekt kolejnego poziomu) ---- */
function updateUpgradePanel(){
  const el=qs('upgrade');
  const b = (S.state==='play' && !S.sel && S.upSel && S.buildings.includes(S.upSel)) ? S.upSel : null;
  // świeżo otwarty panel przez chwilę nie łapie dotknięć: to samo stuknięcie, które go otworzyło, wciskało przycisk pod palcem
  if (el._b!==b){ el._b=b; el._t0=performance.now(); } el.style.pointerEvents = performance.now()-el._t0 < 320 ? 'none' : '';
  if (!b){ el.classList.add('hidden'); if (S.upSel && !S.buildings.includes(S.upSel)) S.upSel=null; return; }
  el.classList.remove('hidden');
  qs('up-name').textContent = B[b.type].name+' '+'I'.repeat(b.lvl).replace('IIII','IV');
  const war=isWar(), lt=linkText(linkOf(b));
  qs('up-link').textContent = !war ? '' : (B[b.type].unit ? placeText(b.type,b.c,b.r) : '')+(B[b.type].unit && lt ? ', ' : '')+lt;
  const can = canUp(b), btn=qs('up-btn');
  if (can){
    const cost=upCost(b), afford=S.money>=cost;
    qs('up-eff').textContent = 'Po ulepszeniu: '+upText(b);
    qs('up-eff').style.color = CO.ok;
    btn.style.display=''; btn.textContent='Ulepsz za '+cost+' kr.';
    btn.classList.toggle('poor', !afford);
  } else {
    const gate = b.build>0 ? 'w budowie' : lvlGate(b);
    qs('up-eff').textContent = gate || 'Najwyższy poziom';
    qs('up-eff').style.color = gate ? CO.warn : CO.dim;
    btn.style.display='none';
  }
  const hurt = b.hp < b.maxHp - 1 && !(b.build>0), sel = qs('up-sell'), arm = sel._b===b && sel._t > performance.now();
  const small = (id, s) => { const n = qs(id).lastElementChild; if (n.textContent!==s) n.textContent = s; };
  qs('up-move').classList.toggle('hidden', !feat('move') || !canMove(b)); small('up-move', moveCost(b)+' kr.');
  qs('up-fix').classList.toggle('hidden', !feat('repair') || !hurt);     if (hurt) small('up-fix', repairCost(b)+' kr.');
  sel.classList.toggle('hidden', !feat('sell') || b.type==='hq'); small('up-sell', '+'+sellBack(b)+' kr.');
  sel.classList.toggle('arm', arm); const w = arm ? 'Na pewno?' : b.build>0 ? 'Anuluj' : 'Rozbierz'; if (sel.children[1].textContent!==w) sel.children[1].textContent = w;
}
