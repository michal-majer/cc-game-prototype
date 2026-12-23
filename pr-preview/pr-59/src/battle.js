/* =========================================================================
   FRONT — BITWA WYPRAWY (tryb główny, roguelike)

   Partia i kampania każą budować bazę. Tu bazy się nie buduje: gracz ma TALIĘ
   oddziałów i wrzuca je na drogę, a one same idą i walczą. Cała decyzja to
   CO, KIEDY i czy linia ma iść, stać, czy się cofnąć. Bitwa trwa 2–4 minuty.

   Czym to ma wygrywać z grami, z których bierze pomysł:
     · POSIŁKI WYCHODZĄ Z PRZEDOSTATNIEGO ZDOBYTEGO PUNKTU, nie z bazy na końcu
       mapy — między kliknięciem a walką są sekundy, a nie pół minuty marszu.
       Przedostatniego, nie ostatniego: atakujący ma dalej niż obrońca, więc
       przepychanka się nie zamienia w lawinę.
     · Punkty na drodze dają RÓŻNE rzeczy (config.SECT_KINDS wybiera bryłę,
       PUNKT niżej mówi, co daje w wyprawie), więc każda mapa gra się inaczej.
     · AWANSE W TRAKCIE: zabici dają doświadczenie, a co próg wybierasz 1 z 3.
     · Mury pękają z czasem, więc żadna bitwa nie stoi w miejscu.
     · REZERWA PRACUJE: niewydane kredyty przyspieszają dochód, więc „poczekaj”
       jest ruchem, a nie przerwą między kliknięciami (jak odsetki w mapach UMS).
     · ROZKAZY WAŻĄ: „Trzymaj” zatrzymuje w miejscu i okopuje, „Cofnij” naprawdę schodzi z ognia i leczy,
       a odparty szturm otwiera okno na kontratak pod „Naprzód”.
     · BOSS UPRZEDZA o swoim ciosie, a na każdy jest dobra odpowiedź.

   Silnik jest ten sam co wszędzie (sim.js): jednostki, kontry, pociski. Ten
   plik zastępuje tylko gospodarkę i dowódcę wroga. Stan bitwy siedzi w S.kr
   (null = to nie wyprawa); trwały stan wyprawy trzyma run.js.
   ========================================================================= */

import { U, CO, BASE_R, BAS_X, LANE_Y, CAP_R, isSoldier, isArmored, hitsAir, clamp, roadHalf } from './config.js';
import { S, SECT, say } from './state.js';
import { spawn, dmgTo } from './sim.js';
import { bombRun, cluster, enemyStrike, RALLY } from './orders.js';
import { explode } from './effects.js';
import { boom, siren, sygnal, zRadia } from './audio.js';

/* WARTOŚĆ jednostki w kredytach: tyle płaci za nią dowódca wroga i z tego liczy
   się doświadczenie oraz łup. Koszty kart gracza są na tej samej skali.        */
export const VAL = { inf:13, rkt:17, lazik:24, tank:34, arty:48, kolos:88, snip:25, ogn:23, med:23, heli:44 };
export const SUP = { inf:1.6, rkt:1.6, lazik:2.7, tank:3, arty:4.5, kolos:5, snip:2.1, ogn:2.3, med:2.2, heli:3 };
/* MNIEJ, ALE MOCNIEJSZYCH. W wyprawie jeden żołnierz jest wart półtora z gry dowolnej (zdrowie, ogień,
   leczenie, po obu stronach), a oddziały są o tyle mniejsze. Siła oddziału się nie zmienia, na polu
   stoi za to o jedną trzecią mniej ludzi i widać, kto z kim walczy.                              */
export const KREPA = { inf:1.6, rkt:1.55, lazik:1.35, arty:1.5, snip:1.4, ogn:1.6, med:1.55 };
const kr1 = t => KREPA[t] || 1;

export const RB = {
  /* TEMPO (uwaga gracza z 23.12.2026: „za szybko pojawia się duża armia”). Po 30 sekundach stało na polu
     37 jednostek, więc bitwa od razu była kupą. Obie strony zarabiają teraz wolniej, limity są niższe,
     a między rzutami wroga jest przerwa. Pilnuje tego wiersz „tłok” w laboratorium.               */
  SPD:1.25,                    // marsz trochę szybszy niż w partii
  START:110, INC:4, FLAG:1.2,  // kredyty na start · dochód/s · dochód za punkt
  CAP:32, E_CAP:40,            // limit wojska po obu stronach
  /* POPRAWKI TYLKO DLA GRACZA I TYLKO W WYPRAWIE. Tabela U jest wspólna z grą dowolną i z wrogiem,
     a pomiar (tools/sila-test.mjs) pokazał, że kart rzadkich nie warto było brać: haubice, kolos
     i śmigłowce przegrywały z łazikiem. Klucze jak w trofeach.                                   */
  BAZA:{ 'dmg:arty':2.4, 'hp:arty':1.6, 'spd:arty':1.5, 'hp:kolos':1.85, 'dmg:kolos':1.45, 'hp:tank':1.25, 'dmg:tank':1.15, 'hp:heli':1.45, 'dmg:heli':1.25, 'hp:med':1.2 },
  CAP_RATE:24,                 // przejmowanie: ok. 4 s, nie 17
  XP:95, XP_K:2.3, XP_D:0.16, // próg pierwszego awansu · ile razy większy jest następny · o ile rośnie z głębokością (dalej wroga jest więcej)
  AW:3,                        // tyle awansów w bitwie i koniec: decyzja ma ważyć
  LOOT:0.10,                   // ułamek wartości zabitego, który wraca w kredytach
  CRACK:{ from:95, per:1/50, low:0.45 },          // mury: do 95 s twarde, potem coraz kruchsze
  REZ:{ co:50, max:3, inc:0.9 }, // rezerwa: każde pełne 50 kredytów w kasie (do trzech) dokłada tyle do dochodu na sekundę
  TRZYMAJ:{ po:1.2, k:0.74 },   // okopanie: po tylu sekundach w miejscu wojsko dostaje tyle obrażeń
  COFNIJ:{ spd:1.45, heal:0.045 }, // odwrót: tempo marszu · jaką część zdrowia na sekundę odzyskuje ten, kto już zszedł za linię
  ODWET:{ t:10, dmg:1.35, spd:1.3, ile:0.7 },     // odparty szturm (tyle z niego padło): przez t sekund „Naprzód” bije i idzie mocniej
  E:{ rate:3.3, depth:0.7, ramp:1.05, t:190, tired:210, drop:1/110, flag:0.65, vk:0.062, luk:0.08, luk0:11, pulse:19, elite:3, szturm:1.6, wywiad:7 },      // wywiad: ile sekund przed rzutem widać jego skład
  SALWA:{ every:20, dmg:15, vk:0.9, fly:2.2, late:270, min:6 },     // rakiety na sztab: czas bitwy kosztuje zdrowie, które ma starczyć na całą wyprawę
  ODWODY:[0.66, 0.33], ODW:{ bank:34, vk:4.2 },    // bastion przy tych progach wypuszcza odwody
  CIOS:{ co:18, first:7, open:1.7, openT:7 },     // ciosy bossa: co ile sekund · pierwszy po wejściu · ile razy więcej obrażeń bierze odsłonięty i jak długo
  HQ_TAKE:0.42,                // sztab przechodzi z bitwy do bitwy, więc nie może znikać w sekundę
};

