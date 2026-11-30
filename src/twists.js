/* =========================================================================
   FRONT — HACZYKI MISJI I ZRZUTY

   Misja uczy jednej rzeczy (pole `teach`) i ma JEDEN haczyk na mapie (pole
   `twist`) — coś, co w połowie zmienia sytuację i każe zareagować tym, czego
   misja uczy:

     konwoj  — ciężarówki wroga jadą do jego celu na drodze. Przechwycone płacą
               kredytami, dowiezione zostawiają posiłki. Uczy WYSUWAĆ LINIĘ.
     droga   — jedna z dróg jest zawalona i cicha, aż wróg przebije zawał
               i wyjdzie nią z flanki. Uczy PATRZEĆ NA WSZYSTKIE DROGI.
     noc     — zapada noc: radar ślepnie o poziom, wróg rusza do szturmu, a pole
               oświetlają tylko flary ze sztabu. Potem świta. Finał kampanii.

   ZRZUTY to powód, żeby wybrać drogę: skrzynia spada na jedną z nich, trochę
   za linią styku, i bierze ją ten, kto pierwszy do niej dojdzie. Rozkaz
   „całość na tę drogę" przestaje być wyborem kierunku, a staje się wyścigiem.

   Symulacja woła stąd trzy rzeczy: resetTwists (nowa misja), twistWave (wyszła
   fala), tickTwists (każdy krok) oraz cargoStep dla ciężarówek. Reszta gry
   czyta stan: S.crates, S.quiet, S.night, S.sky, S.flare, S.convoy.
   ========================================================================= */

import { S, say, SECT, lineX } from './state.js';
import { U, CO, BAS_X, LANE_Y, SPD_MUL, roadCount, roadY, roadName, splitX, mergeX, clamp, ENGAGE_BAND } from './config.js';
import { MIS, feat } from './campaign.js';
import { spawn } from './sim.js';
import { explode } from './effects.js';
import { siren, boom } from './audio.js';

const R = (a, b) => a + Math.random()*(b - a);
export const twist = () => MIS().twist || null;

export function resetTwists(){
  const tw = twist();
  S.crates = []; S.crateT = CRATE_FIRST; S.crateRoad = -1;
  S.quiet = (tw && tw.kind === 'droga') ? [tw.road] : [];
  S.night = 0; S.dawn = 0; S.sky = 0; S.flare = null; S.flareT = 0;
  S.convoy = null;
}
// drogi, którymi wróg w tej chwili chodzi (zawalona jest cicha)
export function eRoads(){
  const out = [];
  for (let i = 0; i < roadCount(); i++) if (!S.quiet || !S.quiet.includes(i)) out.push(i);
  return out.length ? out : [0];
}
// gdzie leży zawał: tuż przed zejściem dróg po stronie wroga
export function barrPos(road){ const x = mergeX() - 190; return { x, y: roadY(road, x) }; }
const banner = (title, sub) => { S.waveFlash = { title, sub }; };

