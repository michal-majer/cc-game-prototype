/* =========================================================================
   FRONT — rdzeń symulacji: obrażenia, spawn, fala, krok update(dt), linia.
   Przyspieszenie robi się podkrokami update() (patrz pętla w game.js),
   nie większym dt — balans na 3× jest identyczny jak na 1×.
   ========================================================================= */

import {
  U, B, TECH, CO, BASE_R, LANE_Y, LANE_HALF, BAS_X, FRONT_MIN, FRONT_MAX,
  BAS_HP, BAS_DMG, BAS_RANGE, BAS_RATE, BAS_SPL_R, BAS_SPL_N, WAVE_TIME, ETERR_SEC, ETERR_ATK,
  COUNTER, FOOT, LOOSE, AB, HUNT_LEASH, ENGAGE_BAND, HOLD_MIN, HOLD_PER, HOLD_MAX, BACK_MUL, CONTACT, SEEN_HOLD, RAID_PAY, ETHINK, STANCES,
  isHeavy, isSoldier, isArmored, hitsAir, BAL, BASE_INCOME,
  lanesAt, laneCY, laneHalf, corridorHalf, LANE_SHIFT, maxLanes, SPD_MUL,
  roadY, roadHalf, roadCount, roadName,
  COLS, ROWS, CELL, TTK_MUL, clamp, WAR, ORD, EB
} from './config.js';
import { S, say, lineX, SECT } from './state.js';
import { MIS, feat, goalDone, goalFailed, isWar } from './campaign.js';
import { boom, siren, strzal, sygnal } from './audio.js';
import { explode } from './effects.js';
import { twistWave, tickTwists, cargoStep, eRoads } from './twists.js';
import { pmod, promote } from './doctrine.js';
import { regrow, oreTotal, seamsAlive, seamsTapped } from './economy.js';
import { updHarvesters } from './harvesters.js';
import { updSect, terrIncome, eTerrCtrl, secE, secP, roadsHeld } from './sectors.js';
import { eDecide, eBuild, eComp, eCompN, wavePlan, eHoldX, eTier } from './enemy.js';
import { bDmg, bCount, pBuff, radarLvl, killBuilding, roomFor, recalcPower } from './buildings.js';
import { formOf, linkOf } from './layout.js';
import { openDraft } from './cards.js';
import { tickOrders, tickAir, RALLY } from './orders.js';
import { RB, BIJE, KLADZIE, krTraf, grupa, runTick, krHp, krOut, krRate, krSpd, krTake, krDeath, krHeal, krOdwrot, krLinia, krStoi, krLiniaE, krWspol, krBudynek, razy, triumph } from './battle.js';
import { autoFollowFront } from './render.js';

// Odstęp do następnej fali. Wolniejszy początek: pierwsze fale rzadziej, żeby
// garść jednostek realnie biła się o mini-sztaby, zanim ruszy masa. Rozpędza
// się do WAVE_TIME (fala 0: +20 s → fala 5+: 0). Trzymaj < 60 s (format HUD 0:SS).
export function waveInterval(){
  // PLAN FAL: każda fala ma własny odstęp. To on jest pokrętłem tempa misji —
  // „fale 1–3 wolno, od czwartej gęsto" zapisuje się wprost, a nie wychodzi
  // z rampy, której nie da się przewidzieć ani zmierzyć.
  const plan = wavePlan();
  if (plan){
    const w = plan[S.wave];
    return w ? w.t * (S.run ? S.run.waveMul : 1) : 9999;   // po planie: koniec fal
  }
  // Misja może podać własny zegar [do pierwszej fali, odstęp dalszych] — wtedy
  // tempo jest DANĄ MISJI, nie globalną rampą (FRONT.md §4.2: wróg skaluje się
  // numerem misji). Bez tego wpisu zostaje dotychczasowa rampa gry dowolnej.
  const t = S.misWaveT;
  if (t) return (S.wave === 0 ? t[0] : t[1]) * (S.run ? S.run.waveMul : 1);
  // S.run.waveMul < 1 = szybsze fale (wariant BŁYSKAWICZNY FRONT / eskalacja)
  return (WAVE_TIME + Math.max(0, 5 - S.wave) * 4) * (S.run ? S.run.waveMul : 1);
}

/* ------------------------------ TORY (rozkaz) ----------------------------
   u.lane to ROZKAZ, nie stan pola: gracz przydziela armię do torów i zmienia
   to dowolnie, w każdej chwili. Sterowanie (w update) dowozi jednostkę do
   środka jej toru; sam przerzut kosztuje czas (LANE_SHIFT), nie kredyty.
   Przy kształcie '1' torów jest wszędzie jeden i to wszystko jest no-opem.   */
export const laneCount = () => lanesAt(S.frontX);
// n = numer toru (0..2) albo -1 = ROZDZIEL po równo
export function setArmyLane(n){
  const pU = S.units.filter(u=>u.side==='p');
  const roads = roadCount();
  if (roads <= 1) return;
  if (n < 0){
    pU.forEach((u,i)=> u.lane = u.home!=null ? u.home : i % roads);
    S.laneOrder = -1;
    say(isWar() ? 'Każdy oddział idzie swoją drogą' : 'Dzielimy siły na '+roads+' drogi','warn');
  } else {
    const l = Math.min(n, roads-1);
    for (const u of pU) u.lane = l;
    S.laneOrder = l;
    say('Wszyscy na drogę '+roadName(l),'warn');
  }
}

// bonusy TYLKO gracza (karty) — atak/pancerz osobno dla klas
export const pAtk = t => isArmored(t)?S.pBonus.atkA : isSoldier(t)?S.pBonus.atkS : 0;
export const pArm = t => isArmored(t)?S.pBonus.armA : isSoldier(t)?S.pBonus.armS : 0;
// bonus WROGA za trzymane mini-sztaby: +ETERR_ATK dmg za każdy zajęty sektor, na CAŁĄ
// jego armię (odpowiednik kart gracza, tyle że napędzany terenem — patrz ETERR_ATK).
export const eAtk = () => secE()*ETERR_ATK;

export function dmgTo(t, amount, srcType, ap){
  if (t.mur) t = t.mur;                                       // kawałek muru to dalej bastion (cast niżej)
  const src = srcType ? U[srcType] : null;
  let m=1;
  if (S.kr){ if (src && U[t.type] && BIJE[srcType]){ m = krTraf(srcType, t); if (m < 0.7) t.odb = 0.12; else if (m > 1.4) t.traf = 0.12; t.kon = m > 1.4 || KLADZIE[srcType].includes(t.type) ? srcType : null; } }      // wyprawa: trzy grupy celów (battle.BIJE)
  else if (src && src.strong && src.strong.includes(t.type)) m=COUNTER;
  let d = amount*m;
  const arm = (((U[t.type] && U[t.type].arm) || 0) + (t.side==='p' ? pArm(t.type) : 0))*(S.kr ? 1.7 : 1);      // w wyprawie jeden pocisk waży więcej, więc blacha też
  if (arm && !ap && !(src && src.ap) && !(S.kr && t.boss)) d = Math.max(1, d-arm);
  if (S.kr) d = krTake(t, d, srcType);
  if (isWar()){ const k=crack(); if (t===S.bastion || t.type==='hq') d *= k; else if (k<1 && t.c!=null && B[t.type]) d *= k; }      // do fali CRACK.from twierdzą jest cała baza
  if (t.type==='hq' && isWar() && S.hqShield>0) d *= WAR.SHIELD_K;
  if (t===S.bastion && isWar()){ if (S.bastion.shield>0) d *= WAR.SHIELD_K; S.basHurtT = 4; }
  if (t.link && t.link.cover) d *= 1-t.link.cover;          // gniazdo obok osłania budynek (layout.js)
  t.hp -= d; t.flash=1; if (S.kr && src) t.bity = RB.TRZYMAJ.pam;
  if (t.side==='e' && U[t.type]) S.eDmgWave += d;
  if (t===S.bastion && isWar()) bastionPhase(t);
  if (t.type==='hq' && isWar()) hqPhase(t);
  if (t===S.bastion && !t.dead && !S.kr){ const pay=Math.max(0, Math.min(d, t.hp+d))*(isWar() ? WAR.RAID : RAID_PAY); S.money+=pay; S.raidPay+=pay;
    if (S.stat){ S.stat.basDmg += Math.max(0, Math.min(d, t.hp+d)); S.stat.inc.lupy += pay; } }
  return m;
}

/* ------------------- WOJNA MAS: zaopatrzenie, odwody, fazy ----------------
   Wojsko nie wysypuje się z budynku naraz. Fala wpisuje je do KOLEJKI, a z niej
   wychodzi po jednym — dopóki strona mieści się w limicie zaopatrzenia. Reszta
   czeka w odwodzie i wchodzi w miejsce poległych, więc bitwa jest strumieniem. */
// mnożnik obrażeń bastionu i sztabu (WAR.CRACK)
export const crack = () => { const C = WAR.CRACK; return S.wave < C.from ? C.base + (1-C.base)*Math.pow(S.wave/C.from, C.pow) : 1 + (S.wave - C.from)*C.per; };
export const fortGun = () => 1 + WAR.CRACK.gun*Math.max(0, 1 - S.wave/WAR.CRACK.from);      // działa sztabu i bastionu na początku partii
// Limit rośnie z NAJWYŻSZYM osiągniętym progiem (S.topTier, orders.js): stracony radar nie rozwiązuje wojska.
export const supCap = side => Math.round((side==='p' ? S.supCap + TECH.CAP[S.topTier||1] : S.eSupCap*(WAR.CAP + TECH.CAP[eTier()]))*(1 - stretch(side)));
// jaką część limitu zjada odległość frontu od własnej bazy (WAR.LINE)
export function stretch(side){
  const f = frontK(), far = Math.max(0, side==='p' ? f-0.5 : 0.5-f)*2;
  return WAR.LINE*far*clamp(1 - (S.wave-WAR.CRACK.from)/WAR.LINE_FADE, 0, 1);
}
// OSTRZAŁ OBLĘŻNICZY (WAR.SIEGE): co falę dostaje baza, na której połowie stoi front
export const frontK = () => clamp((S.frontX-BASE_R)/(S.bastion.x-BASE_R), 0, 1);
function siege(){
  if (!isWar() || S.wave < WAR.SIEGE.from || S.bastion.dead) return;
  const ich = frontK() >= 0.5, t = ich ? S.bastion : S.buildings.find(b=>b.type==='hq'); if (!t) return;
  t.hp -= t.maxHp*(WAR.SIEGE.hit + (S.wave-WAR.SIEGE.from)*WAR.SIEGE.step); t.flash = 1;
  for (let i=0;i<4;i++) explode(t.x+(Math.random()-0.5)*110, t.y+(Math.random()-0.5)*90, 30, CO.warn);
  boom(0.6); S.shake = Math.max(S.shake, 9);
  say(ich ? 'Artyleria bije w ich bastion' : 'Artyleria bije w Twój sztab. Odepchnij front!', ich ? 'good' : 'bad');
  if (ich) bastionPhase(t); else hqPhase(t);
}
export function supply(side){ let s=0; for (const u of S.units) if (u.side===side && u.hp>0) s += WAR.SUP[u.type]||0; return s; }
/* ODWÓD MA DNO, ale nie na zasadzie „kto pierwszy". Baraki stoją w bazie przed fabryką, więc
   wpisywały się pierwsze i zajmowały całą kolejkę, a czołgi przepadały. Teraz pełny odwód
   oddaje miejsce lepszym (WAR.RANK): wypada najsłabszy z czekających.                        */