/* Co daje punkt w WYPRAWIE (nazwa bryły z SECT_KINDS → premia). */
export const PUNKT = {
  sztab:   { n:'Posterunek', ico:'kredyty', d:'+2 kr./s' },
  sklad:   { n:'Skład',      ico:'sklad', d:'oddziały wracają o 25% szybciej' },
  wieza:   { n:'Łączność',   ico:'lacznosc', d:'wsparcie o 60% szybciej' },
  bateria: { n:'Bateria',    ico:'bateria', d:'ostrzeliwuje przeciwnika' },
  most:    { n:'Przeprawa',  ico:'most', d:'+8 do limitu wojska' },
};
const owned = kind => { let n = 0; for (const q of SECT) if (q.kind === kind && q.own === 1) n++; return n; };

/* ------------------------------ MODYFIKATORY ------------------------------
   Trofea, awanse i ulepszenia mówią jednym językiem: { dmg:1.15, 'hp:foot':1.2 }.
   Klucz bez dwukropka działa na wszystkich, z klasą (foot / arm / veh) albo
   typem — tylko na nich. Wszystko się MNOŻY, więc kolejność nie ma znaczenia. */
const cls = t => isSoldier(t) ? 'foot' : isArmored(t) ? 'arm' : 'veh';
export function addMods(m){ for (const k in m) S.kr.m[k] = (S.kr.m[k] == null ? 1 : S.kr.m[k])*m[k]; }
const M = k => { const v = S.kr.m[k]; return v == null ? 1 : v; };
const MT = (k, t) => M(k)*M(k + ':' + cls(t))*M(k + ':' + t);
export const has = id => !!(S.kr && S.kr.flags[id]);

// --- to, o co pyta sim.js ---
export const krHp = (t, side) => kr1(t)*(side === 'p' ? MT('hp', t) : S.kr.eHp);
export const krHeal = u => kr1(u.type);
export const krOut = u => {
  if (u.side !== 'p') return kr1(u.type)*S.kr.eDmg*(u.vk || 1);
  let k = kr1(u.type)*MT('dmg', u.type)*(u.vk || 1)*(1 + 0.12*(u.rank || 0));
  if (S.kr.stance === 2) k *= M('dmgN')*(has('szarza') ? 1.15 : 1)*(S.kr.odwet > 0 ? RB.ODWET.dmg : 1);
  return k;
};
export const krRate = u => u.side === 'p' ? MT('rate', u.type) : 1;
export const krSpd = u => RB.SPD*(u.side === 'p' ? MT('spd', u.type)*(S.kr.stance === 2 ? (has('szarza') ? 1.2 : 1)*(S.kr.odwet > 0 ? RB.ODWET.spd : 1) : S.kr.stance ? 1 : RB.COFNIJ.spd) : S.kr.eSpd)*(u.boss ? 0.62 : 1);
/* ODWRÓT: kto jest przed linią, gdy pada „Cofnij”, przestaje strzelać i schodzi.
   Wcześniej jednostka z celem w zasięgu biła się dalej, więc rozkaz nic nie zmieniał
   dokładnie wtedy, kiedy był potrzebny: pod nalotem i pod ciosem bossa.          */
export const krOdwrot = u => u.side === 'p' && S.kr.stance === 0 && u.x > S.kr.lineX + 14;
export const okopany = u => u.dug >= RB.TRZYMAJ.po;
export function crackK(){ const C = RB.CRACK, t = S.kr.t; return t < C.from ? C.low + (1 - C.low)*t/C.from : 1 + (t - C.from)*C.per; }
export function krTake(t, d, src){
  const K = S.kr;
  if (t === S.bastion){ d *= crackK()*M('siege')*(K.boss && !K.boss.dead ? 0.1 : 1); if (src) K.dmgBy[src] = (K.dmgBy[src] || 0) + d*0.35; return d; }
  if (t.type === 'hq' && t.c != null) return d*RB.HQ_TAKE*M('hqdef')*Math.max(1, crackK()*0.7);
  if (t.side === 'p' && U[t.type]){
    d *= MT('take', t.type);
    if (K.shield > 0) d *= 0.4;
    if (K.stance === 1) d *= M('takeT')*(okopany(t) ? RB.TRZYMAJ.k : 1)*(has('okop') ? 0.75 : 1);
  } else if (t.side === 'e'){
    if (src && has('lowca') && !isSoldier(t.type)) d *= 1.35;
    if (t.boss && K.boss && K.boss.open > 0) d *= RB.CIOS.open;
    if (src) K.dmgBy[src] = (K.dmgBy[src] || 0) + Math.min(d, Math.max(0, t.hp));
  }
  return d;
}

/* -------------------------------- START ----------------------------------- */
/* spec — bitwa z mapy wyprawy (run.js): { act, depth, kind, doc, affix, T };
   deck — karty z poziomami; mods/flags — suma trofeów.                         */
export function initBattle(spec, deck, mods, flags, over){
  S.kr = {
    spec, t:0, m:{}, flags:{ ...flags }, stance:2, lineX:BAS_X, q:[], rain:[], fires:[], shield:0,
    cards:[], sup:[], xp:0, lvl:0, need:Math.round(RB.XP*(1 + spec.depth*RB.XP_D)), kills:0, lost:0, sent:0,
    eHp:1, eDmg:1, eSpd:1, eBank:0, ePulse:9, eN:0, eStrike:26, next:null, batT:{},
    boss:null, won:false, endT:0, picks:0, waves:0, plan:null,
    odwet:0, szt:null, odparte:0, dmgBy:{}, cel:null, cios:null,
  };
  const K = S.kr, E = RB.E;
  addMods(RB.BAZA); addMods(mods || {});
  K.cards = deck.u.map(c => ({ ...c, cd:0, used:0 }));
  K.sup = deck.s.map(c => ({ ...c, cd:c.cdMax*0.45*(has('gotowe') ? 0 : 1), used:0 }));
  /* ŁUK TRUDNOŚCI. Talia rośnie szybciej niż prosta: poziomy kart, trofea i zgranie się MNOŻĄ, więc przy
     liniowym wrogu trzeci front był łatwiejszy od końcówki pierwszego (pomiar 23.12.2026). K.d to
     głębokość po tej poprawce (przy bossie drugiego frontu równa prawdziwej, wcześniej niższa, dalej
     wyższa) i z niej liczy się cała siła przeciwnika.                                            */
  const d = K.d = spec.depth*(1 + E.luk*spec.depth)/(1 + E.luk*E.luk0); K.eHp = 1 + d*E.vk; K.eDmg = 1 + d*E.vk*0.62;
  K.eInc = 1; K.eBank = 20 + d*4.5; K.sal = RB.SALWA.every; K.shots = []; K.odw = 0;
  const A = spec.affix && AFFIX[spec.affix]; if (A && A.f) A.f(K);
  if (spec.kind === 'obrona') K.eInc *= 1.22;
  K.hq0 = S.hq.hp;
  if (has('kronika')) K.picks = K.lvl = 1;                    // pierwszy awans od razu: wybór na wejściu, a nie czwarty, którego nikt nie dożył
  if (spec.cel) K.cel = { ...spec.cel, st:0 };
  K.zgrane = spec.zgrane || [];
  if (over) Object.assign(K, over);
  S.money = Math.round((RB.START)*M('start'));
  S.eStance = 'push'; S.speed = Math.max(1, S.speed);
  const far = SECT.slice().sort((a, b) => b.x - a.x)[0]; if (far){ far.own = -1; far.cap = -100; }      // ostatni punkt od początku jest ich
  setLine();
  return K;
}