/* ------------------------------- ZRZUTY --------------------------------- */
const CRATE_FIRST = 36, CRATE_EVERY = 48, CRATE_LIFE = 45, CRATE_R = 30;
export const CRATE_FALL = 2.4;                    // tyle sekund skrzynia spada (render rysuje spadochron)
const LOOT = [
  { id:'kredyty', n:'KREDYTY',         txt:'+140 kr.' },
  { id:'posilki', n:'POSIŁKI',         txt:'drużyna z rezerwy' },
  { id:'naprawa', n:'POLOWY WARSZTAT', txt:'armia odzyskuje połowę sił' },
];
function takeCrate(c, side){
  if (side === 'p'){
    if (c.loot.id === 'kredyty'){ S.money += 140; if (S.stat) S.stat.inc.lupy += 140; }
    if (c.loot.id === 'posilki') for (const t of ['inf', 'inf', 'inf', 'rkt', 'tank']) spawn(t, 'p', c.x - R(6, 30), c.y + R(-16, 16), c.road);
    if (c.loot.id === 'naprawa') for (const u of S.units) if (u.side === 'p') u.hp = Math.min(u.maxHp, u.hp + u.maxHp*0.5);
    say('ZRZUT PRZEJĘTY — ' + c.loot.n + ' · ' + c.loot.txt, 'good');
    if (S.stat) S.stat.crates = (S.stat.crates || 0) + 1;
  } else {
    // wróg kredytów nie liczy — z każdej skrzyni ma drużynę na tej drodze
    for (const t of ['inf', 'inf', 'inf', 'lazik']) spawn(t, 'e', c.x + R(6, 30), c.y + R(-16, 16), c.road);
    say('◄ ZRZUT WZIĘLI ONI — DRUŻYNA WROGA · DROGA ' + roadName(c.road), 'bad');
  }
  explode(c.x, c.y, 8, side === 'p' ? CO.ok : CO.red, 'puff');
}
function tickCrates(dt){
  if (!feat('crates') || roadCount() < 2 || S.wave < 1) return;
  for (let i = S.crates.length - 1; i >= 0; i--){
    const c = S.crates[i]; c.t += dt;
    if (c.t < CRATE_FALL) continue;
    let who = null;
    for (const u of S.units){ if (U[u.type].cargo || u.hp <= 0) continue; if (Math.hypot(u.x - c.x, u.y - c.y) < CRATE_R){ who = u; break; } }
    if (who){ takeCrate(c, who.side); S.crates.splice(i, 1); }
    else if (c.t > CRATE_LIFE){ S.crates.splice(i, 1); say('ZRZUT PRZEPADŁ — ' + roadName(c.road), 'info'); }
  }
  S.crateT -= dt;
  if (S.crateT > 0 || S.crates.length || S.bastion.dead) return;
  S.crateT = CRATE_EVERY;
  // Nie na drogę z poprzedniego zrzutu i nie na tę, którą już idzie cała armia:
  // skrzynia ma WYMAGAĆ decyzji, a nie wpadać w ręce tym, którzy i tak tam stoją.
  const n = roadCount(), cand = [];
  for (let i = 0; i < n; i++) if (i !== S.crateRoad && i !== S.laneOrder && !S.quiet.includes(i)) cand.push(i);
  const road = cand.length ? cand[(Math.random()*cand.length) | 0] : (Math.random()*n) | 0;
  const x = clamp(S.frontX + R(50, 190), splitX() + 150, mergeX() - 260);
  S.crates.push({ x, y: roadY(road, x), road, t: 0, loot: LOOT[(Math.random()*LOOT.length) | 0] });
  S.crateRoad = road;
  say('ZRZUT — DROGA ' + roadName(road) + ' · KTO PIERWSZY, TEN BIERZE', 'warn');
}

/* ------------------------------- KONWÓJ --------------------------------- */
function startConvoy(tw){
  const roads = eRoads(), road = roads[(Math.random()*roads.length) | 0], n = tw.n || 3;
  // jedzie do SWOJEGO celu na tej drodze — tego najdalej od naszej bazy
  const q = SECT.filter(s => roadCount() <= 1 || s.road === road).sort((a, b) => b.x - a.x)[0];
  const sx = S.espawn ? S.espawn.x : BAS_X - 36;
  /* Cel ZAWSZE po stronie wroga, poza zasięgiem naszej linii. Wcześniej był to
     po prostu najdalszy sektor na drodze (albo frontX+60) — gdy nasza linia
     stała dalej, konwój wjeżdżał prosto w nasze wojsko i nie było czego
     „przechwytywać". Teraz zatrzyma się przed linią trzymania + pasmem walki
     + zapasem, więc dopadnie go tylko WYSUNIĘTA linia — jak mówi haczyk.
     Gdy linia już stoi pod ich spawnem, jadą choć kawałek (sx − 120).       */
  const safe = lineX() + ENGAGE_BAND + 70;
  const dest = Math.min(sx - 120, Math.max(q ? q.x + 24 : S.frontX + 60, safe));
  for (let i = 0; i < n; i++){
    spawn('ciez', 'e', sx + i*36, roadY(road, sx) + (i % 2 ? 7 : -7), road);
    const u = S.units[S.units.length - 1]; u.dest = dest; u.pay = tw.pay || 80;
  }
  S.convoy = { road, dest, name: q ? q.n : 'LINIĘ' };
  say('◄ KONWÓJ NA DRODZE — PRZECHWYĆ, ZANIM DOJEDZIE DO: ' + S.convoy.name, 'warn');
  banner('KONWÓJ', 'przechwyć, zanim dojedzie · ' + (tw.pay || 80) + ' kr. za ciężarówkę'); siren();
}
/* Ciężarówka nie walczy: jedzie swoją drogą do celu. Wołane z pętli jednostek
   zamiast całej logiki celowania. Dojechała — znika i zostawia posiłki.       */