const rank = t => WAR.RANK[t]||0;
function enqueue(q){
  if (!q.force){
    const max = q.side==='p' ? WAR.RESERVE : WAR.E_RESERVE; let wait = 0;
    for (const o of S.queue) if (o.side===q.side) wait += WAR.SUP[o.type]||0;
    while (wait >= max){
      let k = -1; for (let i=0;i<S.queue.length;i++){ const o = S.queue[i]; if (o.side===q.side && !o.force && rank(o.type) < rank(q.type) && (k<0 || rank(o.type) <= rank(S.queue[k].type))) k = i; }
      if (k<0) return;
      wait -= WAR.SUP[S.queue[k].type]||0; S.queue.splice(k,1);
    }
  }
  S.queue.push(q);
}
export const reserve = side => S.queue.filter(q=>q.side===side).length;
function tickQueue(dt){
  if (!S.queue.length) return;
  const sup = { p:supply('p'), e:supply('e') };
  /* WYPAD. Kto stanął pod bramą, wybijał ich po jednym, w miarę jak wychodzili
     (pomiar: 67 naszych na 2 wroga, wygrana w 5 minut). Oblegani czekają więc
     za murem, aż uzbiera się masa, i ruszają razem.                          */
  let gate=false;
  if (S.units.some(u=>u.side==='p' && u.x > S.bastion.x-WAR.SALLY.near)){
    let w=0; for (const q of S.queue) if (q.side==='e' && !q.force) w += WAR.SUP[q.type]||0;
    const need = Math.min(WAR.SALLY.max, WAR.SALLY.min + sup.p*WAR.SALLY.k);
    if (w >= need){ let i=0; for (const q of S.queue) if (q.side==='e' && !q.force){ q.force=true; q.t=(i++)*0.05; }
      say('Wypad z bastionu!','bad'); siren(); }
    else gate=true;
  }
  for (const q of S.queue) q.t -= dt;
  const out = i => { const q = S.queue[i]; S.queue.splice(i,1);
    if (!(q.b && q.b.hp<=0)) spawn(q.type,q.side,q.x,q.y,q.lane,q.form,q.b ? 1+WAR.VET*(q.b.lvl-1+linkOf(q.b).vet) : 1); };
  for (let i=0;i<S.queue.length;i++) if (S.queue[i].force && S.queue[i].t<=0){ sup[S.queue[i].side] += WAR.SUP[S.queue[i].type]||0; out(i--); }
  /* NAJLEPSI WYCHODZĄ PIERWSI (WAR.RANK), i miejsce na nich CZEKA. Bez tego przy pełnym
     limicie każde zwolnione miejsce brał piechur (1 punkt), a czołg (2) nie doczekał się
     nigdy (pomiar 22.12.2026: 14 z 64 czołgów, u wroga 0 ze 100 łazików).                  */
  for (const side of ['p','e']){
    if (side==='e' && gate) continue;
    const cap = supCap(side);
    for (;;){
      let k = -1; for (let i=0;i<S.queue.length;i++){ const q = S.queue[i]; if (q.side===side && q.t<=0 && (k<0 || rank(q.type) > rank(S.queue[k].type))) k = i; }
      if (k<0) break;
      const w = WAR.SUP[S.queue[k].type]||0; if (sup[side]+w > cap) break;
      sup[side] += w; out(k);
    }
  }
}
/* BASTION PADA W FAZACH. Bez progów oblężenie było formalnością: kto doszedł pod
   mury, ten je brał w kilkanaście sekund. Na każdym progu twierdza zamyka się
   na chwilę (osłona), wypuszcza odwody i ściąga nalot na oblegających.       */
function bastionPhase(b){
  const th = WAR.PHASES[b.phase||0];
  if (th==null || b.hp > b.maxHp*th) return;
  b.hp = b.maxHp*th; b.phase = (b.phase||0)+1; b.shield = WAR.SHIELD;
  const er = eRoads(), late = S.doc.late;
  let need = WAR.COMEBACK.base + supply('p')*WAR.COMEBACK.k + (S.run.esc||0), i = 0;
  while (need>0 && i<90){
    const ty = i%3===0 ? EB[late[(Math.random()*late.length)|0]].unit : 'inf', road = er[i % er.length];
    const x = b.x-50-Math.random()*40;
    S.queue.push({ side:'e', type:ty, x, y:roadY(road,x)+(Math.random()*60-30), lane:road, t:i*0.12, force:true });
    need -= WAR.SUP[ty]||1; i++;
  }
  S.eAir = Math.min(S.eAir, 4);
  S.waveFlash = { title:'Odwody', sub:'Bastion zamyka bramy na '+WAR.SHIELD+' s i rzuca wszystko, co ma' };
  say('Bastion pęka, rzucają odwody','bad'); siren(); boom(0.8); S.shake=Math.max(S.shake,18);
  explode(b.x-30,b.y,50,CO.red);
}
/* To samo działa w drugą stronę: sztab też ma progi. Jedno przegrane starcie
   kończyło partię w piątej minucie (pomiar) — teraz na progu wychodzi garnizon,
   a rozkazy generała są od razu gotowe. Dwa razy na partię.          */
function hqPhase(b){
  const th = WAR.PHASES[S.hqPhase];
  if (th==null || b.hp > b.maxHp*th) return;
  b.hp = b.maxHp*th; S.hqPhase++; S.hqShield = WAR.SHIELD;
  const need = Math.round(WAR.HOME.base + supply('e')*WAR.HOME.k);
  for (let i=0;i<need;i++) S.queue.push({ side:'p', type:i%4===3?'rkt':'inf', x:b.x+30+Math.random()*30, y:b.y+Math.random()*90-45, lane:null, t:i*0.08, force:true });
  for (const k in S.ord.ch) S.ord.ch[k] = 1;              // sztab krzyczy o pomoc: wszystko, co masz odblokowane, jest gotowe
  S.waveFlash = { title:'Garnizon na odsiecz', sub:need+' żołnierzy wychodzi z rezerwy, wszystkie rozkazy gotowe' };
  say('Sztab pęka, garnizon do broni!','bad'); siren(); boom(0.8); S.shake=Math.max(S.shake,18);
}
/* WYŚCIG ZBROJEŃ: wartość budynków, które wystawiają wojsko, po obu stronach. */
const pArms = () => { let s=0; for (const b of S.buildings){ const d=B[b.type]; if (d.unit) s += d.cost*b.lvl*(b.lvl+1)/2; else if (d.atk && b.type!=='hq') s += d.cost*0.5; } return s; };
const eArms = () => S.eBase.reduce((s,t)=>s+B[t].cost, 0)*((S.run && S.run.waveSize)||1);

/* --------------------- ODLEGŁOŚĆ DO CELU, NIE DO ŚRODKA -------------------
   Budynek nie jest punktem: sztab to 2×2 kratki, czyli 104 px w poprzek.
   Mierzenie zasięgu do jego ŚRODKA znaczyło, że piechota (zasięg 39) musiała
   wejść budynkowi NA DACH, żeby w ogóle zaczęła strzelać — i to dokładnie
   widać było w grze. Do jednostek liczymy jak dotąd, w linii prostej; do
   budynku — do najbliższego punktu jego OBRYSU.                              */
export function halfOf(o){
  const fp = (o && o.c != null && o.type && B[o.type]) ? B[o.type].fp : null;
  return fp ? { w: fp[0]*CELL/2, h: fp[1]*CELL/2 } : null;
}
export function distTo(u, o){
  if (mur(o)) return Math.hypot(Math.max(0, Math.abs(o.x - u.x) - MUR_X), Math.max(0, Math.abs(u.y - o.y) - MUR_H));
  const hf = halfOf(o);
  if (!hf) return Math.hypot(o.x-u.x, o.y-u.y);
  const dx = Math.max(Math.abs(o.x-u.x) - hf.w, 0);
  const dy = Math.max(Math.abs(o.y-u.y) - hf.h, 0);
  return Math.hypot(dx, dy);
}
/* Nikt nie STOI na budynku. Sam limit zasięgu nie wystarczy — w obrys wpycha
   jednostkę tłok, przerzut w poprzek i cofanie się na linię.
   Wypychamy TYLKO stojących (patrz wywołanie): jednostka w marszu przechodzi
   przez bazę jak dotąd. To nie jest oszczędność — wypychanie idącego zaklinuje
   go na ścianie rafinerii i zostawi tam do końca misji, bo w bazie nie ma
   szukania drogi. Stojący nigdzie nie idzie, więc nie ma czego zaklinować.   */
/* Czy ze SWOJEJ drogi da się tego sięgnąć? Jednostka trzyma się osi drogi, więc cel na
   sąsiedniej (przy rozwidleniu w polu widzenia, ale poza zasięgiem) ciągnął ją w bok,
   a droga z powrotem — i stała między nimi do końca partii, zwykle w parze
   z przeciwnikiem, który miał ten sam kłopot. Kto stoi w zasięgu, jest celem zawsze. */
const naDrodze = (u,o,range) => o.x < BASE_R || Math.abs(o.y - roadY(u.lane|0,o.x)) < roadHalf(o.x) + range*0.8;
function pushOutOfBuildings(u){
  const sz = U[u.type].sz;
  for (const b of S.buildings){
    if (b.hp <= 0) continue;
    const hf = halfOf(b); if (!hf) continue;
    const dx = u.x - b.x, dy = u.y - b.y;
    const ox = hf.w + sz - Math.abs(dx), oy = hf.h + sz - Math.abs(dy);
    if (ox <= 0 || oy <= 0) continue;                    // poza obrysem
    // po PŁYTSZEJ osi — jednostka zsuwa się z najbliższej ściany, nie przez budynek
    if (ox < oy) u.x = b.x + (dx < 0 ? -1 : 1) * (hf.w + sz);
    else         u.y = b.y + (dy < 0 ? -1 : 1) * (hf.h + sz);
  }
}