/* Dowódca wroga ma STYL, widoczny na mapie przed bitwą — po to jest talia. */
export const STYLE = {
  fala:   { n:'Fala',      ico:['inf','ogn'],    d:'dużo piechoty, miotacze i medycy', w:{ inf:10, rkt:1, ogn:4, med:1.5, lazik:2, tank:1 },  c:'łaziki, czołgi, artyleria' },
  pancer: { n:'Pancerni',  ico:['tank','kolos'], d:'czołgi i kolosy, mało piechoty',   w:{ inf:3, lazik:4, tank:8, kolos:3, rkt:1 },          c:'rakietowcy i śmigłowce' },
  ogien:  { n:'Ogniowi',   ico:['arty','snip'],  d:'artyleria, snajperzy, rakiety',    w:{ inf:4, rkt:5, arty:4, snip:4, tank:1 },            c:'łaziki i szybkie natarcie' },
  lot:    { n:'Lotni',     ico:['heli','lazik'], d:'śmigłowce i łaziki',               w:{ inf:4, lazik:5, heli:5, rkt:2 },                   c:'rakietowcy i snajperzy' },
};
const GROUP = { inf:3, rkt:2, lazik:2, tank:1, arty:1, kolos:1, snip:1, ogn:2, med:1, heli:1 };
const FROM = { rkt:1, lazik:1, ogn:2, tank:2, snip:4, med:3, arty:4, heli:7, kolos:9 };      // od której głębokości wyprawy typ w ogóle się pojawia

export const AFFIX = {
  pancerz: { n:'Gruba blacha', d:'Wojsko wroga wytrzymuje więcej.', f:K => { K.eHp *= 1.06 + 0.1*K.spec.act; } },
  furia:   { n:'Furia',        d:'Wojsko wroga bije mocniej i idzie szybciej.', f:K => { K.eDmg *= 1.05 + 0.09*K.spec.act; K.eSpd *= 1.15; } },
  roj:     { n:'Rój',          d:'Przeciwnik wystawia więcej wojska.', f:K => { K.eInc *= 1.06 + 0.09*K.spec.act; } },
  niebo:   { n:'Ich niebo',    d:'Regularne naloty na największe skupisko.', f:K => { K.strikes = 27 - 3*K.spec.act; } },
};

export const BOSS = [
  { t:'kolos', n:'Taran',    sc:1.5,  hp:8.5, dmg:1.15, cios:['szarza'], d:'Opancerzony kolos. Gdy bierze rozpęd, cofnij wojsko.' },
  { t:'heli',  n:'Szerszeń', sc:1.75, hp:13,  dmg:1.45,  cios:['nawala'], d:'Ciężki śmigłowiec, czołgi i haubice go nie dosięgną. Rakiety przeczekaj na „Trzymaj”.' },
  { t:'kolos', n:'Behemot',  sc:2.0,  hp:36,  dmg:1.6,  cios:['szarza', 'nawala'], d:'Ruchoma twierdza z osłoną lotniczą. Szarżuje i zasypuje rakietami na zmianę.' },
];
/* CIOS BOSSA: zapowiedź na ziemi, chwila na jeden rozkaz, uderzenie. Dobra odpowiedź
   (`rada`: 0 cofnij, 1 trzymaj) nie tylko ratuje wojsko, ale też ODSŁANIA bossa: przez
   kilka sekund bierze dużo więcej obrażeń. Bez tego boss był workiem zdrowia i na jego
   ciosy nie dało się nic zrobić. Jedno dotknięcie, za to we właściwej chwili.        */
export const CIOS = {
  szarza: { n:'Szarża', rada:0, tell:3.4, r:128, dmg:210, stun:1.6, t:'Cofnij wojsko!' },
  nawala: { n:'Rakiety', rada:1, tell:2.8, r:215, n0:20, dmg:60, dug:0.3, t:'Trzymaj i przeczekaj!' },
};

/* --------------------------------- GRACZ ---------------------------------- */
export const supplyK = side => { let s = 0; for (const u of S.units) if (u.side === side && u.hp > 0) s += u.boss ? 0 : SUP[u.type] || 0; for (const q of S.kr.q) if (q.side === side) s += SUP[q.type] || 0; return s; };
export const capK = () => Math.round(RB.CAP*M('cap')) + 8*owned('most');
export const costOf = c => Math.round(c.cost*MT('cost', c.type));
export const rezK = () => Math.min(RB.REZ.max, Math.floor(S.money/RB.REZ.co));      // ile progów rezerwy jest teraz pełnych
export const incomeK = () => (RB.INC + RB.REZ.inc*rezK() + RB.FLAG*SECT.filter(q => q.own === 1).length*M('flag') + 2*owned('sztab'))*M('inc');
export const cdSpd = c => c.kind === 'sup' ? M('cdS')*(1 + 0.6*owned('wieza')) : M('cdU')*M('cdU:' + c.type)*(1 + 0.25*owned('sklad'));

export function cardBlock(c){
  if (S.state !== 'play' || !S.ready || S.kr.endT > 0) return 'Nie teraz';
  if (c.cd > 0) return 'Gotowe za ' + Math.ceil(c.cd/cdSpd(c)) + ' s';
  if (c.kind === 'sup') return '';
  if (S.money < costOf(c)) return 'Za mało kredytów';
  if (supplyK('p') + SUP[c.type]*c.n*0.5 > capK()) return 'Limit wojska: ' + capK();
  return '';
}
/* Skąd wychodzą posiłki: przedostatni punkt z CIĄGU zdobytego od własnej strony. */
export function rally(side){
  const L = SECT.slice().sort((a, b) => side === 'p' ? a.x - b.x : b.x - a.x); let k = 0;
  while (k < L.length && L[k].own === (side === 'p' ? 1 : -1)) k++;
  return k >= 2 ? L[k-2] : null;
}
function outAt(side){
  const q = rally(side), dir = side === 'p' ? 1 : -1;
  if (!q) return side === 'p' ? { x:BASE_R - 18, y:LANE_Y } : { x:S.bastion.x - 46, y:LANE_Y };
  return { x:q.x - dir*26, y:q.y - roadHalf(q.x)*0.42 };                    // zza budowli przy drodze
}
export function deploy(i){
  const K = S.kr, c = K.cards[i]; if (!c) return '';
  const why = cardBlock(c); if (why) return why;
  S.money -= costOf(c); c.cd = c.cdMax; c.used++; K.sent++;
  let n = c.n + (M('n:' + cls(c.type)) > 1 && isSoldier(c.type) ? 2 : 0);
  if (has('trzeci') && c.used % 4 === 0) n *= 2;
  const p = outAt('p');
  for (let j = 0; j < n; j++) K.q.push({ side:'p', type:c.type, t:j*0.13, vk:c.vk, x:p.x, y:p.y, j, n });
  explode(p.x, p.y, 9, CO.blue, 'puff'); zRadia();
  return '';
}
export function useSupport(i, x, y){
  const K = S.kr, c = K.sup[i]; if (!c) return '';
  const why = cardBlock(c); if (why) return why;
  if (c.aim && x == null){ S.aim = S.aim === c.id ? null : c.id; K.aimI = i; return ''; }
  const p = SUPPORT[c.id], k = c.vk*M('sup');
  p(x, y, k, c); c.cd = c.cdMax; c.used++; S.aim = null;
  return '';
}
export function aimK(x, y){ const K = S.kr; return useSupport(K.aimI, clamp(x, BASE_R - 60, BAS_X + 30), clamp(y, LANE_Y - 190, LANE_Y + 190)); }

