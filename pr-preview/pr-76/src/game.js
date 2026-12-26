/* =========================================================================
   FRONT — punkt wejścia / bootstrap i ŚCIEŻKA MISJI.

   index.html ładuje ten plik jako moduł. Tu tylko: budowa pola pod misję,
   przejścia między misjami i pętla gry. Reszta w modułach src/*.

     missions (dane) → campaign (ramka) → config → state
                              ↓
        (economy, sectors, buildings, enemy, cards, sim)
                              ↓
            render (Pixi) + hud (DOM) + menu (DOM) + input

   Jedna ramka obsługuje kampanię i grę dowolną. `newRun()` (gra dowolna) to
   po prostu `startMission('skirmish')` — nie ma dwóch trybów, jest jeden
   silnik i dwa zestawy danych (FRONT.md §7).
   ========================================================================= */

import { resetTables, tuneWar, WAR, DOCTRINES, BAS_HP, BAS_X, BASE_R, LANE_Y, START_MONEY,
         FRONT_MIN, FRONT_MAX, COLS, ROWS, cellAt, hqCell, setGrid, GRID_MAX_COLS,
         CARRY_FRAC, CARRY_CAP, B, roadY, roadCount } from './config.js';
import { S, say, SECT } from './state.js';
import { siren, setQuiet, muzyka } from './audio.js';
import { genOre, oreFromMap, checkOreLayout, oreTotal, ensureRefinerySpot } from './economy.js';
import { resetSect } from './sectors.js';
import { resetTwists } from './twists.js';
import { resetOrders } from './orders.js';
import { loadPdoc } from './doctrine.js';
import { mkBuilding, recalcPower, resetIds, fits } from './buildings.js';
import { openDraft, OPEN, DECK } from './cards.js';
import { rollRun, finishRun, newStat, getMeta, resetMeta } from './meta.js';
import { update, waveInterval, setStance, spawn } from './sim.js';
import { initSkin } from './skin.js';
import { setQuality, info3d } from './scene3d.js';
import { grzejTwierdze } from './mesh3d.js';
import { initJezyk } from './i18n.js';
import { initPixi, app, cam, WV, screenToWorld, clearViews, renderFrame, fitCam, setFollow, panTo, outroStep } from './render.js';
import { buildBar, buildStanceSlider, syncOverlays, updateHUD, initMinimap, layoutSide } from './hud.js';
import { initInput, worldTap } from './input.js';
import { MISSIONS, WORLDS, SKIRMISH, SKIRMISHES, worldOf } from './missions.js';
import { applyMission, applyRoadObjectives, snapshot, restoreBase, replayCards,
         finishMission, isCampaign, MIS, loadProgress } from './campaign.js';
import { initBattle, deploy, useSupport, setStanceK, RB } from './battle.js';
import { BAZA } from './baza.js';
import { initWyprawa, openWyprawa, runEnded, onRunScreen, debugRun } from './runui.js';
import { initMenu, showMenu, showBrief, showMissionEnd, hideMenu } from './menu.js';

/* ------------------------- BUDOWA POLA POD MISJĘ -------------------------
   Wszystko, co da się wyczyścić, czyścimy; wszystko, co jest daną misji,
   bierzemy z rekordu. `carry` to migawka z poprzedniej misji (patrz §4.4:
   baza przechodzi MIĘDZY MISJAMI W ŚWIECIE, nie między światami).           */