// działo bastionu w wyprawie: krótszy zasięg i słabszy strzał niż w wojnie mas, bo atakujących jest kilkunastu
export const RB_BAS = { dmg:24, range:190, splR:30, splN:2 };      // zasięg liczony od muru: haubica i snajper biją zza niego
/* MUR, NIE PUNKT. Bastion był celem o rozmiarze zera na środku drogi, choć mur ma prawie 300 px, więc
   piechota spod bocznych baszt przepychała się pod bramę i strzelał co trzeci (pomiar 23.12.2026).
   W wyprawie każdy bije w ten kawałek muru, który ma przed sobą. Partia zostaje przy starym liczeniu. */
/* LICO MURU stoi tam, gdzie na obrazie baszty i kozły pod bramą (26 px przed środkiem), a NOS to pół długości
   bryły z lufą. Uwaga gracza z 23.12.2026: „wojska zamiast atakować bastion to w niego wchodzą” — zasady miały
   mur 14 px głębiej, a ścisk i pościg za wrogiem spod bramy dopychały czołg lufą w basztę.                    */
export const MUR_X = 26; const MUR_H = 124, NOS = { inf:17, rkt:13, snip:24, ogn:18, med:13, lazik:15, tank:33, arty:33, kolos:44 };
export const podMurem = t => S.bastion.x - MUR_X - 10 - (NOS[t] || 17);      // dalej nie wchodzi nikt z naszych
/* OSTRZAŁ Z DALEKA. Snajper bije z 285, haubica z 300, a okopani wrogowie reagowali tylko na to, co podeszło: załoga do 60, a linia do 170 px
   za swój zasięg. Stali więc i dawali się wystrzelać (jedna czwarta wszystkich obrażeń wroga trafiała w takich). Trafiony i jego sąsiedzi idą
   teraz na strzelca tak daleko, jak on ma dłuższy zasięg. */
const odlegly = (u, t, d) => u.bity>0 && t && U[t.type] ? Math.max(0, U[t.type].range - d.range) : 0;
const mur = o => !!S.kr && o === S.bastion;
const celY = (o, y) => mur(o) ? clamp(y, o.y - MUR_H, o.y + MUR_H) : o.y;
// luźny szyk i obchodzenie kolegów: wojna mas i wyprawa
const mass = () => isWar() || !!S.kr || !!S.demo;
export function spawn(type,side,x,y,lane,form,vk=1){                // vk — wyszkolenie z poziomu budynku (WAR.VET)
  const d=U[type];
  // Sztab NIE mnoży już HP polowej armii — przetrwałość Twoich jednostek idzie z
  // kart (pArm) i z Lab (poziomy). Sztab skaluje tylko obronę bazy (patrz dmgFrom
  // budynków niżej), więc jego upgrade przestał być globalnym snowballem armii.
  const hp = Math.round(d.hp*vk*(side==='p' ? pmod('hp') : (isWar() && !d.cargo ? S.eHp : 1))*(S.kr ? krHp(type,side) : 1));      // doktryna gracza (doctrine.js); wróg twardnieje z kolejnymi rozkazami (WAR.EHP)
  // `lane` — DROGA, na którą jednostka ma iść. Liczona z liczby DRÓG, nie
  // z miejsca narodzin: barak stoi w bazie, gdzie jest jeden wspólny korytarz,
  // więc inaczej cała armia szłaby pierwszą drogą do ręcznego rozkazu.
  // Gracz: bieżący rozkaz (S.laneOrder); przy −1 w wojnie decyduje WIERSZ budynku
  // (form.home, layout.js), w kampanii podział po równo. Wróg: rozkład AI.
  const n = roadCount();
  const ln = lane != null ? Math.min(lane, n-1)
           : side==='p' ? (S.laneOrder >= 0 ? Math.min(S.laneOrder, n-1) : form && form.home!=null ? form.home
                                            : (S.pLaneRR = ((S.pLaneRR||0)+1) % n))
           : (er => er[(Math.random()*er.length)|0])(eRoads());
  // własne miejsce w luźnym szyku: ciąg o złotym podziale rozkłada kolejnych równo, bez losowych skupisk
  const war = mass() && !d.cargo, sn = war ? (S.slotN = (S.slotN||0) + 1) : 0, g1 = (sn*0.618034)%1*2 - 1, g2 = (sn*0.754878)%1;
  // cd: pierwszy strzał w wyprawie pada po 0,2–0,6 odstępu. Przy pełnym losie rakietowiec raz strzelał od razu, raz po 3 s, i to los, a nie kontra, rozstrzygał pojedynek
  const u = {type,side,x,y,vk,air:!!d.air,slot:war ? g1 : 0,lane:ln,shift:0,hp,maxHp:hp,cd:(S.kr ? 0.2 + 0.4*Math.random() : Math.random())*d.rate*TTK_MUL,flash:0,fireT:0,moveT:0,muzT:0,
                ab: d.ab ? d.ab.cd*(0.35+Math.random()*0.65) : 0, abT:0, stunT:0, rapidT:0,
                formD:((form&&form.d)||0) + (war && side==='p' ? g2*LOOSE.D : 0), formS:(form&&form.s)||0, home:form && form.home!=null ? form.home : null};
  S.units.push(u); return u;
}

export function doWave(){
  S.wave++;
  { const aw = promote(); if (aw) say('Awansowało weteranów: '+aw, 'good'); }      // GWARDIA: belka za przeżyte fale
  for (const b of S.buildings){
    const d=B[b.type];
    if (!d.unit||!b.powered) continue;
    /* Żołnierz WYCHODZI Z BARAKU i dopiero idzie na swoje miejsce w szyku.
       Próbowałem stawiać go od razu na linii — wygląda to jak teleport i gubi
       jedyny moment, w którym widać, że to TEN barak go wystawił. Marsz jest
       kosztem posiłków i wyjaśnieniem, po co barak stoi tam, gdzie stoi.     */
    const fm = formOf(b);
    // DOKTRYNA zmienia LICZBĘ wystawianych (MASA ×1.5, GWARDIA ×0.67). Ułamek się
    // kumuluje na budynku — fabryka z jednym czołgiem na falę daje przy MASIE
    // 1, 2, 1, 2…, a nie skok ×2 od zaokrąglenia. Przy LINII to dokładnie bCount.
    b.acc = (b.acc == null ? 0.5 : b.acc) + bCount(b)*pmod('cnt')*(isWar() ? WAR.MASS*(1+linkOf(b).prod) : 1);      // start od połówki: pierwsza fala nie wypada na zero
    const ile = Math.floor(b.acc + 1e-6); b.acc -= ile;
    for (let i=0;i<ile;i++){
      const x=b.x+(Math.random()*10-5), y=b.y+(Math.random()*20-10);
      if (isWar()) enqueue({ side:'p', type:d.unit, x, y, lane:null, form:fm, b, t:i*WAR.GAP });
      else spawn(d.unit,'p', x, y, null, fm);
    }
  }
  // SZTURM MOŻE BYĆ SKOŃCZONY. „Odeprzyj 8 fal" z nieskończonym strumieniem
  // nigdy się nie kończy: warunek czeka na czyste pole, a fale lecą dalej
  // (pomiar: fala 23, 13 minut, misja wciąż trwa). Plan fal kończy się tam,
  // gdzie kończy się lista; `enemy.waves` robi to samo dla misji bez planu.
  const plan = wavePlan();
  const eMax = plan ? plan.length : (MIS().enemy || {}).waves;
  if (eMax && S.wave === eMax + 1) say('To była ich ostatnia fala','good');
  if (!S.bastion.dead && (!eMax || S.wave <= eMax)){
    const comp = eCompN(S.wave);
    const sx = (S.espawn ? S.espawn.x : BAS_X-36);
    const er = eRoads();                                       // zawalona droga jest cicha (patrz twists.js)
    // GŁÓWNE UDERZENIE: na rozwidleniach większość fali idzie jedną drogą, ogłoszoną przy jej zmianie.
    // Rozłożona po równo ginęła po kawałku na każdej z trzech (pomiar: sztab 100% w 7 na 8 partii).
    let li = 0, main = -1;
    if (isWar() && er.length>1 && S.wave>=WAR.MAIN_FROM){
      if (S.eMain<0 || !er.includes(S.eMain) || (S.wave-WAR.MAIN_FROM)%2===0){
        const inne = er.filter(r=>r!==S.eMain); S.eMain = inne[(Math.random()*inne.length)|0];
        say('Główne uderzenie idzie drogą '+roadName(S.eMain),'bad');
      }
      main = S.eMain;
    }
    /* Fala jest WYMIESZANA: odwód ma dno, a typy szły po kolei, więc przy dużej bazie
       piechota zajmowała całą kolejkę i czołgi z kolosami nigdy nie wychodziły. */
    const fala = []; for (const k in comp) for (let i=0;i<comp[k];i++) fala.push(k);
    if (isWar()) for (let i=fala.length-1;i>0;i--){ const j=(Math.random()*(i+1))|0; [fala[i],fala[j]] = [fala[j],fala[i]]; }
    for (const k of fala){
      const road = main>=0 && Math.random()<WAR.MAIN ? (li++, main) : er[li++ % er.length];      // wróg rozkłada falę po DROGACH
      const x = sx - Math.random()*36;
      const y = roadY(road, x)+(Math.random()*30-15);
      if (isWar()) enqueue({ side:'e', type:k, x, y, lane:road, t:li*0.22 });
      else spawn(k,'e', x, y, road);
    }
  }
  // cel „utrzymaj": liczy się fala PRZETRWANA z terenem w ręku; utrata zeruje licznik
  const g = MIS().goal || {};
  if (g.kind==='hold') S.holdT = roadsHeld() >= g.target ? (S.holdT||0)+1 : 0;
  siren(); S.shake=Math.max(S.shake,4);
  siege();
  twistWave();                                               // haczyk misji: konwój, zawał, noc
  if (S.wave===1) autoFollowFront();     // koniec budowania w spokoju — patrz na front
  say('Fala '+S.wave, 'warn');
  // Baner na środku pola. Flaga na S, nie wywołanie hud.js — sim.js nie importuje
  // HUD-u (hud importuje sim), a cykl modułów dla jednego napisu to zła cena.
  const skl = Object.entries(eCompN(S.wave)).filter(([,v])=>v>0)
    .map(([k,v])=>v+'× '+U[k].name.toLowerCase()).join(', ');
  // haczyk misji (twistWave wyżej) mógł już zamówić własny baner — on jest ważniejszy niż numer fali
  if (!(S.waveFlash && S.waveFlash.title)) S.waveFlash = { n:S.wave, sub:skl };
  // Rozkaz co 3 fale (było 5): przy krótkiej grze karty — jedyny tor skalowania
  // armii — musiały pojawiać się częściej, inaczej run kończył się, nim tor dmg/pancerz
  // realnie urósł. openDraft dodatkowo GWARANTUJE kartę armii w każdym drafcie.
  if (feat('cards') && S.wave%(isWar() ? WAR.DRAFT : 3)===0 && !S.demo){
    openDraft(S.deck, 'Karta ze sztabu');
    if (isWar()) S.eHp += WAR.EHP;                           // oni też dostają swoje — inaczej karty robią z gracza kulę śniegową
  }
  S.eIntel.push({
    tanks:  S.buildings.filter(b=>(b.type==='factory'||b.type==='heavy') && b.powered).length,
    wheels: S.buildings.filter(b=>b.type==='workshop' && b.powered).length,
    arty:   S.buildings.filter(b=>b.type==='arty' && b.powered).length,
    rkts:   S.buildings.filter(b=>b.type==='rocket' && b.powered).length,
    inf:    S.buildings.filter(b=>b.type==='barracks' && b.powered).length,
  });
  // Oddech na otwarcie: wróg rośnie od startu, ale na PEŁNE tempo wchodzi dopiero
  // ~fala 5, nie od 2. „Pełne tempo od 2" (0.6+wave*0.2) sypało ~2 budynki już na
  // fali 2 — gracz nie zdążył postawić ekonomii ani obrony, nim ruszyła masa (za
  // trudno). Łagodniejsza rampa (0.4+wave*0.12) daje ~1 budynek/falę na starcie i
  // rozciąga dojście do maks. na 4–5 fal — czas na rozstawienie się. Sufit 1.0 bez
  // zmian, więc późna gra (i S.wave/5, którego już nie ma) nietknięta.
  // Przy autorskim planie fal baza wroga NIE rośnie: skład kolejnych fal jest
  // już zapisany, więc rozbudowa tylko psułaby to, co zaplanowane.
  if (wavePlan()) return;
  const earlyRamp = Math.min(1, 0.4 + S.wave*0.12);  // f1:0.52 f2:0.64 f3:0.76 f4:0.88 f5:1.0
  // S.misGrow — tempo rozbudowy wroga JAKO DANA MISJI. 0 = nie rośnie wcale
  // (misja 1: przeciwnik ma być punktacją, nie kulą śniegową).
  // Gra dowolna: tempo rośnie z falą i goni WARTOŚĆ Twojej armii (config.WAR)
  if (isWar()) S.eBuildDebt += (WAR.GROW0 + WAR.GROW1*Math.min(S.wave, WAR.GROW_TO) + WAR.GROW_ESC*(S.run.esc||0))*0.85/BAL.EBUILD_EVERY
                             * clamp(Math.pow(pArms()/Math.max(1,eArms()), 0.75), WAR.ARMS[0], WAR.ARMS[1]);
  else S.eBuildDebt += earlyRamp/BAL.EBUILD_EVERY * (S.misGrow==null?1:S.misGrow);
  while (S.eBuildDebt >= 1){ S.eBuildDebt -= 1; eBuild(); }
  // Pełna baza wroga: co E_MODERN fal wymienia najstarszy budynek na nowy, resztę zamówień odpuszcza.
  // Wymiana przy KAŻDYM zamówieniu wyrzucała całą piechotę i zostawały same kolosy (bot: 0 wygranych z 20).
  if (isWar()){ const cap = Math.round(WAR.E_BASE + (S.run.esc||0)*WAR.E_BASE_ESC); let nowy = S.wave % WAR.E_MODERN === 0;
    while (S.eBase.length > cap){ if (nowy){ S.eBase.shift(); nowy = false; } else S.eBase.pop(); } }
}