const SUPPORT = {
  nalot(x, y, k){ bombRun('p', x, y, 0.9, k*1.6); say('Nalot w drodze', 'good'); },
  ostrzal(x, y, k){ for (let i = 0; i < 16; i++) S.kr.rain.push({ t:0.7 + i*0.17, x:x + (Math.random()*2 - 1)*88, y:y + (Math.random()*2 - 1)*62, dmg:46*k }); S.strikes.push({ kind:'krag', side:'p', x, y, r:92, t:3.5, T:3.5, n:0, ghost:true }); },
  napalm(x, y, k){ S.planes.push({ x:x - 860, y, v:950, side:'p', t:0 }); for (let i = 0; i < 5; i++) S.kr.fires.push({ x:x + (i - 2)*34, y:y + (i % 2 ? 14 : -14), r:42, t:7, wait:0.82 + i*0.06, dps:42*k }); },
  desant(x, y, k, c){ const L = ['inf','inf','inf','rkt', ...(c.lvl > 1 ? ['ogn'] : []), ...(c.lvl > 2 ? ['rkt'] : [])];
    const X = clamp(x, BASE_R + 40, S.bastion.x - 190);
    L.forEach((t, i) => S.drops.push({ type:t, x:X + (i % 4)*18 - 27, y:LANE_Y + ((y - LANE_Y)*0.6) + ((i/4) | 0)*26 - 13, road:0, t:-i*0.09, vk:k }));
    S.planes.push({ x:X - 820, y, v:900, side:'p', t:0 }); say('Desant w drodze', 'good'); },
  zryw(x, y, k){ S.rally = RALLY.t; for (const u of S.units) if (u.side === 'p'){ u.hp = Math.min(u.maxHp, u.hp + u.maxHp*0.5*k); u.flash = 1; } S.shake = Math.max(S.shake, 6); siren(); },
  oslona(x, y, k){ S.kr.shield = 11*k; for (const u of S.units) if (u.side === 'p') u.flash = 1; boom(0.2); },
};

/* TRZY ROZKAZY zamiast suwaka: cofnij · trzymaj · naprzód. „Trzymaj” znaczy TUTAJ: linia
   staje tam, gdzie w chwili kliknięcia jest czoło wojska (uwaga gracza z 23.12.2026: wcześniej
   wojsko schodziło do ostatniego zdobytego punktu, więc zatrzymanie było odwrotem). Do
   punktu schodzi się na „Cofnij”: najbliższego zdobytego, który leży wyraźnie za czołem.   */
export const STAN = [ { n:'Cofnij', ico:'cofnij', d:'Wojsko schodzi z ognia, a za linią się leczy.' }, { n:'Trzymaj', ico:'trzymaj', d:'Wojsko staje tam, gdzie jest, okopuje się i dostaje o 26% mniej obrażeń.' }, { n:'Naprzód', ico:'naprzod', d:'Wojsko naciera. Po odpartym szturmie bije o 35% mocniej.' } ];
export function setStanceK(i){ const K = S.kr; if (!K || K.stance === i) return; K.stance = i; K.czolo = i < 2 ? czolo() : null; setLine(); }
// czoło wojska: nie pojedynczy łazik, który wyrwał się do przodu, tylko miejsce, gdzie idzie pierwsza grupa
function czolo(){ const L = S.units.filter(u => u.side === 'p' && u.hp > 0 && !u.air).map(u => u.x).sort((a, b) => b - a); return L.length ? Math.max(BASE_R + 50, L[Math.min(L.length - 1, Math.floor(L.length*0.15))] + 8) : null; }
function setLine(){
  const K = S.kr, L = SECT.slice().sort((a, b) => a.x - b.x); let k = 0;
  while (k < L.length && L[k].own === 1) k++;
  const at = i => i < 0 ? BASE_R + 50 : L[i].x + 34;
  if (K.stance === 2) K.lineX = BAS_X;
  else if (K.stance === 1) K.lineX = K.czolo == null ? at(k - 1) : K.czolo;
  else { let i = k - 1; while (i >= 0 && K.czolo != null && at(i) > K.czolo - 90) i--; K.lineX = K.czolo == null ? at(i) : Math.max(at(i), K.czolo - 260); }      // jeden odwrót nie oddaje całego odcinka drogi
}