function buildField(m, carry){
  S.kr = null; S.slow = 1;        // bitwę wyprawy zakłada dopiero startRunBattle
  resetTables();
  if (m.war && !S.demo) tuneWar();
  resetIds();
  resetSect();
  applyRoadObjectives();          // cele biorą się z DANYCH DRÓG misji

  S.grid=[];
  for (let r=0;r<ROWS;r++){ S.grid[r]=[]; for(let c=0;c<COLS;c++) S.grid[r][c]={ore:0,seam:false,b:null}; }
  // Kampania: STAŁY układ z danych misji. Gra dowolna: losowanie (tam jest sensem).
  if (m.feats.ore !== false){ if (m.ore) oreFromMap(m.ore); else genOre(); }
  /* PRZEJŚCIE MIĘDZY MISJAMI JEST CIĄGŁE: plansza ROŚNIE, a to, co było, zostaje.
     Kratki, które istniały w poprzedniej misji, wracają ze SWOIM stanem —
     razem z wypaleniem żył. Nowa mapka dokłada rudę tylko tam, gdzie siatki
     wcześniej nie było. Bez tego każda misja zaczynałaby się pełnymi złożami,
     czyli „wszystko zostaje" byłoby nieprawdą akurat w tym, co gracz zużył. */
  if (carry && carry.base && carry.base.grid){
    const cg = carry.base.grid;
    for (let r=0; r<Math.min(ROWS, cg.length); r++)
      for (let c=0; c<Math.min(COLS, cg[r].length); c++){
        S.grid[r][c].ore  = cg[r][c].ore;
        S.grid[r][c].seam = cg[r][c].seam;
      }
  }
  S.oreStart=Math.max(1, oreTotal());

  S.buildings=[]; S.units=[]; S.fx=[]; S.corpses=[]; S.deaths=[]; S.tracers=[]; S.projs=[]; S.harv=[]; S.booms=[];
  resetTwists(); resetOrders();
  S.queue=[]; S.pops=[]; S.supCap=WAR.CAP; S.eMain=-1; S.finalSaid=false; S.hqPhase=0; S.hqShield=0; S.bounty=1;
  S.pdoc = (m.feats.doctrine && !S.demo) ? loadPdoc() : 'linia';      // doktryna gracza: ostatni wybór albo punkt odniesienia
  clearViews();

  // doktryna: kampania podaje ją po NAZWIE (migawka też — mina nr 2 z §10)
  S.doc = (m.enemy && m.enemy.doc && DOCTRINES.find(d=>d.name===m.enemy.doc))
        || DOCTRINES[(Math.random()*DOCTRINES.length)|0];
  S.eBase = (m.enemy && m.enemy.base) ? [...m.enemy.base] : [...S.doc.start];

  S.money = m.money != null ? m.money : START_MONEY;
  S.wave=0; S.frontX=(FRONT_MIN+FRONT_MAX)/2;
  S.deck=DECK.filter(c=>!c.war || m.war); S.draft=null;
  S.shake=0; S.state='play'; S.endReason=''; S.sel=null; S.upSel=null; S.moveSel=null; S.hadRadar=0; S.offBrown=0;
  S.alertCd=0; S.ecoCd=0; S.fieldDead=false; S.oreWarn=false; S.newArm=0; S.fullCd=0;
  S.hintT=0; S.hintsDone={};                                 // podpowiedzi misji od nowa
  S.camBase = !!m.camBase;                                   // kamera na samej bazie (misja 1)
  S.si = Math.min(1, Math.max(0, (m.feats.stance||1)-1));   // start na PRZEDPOLU, gdy suwak istnieje
  S.laneOrder = -1; S.pLaneRR = 0;                           // domyślnie: siły rozdzielone po torach
  S.raidPay=0; S.raidShow=0; S.harvBonus=0; S.pBonus={atkS:0,armS:0,atkA:0,armA:0};
  S.eIntel=[]; S.eStance='hold'; S.ePush=0; S.eHoldT=0;
  S.eDmgWave=0; S.eThink=0; S.eTerrBank=0; S.eCounterCd=0; S.eArmCd=0; S.eBuildN=0; S.eBuildDebt=0;
  S.log=[]; S.logDirty=true; S.ready=false; S.report=null; S.reportJSON='';

  // Warianty pola i eskalacja TYLKO w grze dowolnej. Misje kampanii są autorskie —
  // losowy modyfikator na dopieszczonej misji 1 to nie różnorodność, tylko szum.
  if (!isCampaign()){
    rollRun();
    S.money += S.run.moneyBonus||0;
    if (S.stat) S.stat.inc.karty += S.run.moneyBonus||0;
  } else {
    S.run = { esc:0, mods:[], basHpMul:1, waveMul:1, moneyBonus:0, fogged:false };
    newStat();
  }

  // sztab — z migawki (z poziomem i HP) albo świeży
  if (carry && carry.base && carry.base.buildings.length){
    restoreBase(carry.base, mkBuilding);
    // §4.2: przydział kredytów z danych misji JEST startem, a z poprzedniej misji
    // przechodzi tylko ŻOŁD — ułamek oszczędności do sufitu (patrz CARRY_FRAC).
    // Pełny portfel zamieniał następną misję w zakupy w pierwszej sekundzie.
    const zold = Math.min(Math.round((carry.base.money||0) * CARRY_FRAC), CARRY_CAP);
    S.money = (m.money != null ? m.money : START_MONEY) + (m.grant || 0) + zold;
    if (zold > 0) S.misZold = zold;
  }
  if (!S.hq || !S.buildings.includes(S.hq)) S.hq = mkBuilding('hq', hqCell().c, hqCell().r, true);
  // DOPIERO TERAZ, ze sztabem na siatce. Układ autorski tylko SPRAWDZAMY
  // (błąd w danych ma być widoczny, nie zamaskowany losowaniem); losowy
  // poprawiamy, żeby nie dało się zablokować misji jednym budynkiem.
  if (m.feats.ore !== false){
    if (m.ore) checkOreLayout(m.id); else ensureRefinerySpot();
  }

  // karty i ulepszenia armii przechodzą MIĘDZY ŚWIATAMI — osobno od bazy (§8)
  if (carry && carry.run){
    replayCards(carry.run.cards);
    S.pBonus = { ...carry.run.pBonus };
    S.harvBonus = carry.run.harvBonus || 0;
    if (S.stat) S.stat.cards = (carry.run.cards||[]).slice();
  }

  S.timer = waveInterval();
  const basHp = Math.round((m.enemy && m.enemy.bastion ? m.enemy.bastion : BAS_HP) * S.run.basHpMul);
  S.bastion = { x:(m.enemy && m.enemy.spawnX ? m.enemy.spawnX+36 : BAS_X), y:LANE_Y,
                hp:basHp, maxHp:basHp, side:'e', cd:0, flash:0, dead:false,
                // bastion jest CELEM tylko tam, gdzie misja o niego gra; indziej to
                // punkt startu fal (mini-baza), którego nie da się bić
                target: (m.goal||{}).kind === 'bastion', phase:0, shield:0 };
  S.eSupCap = WAR.E_CAP + (S.run.esc||0)*WAR.CAP_ESC; S.eHp = 1 + (m.war ? (S.run.esc||0)*WAR.ESC_HP : 0);
  recalcPower();

  // Dziennik prowadzi POJEDYNCZYMI linijkami w reakcji na to, co się dzieje —
  // nie wysypuje czternastu naraz na starcie (FRONT.md, misja 1). Na wejściu
  // tylko zdanie generała i cel; reszta przychodzi z gry.
  if (m.wyprawa) say(m.code, 'good');
  else if (isCampaign()){
    say('Misja '+m.n+': '+m.code, 'good');
    say(m.gen, 'intel');
  } else {
    say('Przeciwnik: '+S.doc.name,'intel');
    say(S.doc.tag,'intel');
    say(S.doc.hint,'warn');
    if (m.war) say('Rozkazy dają budynki: barak zryw, radar desant, laboratorium nalot','good');
    for (const mod of S.run.mods) say(mod.name+'. '+mod.desc, mod.tag==='boon'?'good':'warn');
    openDraft(OPEN, 'Wybierz otwarcie', 'Przeciwnik: '+S.doc.name+'. '+S.doc.tag);
  }
}