/* ------------------------- PODPOWIEDZI MISJI ------------------------------
   Wyjaśnienie podawane WTEDY, kiedy jest o czym mówić, a nie ścianą tekstu na
   odprawie. Treść siedzi w danych misji (`hints`), tutaj są tylko WARUNKI —
   nazwane, żeby misja pozostała danymi. Każda podpowiedź leci raz, i najwyżej
   jedna na krok, bo trzy naraz w dzienniku czyta się jak spam, nie jak kurs.  */
function tutorTick(dt){
  const hints = MIS().hints;
  if (!hints || !hints.length) return;
  S.hintT = (S.hintT||0) + dt;
  if (!S.hintsDone) S.hintsDone = {};
  const done = S.hintsDone, t = S.hintT;
  const powered = ty => S.buildings.some(b=>b.type===ty && b.powered);
  const tapped = seamsTapped();
  const cond = {
    start:   () => t > 1.5,
    noPower: () => t > 8 && !powered('power'),
    power:   () => powered('power'),
    refDry:  () => t > 3 && powered('refinery') && tapped === 0,
    mining:  () => tapped > 0,
    mining2: () => done.mining != null && t - done.mining > 14,
    oreLow:  () => S.oreStart && oreTotal() < S.oreStart * 0.45,
  };
  for (const h of hints){
    if (done[h.when] != null) continue;
    const f = cond[h.when];
    if (!f || !f()) continue;
    done[h.when] = t;
    say(h.txt, h.kind || 'info');
    break;                       // jedna na krok — dziennik ma uczyć, nie zalewać
  }
}

// wszystko, co dzieje się w bazie i z zegarem fal: ruda, budowa, dochód, fale, rozbudowa wroga, alarmy
function gospodarka(dt){
  tutorTick(dt);
  regrow(dt);
  updSect(dt);
  // budowa: budynki dochodzą do gotowości; ukończony włącza się do sieci (moc/ogień/produkcja)
  let built=false;
  for (const b of S.buildings){
    if (b.build>0){
      b.build=Math.max(0, b.build-dt);
      if (b.build<=0){ built=true; b.flash=1; say('Gotowe: '+B[b.type].name,'good'); boom(0.15); }
    }
  }
  if (built) recalcPower();
  // SAPERZY: budynki same się naprawiają (ukończone, nie w budowie)
  const rep = pmod('repair');
  if (rep) for (const b of S.buildings) if (!(b.build>0) && b.hp<b.maxHp) b.hp=Math.min(b.maxHp, b.hp+b.maxHp*rep*dt);
  // dochód: wozy zrzucają rudę (harvesters.js), baza ma darmowy trickle, teren płaci osobno.
  // Rozbicie idzie do raportu końcowego (S.stat.inc) — bez tego balans szedłby na wyczucie.
  const haul=updHarvesters(dt), base=BASE_INCOME*dt, terr=terrIncome()*dt;
  S.money += haul.base + haul.front + base + terr;
  if (S.stat){ S.stat.inc.ruda += haul.base; S.stat.inc.baza += base; S.stat.inc.sektory += terr + haul.front; }
  tickQueue(dt); tickOrders(dt);
  if (S.bastion.shield>0) S.bastion.shield -= dt;
  if (S.hqShield>0) S.hqShield -= dt;
  S.timer -= dt;
  if (Number.isNaN(S.timer)) S.timer=waveInterval();
  if (S.timer<=0){ doWave(); S.timer=waveInterval(); }
  S.newArm -= dt;
  S.eTerrBank += eTerrCtrl()*(100/ETERR_SEC)*dt;
  if (S.eTerrBank>=100){
    S.eTerrBank-=100;
    eBuild();
    say('Zajęli Twój teren i się rozbudowują','bad');
    siren(); S.shake=Math.max(S.shake,5);
  }
  S.eThink -= dt;
  if (S.eThink<=0){ eDecide(); S.eThink=ETHINK; }
  S.alertCd -= dt;
  if (S.alertCd<=0 && S.units.some(u=>u.side==='e'&&u.x<BASE_R+30)){ say('Baza pod ostrzałem!','bad'); siren(); S.alertCd=8; }
  S.fullCd -= dt;
  if (S.fullCd<=0 && S.money>800 && !roomFor('barracks')){
    say('Kredyty leżą, a kratek brakuje. Ulepszaj sztab.','warn'); S.fullCd=25;
  }
  S.ecoCd -= dt;
  if (S.ecoCd<=0 && S.wave>0 && oreTotal()>0 && !S.buildings.some(b=>b.type==='refinery')){
    say('Bez rafinerii nie ma dochodu','bad'); S.ecoCd=40;
  }
  // Ruda w bazie się kończy — raz, zanim zabraknie, i od razu z adresem następnej.
  if (!S.oreWarn && S.wave>0 && S.harv.length && oreTotal() < S.oreStart*0.3){
    S.oreWarn=true; const q=SECT.find(q=>q.oreMax && q.own!==1), h=SECT.find(q=>q.oreMax && q.own===1);
    say('Ruda w bazie się kończy.'+(q ? ' Zajmij złoże: '+q.n+'.' : h ? ' Trzymaj złoże: '+h.n+'.' : ''),'warn');
  }
  if (!S.fieldDead && seamsAlive()===0 && S.wave>0 && !SECT.some(q=>q.oreMax)){
    S.fieldDead=true;
    say('Żyły wyczerpane','bad');
    say('Nie została ani jedna żyła. Nic nie odrośnie.','warn');
    say('Zostało to, co masz. Rozbierz zbędne budynki na armię.','good');
    siren(); boom(0.8); S.shake=Math.max(S.shake,18);
  }
}