/* -------------------------------- KROK ------------------------------------ */
export function runTick(dt){
  const K = S.kr; S.wave = 1;                                     // reszta silnika pyta „czy już się zaczęło"
  if (K.nauka && !K.sent) return;                                 // pierwsza bitwa w życiu gracza czeka, aż wyśle pierwszy oddział
  K.t += dt;
  if (K.endT > 0){ K.endT -= dt; if (K.endT <= 0) K.won = true; }
  S.money = Math.min(999, S.money + incomeK()*dt);
  for (const c of K.cards) if (c.cd > 0) c.cd = Math.max(0, c.cd - dt*cdSpd(c));
  for (const c of K.sup) if (c.cd > 0){ c.cd = Math.max(0, c.cd - dt*cdSpd(c)); if (!c.cd){ say('Gotowe: ' + c.n, 'good'); sygnal('gotowe'); } }
  if (K.shield > 0) K.shield -= dt;
  if (K.odwet > 0) K.odwet -= dt;
  rozkazy(dt); cios(dt); celTick();
  if (has('naprawa')) S.hq.hp = Math.min(S.hq.maxHp, S.hq.hp + dt*1.1);
  flags(dt); setLine(); batteries(dt);
  if (!K.endT){ director(dt); salwa(dt); odwody(); }
  /* OSTATNIA LINIA: gdy sztab straci w tej bitwie trzecią część siebie, raz strzela
     wszystkim, co ma. Przegrana ma boleć, ale jedno zachwianie nie kończy wyprawy. */
  if (!K.last && S.hq.hp > 0 && S.hq.hp < K.hq0*0.66){ K.last = true; S.money += 90; S.waveFlash = { title:'Ostatnia linia', sub:'Sztab odrzuca atak. +90 kredytów' }; siren(); boom(1); S.shake = 22;
    for (const u of S.units) if (u.side === 'e' && u.x < BASE_R + 420){ u.hp -= u.boss ? 200 : 130; u.x += u.boss ? 0 : 46; u.stunT = 1.6; } for (let i = 0; i < 9; i++) explode(BASE_R + 40 + i*42, LANE_Y + (i % 3 - 1)*60, 34, CO.warn); for (const c of K.cards) c.cd = 0; }
  // wejścia na pole: jeden po drugim, każdy na swoje miejsce w szyku
  for (let i = 0; i < K.q.length; i++){ const q = K.q[i]; q.t -= dt; if (q.t > 0) continue;
    const u = spawn(q.type, q.side, q.x + (Math.random()*16 - 8), q.y + (Math.random()*30 - 15), 0, null, q.vk || 1);
    if (q.szt) u.szt = q.szt;
    if (q.boss){ u.boss = q.boss; u.sc = q.boss.sc; u.maxHp = u.hp = Math.round(u.hp*q.boss.hp); u.vk = q.boss.dmg; u.slot = 0; K.boss = { u, def:q.boss, dead:false, cd:RB.CIOS.first, i:0, open:0 }; }
    if (q.elite){ u.elite = true; u.maxHp = u.hp = Math.round(u.hp*1.5); u.sc = 1.18; }
    K.q.splice(i--, 1); }
  // deszcz pocisków i napalm
  for (let i = K.rain.length - 1; i >= 0; i--){ const r = K.rain[i]; r.t -= dt; if (r.t > 0) continue; if (r.e) hitNas(r.x, r.y, 40, r.dmg); else hitArea(r.x, r.y, 36, r.dmg, 5); explode(r.x, r.y, 20, CO.warn); boom(0.22, r.x); S.shake = Math.max(S.shake, 4); K.rain.splice(i, 1); }
  for (let i = K.fires.length - 1; i >= 0; i--){ const f = K.fires[i]; if (f.wait > 0){ f.wait -= dt; if (f.wait <= 0){ explode(f.x, f.y, 24, CO.warn); boom(0.3, f.x); } continue; }
    f.t -= dt; for (const u of S.units) if (u.side === 'e' && !u.air && Math.hypot(u.x - f.x, u.y - f.y) < f.r) u.hp -= f.dps*dt; if (f.t <= 0) K.fires.splice(i, 1); }
  if (K.boss && !K.boss.dead && K.boss.u.hp <= 0){ K.boss.dead = true; S.shake = 26; for (let i = 0; i < 5; i++) explode(K.boss.u.x + Math.random()*70 - 35, K.boss.u.y + Math.random()*50 - 25, 46, CO.warn); boom(1); triumph(K.boss.def.n + ' ROZBITY'); }
  if (K.spec.kind === 'obrona' && !K.endT && K.t >= K.spec.T) triumph('POZYCJA UTRZYMANA');
}
/* Co robią rozkazy z tymi, którzy już stoją na polu (reszta jest w krOut, krSpd i krTake). */
function rozkazy(dt){
  const K = S.kr, h = RB.COFNIJ.heal*dt;
  for (const u of S.units) if (u.side === 'p'){
    u.dug = K.stance === 1 && !(u.moveT > 0) ? Math.min(3, (u.dug || 0) + dt) : 0;
    if (K.stance === 0 && u.x <= K.lineX + 40 && u.hp < u.maxHp && !(u.fireT > 0)){ u.hp = Math.min(u.maxHp, u.hp + u.maxHp*h); u.healT = 0.2; }
  }
}
/* Ciosy bossa: patrz CIOS. K.cios = { id, x, y, t } od zapowiedzi do uderzenia. */
function cios(dt){
  const K = S.kr, b = K.boss, P = RB.CIOS; if (!b || b.dead || K.endT){ K.cios = null; return; }
  const u = b.u; if (b.open > 0) b.open -= dt;
  if (b.dash > 0){ b.dash -= dt; u.x -= 330*dt; }
  if (K.cios){ const c = K.cios, D = CIOS[c.id]; c.t -= dt; u.wind = 0.1; if (c.t <= 0){ K.cios = null; uderz(c, D); } return; }
  if (!b.def.cios || (b.cd -= dt) > 0) return;
  const id = b.def.cios[b.i % b.def.cios.length], D = CIOS[id], nasi = S.units.filter(o => o.side === 'p' && o.hp > 0 && Math.abs(o.x - u.x) < 260);
  if (nasi.length < 2 || (K.plan && K.plan.big && K.ePulse < 9)){ b.cd = 0.5; return; }      // nie bije w puste pole ani w tę samą chwilę, co zapowiedź szturmu
  let x = u.x - 78, y = u.y; if (id === 'nawala'){ x = y = 0; for (const o of nasi){ x += o.x/nasi.length; y += o.y/nasi.length; } }
  b.i++; b.cd = P.co; K.cios = { id, x, y, r:D.r, t:D.tell, rada:D.rada };
  S.strikes.push({ kind:'krag', side:'e', x, y, r:D.r, t:D.tell, T:D.tell, n:0, ghost:true, cios:id });
  S.waveFlash = { title:b.def.n + ': ' + D.n.toLowerCase(), sub:D.t, zly:1 }; sygnal('alarm'); S.shake = Math.max(S.shake, 6);
}
function uderz(c, D){
  const K = S.kr, b = K.boss, w = S.units.filter(o => o.side === 'p' && o.hp > 0 && Math.hypot(o.x - c.x, o.y - c.y) < D.r); let dobrze;
  const moc = K.eDmg*(0.65 + 0.2*K.spec.bi);                       // pierwszy boss uczy odpowiadać, trzeci za brak odpowiedzi karze
  if (c.id === 'szarza'){
    for (const o of w){ dmgTo(o, D.dmg*(U[o.type].arm ? 1.25 : 1)*moc, null, true); o.stunT = Math.max(o.stunT || 0, D.stun); }
    b.dash = 0.3; explode(c.x, c.y, D.r*0.8, CO.warn, 'shock'); boom(0.8, c.x); S.shake = Math.max(S.shake, 18); dobrze = w.length <= 2;
  } else {
    for (let i = 0; i < D.n0; i++) K.rain.push({ e:1, t:0.1 + i*0.12, x:c.x + (Math.random()*2 - 1)*D.r*0.85, y:c.y + (Math.random()*2 - 1)*D.r*0.4, dmg:D.dmg*moc });
    boom(0.5, c.x); S.shake = Math.max(S.shake, 9); dobrze = w.length > 0 && w.filter(okopany).length >= w.length*0.6;
  }
  if (dobrze){ b.open = RB.CIOS.openT; b.ile = (b.ile || 0) + 1; S.waveFlash = { title:b.def.n + ' odsłonięty', sub:'Teraz bierze dużo więcej obrażeń. Naprzód!' }; sygnal('zdobyte'); }
}
/* SALWA NA SZTAB: póki bastion (albo boss, albo oblężenie) stoi, co kilkanaście
   sekund leci rakieta. Szybka wygrana oszczędza sztab, przeciąganie go zjada.    */
function salwa(dt){
  const K = S.kr, A = RB.SALWA; K.sal -= dt;
  if (K.sal <= 0){ K.sal = K.t < A.late ? A.every : Math.max(A.min, A.every - (K.t - A.late)/12);      // pat nie może trwać bez końca
    if (K.t >= A.late && !K.late){ K.late = 1; say('Bastion strzela w sztab coraz częściej', 'bad'); } K.shots.push(A.fly); const b = S.bastion, x = b.x - 30, y = b.y - 40;
    for (let i = 0; i < 2; i++) S.projs.push({ x:x - i*26, y:y + i*30, x0:x - i*26, y0:y + i*30, tx:S.hq.x, ty:S.hq.y, tgt:null, spd:(x - S.hq.x)/A.fly, side:'e', src:'arty', dmg:0, arc:1 }); }
  for (let i = K.shots.length - 1; i >= 0; i--) if ((K.shots[i] -= dt) <= 0){ K.shots.splice(i, 1); const d = Math.round((A.dmg + K.spec.depth*A.vk)*M('hqdef')); S.hq.hp -= d; S.hq.flash = 1; K.hqHit = d; explode(S.hq.x, S.hq.y, 26, CO.warn); boom(0.18); }
}
function odwody(){
  const K = S.kr, b = S.bastion, P = RB.ODWODY; if (!b.target || K.odw >= P.length || b.hp > b.maxHp*P[K.odw]) return;
  K.odw++; wyjdzE(skladE((RB.ODW.bank + K.d*RB.ODW.vk)*M('odw')).out, true); S.waveFlash = { title:'Odwody', sub:'Bastion pęka i rzuca wszystko, co ma' }; siren(); S.shake = Math.max(S.shake, 10);
}
function hitArea(x, y, r, dmg, max){
  let n = 0; for (const u of S.units) if (u.side === 'e' && Math.hypot(u.x - x, u.y - y) < r && n < max){ n++; u.hp -= dmg*(U[u.type].arm ? 0.8 : 1); u.flash = 1; }
  if (!S.bastion.dead && S.bastion.target && Math.hypot(S.bastion.x - x, S.bastion.y - y) < r + 55) S.bastion.hp -= dmg*0.6*crackK();
}
function hitNas(x, y, r, dmg){ let n = 0; for (const u of S.units) if (u.side === 'p' && u.hp > 0 && n < 5 && Math.hypot(u.x - x, u.y - y) < r){ n++; dmgTo(u, dmg*(okopany(u) ? CIOS.nawala.dug/RB.TRZYMAJ.k : 1), null, true); } }
/* KONIEC BITWY MA CHWILĘ DLA SIEBIE: czas zwalnia, resztka wroga pada, a dopiero
   potem przychodzi ekran nagrody.                                              */