/* ---------------------------- POKAZ POD MENU -----------------------------
   Za ekranem tytułowym toczy się PRAWDZIWA bitwa: pole finału, gotowa baza
   i ta sama symulacja co w grze — tylko bez dźwięku, kart i zapisu. Gra jest
   auto-battlerem, więc nie potrzeba tu bota: budynki same wystawiają wojsko.

   Pokaz to OBLĘŻENIE BEZ KOŃCA. Nasi stoją na natarciu, a sztab i twierdza są
   nie do zdobycia, więc nikt nie wygrywa; fale mają stałą wielkość, a gdy nasi
   zaczynają przeważać pod murami, twierdza wypuszcza odwód. Linia styku trzyma
   się przez to w zasięgu jej reflektorów — i tam patrzy kamera menu.          */
const DEMO_BASE = ['reactor','factory','heavy','arty','refinery','radar','rocket','workshop',
                   'barracks','barracks','rnest','bunker','bunker','power','barracks'];
const DEMO_TUNE = { wave:4, lvl:2, roll:2600, every:14, pMax:62, eMax:80, match:0.75 };
const DEMO_SQUAD = ['inf','inf','rkt','tank','inf','lazik','inf','tank','rkt','inf'];
let demoT = 0, tune = DEMO_TUNE;
export function buildDemo(o){
  tune = (o && o.wave != null) ? { ...DEMO_TUNE, ...o } : DEMO_TUNE;
  const m = MISSIONS.m6;
  S.demo = true; setQuiet(true);
  applyMission(m);
  buildField(m, null);
  for (const t of DEMO_BASE){
    let done = false;
    for (let c=COLS-1; c>=0 && !done; c--) for (let r=0; r<ROWS && !done; r++)
      if (fits(t,c,r)){ const b = mkBuilding(t,c,r,true); if (B[t].unit) b.lvl = tune.lvl; done = true; }
  }
  recalcPower();
  S.ready = true; S.timer = 1; S.money = 0; S.wave = tune.wave; demoT = 0;
  setStance(99);                                           // pokaz to natarcie, nie stanie na linii
  // przewiń, aż nasi dojdą pod mury i zacznie się wymiana ognia
  for (let i=0, hot=0; i<tune.roll && S.state==='play' && hot<240; i++){
    update(0.05); demoKeep(0.05);
    if (S.frontX > S.bastion.x - 760) hot++;
  }
  S.booms.length = 0; S.deaths.length = 0; S.tracers.length = 0; S.shake = 0;
  S.log = []; S.logDirty = true;
  fitCam(false);                                           // przelicza obwiednię świata — od niej zależy, ile terenu powstaje
  S.state = 'menu';
}
/* To, co trzyma pokaz w równowadze. Bez tego bitwa się ROZJEŻDŻA: kto pierwszy
   zyska przewagę, ten ją powiększa, aż jedna strona stoi pod cudzą bazą w dwieście
   luf i strzela w mur. Więc: nikt nie pada, fale nie rosną, obie armie mają sufit
   (nadwyżka schodzi tam, gdzie kamera nie patrzy — świeży żołnierz przy baraku,
   świeży wróg w bramie), a twierdza dosyła tyle odwodu, ilu naszych podeszło.  */