export function update(dt){
  if (S.state!=='play') return;
  if (!S.ready) return;
  if (S.kr) runTick(dt); else gospodarka(dt);               // WYPRAWA ma własną gospodarkę i dowódcę wroga (battle.js)
  if (S.kr) tickAir(dt);
  for (const l of S.log) l.t += dt;

  const pU=S.units.filter(u=>u.side==='p'), eU=S.units.filter(u=>u.side==='e');
  if (S.stat && eU.length>S.stat.peakE) S.stat.peakE=eU.length;   // szczyt sił wroga na polu (raport)

  for (const b of S.buildings){
    const d=B[b.type];
    if (!d.atk||!b.powered) continue;
    b.cd -= dt;
    if (b.cd>0) continue;
    let tgt=null, bd=d.atk.range*(1+linkOf(b).range);
    for (const u of eU){ const dist=Math.hypot(u.x-b.x,u.y-b.y); if (dist<bd){ bd=dist; tgt=u; } }
    // Działa bazy (sztab, bunkry) — JEDYNE miejsce, gdzie pBuff() jeszcze działa:
    // upgrade sztabu podbija ogień obrony bazy, nie polowej armii.
    if (tgt){ dmgTo(tgt,bDmg(b)*pBuff()*(S.kr ? (b.type==='hq' ? 1.4 : 1)*razy(tgt) : b.type==='hq' && isWar() ? fortGun() : 1),null,d.atk.ap); S.tracers.push({x1:b.x,y1:b.y,x2:tgt.x,y2:tgt.y,t:0.09,c:d.atk.ap?CO.warn:CO.blue}); b.ax=tgt.x; b.ay=tgt.y; b.cd=d.atk.rate*TTK_MUL; }
  }
  if (!S.bastion.dead && S.bastion.target){
    S.bastion.cd -= dt;
    if (S.bastion.cd<=0){
      const wb = S.kr ? RB_BAS : isWar() ? WAR.BAS : { dmg:BAS_DMG, range:BAS_RANGE, splR:BAS_SPL_R, splN:BAS_SPL_N };
      let tgt=null, bd=wb.range;
      for (const u of pU){ const dist=distTo(u,S.bastion); if (dist<bd){ bd=dist; tgt=u; } }
      if (tgt){
        const near = pU.filter(u=>Math.hypot(u.x-tgt.x,u.y-tgt.y)<=wb.splR)
                       .sort((a,b)=>Math.hypot(a.x-tgt.x,a.y-tgt.y)-Math.hypot(b.x-tgt.x,b.y-tgt.y))
                       .slice(0,wb.splN);
        for (const u of near) dmgTo(u,wb.dmg*(S.kr ? razy(u) : isWar() ? fortGun() : 1),null);
        S.tracers.push({x1:S.bastion.x,y1:S.bastion.y,x2:tgt.x,y2:tgt.y,t:0.11,c:CO.red,w:2.4});
        explode(tgt.x,tgt.y,14,CO.warn); strzal('arty', S.bastion.x); boom(0.22, tgt.x); S.shake=Math.max(S.shake,2);
        S.bastion.ax=tgt.x; S.bastion.ay=tgt.y; S.bastion.cd=BAS_RATE*TTK_MUL;
      }
    }
    if (S.bastion.flash>0) S.bastion.flash-=dt*6;
  }

  const eHold = eHoldX();   // linia, na której wróg trzyma się w postawie 'hold' (mini-sztaby)
  const hold = Math.min(HOLD_MAX, HOLD_MIN + pU.length*HOLD_PER);   // głębokość strefy trzymania (patrz niżej)
  const eTerrAtk = S.kr ? 0 : eAtk();  // bonus dmg wroga za trzymane sektory (liczony raz na krok)
  // listy celów liczone RAZ na krok, nie raz na jednostkę — przy 150 na polu to była większość kosztu
  const pAim = !S.bastion.dead && S.bastion.target ? eU.concat(S.bastion) : eU, eAim = pU.concat(S.buildings);
  for (const u of S.units){
    const d=U[u.type];
    let idzie=false;                      // zamiar marszu w tym kroku — patrz wypychanie z budynków niżej
    u._sx=u.x; u._sy=u.y;                 // pozycja przed ruchem — do oceny REALNEGO postępu (patrz niżej)
    if (d.cargo){ cargoStep(u,d,dt); continue; }      // ciężarówka konwoju nie walczy — jedzie do celu
    if (u.doom>0){ u.doom-=dt; if (u.doom<=0) u.hp=0; }      // koniec bitwy wyprawy: resztka wroga pada jeden po drugim
    if (d.heal) healStep(u,d,dt);
    const aa=hitsAir(u.type);
    let list;
    // Bastion jest celem tylko tam, gdzie misja o niego gra. W misjach 1–5 stoi
    // jako punkt startu fal (mini-baza), nie jako worek HP do bicia.
    if (u.side==='p') list = pAim;
    else list = u.x < BASE_R+40 ? eAim : pU;
    let t=null, bd=340;
    // najbliższy DOWOLNY wróg w polu widzenia — cel bazowy i „kto mnie okłada"
    let near=null, nb=340;
    for (const o of list){
      if (o.hp<=0 || (o.air && !aa)) continue;
      const ddx=o.x-u.x; if (ddx>nb+90 || ddx<-nb-90) continue;      // za daleko po samym X (90 = zapas na bryłę budynku)
      const dist=distTo(u,o);
      if (dist<nb && (dist<=d.range || o===S.bastion || naDrodze(u,o,d.range))){ nb=dist; near=o; }
    }
    if (d.hunt){
      // Łowca (łazik→arty) tropi swoją zwierzynę na CAŁYM polu, ale NIE daje się
      // bezkarnie okładać: cokolwiek jest już w zasięgu ataku, bije priorytet nad
      // daleką arty. Wcześniej łazik z hunt'em ignorował piechotę, która go tłukła,
      // i maszerował przez blob pod ostrzałem, nie oddając ani jednego strzału —
      // „dostawał w dupę od zwykłych żołnierzy", choć ma na nich kontrę ×2. Teraz
      // najpierw tępi to, co go okłada, a zwierzynę dobija, gdy droga jest wolna.
      let hb=1e9, prey=null;
      for (const o of list){
        if (o.hp<=0 || o.type!==d.hunt || !naDrodze(u,o,d.range)) continue;
        const dist=distTo(u,o);
        if (dist<hb){ hb=dist; prey=o; }
      }
      if (near && nb<=d.range){ t=near; bd=nb; }      // ktoś w zwarciu → strzelaj
      else if (prey){ t=prey; bd=hb; }                // droga wolna → trop arty
      else { t=near; bd=nb; }
    } else { t=near; bd=nb; }
    /* ŚMIGŁOWIEC POLUJE. Strzelał do najbliższego, czyli prawie zawsze do piechoty w pierwszym rzędzie, którą bije słabo, choć na
       karcie ma „poluje na czołgi i haubice”. Teraz z tych, których już sięga, wybiera maszynę (pomiar 24.12.2026). Boss bije najbliższego jak dotąd. */
    if (S.kr && u.type==='heli' && !u.boss && t && U[t.type] && grupa(t.type)!=='p'){ let hb=d.range, c=null; for (const o of list) if (o.hp>0 && U[o.type] && grupa(o.type)==='p'){ const q=distTo(u,o); if (q<=hb){ hb=q; c=o; } } if (c){ t=c; bd=hb; } }
    if (S.kr && u.type==='arty' && u.side==='p'){ const c = krWspol(u, d.range); if (c){ t=c; bd=d.range; } }      // „Według współrzędnych”: namierzony ma pierwszeństwo i większy zasięg
    if (u.ab>0) u.ab-=dt;
    if (u.rapidT>0) u.rapidT-=dt;
    const odwrot = !!S.kr && krOdwrot(u);                 // wyprawa, rozkaz „Cofnij”: schodzi z ognia, nie ogląda się na cel
    if (u.stunT>0){ u.stunT-=dt; u.abT=0; }               // ogłuszony: nie strzela i nie idzie
    else if (u.wind>0){ u.wind-=dt; u.abT=0; }            // boss bierze rozpęd przed ciosem (battle.js)
    else if (!odwrot && d.heal && t && bd<=d.range){ u.moveT=0; }      // medyk staje za strzelającymi
    else if (!odwrot && t && bd<=d.range && bd>=(d.minR||0)){
      // Atak polowej armii = baza + karty (pAtk). Sztab mnoży TYLKO działa bazy
      // (budynki niżej), nie ruszając jednostek w polu — koniec globalnego buffa.
      const out = S.kr ? d.dmg*krOut(u) : u.side==='p' ? d.dmg*(u.vk||1)*pmod('dmg')*(1 + (u.rank||0)*pmod('vet')) + pAtk(u.type) : d.dmg + eTerrAtk;
      const ty=celY(t,u.y);
      u.ax=t.x; u.ay=ty; u.aimT=0.9;                      // dla obrazu: w co celuje wieża (scene3d.js)
      if (u.abT>0){                                        // ładuje umiejętność — stoi i celuje
        u.abT-=dt; u.fireT=Math.max(u.fireT,0.12);
        if (u.abT<=0) cast(u,t,d,out);
      }
      else if (d.ab && u.ab<=0 && !d.cargo){ u.abT=d.ab.tell; u.fireT=Math.max(u.fireT,0.12); }
      else u.cd -= dt*(S.rally>0 && u.side==='p' ? RALLY.rate : 1)*(S.kr ? krRate(u) : 1);
      if (u.cd<=0 && u.abT<=0){
        if (d.flame){                                       // miotacz: strumień pali wszystkich wokół celu
          let n=0; for (const o of u.side==='p'?eU:eAim) if (o.hp>0 && !o.air && n<d.flame.max && (o===t || distTo(o,mur(t) ? { x:t.x, y:ty } : t)<d.flame.r+8)){ dmgTo(o,out,u.type); o.zar=0.7; n++; }
          if (!n) dmgTo(t,out,u.type);
          S.tracers.push({by:u,x1:u.x,y1:u.y,x2:t.x,y2:ty,t:0.1,c:'flame',flame:true});
        } else if (d.proj){
          // pocisk leci — obrażenia dopiero na trafieniu (patrz updProj)
          S.projs.push({ by:u, x:u.x, y:u.y, tx:t.x, ty, tgt:t,
                         spd:d.proj, side:u.side, src:u.type, dmg:out });
        } else {
          const m=dmgTo(t,out,u.type);
          S.tracers.push({by:u,x1:u.x,y1:u.y,x2:t.x,y2:ty,t:m>1?0.13:0.07,
                        c:m>1?'#ffe680':(u.side==='p'?CO.blue:CO.red), w:m>1?2.8:1});
          if (m>1) for (let k=0;k<4;k++){
            const a=Math.random()*6.283, sp=45+Math.random()*70;
            S.fx.push({x:t.x,y:t.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:0.2,c:'#ffe680',r:2.4});
          }
        }
        u.cd=d.rate*TTK_MUL*(u.rapidT>0 ? AB.seria.rate : 1); u.fireT=d.po||0.5; u.muzT=0.16; strzal(u.type, u.x);   // fireT: poza „shoot” trzyma dłużej; muzT: błysk z lufy (widoczniejszy)
      }
    } else {
      u.abT=0;                                             // cel uciekł z zasięgu — ładowanie przepada, odnowienie nie
      let vx,vy, sMul=1;
      if (t){
        const dx=t.x-u.x, dy=celY(t,u.y)-u.y, L=Math.hypot(dx,dy)||1;
        const away = (d.minR && bd < d.minR) ? -1 : 1;
        vx=dx/L*away; vy=dy/L*away;
        /* W wyprawie haubica odjeżdża tylko temu, kto jeszcze jej nie sięga. Cofając się przed piechurem, co chwilę wychodziła
           mu o piksel z zasięgu, a to kasuje ładowanie strzału: gonił ją 40 s bez jednego wystrzału (pomiar 24.12.2026). */
        if (S.kr && away < 0 && U[t.type] && bd <= U[t.type].range){ vx=0; vy=0; }
        /* NIE ZBIEGAJ SIĘ W PUNKT. Wektor „prosto na cel" ściągał cały oddział
           do JEDNEGO celu (najbliższego) — każdy z innej strony, ale wszyscy
           w to samo miejsce, i przy ataku robiła się kupa. Gdy cel jest w pasie
           mniej więcej przed nami (bok < 0.55 zasięgu), idziemy SAMYM X: okrąg
           zasięgu i tak go obejmie, a każdy zachowuje swoje miejsce w poprzek
           drogi, więc oddział dochodzi linią, nie klinem.                     */
        if (away > 0 && Math.abs(dy) < d.range*0.55){ vx = Math.sign(dx); vy = 0; }
      }
      else { vx = u.side==='p'?1:-1; vy=0; }
      const hunting = d.hunt && t && t.type===d.hunt && t.x <= lineX()+HUNT_LEASH;
      // SZYK: linia trzymania jest INDYWIDUALNA — żołnierz z tylnej kolumny bazy
      // staje głębiej niż ten z przedniej. Stąd „agro" nie potrzebuje osobnego
      // kodu: wybór celu bierze najbliższego, więc ogień zbiera ten wysunięty.
      // Nawet tylna kolumna szyku stoi PRZED drutem, nie na własnym baraku:
      // OBRONA leży 16 px za krawędzią siatki, a głębokość szyku sięga 24 px,
      // więc bez tego progu żołnierz z tyłu trzymałby linię wewnątrz bazy.
      const LIM0 = Math.max(BASE_R + 8,
        (S.kr && u.side==='p' ? krLinia(u) : lineX()) - (u.side==='p' ? (u.formD||0) : 0)) + (hunting ? HUNT_LEASH : 0);
      // Nie stój jak słup pod ostrzałem wroga o dłuższym zasięgu: jeśli cel jest
      // tuż za linią (w ENGAGE_BAND), podejdź na własną odległość strzału i oddaj
      // ogień. Poza pasmem trzymaj linię (bez pościgu za kiterem). Wcześniej clamp
      // zamrażał jednostkę DOKŁADNIE na linii — czołg parkował krok dalej niż jej
      // zasięg i farmił ją bezkarnie („piechota stoi, a czołg w nią strzela").
      let LIM = LIM0;
      if (u.side==='p' && t && t.x > u.x && t.x <= LIM0 + (mass() ? u.formD||0 : 0) + ENGAGE_BAND*(S.kr && S.kr.stance === 1 ? 0.35 : 1)){      // tylny rząd wchodzi do walki, w którą wszedł pierwszy
        /* ZASIĘG JEST OKRĘGIEM, NIE ODCINKIEM. Limit podejścia liczony po samym X
           (`t.x - range`) stawiał żołnierza dokładnie `range` PRZED celem — a gdy
           cel stał choć trochę z boku (szyk, oś drogi, tłok), w linii prostej
           było to już WIĘCEJ niż zasięg. Żołnierz dochodził na swój limit i stał,
           nie oddając strzału: „czasami mimo zasięgu nie strzelają". Pomiar: cel
           20 px w bok — od wejścia w pole widzenia do pierwszego strzału 2,9 s,
           z czego półtorej sekundy dreptania po samej krawędzi zasięgu.
           Liczymy więc, ile wolno zostawić PO X, żeby okrąg zasięgu naprawdę objął
           cel. Zapas (0.82) jest tu istotny: bez niego jednostka ląduje dokładnie
           na krawędzi i tańczy „w zasięgu / poza zasięgiem" zamiast strzelać.    */
        const bok = Math.abs(celY(t,u.y) - u.y), r = d.range * 0.82 + (mur(t) ? MUR_X : 0);
        const poX = bok >= r ? 0 : Math.sqrt(r*r - bok*bok);
        LIM = Math.max(LIM0, t.x - poX);
      }
      // wyprawa, „Trzymaj”: kto oberwał, wychodzi przed linię, żeby odpowiedzieć ogniem (RB.TRZYMAJ)
      if (S.kr && u.side==='p' && S.kr.stance === 1 && u.bity>0 && t && t.x > u.x){ const x = t.x - d.range*0.8; if (x > LIM && x <= LIM0 + RB.TRZYMAJ.wypad) LIM = x; }
      if (u.side==='p'){
        /* STREFA TRZYMANIA, nie kreska. Jednostka staje NA linii, ale cofa się
           dopiero, gdy wyjdzie za nią dalej niż HOLD — inaczej przy dużej
           armii wszyscy celowali w jeden pas tuż za drutem, przednich
           rozpychanie wypychało za linię, oni wracali, i kolejka cofała się
           w głąb bazy, między budynki („jednostki się blokują"). Głębokość
           rośnie z liczbą wojska, więc tłum rozlewa się DO PRZODU.          */
        if (odwrot || u.x > LIM + hold){ vx = -1; vy = 0; }
        else if (u.x > LIM && vx > 0) vx = 0;
        else if (vx>0 && u.x + vx*d.spd*sMul*dt > LIM) vx = 0;
        // Zejście BOKIEM na pełnej prędkości. Wektor „do celu" przy podejściu
        // niemal czołowym ma składową pionową rzędu ułamka prędkości, więc
        // dwadzieścia pikseli w bok zajmowało sekundy — pod ostrzałem i bez
        // oddawania ognia. Gdy X stoi już na limicie, zostaje sam ruch w bok.
        if (t && vx===0 && vy!==0) vy = Math.sign(vy);
      }
      if (u.side==='e' && S.eStance==='hold'){
        if (u.x < eHold){ vx = 1; vy = 0; }
        else if (vx<0 && u.x + vx*d.spd*sMul*dt < eHold) vx = 0;
      }
      /* ZAŁOGA PUNKTU (battle.zalogi) stoi przy swoim, dopóki punkt jest ich: wraca na miejsce, a za celem
         wychodzi najwyżej o ZAL.smycz przed punkt. Bez tego biegła do sztabu i punkt zostawał pusty.     */
      if (u.zal){
        if (u.zal.own===1 && !u.tyl){ u.zal=null; u.dug=0; }
        else { const dx=u.zx-u.x, daleko=odlegly(u,t,d); if (!t || bd > d.range+RB.ZAL.czuj+daleko){ vx = Math.abs(dx)<6 ? 0 : Math.sign(dx); vy = 0; } else if (vx<0 && u.x < u.zal.x-RB.ZAL.smycz-daleko) vx = 0; }
      }
      // rozkaz „trzymaj” po ich stronie (battle.dowodca): wraca na linię, a za celem wychodzi najwyżej o smycz
      else if (S.kr && krStoi(u)){ const hx=krLiniaE(u), dx=hx-u.x, daleko=odlegly(u,t,d); if (!t || bd > d.range+daleko+(u.bity>0 ? RB.TRZYMAJ.wypad : RB.ZAL.czuj) || dx > daleko+(u.bity>0 ? RB.TRZYMAJ.wypad : RB.WROG.smycz)){ vx = Math.abs(dx)<8 ? 0 : Math.sign(dx); vy = 0; } }
      // wyprawa: wróg nie mija punktu, który da się odbić, tylko staje przy nim, aż go przejmie
      if (S.kr && u.side==='e' && !t && !u.boss && !u.air && vx<0 && SECT.some(q=>q.own!==-1 && !q.spal && Math.abs(u.x-q.x)<24)) vx=0;
      const fwd = u.side==='p' ? 1 : -1;
      if (isHeavy(d) && vx*fwd < 0) sMul = odwrot ? 0.85 : BACK_MUL;
      // przede mną stoi ktoś, kto już strzela: obejdź go bokiem, zamiast pchać w plecy
      if (u.blkT>0 && t && vx*fwd>0){
        const h=roadHalf(u.x)*LOOSE.HALF, off=u.y-roadY(u.lane|0,u.x);
        if (off*u.blkV > h) u.blkV=-u.blkV;
        vx*=0.3; vy=u.blkV;
      }
      if (u.fireT>0 && !odwrot){ vx=0; vy=0; }        // przy strzale żołnierz staje (nie strzela w marszu)
      // SPD_MUL — jedyne miejsce, w którym mapa wpływa na prędkość. Skaluje
      // wszystkich jednakowo, więc relacje i kontry zostają (patrz config).
      const sp = d.spd * SPD_MUL * (S.rally>0 && u.side==='p' ? RALLY.spd : 1) * (S.kr ? krSpd(u) : 1);      // ZRYW (orders.js)
      const x0 = u.x; u.x += vx*sp*sMul*dt; u.y += vy*sp*sMul*dt; idzie = vx!==0 || vy!==0;
      if (S.kr) u.y += roadY(u.lane|0,u.x) - roadY(u.lane|0,x0);      // droga skręca, więc idący skręca z nią i trzyma swoje miejsce w szyku
    }
    // TOR jako rozkaz: jednostka dojeżdża do środka SWOJEGO toru i tam trzyma pas.
    // Zmiana u.lane (rozkaz gracza) natychmiast przestawia cel — przerzut kosztuje
    // tylko czas przejazdu. W strefie wąskiej (gardło, LEJ) torów jest jeden, więc
    // wszyscy zbiegają się do korytarza, który w leju jest wyraźnie węższy.
    // DROGA jako rozkaz: jednostka trzyma się osi SWOJEJ drogi. Zmiana u.lane
    // (rozkaz gracza) natychmiast przestawia cel — przerzut kosztuje tylko czas
    // przeprawy w poprzek. W gardle i w leju wszystkie drogi są jedną osią,
    // więc tam wszyscy zbiegają się do wspólnego korytarza.
    if (u.x > BASE_R){
      const half = roadHalf(u.x);
      // Szyk w poprzek: przesunięcie z wiersza baraku, ale NIGDY poza drogę —
      // w gardle i w leju droga jest wąska, więc tam szyk sam się ściska.
      const lim = half*(mass() ? LOOSE.HALF : 0.6), off = u.side==='p' ? clamp((u.formS||0) + (u.slot||0)*half*LOOSE.P, -lim, lim) : (u.slot||0)*half*LOOSE.E;
      const cy = roadY(u.lane|0, u.x) + off;
      const dy = cy - u.y, ady = Math.abs(dy);
      if (ady > half){
        u.y += Math.sign(dy) * Math.min(LANE_SHIFT*dt, ady - half*0.5);
        u.shift = ady > half*1.6 ? 0.25 : 0;      // w przerzucie — render to pokazuje
      } else {
        if (u.shift>0) u.shift -= dt;
        // w marszu i na linii każdy schodzi na SWOJĄ stronę drogi (wiersz budynku); w walce rządzi cel
        if (mass() && !U[u.type].cargo && u.fireT<=0 && !(u.blkT>0) && ady>5) u.y += Math.sign(dy)*Math.min(U[u.type].spd*0.45*dt, ady);
      }
    }
    // Tylko przy bazie (w polu nie ma budynków) i tylko dla STOJĄCYCH: idący
    // przez bazę ma przez nią przejść, a nie zakleszczyć się na ścianie.
    // Liczy się ZAMIAR, nie przebyte piksele: próg „mniej niż 0,5 px na krok" zależał od
    // długości klatki, więc przy 60 kl./s artyleria, a przy 120 kl./s całe wojsko uchodziło
    // za stojące i klinowało się na ścianach własnej bazy.
    if (u.x < BASE_R + 60 && !idzie) pushOutOfBuildings(u);
    if (u.flash>0) u.flash-=dt*6;
    if (u.fireT>0) u.fireT-=dt;
    if (u.moveT>0) u.moveT-=dt;
    if (u.blkT>0) u.blkT-=dt;
    if (u.muzT>0)  u.muzT-=dt;
    if (u.castT>0) u.castT-=dt;
  }

  const rl = radarLvl();
  for (const u of S.units){
    if (u.side!=='e') continue;
    let near = u.x < BASE_R+60;
    if (!near) for (const o of pU){ const ddx=o.x-u.x; if (ddx<CONTACT && ddx>-CONTACT && Math.hypot(ddx,o.y-u.y)<CONTACT){ near=true; break; } }
    u.nearT = near ? SEEN_HOLD : Math.max(0,(u.nearT||0)-dt);
    if (rl>=2) u.seenT = SEEN_HOLD;
    else       u.seenT = u.nearT;   // w zwarciu widać typ nawet bez radaru — jednostki widzą się nawzajem
  }

  /* ROZPYCHANIE PO ŚLADZIE BRYŁY (FOOT), nie po promieniu z walki. Miękkie —
     para rozchodzi się w kilka kroków, więc wojsko wychodzące z baraku nie
     „strzela" na boki — i ważone masą: piechur ustępuje kolosowi, nie odwrotnie. */
  const SEP = Math.min(1, dt*12);
  // GAP: luz między bryłami (×1.3 śladu). Bez niego jednostki stały zderzak
  // w zderzak i oddział czytał się jak jedna plama. Każda para nadal mieści
  // się w zasięgu broni (kolos: 2·24·1.3 = 62 < 92). Swoi w wielkiej bitwie trzymają
  // odstęp większy (LOOSE.GAP): oddział ma być linią i falą, a nie jedną bryłą.
  // Zamiatanie po X: posortowani, więc pętla urywa się na pierwszym za daleko (przy 200 na polu 10× mniej par).
  const war = mass(), GAP = 1.3, OWN = war ? LOOSE.GAP : GAP, FOOT_MAX = 2*Math.max(...Object.values(FOOT).map(f=>f[0]))*OWN;
  const byX = S.units.slice().sort((a,b)=>a.x-b.x);
  for (let i=0;i<byX.length;i++) for (let j=i+1;j<byX.length;j++){
    const a=byX[i], b=byX[j]; if (b.x-a.x > FOOT_MAX) break;
    if (a.air!==b.air) continue;                             // śmigłowiec wisi nad wojskiem, nie rozpycha się z nim
    const fa=FOOT[a.type], fb=FOOT[b.type];
    const g=a.side===b.side ? OWN : GAP, rx=(fa[0]+fb[0])*g, ry=(fa[1]+fb[1])*g, dx=b.x-a.x, dy=b.y-a.y;
    if (war && a.side===b.side && dx<rx*1.2 && dy<ry && dy>-ry){      // tylny za strzelającym: zaraz go obejdzie (ruch wyżej)
      const back=a.side==='p'?a:b, front=back===a?b:a;
      if (front.fireT>0 && back.fireT<=0 && !(back.blkT>0)){ const s=back.y-front.y; back.blkT=LOOSE.SIDE; back.blkV=Math.abs(s)>1.5 ? Math.sign(s) : (back.slot||0)>=0 ? 1 : -1; }
    }
    if (dx>rx || dx<-rx || dy>ry || dy<-ry) continue;
    const nx=dx/rx, ny=dy/ry, d2=nx*nx+ny*ny;
    if (d2>=1 || d2<1e-6) continue;
    const dist=Math.sqrt(d2), k=(1-dist)/dist*SEP;
    const ma=fa[0]*fa[1], mb=fb[0]*fb[1], wa=mb/(ma+mb), wb=1-wa;
    a.x-=dx*k*wa; a.y-=dy*k*wa; b.x+=dx*k*wb; b.y+=dy*k*wb;
  }
  // mur jest ścianą także dla ścisku i pościgu (celem bywa oddział pod samą bramą)
  if (S.kr) for (const u of S.units) if (u.side==='p' && !u.air){ const x=podMurem(u.type); if (u.x>x) u.x=x; }

  // Animacja chodu wg REALNEGO przesunięcia (po kolizjach), nie zamiaru ruchu — żołnierz
  // ściśnięty w tłumie i drepczący w miejscu pokazuje idle (stoi i strzela) zamiast „ślizgać się".
  for (const u of S.units){
    if (u._sx==null) continue;
    if (Math.abs(u.x-u._sx)+Math.abs(u.y-u._sy) > U[u.type].spd*SPD_MUL*dt*0.45) u.moveT=0.12;
    // wyprawa: kto powoli schodzi na swoje miejsce w szyku albo jest wypychany, też przebiera nogami (scene3d), choć w walce liczy się jako stojący
    if (S.kr && dt>0){ const k=Math.min(1,dt*7); u._kx=(u._kx||0)*(1-k)+(u.x-u._sx)/dt*k; u._ky=(u._ky||0)*(1-k)+(u.y-u._sy)/dt*k; u.krok=Math.hypot(u._kx,u._ky)>9; }
  }

  for (let i=S.units.length-1;i>=0;i--){
    const u=S.units[i];
    if (u.hp>0) continue;
    if (S.kr) krDeath(u);
    if (S.stat){ if (u.side==='e') S.stat.eKill++; else S.stat.pKill++; }
    S.corpses.push({x:u.x,y:u.y,s:U[u.type].sz,c:u.side==='p'?CO.blueD:CO.redD});
    if (S.corpses.length>500) S.corpses.shift();
    // zgłoś zgon do animacji śmierci (render odegra klip „die" tam, gdzie istnieje)
    S.deaths.push({type:u.type, x:u.x, y:u.y, p:u.side==='p', sc:u.sc, u, kon:S.kr && !u.boss ? u.kon : null});
    if (u.pay && u.side==='e'){                              // przechwycona ciężarówka konwoju
      S.money+=u.pay; if (S.stat) S.stat.inc.lupy+=u.pay;
      say('Ciężarówka zniszczona, +'+u.pay+' kr.','good');
    }
    if (u.side==='e' && isWar() && WAR.BOUNTY[u.type]){              // zapłata za zabitego — widać ją nad poległym
      const pay=Math.round(WAR.BOUNTY[u.type]*S.bounty); S.money+=pay; if (S.stat) S.stat.inc.zabici=(S.stat.inc.zabici||0)+pay;
      if (S.pops.length<30) S.pops.push({ x:u.x, y:u.y, n:pay, t:0 });
    }
    if (S.deaths.length>200) S.deaths.shift();
    explode(u.x,u.y,U[u.type].sz*1.6,u.side==='p'?CO.blue:CO.red);
    if (U[u.type].sz>=8){ boom(0.18, u.x); S.shake=Math.max(S.shake,3); }
    if (u._view){ u._view.destroy({children:true}); u._view=null; }
    S.units.splice(i,1);
  }
  for (let i=S.buildings.length-1;i>=0;i--) if (S.buildings[i] && S.buildings[i].hp<=0){
    const b=S.buildings[i];
    if (b.type==='hq'){ S.state='over'; S.endReason='Straciliśmy sztab'; boom(0.8); sygnal('przegrana'); S.shake=24; }
    killBuilding(b); if (b.baza) krBudynek(b);
  }
  if (S.bastion.hp<=0 && !S.bastion.dead){
    S.bastion.dead=true;
    explode(S.bastion.x,S.bastion.y,90,CO.red); S.shake=26; boom(0.9);
    if (S.kr) triumph('Bastion zdobyty');
  }
  if (!S.kr) tickTwists(dt);                                            // zrzuty, noc i flary, zawał
  // JEDEN warunek wygranej, czytany z danych misji (campaign.goalDone). Dodanie
  // nowego rodzaju celu nie wymaga dotykania sim.js — patrz campaign.js.
  if (S.state==='play' && (S.kr ? S.kr.won : goalDone())){
    S.state='win'; if (!S.kr) sygnal('wygrana');
    S.endReason = (MIS().goal||{}).kind==='bastion' ? 'Bastion zdobyty' : 'Cel osiągnięty';
  } else if (S.state==='play' && !S.kr && goalFailed()){
    S.state='over'; S.endReason='Czas minął, cel nieosiągnięty';
    sygnal('przegrana'); S.shake=Math.max(S.shake,16);
  }
  if (S.state!=='play' && S.wave>S.best) S.best=S.wave;

  // FRONT_MAX liczy się z długości korytarza misji (setField), więc front sam
  // z siebie nie wyjdzie poza pole — nie ma już czego przycinać.
  const fMax = FRONT_MAX;
  let target;
  if (S.bastion.dead) target=fMax;
  else {
    let maxP=null, minE=null;
    for (const u of pU) if (maxP===null||u.x>maxP) maxP=u.x;
    for (const u of eU) if (!u.tyl && (minE===null||u.x<minE)) minE=u.x;      // desant na tyłach nie cofa linii frontu
    target=S.frontX;
    if (maxP!==null&&minE!==null) target=(maxP+minE)/2;
    else if (maxP!==null) target=maxP;
    else if (minE!==null) target=minE;
  }
  S.frontX += (Math.max(FRONT_MIN,Math.min(fMax,target))-S.frontX) * Math.min(1,dt*2.5);

  updShell(dt);
  updProj(dt);

  for (let i=S.fx.length-1;i>=0;i--){
    const p=S.fx[i]; p.x+=p.vx*dt; p.y+=p.vy*dt; p.vx*=0.94; p.vy*=0.94; p.life-=dt;
    if (p.life<=0) S.fx.splice(i,1);
  }
  for (let i=S.pops.length-1;i>=0;i--){ S.pops[i].t+=dt; if (S.pops[i].t>0.9) S.pops.splice(i,1); }
  for (let i=S.tracers.length-1;i>=0;i--){ S.tracers[i].t-=dt; if (S.tracers[i].t<=0) S.tracers.splice(i,1); }
  if (S.shake>0) S.shake=Math.max(0, S.shake-dt*30);
}