export function triumph(txt){
  const K = S.kr; if (K.endT) return; K.endT = 1.5; K.endTxt = txt; S.slow = 0.42; S.aim = null;
  S.waveFlash = { title:txt, sub:'' }; sygnal('wygrana'); K.q = K.q.filter(q => q.side === 'p');
  for (const u of S.units) if (u.side === 'e') u.doom = 0.1 + Math.random()*1.1;
}

/* PUNKTY: kto stoi sam, ten przejmuje; im więcej nas, tym szybciej (do ×2). */
function flags(dt){
  for (const q of SECT){
    let p = 0, e = 0;
    for (const u of S.units) if (u.hp > 0 && !u.air && Math.abs(u.x - q.x) < CAP_R*0.72) u.side === 'p' ? p++ : e++;
    const v = RB.CAP_RATE*dt*(p && !e ? clamp(0.7 + p*0.15, 0.85, 2)*M('capt') : e && !p ? -clamp(0.7 + e*0.15, 0.85, 2) : 0);
    q.cap = clamp(q.cap + v, -100, 100);
    const o = q.cap >= 100 ? 1 : q.cap <= -100 ? -1 : (q.own === 1 && q.cap > 0) || (q.own === -1 && q.cap < 0) ? q.own : 0;
    if (o === q.own) continue;
    const was = q.own; q.own = o; const P = PUNKT[q.kind];
    if (o === 1){ say('Zdobyte: ' + P.n + ', ' + P.d, 'good'); boom(0.2, q.x); sygnal('zdobyte'); q.pop = 1; gainXp(16); if (has('zdobycz')) S.money += 35; }
    else if (was === 1){ say('Stracone: ' + P.n, 'bad'); sygnal('stracone'); }
    else if (o === -1){ say('Wróg zajął: ' + P.n, 'bad'); q.pop = 1; }
  }
}
function batteries(dt){
  for (const q of SECT){ if (q.kind !== 'bateria' || !q.own) continue;
    const t = S.kr.batT[q.x] = (S.kr.batT[q.x] == null ? 3 : S.kr.batT[q.x]) - dt; if (t > 0) continue;
    const foe = q.own === 1 ? 'e' : 'p', list = S.units.filter(u => u.side === foe && u.hp > 0 && !u.air && Math.abs(u.x - q.x) < 520);
    if (!list.length){ S.kr.batT[q.x] = 0.6; continue; }
    const u = list[(Math.random()*list.length) | 0]; S.kr.batT[q.x] = 5.2;
    for (let i = 0; i < 3; i++) S.projs.push({ x:q.x - 10, y:q.y - roadHalf(q.x)*0.7, x0:q.x - 10, y0:q.y - roadHalf(q.x)*0.7, tx:u.x + Math.random()*50 - 25, ty:u.y + Math.random()*36 - 18, tgt:null, spd:250 - i*22, side:q.own === 1 ? 'p' : 'e', src:'arty', dmg:35*(q.own === 1 ? M('sup') : S.kr.eDmg), arc:1, mark:1 });
  }
}

/* DOWÓDCA WROGA. Ma dochód (rośnie z głębokością wyprawy i z czasem bitwy),
   zbiera na RZUT i wydaje go naraz — pole oddycha: nacisk, przerwa na Twój ruch,
   nacisk. Co czwarty rzut jest wzmocniony i zapowiedziany z wyprzedzeniem.
   Skład idzie za stylem, a co trzeci oddział odpowiada na to, czego masz najwięcej. */
const COUNTER_OF = { inf:'lazik', rkt:'inf', lazik:'rkt', tank:'rkt', arty:'lazik', kolos:'rkt', snip:'lazik', ogn:'snip', med:'snip', heli:'rkt' };
function pickE(bank, out){
  const K = S.kr, st = STYLE[K.spec.doc], d = K.spec.depth + K.t/90, mine = {}; let all = 40;
  for (const u of S.units) if (u.side === 'e' && !u.boss){ const v = VAL[u.type] || 0; mine[u.type] = (mine[u.type] || 0) + v; all += v; }
  for (const t of out){ mine[t] = (mine[t] || 0) + VAL[t]; all += VAL[t]; }
  const dosc = t => t !== 'inf' && (mine[t] || 0) > all*(t === 'med' ? 0.12 : 0.42);      // żaden typ nie zalewa pola: skład ma być mieszany
  if (Math.random() < 0.3 + Math.min(0.15, d*0.01)){
    const n = {}; let best = null; for (const u of S.units) if (u.side === 'p'){ n[u.type] = (n[u.type] || 0) + VAL[u.type]; if (!best || n[u.type] > n[best]) best = u.type; }
    const c = best && COUNTER_OF[best]; if (c && d >= (FROM[c] || 0) && !dosc(c)) return c;
  }
  let sum = 0; const L = []; for (const t in st.w) if (d >= (FROM[t] || 0) && VAL[t] <= bank*1.6 && !dosc(t)){ sum += st.w[t]; L.push([t, st.w[t]]); }
  let r = Math.random()*sum; for (const [t, w] of L){ r -= w; if (r <= 0) return t; } return 'inf';
}
function skladE(bank){
  const out = []; let left = bank, guard = 0, room = RB.E_CAP - supplyK('e');
  while (left > 6 && guard++ < 40 && room > 0){ const t = pickE(left, out), n = Math.max(1, Math.min(GROUP[t], Math.ceil(left/VAL[t]))); left -= n*VAL[t]; room -= n*SUP[t]; for (let i = 0; i < n; i++) out.push(t); }
  return { out, left:Math.max(0, left) };
}
function wyjdzE(out, elite, szt){
  const p = outAt('e');
  out.forEach((t, i) => S.kr.q.push({ side:'e', type:t, t:i*0.16, x:p.x, y:p.y, szt, elite:elite && VAL[t] >= 20 && Math.random() < 0.5 }));
}
/* WYWIAD: skład rzutu zapada kilka sekund przed wejściem i jest widoczny na pasku.
   Bez tego kontra była odpowiedzią po fakcie, a nie planem: gracz widział wroga
   dopiero w ogniu. Kasa, która jeszcze wpłynie, jest wydana z góry.              */
function planuj(doch){
  const K = S.kr, big = (K.eN + 1) % RB.E.elite === 0, t = Math.max(0, K.ePulse), wplynie = doch*t, { out, left } = skladE((K.eBank + wplynie)*(big ? RB.E.szturm : 1));
  const n = {}; for (const k of out) n[k] = (n[k] || 0) + 1;
  K.plan = { out, big, n:Object.entries(n).sort((a, b) => b[1]*VAL[b[0]] - a[1]*VAL[a[0]]) }; K.eBank = left - wplynie;
}
/* Jak karta wypada przeciw temu, co wróg ma i co zaraz wyśle: ta sama tabela
   kontr, co w walce. Zwraca { k: 1 dobra · 0 zwykła · −1 zła, t: typ, przez który }. */