function demoKeep(dt){
  const bas = S.bastion;
  bas.hp = bas.maxHp*0.52;                                 // mury dymią i płoną, ale stoją
  for (const b of S.buildings) b.hp = b.maxHp;
  if (S.wave > tune.wave) S.wave = tune.wave;
  if (S.timer > tune.every) S.timer = tune.every;
  let np = 0, near = 0, ne = 0;
  for (const u of S.units){ if (u.side === 'e') ne++; else { np++; if (u.x > bas.x - 950) near++; } }
  for (let i = S.units.length-1; i >= 0 && (np > tune.pMax || ne > tune.eMax); i--){
    const u = S.units[i];
    if (u.side === 'p' && np > tune.pMax && u.x < BASE_R + 90){ S.units.splice(i,1); np--; }
    else if (u.side === 'e' && ne > tune.eMax && u.x > bas.x - 110){ S.units.splice(i,1); ne--; }
  }
  demoT -= dt; if (demoT > 0) return; demoT = 2;
  const want = Math.min(12, Math.round(near*tune.match) - ne);
  if (want > 2){
    const n = roadCount();
    for (let i=0; i<want; i++){ const road = i % n, x = bas.x - 40 - Math.random()*40;
      spawn(DEMO_SQUAD[(Math.random()*DEMO_SQUAD.length)|0], 'e', x, roadY(road, x) + Math.random()*30 - 15, road); }
  }
}
// jeden krok pokazu: symulacja chodzi „pod przykryciem" stanu menu
function demoStep(dt){
  S.state = 'play';
  update(dt);
  const over = S.state !== 'play';
  S.state = 'menu'; S.shake = 0;
  if (over) buildDemo(); else demoKeep(dt);                // koniec nie powinien się zdarzyć — ale gdyby, zaczynamy od nowa
}