/* ---------------------------- OSTRZAŁ TORÓW ------------------------------
   Bastion bije w tory cyklicznie, W LOSOWEJ KOLEJNOŚCI, ale ZAWSZE Z ZAPOWIEDZIĄ.
   Bez zapowiedzi to podatek losowy; z zapowiedzią to decyzja: ewakuować tor
   (przerzucić armię rozkazem) czy przyjąć i odbudować. Ta sama mechanika bije
   w misji 6 po wąskim gardle, więc gracz wchodzi do finału, już ją znając.     */
function updShell(dt){
  const sh = S.shell;
  if (!sh || S.bastion.dead) return;
  if (sh.warnT > 0){
    sh.warnT -= dt;
    if (sh.warnT > 0) return;
    const n = Math.max(1, lanesAt(S.frontX));
    const cy = laneCY(sh.lane, n, S.frontX);
    for (const u of S.units){
      if (u.side!=='p') continue;
      if (Math.hypot(u.x-S.frontX, u.y-cy) > sh.r) continue;
      dmgTo(u, sh.dmg, null, true);
    }
    for (let k=0;k<10;k++){
      const a=Math.random()*6.283, d=Math.random()*sh.r;
      explode(S.frontX+Math.cos(a)*d, cy+Math.sin(a)*d, 14, CO.warn);
    }
    boom(0.7); S.shake=Math.max(S.shake,14);
    say('Ostrzał na torze '+(sh.lane+1),'bad');
    return;
  }
  sh.t -= dt;
  if (sh.t > 0) return;
  sh.t = sh.every;
  sh.lane = (Math.random()*Math.max(1, lanesAt(S.frontX)))|0;
  sh.warnT = sh.warn;
  say('Namierzają tor '+(sh.lane+1)+', zostało '+sh.warn+' s','warn');
  siren();
}
// gdzie i kiedy spadnie — do rysowania zapowiedzi (render.js)
export function shellMark(){
  const sh=S.shell;
  if (!sh || sh.warnT<=0) return null;
  const n=Math.max(1, lanesAt(S.frontX));
  return { x:S.frontX, y:laneCY(sh.lane, n, S.frontX), r:sh.r, t:sh.warnT, lane:sh.lane };
}