export function ocena(typ){
  const K = S.kr, e = {}; let all = 0; const dod = (t, w) => { e[t] = (e[t] || 0) + w; all += w; };
  for (const u of S.units) if (u.side === 'e' && u.hp > 0) dod(u.type, u.boss ? 160 : VAL[u.type] || 0);
  if (K.plan) for (const t of K.plan.out) dod(t, (VAL[t] || 0)*0.8);
  if (all < 16) return { k:0, t:null };
  const D = U[typ]; let g = 0, z = 0, gt = null, zt = null;
  for (const t in e){ const w = e[t]/all, air = U[t].air && !hitsAir(typ);
    if (!air && (D.strong || []).includes(t)){ g += w; if (!gt || e[t] > e[gt]) gt = t; }
    if (air || (U[t].strong || []).includes(typ)){ z += w; if (!zt || e[t] > e[zt]) zt = t; } }
  return g >= 0.34 && g >= z ? { k:1, t:gt } : z >= 0.5 && z > g + 0.2 ? { k:-1, t:zt } : { k:0, t:null };
}
function director(dt){
  const K = S.kr, E = RB.E, sp = K.spec;
  let ef = 0; for (const q of SECT) if (q.own === -1) ef++;
  const doch = (E.rate + K.d*E.depth + ef*E.flag)*Math.max(0.12, 1 + E.ramp*Math.min(1, K.t/E.t) - Math.max(0, K.t - E.tired)*E.drop)*K.eInc;      // długa bitwa ich wykrwawia
  K.eBank += doch*dt;
  if (sp.kind === 'boss' && !K.bossSent && K.t > 14){ K.bossSent = true; const b0 = BOSS[sp.bi], b = { ...b0, hp:b0.hp*sp.bk };
    K.q.push({ side:'e', type:b.t, t:4, x:BAS_X - 60, y:LANE_Y, boss:b }); S.waveFlash = { title:b.n, sub:b.d }; sygnal('boss'); S.shake = 14; say(b.n + ' wchodzi do walki', 'bad'); }
  K.ePulse -= dt;
  const big = (K.eN + 1) % E.elite === 0;
  if (!K.plan && K.ePulse < E.wywiad) planuj(doch);
  if (big && !K.warned && K.ePulse < 5.5){ K.warned = true; S.waveFlash = { title:'Szturm', sub:'Za 5 sekund. „Trzymaj” okopie wojsko.' }; say('Szykują szturm', 'bad'); siren(); }
  if (K.ePulse <= 0){ K.eN++; K.warned = false; wyjdzE(K.plan.out, big, big ? K.eN : 0); if (big) K.szt = { id:K.eN, all:K.plan.out.length, dead:0 }; K.plan = null; K.ePulse = E.pulse*(0.85 + Math.random()*0.3)*(big ? 1.35 : 1)*(1 - 0.02*Math.min(12, sp.depth)); }
  const every = K.strikes || (sp.kind === 'boss' && sp.bi === 2 ? 24 : 0);
  if (every){ K.eStrike -= dt; if (K.eStrike <= 0) K.eStrike = enemyStrike(2.6) ? every : 3; }
}

/* ------------------------- ZABICI, DOŚWIADCZENIE, AWANSE ------------------- */
export function krDeath(u){
  const K = S.kr;
  if (u.side === 'p'){ K.lost++;
    if (has('powrot') && Math.random() < 0.2 && !u.back) K.q.push({ side:'p', type:u.type, t:1.2, vk:u.vk, ...outAt('p') });
    if (has('ostatni')) { for (const o of S.units) if (o.side === 'e' && Math.hypot(o.x - u.x, o.y - u.y) < 44) o.hp -= 65; explode(u.x, u.y, 16, CO.warn); }
    return; }
  K.kills++;
  // SZTURM ODPARTY: przeciwnik wydał wszystko naraz i nie ma czym się bronić. To chwila na kontratak.
  if (u.szt && K.szt && u.szt === K.szt.id && !K.endT && ++K.szt.dead >= K.szt.all*RB.ODWET.ile){ K.szt = null; K.odparte++; K.odwet = RB.ODWET.t*(has('rozpacz') ? 2 : 1); if (has('rozpacz')) S.money += 60; S.waveFlash = { title:'Szturm odparty', sub:'Kontratak: „Naprzód” bije teraz o 35% mocniej' }; sygnal('zdobyte'); }
  const v = (VAL[u.type] || 8)*(u.elite ? 1.6 : 1), pay = Math.max(1, Math.round(v*RB.LOOT*M('loot')));
  S.money += pay; if (S.pops.length < 30) S.pops.push({ x:u.x, y:u.y, n:pay, t:0 });
  if (has('lancuch') && isSoldier(u.type) === false){ for (const o of S.units) if (o.side === 'e' && o !== u && o.hp > 0 && Math.hypot(o.x - u.x, o.y - u.y) < 60) o.hp -= 80; explode(u.x, u.y, 30, CO.warn); }
  // najbliższy strzelający dostaje belkę: weterani rodzą się z walki, a nie z czasu
  let best = null, bd = 260; for (const o of S.units) if (o.side === 'p' && o.fireT > 0){ const d = Math.abs(o.x - u.x) + Math.abs(o.y - u.y); if (d < bd){ bd = d; best = o; } }
  if (best){ best.kv = (best.kv || 0) + v; const r = Math.min(3, Math.floor(best.kv/(26 + 14*SUP[best.type]))); if (r > (best.rank || 0)){ best.rank = r; const a = best.maxHp*0.12; best.maxHp += a; best.hp += a; best.flash = 1; } }
  gainXp(v);
}
export const awMax = () => RB.AW + (has('kronika') ? 1 : 0);
function gainXp(v){
  const K = S.kr; if (K.endT || K.lvl >= awMax()) return; K.xp += v*M('xp');
  if (K.xp < K.need) return;
  K.xp -= K.need; K.need = Math.round(K.need*RB.XP_K); K.lvl++; K.picks++;
}
/* AWANS zatrzymuje walkę na jedną decyzję: mało razy (RB.AW), za to mocno.
   Wcześniej wypadał co kilkanaście sekund, do dziewięciu w bitwie, i dawał +20%
   czegoś, więc gracz klikał na ślepo. Teraz każda z trzech kart jest z innej grupy
   (`k`), żadna się nie powtarza, a karta pokazuje, których oddziałów z talii dotyczy.
   Ekran jest wspólny z kartami partii (hud.renderCards), więc klawisze 1–3 i dotyk
   działają bez osobnego kodu.                                                       */