/* ------------------------------ ŚCIEŻKA MISJI --------------------------- */
export function startMission(id, carry){
  const m = SKIRMISHES[id] || MISSIONS[id];
  if (!m) return;
  S.demo = false; setQuiet(false);
  applyMission(m, carry);
  buildField(m, carry);
  // PUNKT KONTROLNY na start każdej misji — „powtórz" wraca DO NIEGO,
  // nie do początku świata (FRONT.md §4.1). To on robi kampanię płynną.
  S.checkpoint = { id, carry: carry ? JSON.parse(JSON.stringify(carry)) : null };
  buildBar(); buildStanceSlider();
  // Kamera: między misjami TRZYMA zoom (widok tylko się przesuwa, plansza rośnie);
  // przy wejściu z menu przelicza go od zera pod nowe pole.
  fitCam(!!carry);
  hideMenu();
  if (isCampaign()) showBrief(m); else { S.ready = false; syncOverlays(); }
}
export function restartMission(){
  const cp = S.checkpoint;
  if (!cp) return newRun();
  startMission(cp.id, cp.carry);
}
export function nextMission(){
  const m = MIS();
  const w = worldOf(m.id);
  const i = w.missions.indexOf(m.id);
  if (i < 0 || i+1 >= w.missions.length) return showMenu();
  startMission(w.missions[i+1], snapshot());
}
// gra dowolna — ta sama ramka, inne dane
// NOWA gra na tej samej mapie, co ostatnio (domyślnie JEDNA DROGA)
let lastMap = 'skirmish1';
export function newRun(map){ if (SKIRMISHES[map]) lastMap = map; startMission(lastMap); }

/* BITWA WYPRAWY: to samo pole i ten sam silnik, tylko misję układa run.js,
   a gospodarkę i dowódcę wroga prowadzi battle.js.                            */
function startRunBattle(m, spec, deck, mods, flags, hp, max){
  S.demo = false; setQuiet(false);
  applyMission(m); buildField(m, null);
  S.hq.maxHp = max; S.hq.hp = hp;
  S.waveFlash = null;                                      // baner z pokazu pod menu nie należy do tej bitwy
  S.sky = m.niebo || 0;                                    // pora dnia krainy; skrajne wartości to noc i niski świt
  if (spec.baza) for (const id in spec.baza.stoi){ const q = BAZA[id], b = mkBuilding(q.b, q.c, q.r, true); b.baza = id; b.lvl = spec.baza.stoi[id]; b.maxHp = b.hp = RB.BUD.hp; }      // budynki z ekranu „Baza” stoją obok sztabu i można je stracić
  const K = initBattle(spec, deck, mods, flags); recalcPower();
  if (spec.kind !== 'boss' && spec.kind !== 'obrona') S.bastion.target = true;
  else S.bastion.target = false;
  hideMenu(); S.ready = true; fitCam(false); syncOverlays();
  return K;
}