/* -------------------------- pociski (lot + trafienie) --------------------
   Artyleria i rakietowiec nie biją już natychmiast — wypuszczają pocisk,
   który leci do celu i zadaje obrażenia dopiero na trafieniu. Pocisk
   jednostkowy (rakieta) namierza żywy cel; odłamkowy (artyleria) leci w
   miejsce, gdzie cel był w chwili strzału — szybkie cele mogą uciec. */
/* ODPALENIE UMIEJĘTNOŚCI (patrz AB w config.js). Wołane po ładowaniu, gdy cel
   wciąż stoi w zasięgu. Wszystko idzie przez dmgTo, więc kontry i pancerz
   liczą się tak samo jak przy zwykłym strzale.                                */
function cast(u,t,d,out){
  const id=d.ab.id, a=AB[id], col=u.side==='p'?CO.blue:CO.red; if (mur(t)) t={ x:t.x, y:celY(t,u.y), hp:1, mur:t };      // umiejętność bije w kawałek muru przed strzelcem
  u.ab=d.ab.cd; u.cd=d.rate*TTK_MUL; u.fireT=d.po||0.5; u.muzT=0.22; u.castT=0.3;
  const P = (o) => S.projs.push({ by:u, x:u.x, y:u.y, x0:u.x, y0:u.y, tgt:t, side:u.side, src:u.type, ...o });
  if (id==='granat'){
    P({ tx:t.x, ty:t.y, spd:a.spd, dmg:out*a.mul, spl:a.spl, splR:a.splR, arc:1 });
  } else if (id==='salwa'){
    for (let i=0;i<a.n;i++) P({ x:u.x, y:u.y+(i-1)*5, tx:t.x, ty:t.y, spd:d.proj*(1-i*0.14), dmg:out*a.mul });
  } else if (id==='burzacy' && d.proj){              // wyprawa: pocisk leci, a rani dopiero na trafieniu (impact)
    P({ x0:null, tx:t.x, ty:t.y, spd:d.proj, dmg:out*a.mul, burz:out*a.side });
  } else if (id==='burzacy'){
    dmgTo(t,out*a.mul,u.type);
    const pool=(u.side==='p'?S.units.filter(o=>o.side==='e'):S.units.filter(o=>o.side==='p'))
      .filter(o=>o!==t && o.hp>0 && Math.hypot(o.x-t.x,o.y-t.y)<=a.r).slice(0,a.max);
    for (const o of pool) dmgTo(o,out*a.side,u.type);
    S.tracers.push({by:u,x1:u.x,y1:u.y,x2:t.x,y2:t.y,t:0.14,c:'#ffd9a0',w:3.6});
    explode(t.x,t.y,24,CO.warn); boom(0.12, t.x);
  } else if (id==='seria'){
    u.rapidT=a.dur; u.cd=0;
  } else if (id==='zapora'){
    for (let i=0;i<a.n;i++) P({ tx:t.x+(Math.random()*2-1)*a.spread, ty:t.y+(Math.random()*2-1)*a.spread*0.85,
                               spd:d.proj*(1-i*0.12), dmg:out*a.mul, mark:1 });
  } else if (id==='wstrzas'){
    dmgTo(t,out*a.mul,u.type);
    for (const o of S.units) if (o.side!==u.side && o.hp>0 && !o.boss && !o.air && Math.hypot(o.x-t.x,o.y-t.y)<=a.r) o.stunT=Math.max(o.stunT||0,a.stun);
    for (const dy of [-3,3]) S.tracers.push({by:u,side:dy,x1:u.x,y1:u.y+dy,x2:t.x,y2:t.y+dy,t:0.14,c:col,w:3.2});
    explode(t.x,t.y,a.r,'#bfe4ff','shock'); boom(0.16, t.x);
  }
}