export const AWANS = [
  { n:'Celne oko',        k:'Wojsko',  ico:'rozpoznanie', d:'Całe wojsko +30% obrażeń.',                                    m:{ dmg:1.3 } },
  { n:'Sanitariusze',     k:'Wojsko',  ico:'krzyz',       d:'Całe wojsko leczy się od razu do pełna i +20% wytrzymałości.', m:{ hp:1.2 }, f:() => { for (const u of S.units) if (u.side === 'p') u.hp = u.maxHp; } },
  { n:'Kamizelki',        k:'Żołnierze', ico:'helm',      d:'+60% wytrzymałości, ale idą o 10% wolniej.',                   m:{ 'hp:foot':1.6, 'spd:foot':0.9 }, c:'foot' },
  { n:'Nawała',           k:'Żołnierze', ico:'amunicja',  d:'Strzelają o 50% szybciej, ale tracą 15% wytrzymałości.',       m:{ 'rate:foot':1.5, 'hp:foot':0.85 }, c:'foot' },
  { n:'Pełne drużyny',    k:'Żołnierze', ico:'wojsko',    d:'Każdy oddział żołnierzy o dwóch większy.',                     m:{ 'n:foot':2 }, c:'foot' },
  { n:'Kompozyt',         k:'Pancerz', ico:'plyty',       d:'Czołgi i kolosy +65% wytrzymałości, ale jadą o 10% wolniej.',  m:{ 'hp:arm':1.65, 'spd:arm':0.9 }, c:'arm' },
  { n:'Pociski rdzeniowe',k:'Pancerz', ico:'pocisk',      d:'Czołgi i kolosy +55% obrażeń.',                                m:{ 'dmg:arm':1.55 }, c:'arm' },
  { n:'Tuning',           k:'Pojazdy', ico:'turbo',       d:'Łaziki, haubice i śmigłowce +50% ognia i +20% marszu.',        m:{ 'rate:veh':1.5, 'spd:veh':1.2 }, c:'veh' },
  { n:'Natarcie',         k:'Rozkazy', ico:'naprzod',     d:'Przy rozkazie „Naprzód” całe wojsko +45% obrażeń.',            m:{ dmgN:1.45 } },
  { n:'Okopy',            k:'Rozkazy', ico:'worki',       d:'Przy rozkazie „Trzymaj” całe wojsko dostaje o 40% mniej obrażeń.', m:{ takeT:0.6 } },
  { n:'Kontrakt',         k:'Zaplecze', ico:'bank',       d:'Dochód +50%.',                                                 m:{ inc:1.5 } },
  { n:'Front płaci',      k:'Zaplecze', ico:'choragiew',  d:'Zdobyte punkty płacą trzy razy tyle.',                         m:{ flag:3 } },
  { n:'Łączność',         k:'Zaplecze', ico:'lacznosc',   d:'Wsparcie wraca o 70% szybciej.',                               m:{ cdS:1.7 } },
  { n:'Pobór',            k:'Zaplecze', ico:'koszary',    d:'Limit wojska +40%, a oddziały są o 12% tańsze.',               m:{ cap:1.4, cost:0.88 } },
  { n:'Kasa wojenna',     k:'Zaplecze', ico:'kredyty',    d:'Od razu 260 kredytów.',                                        f:() => { S.money += 260; } },
  { n:'Saperzy szturmowi',k:'Wróg',    ico:'granat',      d:'Mury bastionu pękają o 70% szybciej, a jego odwody są o połowę mniejsze.', m:{ siege:1.7, odw:0.5 }, bas:true },
];
export function openAwans(){
  const K = S.kr, T = K.taken ||= new Set(), cl = new Set(K.cards.map(c => cls(c.type))); K.picks--;
  const pool = AWANS.filter(a => (!a.c || cl.has(a.c)) && !T.has(a.n) && !(a.bas && !(S.bastion.target && K.spec.kind !== 'boss'))), pick = [];
  while (pick.length < 3 && pool.length){
    const nowe = pool.filter(a => !pick.some(p => p.k === a.k)), L = nowe.length ? nowe : pool, gr = [...new Set(L.map(a => a.k))], g = gr[(Math.random()*gr.length) | 0], w = L.filter(a => a.k === g), a = w[(Math.random()*w.length) | 0];
    pick.push(a); pool.splice(pool.indexOf(a), 1); }
  S.draft = pick.map(a => ({ ...a, repeat:true, kto:a.c ? K.cards.filter(c => cls(c.type) === a.c).map(c => c.type) : null, f:() => { T.add(a.n); if (a.m) addMods(a.m); if (a.f) a.f(); } }));
  S.draftT = 'Awans ' + K.lvl + ' z ' + awMax(); S.draftS = 'Działa do końca tej bitwy';
  S.state = 'draft'; sygnal('awans');
}

/* CEL DODATKOWY: jedno zdanie na mapie, zero dodatkowych kliknięć, trochę żołdu.
   Każe zagrać tę samą bitwę inaczej (szybciej, oszczędniej, bez strat), więc
   dziesiąta bitwa wyprawy nie jest powtórką pierwszej. Nie blokuje niczego.
     p(depth) — próg · t(p) — napis · zle(K, p) — już się nie uda · ok(K, p) — na koniec bitwy
     st(K, p) — stan na pasku bitwy
     kind — w jakich bitwach ma sens (domyślnie: tam, gdzie zdobywa się bastion)       */
const mm = s => Math.floor(s/60) + ':' + String(s % 60).padStart(2, '0');
const weterani = () => S.units.filter(u => u.side === 'p' && u.hp > 0 && u.rank >= 1).length;
export const CELE = {
  czas:    { ico:'czas',      p:d => Math.round((60 + d*2)/5)*5, t:p => 'Wygraj przed ' + mm(p),                      zle:(K, p) => K.t > p, ok:() => true, st:(K, p) => mm(Math.max(0, Math.ceil(p - K.t))) },
  sztab:   { ico:'schron',    p:d => Math.round((55 + d*4)/10)*10, t:p => 'Sztab straci najwyżej ' + p,                  zle:(K, p) => K.hq0 - S.hq.hp > p, ok:() => true, st:(K, p) => Math.max(0, Math.ceil(K.hq0 - S.hq.hp)) + '/' + p, kind:['walka', 'elita', 'obrona', 'boss'] },
  karty:   { ico:'wojsko',    p:d => 10 + Math.round(d*0.25),      t:p => 'Wyślij najwyżej ' + p + ' oddziałów',         zle:(K, p) => K.sent > p, ok:() => true, st:(K, p) => K.sent + '/' + p },
  punkty:  { ico:'punkt',     p:() => 0,                           t:() => 'Zajmij wszystkie punkty naraz',              ok:K => K.celOk, juz:() => SECT.every(q => q.own === 1), st:() => SECT.filter(q => q.own === 1).length + '/' + SECT.length, kind:['walka', 'elita', 'obrona', 'boss'] },
  szturm:  { ico:'mur',       p:d => d < 5 ? 1 : 2,                t:p => p > 1 ? 'Odeprzyj dwa szturmy' : 'Odeprzyj szturm', ok:(K, p) => K.odparte >= p, juz:(K, p) => K.odparte >= p, st:(K, p) => Math.min(p, K.odparte) + '/' + p, kind:['walka', 'elita', 'obrona', 'boss'] },
  weteran: { ico:'gwiazda',   p:() => 3,                           t:p => 'Zachowaj do końca ' + p + ' weteranów',        ok:(K, p) => weterani() >= p, st:(K, p) => weterani() + '/' + p, kind:['walka', 'elita', 'obrona', 'boss'] },
};
export const celTxt = c => CELE[c.id].t(c.p);
function celTick(){ const K = S.kr, c = K.cel; if (!c || c.st || K.endT) return; const D = CELE[c.id];
  if (D.zle && D.zle(K, c.p)) c.st = -1; else if (D.juz && D.juz(K, c.p)){ K.celOk = true; c.st = 1; say('Cel dodatkowy zaliczony', 'good'); } }
export function celWynik(){ const K = S.kr, c = K.cel; if (!c) return null; if (!c.st) c.st = CELE[c.id].ok(K, c.p) ? 1 : -1; return c; }
/* NAJLEPSZY ODDZIAŁ bitwy: kto zadał najwięcej obrażeń i jaką część całości. */
export function najlepszy(){ const K = S.kr; let s = 0, b = null; for (const t in K.dmgBy){ s += K.dmgBy[t]; if (!b || K.dmgBy[t] > K.dmgBy[b]) b = t; } return b && s > 0 ? { t:b, k:K.dmgBy[b]/s } : null; }