export function cargoStep(u, d, dt){
  u.seenT = u.nearT = 2;                           // konwój widać zawsze: ma być do czego jechać
  if (u.flash > 0) u.flash -= dt*6;
  if (u.stunT > 0){ u.stunT -= dt; return; }
  u.x -= d.spd*SPD_MUL*dt;
  const cy = roadY(u.lane | 0, u.x); u.y += clamp(cy - u.y, -34*dt, 34*dt);
  u.moveT = 0.12;
  if (u.x > u.dest) return;
  u.gone = true;
  for (const t of ['inf', 'inf', 'rkt']) spawn(t, 'e', u.x + R(-14, 14), u.y + R(-18, 18), u.lane | 0);
  say('◄ CIĘŻARÓWKA DOJECHAŁA — POSIŁKI PRZY: ' + (S.convoy ? S.convoy.name : 'CELU'), 'bad');
}

/* ------------------------- DROGA, KTÓRA SIĘ OTWIERA --------------------- */
function openRoad(tw){
  S.quiet = S.quiet.filter(r => r !== tw.road);
  const b = barrPos(tw.road), fl = tw.flank || { inf: 6, lazik: 2 };
  explode(b.x, b.y, 80, CO.red); boom(0.5); S.shake = Math.max(S.shake, 14);
  for (const k in fl) for (let i = 0; i < fl[k]; i++) spawn(k, 'e', b.x - R(10, 70), b.y + R(-24, 24), tw.road);
  say('◄ PRZEBILI ZAWAŁ — DROGA ' + roadName(tw.road) + ' OTWARTA', 'bad');
  banner('ZAWAŁ PRZEBITY', 'droga ' + roadName(tw.road).toLowerCase() + ' otwarta — idą z flanki'); siren();
}

/* ------------------------------ NOC I ŚWIT ------------------------------ */
const FLARE_EVERY = 11, FLARE_LIFE = 5.5, FLARE_R = 340;
function tickNight(dt){
  // niebo: −1 głęboka noc, 0 zwykła, +1 świt. Render tylko je wygładza.
  S.sky = S.night ? -1 : (S.dawn ? 1 : 0);
  if (S.flare){ S.flare.t += dt;
    for (const u of S.units) if (u.side === 'e' && Math.hypot(u.x - S.flare.x, u.y - S.flare.y) < FLARE_R) u.seenT = u.nearT = 2;
    if (S.flare.t >= FLARE_LIFE) S.flare = null; }
  if (!S.night) return;
  S.eStance = 'push';                              // w nocy nie czekają
  S.flareT -= dt;
  if (S.flareT <= 0){ S.flareT = FLARE_EVERY;
    S.flare = { x: clamp(S.frontX + 80, splitX() - 200, mergeX() + 200), y: LANE_Y, t: 0, life: FLARE_LIFE, r: FLARE_R }; }
}

/* ------------------------------- WEJŚCIA -------------------------------- */
// wyszła fala numer S.wave
export function twistWave(){
  const tw = twist(); if (!tw || S.demo) return;
  if (tw.kind === 'konwoj' && (tw.waves || []).includes(S.wave)) startConvoy(tw);
  if (tw.kind === 'droga' && S.wave === tw.wave && S.quiet.includes(tw.road)) openRoad(tw);
  if (tw.kind === 'noc'){
    if (S.wave === tw.from){ S.night = 1; S.dawn = 0; S.flareT = 2;
      say('▬ ZAPADA NOC — RADAR ŚLEPNIE, ONI RUSZAJĄ ▬', 'bad'); banner('NOC', 'radar ślepnie · flary co kilkanaście sekund'); }
    if (S.wave === tw.to){ S.night = 0; S.dawn = 1; say('▬ ŚWITA — WIDAĆ ICH JAK NA DŁONI ▬', 'good'); banner('ŚWIT', 'ich rezerwy się kończą'); }
  }
}
export function tickTwists(dt){
  tickCrates(dt);
  tickNight(dt);
  // zawał stoi też dla nas: kto idzie cichą drogą, dochodzi do niego i staje
  if (S.quiet && S.quiet.length) for (const u of S.units){
    if (u.side !== 'p' || !S.quiet.includes(u.lane | 0)) continue;
    const bx = barrPos(u.lane | 0).x - 26; if (u.x > bx) u.x = bx;
  }
  if (S.units.some(u => u.gone)) S.units = S.units.filter(u => !u.gone);
  if (S.convoy && !S.units.some(u => u.side === 'e' && U[u.type].cargo)) S.convoy = null;
}