// medyk: najbliższy ranny w zasięgu odzyskuje siły; pojazdów nie naprawia
function healStep(u,d,dt){
  let best=null, bd=d.heal.r;
  for (const o of S.units) if (o.side===u.side && o!==u && o.hp>0 && o.hp<o.maxHp-1 && isSoldier(o.type)){ const q=Math.hypot(o.x-u.x,o.y-u.y); if (q<bd){ bd=q; best=o; } }
  if (best){ best.hp=Math.min(best.maxHp, best.hp+d.heal.v*(u.vk||1)*(S.kr ? krHeal(u) : 1)*dt); best.healT=0.25; u.ax=best.x; u.ay=best.y; u.aimT=0.3; u.hz=best; u.hzT=0.25; strzal('med', u.x); }      // hz: do kogo biegnie wstęga (ataki3d.js)
}

function updProj(dt){
  for (let i=S.projs.length-1;i>=0;i--){
    const p=S.projs[i], d=U[p.src];
    if (!(p.spl||d.spl) && p.tgt && p.tgt.hp>0){ p.tx=p.tgt.x; p.ty=celY(p.tgt,p.ty); }  // rakieta namierza
    if (d.gaz) p.spd += d.gaz*dt;                        // rakieta rozpędza się w locie
    const dx=p.tx-p.x, dy=p.ty-p.y, L=Math.hypot(dx,dy)||1, step=p.spd*dt;
    if (L<=step){ p.x=p.tx; p.y=p.ty; impact(p); S.projs.splice(i,1); }
    else { p.x+=dx/L*step; p.y+=dy/L*step; }
  }
}

function impact(p){
  const d=U[p.src], spl=p.spl||d.spl, splR=p.splR||d.splR;
  if (spl){
    // pula rażenia: jednostki wroga + STRUKTURY. Odłamki muszą kruszyć budynki
    // i BASTION, nie tylko żołnierzy — inaczej artyleria „strzela w sztab, ale
    // nie zadaje obrażeń" (pocisk trafiał w cel, lecz splash szukał tylko S.units).
    let pool = S.units.filter(o=>o.side!==p.side && !(o.air && !hitsAir(p.src)));
    if (p.side==='p'){ if (!S.bastion.dead) pool.push(S.bastion); }
    else pool = pool.concat(S.buildings);
    const foes = pool
      .filter(o=>o.hp>0 && (mur(o) ? distTo(p,o) : Math.hypot(o.x-p.x,o.y-p.y))<=splR)
      .sort((a,b)=>Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))
      .slice(0,spl);
    for (const o of foes) dmgTo(o,p.dmg,p.src);
    explode(p.x,p.y,(p.spl?10:20)+5*(p.g||0),CO.warn); boom(p.spl?0.08:0.13, p.x);
  } else {
    const t=p.tgt;
    if (t && t.hp>0){
      const m=dmgTo(t,p.dmg,p.src);
      if (m>1) for (let k=0;k<4;k++){
        const a=Math.random()*6.283, sp=45+Math.random()*70;
        S.fx.push({x:t.x,y:t.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:0.2,c:'#ffe680',r:2.4});
      }
    }
    if (p.burz){ const a=AB.burzacy; for (const o of S.units.filter(o=>o.side!==p.side && o!==t && o.hp>0 && !o.air && Math.hypot(o.x-p.x,o.y-p.y)<=a.r).slice(0,a.max)) dmgTo(o,p.burz,p.src); boom(0.12, p.x); }
    explode(p.x,p.y,p.burz ? 24 : p.src==='rkt' ? 15+4*(p.g||0) : p.src==='tank' ? 12+4*(p.g||0) : p.src==='kolos' ? 16+4*(p.g||0) : 6,p.side==='p'?CO.blue:CO.red);
  }
}

// --- linia (jedyna decyzja w trakcie walki) ---
// Ile pozycji suwaka daje BIEŻĄCA MISJA. Misja 3 ma DWIE, nie pięć — a bez tego
// ograniczenia Spacja i klawisze 1–5 przestawiały linię na NATARCIE w misji,
// która o natarciu jeszcze nie słyszała (suwak pokazywał dwa stopnie, a gra
// chodziła po pięciu).
const stanceN = () => Math.min(STANCES.length, Math.max(1, feat('stance') || STANCES.length));
export function setStance(i){
  const n = stanceN();
  i=Math.max(0,Math.min(n-1,i));
  if (i===S.si) return;
  const fwd = i>S.si;
  S.si=i;
  say((fwd?'Linia w przód: ':'Cofamy linię: ')+STANCES[S.si].n, fwd?'warn':'good');
  if (S.si===STANCES.length-1){ siren(); S.shake=Math.max(S.shake,6); }
}
export function toggleStance(){ const n=stanceN(); setStance(S.si===n-1 ? 0 : n-1); }