async function main(){
  await initJezyk();                                        // przed skórą i menu, żeby nic nie mignęło w drugim języku
  await initSkin();                                         // ramy, ikony i kroje: napisy na polu biorą z nich tekstury
  await initPixi();
  // ?hud=0 — sama scena, bez interfejsu (zrzuty, zwiastun)
  if (new URLSearchParams(location.search).get('hud') === '0') document.body.classList.add('nohud');
  layoutSide();
  buildBar();
  buildStanceSlider();
  initMinimap();
  initInput();
  initWyprawa({ startRunBattle, menu: showMenu });
  initMenu({ wyprawa: openWyprawa, startMission, restartMission, nextMission, newRun, demo: buildDemo });

  // pole musi istnieć, zanim menu cokolwiek narysuje — showMenu stawia pod nim pokaz
  showMenu();
  if (new URLSearchParams(location.search).has('rozkaz')) openWyprawa('rozkaz');      // link z udostępnionego wyniku prowadzi prosto do rozkazu dnia

  // hak deweloperski (tylko z ?debug w URL) — podgląd kamery i stanu
  if (location.search.includes('debug')){
    window.__front = { S, SECT, cam, WV, screenToWorld, cellAt, worldTap, newRun,
      startMission, restartMission, nextMission, progress:loadProgress,
      get sel(){return S.sel;}, set sel(v){S.sel=v;},
      get money(){return S.money;}, set money(v){S.money=v;},
      buildings:()=>S.buildings.length, units:()=>S.units.length,
      meta:getMeta, resetMeta, report:()=>S.report,
      state:()=>S.state, run:debugRun, startRunBattle, update, setFollow, jakosc:setQuality, info3d, spawn, deploy, panTo };
    window.__dep = i => deploy(i); window.__sup = useSupport; window.__stance = setStanceK;
    window.__demoStep = demoStep;
  }

  /* MUZYKA IDZIE ZA WALKĄ: ilu naszych i ich strzela w tej chwili, a mury i boss
     podnoszą ją do końca. Schodzi z opóźnieniem, żeby nie skakała co salwę.   */
  let mT=0, mHot=0;
  const nastroj = t => {
    if (t < mT) return; mT = t+500;
    if (S.state==='menu' || onRunScreen() || S.demo) return muzyka(0);
    let ogien=0; for (const u of S.units) if (u.fireT>0) ogien++;
    mHot = Math.max(mHot*0.86, ogien);
    const K=S.kr, b=S.bastion, final = K ? (K.boss && !K.boss.dead) || (b.target && b.hp < b.maxHp*0.66) || S.hq.hp < K.hq0*0.66 : b.target && b.hp < b.maxHp*0.5;
    muzyka(!S.ready ? 0 : final ? 3 : mHot > (S.kr ? 7 : 16) ? 2 : 1);
  };
  let last=performance.now(), prevState=S.state, twGotowa=false;
  app.ticker.add(()=>{
    const nowT=performance.now(); nastroj(nowT);
    if (onRunScreen()){ last=nowT; prevState=S.state; if (!twGotowa) twGotowa = grzejTwierdze(142, 5); return; }      // mapa wyprawy zasłania pole w całości: scena stoi, a my liczymy w tle twierdzę (we wszystkich terenach ma tę samą szerokość)
    const raw=Math.min(0.05,(nowT-last)/1000)*(S.slow||1)*(S.kr ? RB.TEMPO : 1); last=nowT;
    if (S.state==='menu' && S.demo) demoStep(raw);
    else for (let i=0;i<S.speed;i++) update(raw);
    // przejście play → koniec misji: raport i OCENA SZTABU zbierane RAZ
    const ended = S.state==='win' || S.state==='over';
    if (ended && S.kr && prevState!=='win' && prevState!=='over') runEnded(S.state==='win');
    else if (ended && prevState!=='win' && prevState!=='over'){
      // ODJAZD NA FRONT — misja z `outro` nie kończy się okienkiem, tylko
      // ruchem kamery: „masz 600, bang, widzisz front, jedziemy dalej".
      if (S.state==='win' && MIS().outro){
        S.outro = { t:0, dur:3.0 };
        say('Pierwszy dzień za nami','good');
        say('Tam jest front. Jutro staniesz na nim Ty.','warn');
        siren(); S.shake=Math.max(S.shake,16);
      } else {
        const res = finishMission(S.state==='win');
        finishRun();
        if (res) showMissionEnd(res);
      }
    }
    if (S.outro){
      S.outro.t += raw;
      outroStep(Math.min(1, S.outro.t / S.outro.dur));
      if (S.outro.t >= S.outro.dur){
        const skip = MIS().noScore;
        S.outro = null;
        const res = finishMission(true);
        finishRun();
        if (skip) nextMission();            // tutorial nie ma czego oceniać
        else if (res) showMissionEnd(res);
      }
    }
    prevState = S.state;
    renderFrame();
    updateHUD();
    syncOverlays();
  });
}
main();
