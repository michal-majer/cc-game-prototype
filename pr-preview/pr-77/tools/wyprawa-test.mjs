/* =========================================================================
   FRONT — laboratorium WYPRAWY: całe wyprawy bez przeglądarki, w samym Node.

   Ładuje prawdziwe src/game.js, a moduły obrazu i interfejsu podmienia na puste
   atrapy (te same nazwy, zero działania). Liczy się więc ta sama bitwa, co w grze,
   tylko bez rysowania: kilkadziesiąt bitew na sekundy zamiast na minuty.

   Uruchomienie (bez instalowania czegokolwiek, Node 22+):
     node tools/wyprawa-test.mjs                       # 8 wypraw rozsądnym graczem
     RUNS=24 BOT=klikacz node tools/wyprawa-test.mjs   # gracz, który klika po kolei
     KORPUS=desant SLAWA=700 node tools/wyprawa-test.mjs
     JEDNA=1 RUNS=20 BOT=klikacz node tools/wyprawa-test.mjs   # tylko pierwsza bitwa

   Zmienne:
     RUNS     ile wypraw (8)
     BOT      gracz   — dobiera kontry, czyta zapowiedź rzutu, oszczędza, cofa się, gdy jest słabszy
              sredni  — widzi tylko to, co już stoi na polu, myśli trzy razy wolniej, nie cofa się
              klikacz — karty po kolei, zawsze „Naprzód", wsparcie w linię styku
              <karta> — wystawia tylko ją (np. BOT=inf), reszta jak klikacz
              kolej   — karty równo po kolei, reszta jak gracz (do mierzenia kart, nie gustu bota)
     SKNERA   ile kredytów rezerwy trzyma bot gracz (0 / 50 / 100 / 150)
     ROZKAZY  0 — bot gracz nie używa „Trzymaj” przed szturmem ani „Cofnij”, gdy jest słabszy
     ROZKAZ   1 — zamiast wypraw rozkazy dnia, każdy z innej daty (kolejne dni od ZIARNA)
     KORPUS   piechota (domyślnie) | pancerny | desant | ogniowy | karny
     TYLKO    lista kart (np. snip,tank) — bot „gracz” gra rozsądnie rozkazami i wsparciem, ale wystawia tylko te typy, pierwszy z listy zawsze,
              gdy jest gotowy: czy SI umie skontrować armię z jednej, dwóch kart. Są w składzie od początku, pierwsza na poziomie II.
     PLAN     w co bot celuje, gdy wybiera karty, specjalizacje i trofea (domyślnie: co popadnie):
              ogien | cel | polegli | okop | kasa | wsparcie | jedna | roj. To NIE są nazwy z gry, gra takich
              nie ma; tak laboratorium sprawdza, czy z mechanik da się złożyć kilka różnych, działających talii.
     SLAWA    ile sławy ma konto (0 = nowy gracz, 700 = wszystko odblokowane)
     WYGRANE  ile wypraw konto już wygrało (0); im więcej, tym mocniejszy wróg: run.weteran()
     SILNY    mnożnik obrażeń i życia naszych (np. 1.45): bot gra gorzej od wprawnego człowieka i tak nadrabia różnicę
     POPRAWKI pokrętła battle.RB w locie: POPRAWKI="E.rate=6;DZIALA.dmg=20"
     ZIARNO   początek ciągu losowego (1); ten sam numer daje te same wyprawy
     BAZA     co bot buduje między bitwami: nic (0) | lista po przecinku, w tej kolejności (BAZA=koszary,rafineria,laboratorium);
              domyślnie losowa kolejność z ziarna, najpierw naprawy. Nazwy jak w src/baza.js.
              Wybiera tylko z trzech propozycji (run.ofertaBud), więc lista mówi, co woli, a nie co na pewno postawi.
     FRONTY   1 albo 2 — wyprawa kończy się po bossie tego frontu (szybszy pomiar)
     JEDNA    1 — tylko pierwsza bitwa każdej wyprawy
     NOWY     1 — pierwsza gra w życiu: dwa oddziały i żadnego doboru przed bitwą
     JSON     1 — na końcu wypisz surowe wyniki
   Boty są dolną granicą człowieka: pokazują RÓŻNICE między wersjami, nie trudność.
   ========================================================================= */
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SRC = path.resolve(process.env.KATALOG || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), 'src');
const ATRAPY = ['render.js', 'hud.js', 'skin.js', 'input.js', 'menu.js', 'runui.js', 'place.js', 'ordersui.js', 'scene3d.js', 'staffmap.js', 'audio.js'];   // audio.js losuje ton zależnie od zegara i psuł powtarzalność

/* Atrapa ma te same eksporty, co prawdziwy moduł; każdy jest funkcją, obiektem i niczym naraz. */
const PUSTE = `const P = new Proxy(function(){}, { get:(t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : P, apply:() => P, construct:() => P, set:() => true });\n`;
registerHooks({
  load(url, ctx, next){
    if (!url.startsWith('file:')) return next(url, ctx);
    const f = fileURLToPath(url);
    if (path.dirname(f) !== SRC) return next(url, ctx);
    if (!ATRAPY.includes(path.basename(f))) return { format:'module', source:readFileSync(f, 'utf8'), shortCircuit:true };
    const src = readFileSync(f, 'utf8'), nazwy = new Set();
    for (const m of src.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([\w$]+)/gm)) nazwy.add(m[1]);
    for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) for (const n of m[1].split(',')) if (n.trim()) nazwy.add(n.trim().split(/\s+as\s+/).pop());
    return { format:'module', source:PUSTE + [...nazwy].map(n => `export const ${n} = P;`).join('\n'), shortCircuit:true };
  },
});

/* Losowość z ziarna: dwie wersje gry da się porównać na tych samych wyprawach. */
let ziarno = 1;
export const zasiej = n => { ziarno = n >>> 0; };
Math.random = () => { ziarno = (ziarno + 0x6D2B79F5) >>> 0; let t = ziarno; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0)/4294967296; };

const pamiec = new Map();
globalThis.localStorage = { getItem:k => pamiec.has(k) ? pamiec.get(k) : null, setItem:(k, v) => pamiec.set(k, String(v)), removeItem:k => pamiec.delete(k), clear:() => pamiec.clear() };
globalThis.window = globalThis; globalThis.location = { search:'?debug' };
globalThis.document = { body:{ classList:{ add(){}, remove(){}, toggle(){} } }, documentElement:{}, getElementById:() => null };
const log = console.log; console.log = () => {};
await import(path.join(SRC, 'game.js')); await new Promise(r => setTimeout(r, 20));
console.log = log;

const F = globalThis.__front, { S, SECT } = F;
export const B = await import(path.join(SRC, 'battle.js')), W = await import(path.join(SRC, 'run.js')), C = await import(path.join(SRC, 'config.js')), BAZ = await import(path.join(SRC, 'baza.js'));
const E = process.env, BOT = E.BOT || 'gracz', DT = 0.05, MYSLI = BOT === 'gracz' || BOT === 'sredni' || BOT === 'kolej';
for (const p of (E.POPRAWKI || '').split(';').filter(Boolean)){ const [w, v] = p.split('='), k = w.split('.'); let o = k[0] in B.RB ? B.RB : { BIJE:B.BIJE, KREPA:B.KREPA, U:C.U }; while (k.length > 1) o = o[k.shift()]; if (o[k[0]] == null) throw new Error('nie ma pokrętła ' + w); o[k[0]] = JSON.parse(v); }

const TYLKO = E.TYLKO ? E.TYLKO.split(',') : null;
/* ---------------------------------- BOTY ---------------------------------- */
const daleko = u => u.zal && u.x > S.frontX + 260;      // załogi dalszych punktów stoją i nikomu nie zagrażają: człowiek też ich nie liczy
const sila = side => { let s = 0; for (const u of S.units) if (u.side === side && u.hp > 0 && !daleko(u)) s += (B.VAL[u.type] || 0)*(0.35 + 0.65*u.hp/u.maxHp)*(u.boss ? 4 : 1); return s; };
const ile = side => { const n = {}; for (const u of S.units) if (u.side === side && u.hp > 0 && !daleko(u)) n[u.type] = (n[u.type] || 0) + (B.VAL[u.type] || 0); return n; };
/* ile warta jest karta przeciw temu, co wróg ma na polu (te same tabele, co w walce) */
function wartosc(t, e, p){
  const U = C.U, all = Object.values(e).reduce((a, b) => a + b, 0) || 1; let v = 1;
  for (const k in e){ const w = e[k]/all; v += 1.2*w*(Math.min(2.2, B.BIJE[t][B.grupa(k)] || 0) - 1); v -= 0.5*w*(Math.min(2.2, B.BIJE[k][B.grupa(t)] || 0) - 1); if (B.KLADZIE) v += 0.6*w*(B.KLADZIE[t].includes(k) ? 1 : B.KLADZIE[k].includes(t) ? -1 : 0); }      // KLADZIE: wynik pojedynku, ten sam, który gracz widzi jako znak na karcie
  if (t === 'med') v = (p.inf || 0) + (p.rkt || 0) + (p.ogn || 0) > 40 && !(p.med > 20) ? 1.4 : 0.2;
  if (t === 'inf' && !(p.inf > 20)) v += 0.35;                                      // ktoś musi stać z przodu
  if ((t === 'arty' || t === 'snip') && (p[t] || 0) > 70) v -= 0.6;
  return v;
}
/* Ile kart gracz miał do wyboru w chwili, gdy wysyłał oddział: poniżej dwóch nie ma decyzji, jest klikanie w to, co się zaświeci. */
const wyb2 = { s:0, n:0 }, wyslij = i => { const w = S.kr.cards.filter(c => !B.cardBlock(c)).length, r = B.deploy(i); if (r === ''){ wyb2.s += w; wyb2.n++; } return r; };
const r0 = () => { const c = B.celWynik(); return c ? +(c.st > 0) : 0; };
let kol = 0;
/* ZDOBYTY PUNKT: działo, ogień albo nic (PUNKTY=um|spal|nic — do porównania). Gracz pali to, co wróg wykorzysta, a czego sam nie potrzebuje. */
const PKT = E.PUNKTY || (BOT === 'gracz' ? 'gracz' : BOT === 'sredni' ? 'los' : 'nic');
function punkt(K){
  const q = K.wyb && K.wyb.q; if (!q || PKT === 'nic') return; const r = sila('p')/Math.max(1, sila('e'));
  const co = PKT === 'gracz' ? (r < 0.8 || (q.kind === 'wieza' && K.sup.length < 1) ? 'spal' : S.money >= B.RB.WYBOR.um + 30 || K.wyb.t < 3 ? 'um' : '') : PKT === 'los' ? (K.wyb.t < 7 ? (Math.random() < 0.5 ? 'um' : 'spal') : '') : PKT;
  if (co === 'spal'){ B.spal(); K.nSpal = (K.nSpal || 0) + 1; } else if (co === 'um' && B.umocnij() === '') K.nUm = (K.nUm || 0) + 1;
}
function mysl(){
  const K = S.kr, u = K.cards; punkt(K);
  if (!MYSLI){
    if (K.stance !== 2) B.setStanceK(2);
    const tylko = u.findIndex(c => c.type === BOT);
    if (tylko >= 0) wyslij(tylko); else for (let i = 0; i < u.length; i++) if (wyslij((kol + i) % u.length) === ''){ kol = (kol + i + 1) % u.length; break; }
    K.sup.forEach((c, i) => { if (!B.cardBlock(c)) B.useSupport(i, c.aim ? Math.min(S.frontX + 60, C.BAS_X) : undefined, c.aim ? C.roadY(0, S.frontX + 60) : undefined); });
    return;
  }
  const e = ile('e'), p = ile('p'); if (K.plan && BOT === 'gracz') for (const t of K.plan.out) e[t] = (e[t] || 0) + (B.VAL[t] || 0)*0.8;      // gracz czyta zapowiedź rzutu, tak jak człowiek z paska
  const se = sila('e'), sp = sila('p'), L = u.map((c, i) => ({ i, c, v:wartosc(c.type, e, p) })).sort((a, b) => b.v - a.v);
  /* REZERWA: gracz nie schodzi poniżej progu odsetek bez powodu (SKNERA=0/50/100/150 — do porównania strategii). Schodzi, gdy go naciskają, gdy ma świetną kontrę albo okno na kontratak. */
  const trzyma = PL === PLANY.kasa ? B.rezMax()*50 : BOT === 'gracz' ? +(E.SKNERA || 100) : BOT === 'kolej' ? 50 : 0, nacisk = se > sp*1.15 || S.frontX < C.BASE_R + 300 || K.odwet > 0 || B.supplyK('p') < 3;
  if (BOT === 'kolej'){ for (let k = 0; k < u.length; k++){ const c = u[kol % u.length]; if (c.cd > 4){ kol++; continue; } if (wyslij(kol % u.length) === '') kol++; break; } }      // każda karta tyle samo razy: mierzy karty, nie gust bota
  else if (TYLKO){ for (const t of TYLKO){ const i = u.findIndex(c => c.type === t); if (i < 0) continue; if (!B.cardBlock(u[i])){ wyslij(i); break; } if (t === TYLKO[0] && u[i].cd < 2) break; } }
  else for (const q of L){ const wk = B.weksel(q.c), why = B.cardBlock(q.c) || (wk && !(nacisk && wk <= 30) ? 'weksel' : ''); if (!why && S.money - B.costOf(q.c) < trzyma && !nacisk && q.v < 1.7) break; if (!why){ wyslij(q.i); break; } if (q.v > 1.45 && q.c.cd <= 1.5 && S.money < B.costOf(q.c)) break; }      // na dobrą kontrę warto odłożyć
  // rozkaz: masz przewagę albo idzie na mury — naprzód; słabszy — trzymaj; rozbity — cofnij
  const r = sp/Math.max(1, se), szt = K.szt || (!B.RB.ZBIOR && K.plan && K.plan.big && K.ePulse < 4);      // od zbiórki (24.12.2026) szturm jest zapowiadany dopiero, gdy grupa rusza
  if (K.cios) B.setStanceK(K.cios.rada);                                             // cios bossa: baner mówi, co zrobić, więc robi to każdy, kto zdąży (średni bywa spóźniony)
  else if (PL === PLANY.okop && !K.boss && !(K.odwet > 0) && se > 30) B.setStanceK(r > 1.25 ? 2 : 1);          // talia okopana stoi, dopóki nie ma wyraźnej przewagi
  else if (BOT === 'sredni') B.setStanceK(r > 0.5 ? 2 : 1);
  else B.setStanceK(K.odwet > 0 || (K.boss && K.boss.open > 0) ? 2 : S.strikes.some(q => q.side === 'e' && q.kind === 'nalot' && q.t > 1) ? 0 : szt && r < 1.6 && E.ROZKAZY !== '0' ? 1 : se < 30 || r > 0.95 ? 2 : r > 0.4 || E.ROZKAZY === '0' ? 1 : 0);
  // wsparcie: tam, gdzie wróg stoi najgęściej
  let best = null, bn = 0; for (const a of S.units) if (a.side === 'e' && a.hp > 0){ let n = 0; for (const o of S.units) if (o.side === 'e' && o.hp > 0 && Math.hypot(o.x - a.x, o.y - a.y) < 80) n += B.VAL[o.type] || 0; if (n > bn){ bn = n; best = a; } }
  K.sup.forEach((c, i) => { if (B.cardBlock(c)) return;
    if (c.aim){ if (c.id === 'desant' ? S.frontX > C.BASE_R + 200 : bn > 55) best && B.useSupport(i, best.x, best.y); }
    else if (c.id === 'zryw' ? sp > 60 && S.units.some(a => a.side === 'p' && a.hp < a.maxHp*0.6) : se > 70 && sp > 50) B.useSupport(i); });
}
function awans(){
  const D = S.draft; let k = 0;
  if (BOT === 'gracz'){ const l = {}; for (const c of S.kr.cards){ const g = C.isSoldier(c.type) ? 'foot' : C.isArmored(c.type) ? 'arm' : 'veh'; l[g] = (l[g] || 0) + 1; }
    const w = a => a.n === 'Celne oko' ? 5 : a.n === 'Kontrakt' && S.kr.t < 60 ? 5.5 : a.c ? (l[a.c] || 0)*1.6 : a.n === 'Sanitariusze' ? 3 : 2; k = D.map((a, i) => [w(a), i]).sort((a, b) => b[0] - a[0])[0][1]; }
  else k = (Math.random()*D.length) | 0;
  const a = D[k]; S.draft = null; S.state = 'play'; a.f();
}

/* LINA: front (S.frontX) w ułamku drogi, co pół sekundy. Zwrot to cofnięcie albo powrót o co najmniej 12% drogi od ostatniego
   skrajnego miejsca; `rozP`, `rozE` — ile razy rozbito całą naszą i całą ich grupę (gracz 25.12.2026: „nigdy wróg nie pokonał całkowicie
   mojej grupy”); `odd` — ile razy wróg odebrał nam zdobyty punkt; `wr` — jaką część czasu front szedł w naszą stronę. */
function lina(){
  const len = C.BAS_X - C.BASE_R; let n = 0, kier = 1, skraj = 0, zwr = 0, wst = 0, cof = 0, il = 0, x0 = 0; const own = new Map(), zd = new Map(); let odd = 0, naj = 0, max = 0, bezO = 0, wsz = 0, szP = 0, szE = 0, rozP = 0, rozE = 0;
  return { krok(){ for (const u of S.units) if (u.side === 'e' && !u.boss){ const h = zd.get(u) ?? u.maxHp, d = h - Math.max(0, u.hp); if (d > 0 && u.bity > 0){ wsz += d; if (!(u.fireT > 0) && !u.krok) bezO += d; } zd.set(u, u.hp); }
      if (n++ % 10) return;
      { let p = 0, e = 0; for (const u of S.units) if (u.hp > 0 && u.type !== 'med'){ if (u.side === 'p') p++; else if (!u.zal && !u.boss) e++; }      // rozbita grupa: było co najmniej pięciu, została najwyżej jedna czwarta
        szP = Math.max(szP, p); if (szP >= 5 && p <= szP*0.25){ rozP++; szP = p; } szE = Math.max(szE, e); if (szE >= 5 && e <= szE*0.25){ rozE++; szE = e; } } const x = clampU((S.frontX - C.BASE_R)/len); il++; if (x < x0 - 0.002) cof++; x0 = x;
      if (kier > 0){ if (x > skraj) skraj = x; else if (skraj - x > 0.12){ zwr++; kier = -1; naj = Math.max(naj, skraj - x); skraj = x; } } else { if (x < skraj) { naj = Math.max(naj, max - x); skraj = x; } else if (x - skraj > 0.12){ zwr++; kier = 1; skraj = x; } }
      max = Math.max(max, x); for (const q of SECT){ const o = own.get(q); if (o === 1 && q.own !== 1 && !q.spal) odd++; own.set(q, q.own); } },
    wynik:() => ({ zwr, odd, naj, cof:cof/Math.max(1, il), bezO:bezO/Math.max(1, wsz), rozP, rozE }) }; }
const clampU = x => Math.max(0, Math.min(1, x));

/* --------------------------------- BITWA ---------------------------------- */
export function bitwa(n){
  const f = W.trofMods(), sp = W.spec(n); if (W.R.curse){ sp.depth += 2.5; W.R.curse = 0; }
  const K = F.startRunBattle(W.mission(n), sp, W.deck(), f.m, f.f, W.R.hp, W.R.max), h0 = W.R.hp;
  if (+E.SILNY) B.addMods({ dmg:+E.SILNY, hp:+E.SILNY });
  let t = 0, m = 0, rozk = 0, st = K.stance, szczyt = 0, wyb = 0, pel = 0, ile = 0, rez = 0, ludzi = 0, na30 = null; const L0 = lina();
  while (S.state === 'play' || S.state === 'draft'){
    if (S.state === 'draft') awans();
    if (K.picks > 0 && !K.endT){ B.openAwans(); awans(); }
    if ((m -= DT) <= 0){ m = BOT === 'gracz' ? 0.6 : BOT === 'sredni' ? 1.8 : 0.8; if (!K.endT) mysl(); if (K.stance !== st){ st = K.stance; rozk++; } szczyt = Math.max(szczyt, B.supplyK('p')); }
    if (S.state === 'play'){ const w = K.cards.filter(c => !B.cardBlock(c)).length; ile++; wyb += w > 1; rez += B.rezK()/B.RB.REZ.max; ludzi += S.units.length; if (na30 == null && K.t >= 30) na30 = S.units.length; pel += B.supplyK('p') >= B.capK(); }
    F.update(DT); t += DT; L0.krok(); if (t > 900) break;
  }
  const uz = {}; for (const c of K.cards) uz[c.type] = c.used;
  return { win:S.state === 'win', t:K.t, hp:Math.max(0, S.hq.hp), dhp:h0 - Math.max(0, S.hq.hp), K, aw:K.lvl, rozk, szczyt, uz, last:!!K.last, sent:K.sent, wyb:wyb/ile, pel:pel/ile, rez:rez/ile, ludzi:ludzi/ile, na30, cap:B.capK(), ...L0.wynik() };
}

/* --------------------------------- WYPRAWA -------------------------------- */
const RNG = L => L[(Math.random()*L.length) | 0];
/* PLANY: co z puli kart, dróg i trofeów ciągnie w jedną stronę. Tylko do pomiaru. */
const PLANY = {
  ogien:    { k:['ogn', 'inf', 'arty', 'lazik', 'napalm'], s:{ inf:1, ogn:1, arty:1, lazik:2 }, t:['zarzewie', 'termit', 'amunicja', 'lancuch'] },
  cel:      { k:['snip', 'rkt', 'arty', 'heli', 'nalot'], s:{ rkt:1, snip:1, arty:2, heli:1 }, t:['odlamki', 'mapy', 'lowca', 'amunicja'] },
  polegli:  { k:['inf', 'ogn', 'med', 'tank', 'desant'], s:{ inf:2, ogn:2, med:2, tank:2 }, t:['krew', 'ostatni', 'powrot', 'gwardia', 'helmy', 'koszary'] },
  okop:     { k:['tank', 'kolos', 'med', 'snip', 'oslona'], s:{ tank:1, kolos:1, med:1, snip:1 }, t:['okop', 'plyty', 'musztra', 'rozpacz', 'miny', 'naprawa', 'schron'] },
  kasa:     { k:['lazik', 'snip', 'tank', 'zrzut'], s:{ lazik:1, snip:2 }, t:['kapital', 'skarbiec', 'bank', 'lupy', 'chorag', 'busola', 'krew'] },
  wsparcie: { k:['nalot', 'ostrzal', 'impuls', 'napalm', 'snip', 'rkt'], s:{ snip:2, rkt:2 }, t:['echo', 'radio', 'mapy', 'gotowe', 'przewod'] },
  stany:    { k:['ogn', 'rkt', 'snip', 'inf', 'arty', 'heli', 'napalm'], s:{ inf:1, ogn:1, rkt:1, snip:1, arty:1, heli:1 }, t:['termit', 'odlamki', 'zarzewie', 'lancuch', 'amunicja'] },      // dwa różne stany na jednym celu (RB.KOMBO)
  jedna:    { k:['inf', 'heli', 'rkt'], s:{ inf:2, heli:2, rkt:1 }, t:['tasma', 'tryby', 'polityka', 'trzeci', 'bank'] },
};
const BYLE = E.WYBORY === 'los';                 // ta sama gra na polu, ale karty, trofea i skład wybierane rzutem monetą: ile waży sama talia
const PL = PLANY[E.PLAN] || null, wPlanie = (L, id) => PL && L.includes(id) ? 1 : 0;
function drogi(){ while (W.R.spec && W.R.spec.length){ const id = W.R.spec[0]; W.wezDroge(PL && PL.s[id] ? PL.s[id] : 1 + (Math.random()*2 | 0)); } }
const trofeum = L => PL ? [...L].sort((a, b) => wPlanie(PL.t, b) - wPlanie(PL.t, a))[0] : RNG(L);
// za wolny żołd szuka dalej, gdy żadna propozycja nie pasuje do planu (gracz klikałby „Losuj od nowa”)
function szukaj(r){ if (!PL || !MYSLI) return; for (let g = 0; g < 3; g++){ const t = r.trof && r.trof.length, ok = t ? r.trof.some(id => wPlanie(PL.t, id)) : r.cards.some(id => wPlanie(PL.k, id)); if (ok || W.R.gold < W.cenaLosu() + 15 || !W.przelosuj()) return; } }
function sklad(){                              // bot-gracz bierze do składu najwyższe poziomy, z piechotą i czymś na pancerz
  if (!MYSLI) return;
  const R = W.R, u = R.cards.filter(c => W.CARDS[c.id].kind === 'unit'), v = c => (TYLKO && TYLKO.includes(c.id) ? 99 : 0) + c.lvl*2 + W.CARDS[c.id].rar*0.5 + (c.id === 'inf' ? 3 : c.id === 'rkt' ? 2 : 0) + (c.id === 'arty' ? -1 : 0);
  if (BYLE){ const los = L => [...L].sort(() => Math.random() - 0.5); if (R.u.length < R.slotU || Math.random() < 0.3) R.u = los(u).slice(0, R.slotU).map(c => c.id); return; }
  if (PL){ const v0 = v, vp = c => v0(c) + 4*wPlanie(PL.k, c.id); R.u = u.sort((a, b) => vp(b) - vp(a)).slice(0, R.slotU).map(c => c.id); R.s = R.cards.filter(c => W.CARDS[c.id].kind === 'sup').sort((a, b) => b.lvl - a.lvl + 3*(wPlanie(PL.k, b.id) - wPlanie(PL.k, a.id))).slice(0, R.slotS).map(c => c.id); return; }
  R.u = u.sort((a, b) => v(b) - v(a)).slice(0, R.slotU).map(c => c.id);
  R.s = R.cards.filter(c => W.CARDS[c.id].kind === 'sup').sort((a, b) => b.lvl - a.lvl).slice(0, R.slotS).map(c => c.id);
}
function karta(L){ if (!L.length) return null; if (!MYSLI || BYLE) return RNG(L);
  // bez niczego, co „Bije pojazdy”, bierze najpierw to: mapa mówi, że jadą czołgi. Czyta z tabeli gry, tak jak gracz z karty; dawna lista
  // miała tu czołg i kolosa, więc korpus pancerny brał rakietowca w 5 wyprawach na 47 i ginął na bossie, w którego czołg nie strzela
  const PANC = Object.keys(B.BIJE).filter(t => B.BIJE[t].p >= 1.5), goly = !W.R.u.some(id => PANC.includes(id));
  const v = id => { const c = W.cardOf(id), w = W.R.u.includes(id) || W.R.s.includes(id); return (goly && PANC.includes(id) ? id === 'rkt' ? 4 : 3 : 0) + 2.5*wPlanie(PL ? PL.k : [], id) + (c ? (w ? 3 : 1) : W.CARDS[id].kind === 'sup' && W.R.s.length < W.R.slotS ? 4 : W.R.u.length < W.R.slotU ? 3.5 : 1.4) + W.CARDS[id].rar*0.3; };
  return [...L].sort((a, b) => v(b) - v(a))[0]; }
/* BAZA: naprawy, potem budowa z listy (nowy budynek, a gdy lista stoi, poziomy II w tej samej kolejności). */
let lista = [];
function buduj(){ if (!W.BAZA || E.BAZA === '0' || E.BAZA === 'nic') return;
  for (const id of lista) if (W.wGruzach(id)) W.buduj(id);
  for (const cel of [1, 2]) for (const id of lista) if (W.stoi(id) < cel && !W.wGruzach(id)){ const why = W.czemuNie(id); if (!why) W.buduj(id); else if (!why.startsWith('Brakuje')) continue; if (W.R.wydane) W.wezWydane(karta(W.R.wydane.L)); return; }
}
let dni = 0; const D0 = Date; if (E.ROZKAZ) globalThis.Date = class extends D0 { constructor(...a){ if (a.length) super(...a); else super(D0.now() + dni*864e5); } };
export function wyprawa(seed, o = {}){
  zasiej(seed*7919); pamiec.clear(); if (+E.SLAWA) pamiec.set('front.wyprawa.meta', JSON.stringify({ fame:+E.SLAWA, runs:3, wins:+E.WYGRANE || 0, best:0 }));
  // konto bez sławy to nowy gracz: jego pierwsza wyprawa zaczyna się bez doboru, tak jak w grze
  if (E.ROZKAZ){ dni = seed; W.newRozkaz(); } else W.newWyprawa(E.KORPUS || 'piechota', E.NOWY === '1'); const out = { seed, bitwy:[], win:false }; lista = W.BAZA ? E.BAZA && E.BAZA !== '0' ? [...E.BAZA.split(','), ...Object.keys(W.BAZA).filter(id => !E.BAZA.split(',').includes(id))] : W.shuffle(Object.keys(W.BAZA)) : [];
  if (TYLKO) TYLKO.forEach((t, i) => { const c = W.cardOf(t) || W.gainCard(t); if (!i){ c.lvl = Math.max(2, c.lvl); if (!c.sp) c.sp = 1; } const b = BAZ.zBudynku(t); if (b && !W.R.baza[b]) W.R.baza[b] = { l:1, z:0 }; });
  while (W.dobor()) W.wezDobor(karta(W.dobor())); drogi(); if (W.R.bud) buduj();
  for (let g = 0; g < 60; g++){
    const R = W.R, L = W.reachable(); if (!L.length) break;
    const kind = q => R.map[q[0]][q[1]].kind, k = R.hp/R.max;
    let q; if (MYSLI){ const nag = q => { const g = PL && W.zapowiedz(R.map[q[0]][q[1]]); return g ? 1.6*(g.t ? wPlanie(PL.t, g.t) : wPlanie(PL.k, g.c)) : 0; }, w = q => nag(q) + ({ elita:k > 0.6 ? 4 : 0, walka:2.5, obrona:2.2, los:2.6, sklep:R.gold > 60 ? 4 : 1.5, warsztat:k < 0.7 ? 5 : 3, boss:1 })[kind(q)] + Math.random()*0.3; q = L.sort((a, b) => w(b) - w(a))[0]; } else q = RNG(L);
    const n = W.go(...q), act = R.act;
    if (W.isFight(n.kind)){
      sklad(); const b = bitwa(n);
      out.bitwy.push({ act, c:n.c, kind:n.kind, doc:n.doc, affix:n.affix, win:b.win, t:b.t, hp:b.hp, dhp:b.dhp, aw:b.aw, rozk:b.rozk, szczyt:b.szczyt, uz:b.uz, kills:b.K.kills, zb:(b.K.zburz || []).length, bud:W.R.baza ? Object.keys(W.R.baza).length : 0, pw:Object.values(W.R.baza || {}).reduce((a, x) => a + x.l, 0), wr:(b.K.wb || new Set()).size, cap:b.cap, zl:R.gold, zwr:b.zwr, odd:b.odd, naj:b.naj, bezO:b.bezO, rozP:b.rozP, rozE:b.rozE, ku:b.K.kuN || 0, last:b.last, sent:b.sent, wyb:b.wyb, pel:b.pel, cel:n.cel && n.cel.id, celOk:b.win && r0(b), odp:b.K.odparte, ods:b.K.boss ? b.K.boss.ile || 0 : 0, rez:b.rez, ludzi:b.ludzi, na30:b.na30 });
      if (!b.win) break;
      n.done = true; const r = W.winFight(n, b.hp, b.K);
      if (o.jedna || E.JEDNA) { out.win = true; break; }
      if (n.kind === 'boss' && (W.ostatni() || +E.FRONTY === R.act + 1)){ out.win = true; break; }
      if (r.trof && r.trof.length){ szukaj(r); W.gainTrof(trofeum(r.trof)); r.trof = null; } szukaj(r); const id = karta(r.cards); if (id) W.gainCard(id); drogi();
      R.reward = null; buduj(); drogi(); if (n.kind === 'boss') W.nextAct();
    } else {
      if (n.kind === 'sklep'){ const s = W.openShop(); if (MYSLI){ if (k < 0.5) W.buy('fix'); const po = (L, K) => L.map((it, i) => i).sort((a, b) => wPlanie(K, L[b].id) - wPlanie(K, L[a].id)); po(s.trof, PL ? PL.t : []).forEach(i => W.buy('trof', i)); po(s.cards, PL ? PL.k : []).forEach(i => W.buy('cards', i)); } else { W.buy(RNG(['cards', 'trof']), 0); } R.shop = null; }
      else if (n.kind === 'warsztat'){ const c = R.cards.filter(c => c.lvl < (W.maxPoz ? W.maxPoz() : 3) && R.u.includes(c.id)); if (k < 0.65 || !c.length) W.heal(0.35); else W.gainCard(RNG(c).id); }
      else { const l = W.losFor(n), L = l.o.filter(o => !o.c || o.c()); L.length && W.losuj(l, l.o.indexOf(RNG(L))); }
      drogi(); n.done = true;
    }
    W.save();
  }
  out.trof = [...W.R.trof]; out.baza = W.R.baza; out.zloto = W.R.gold; out.cards = W.R.cards.map(c => c.id + c.lvl); return out;
}

/* --------------------------------- RAPORT --------------------------------- */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  const N = +(E.RUNS || 8), z0 = +(E.ZIARNO || 1), T0 = Date.now(), all = []; for (let i = 0; i < N; i++) all.push(wyprawa(z0 + i));
  const sr = L => L.length ? L.reduce((a, b) => a + b, 0)/L.length : 0, mm = s => Math.floor(s/60) + ':' + String(Math.round(s) % 60).padStart(2, '0'), pr = x => Math.round(100*x) + '%';
  const bs = all.flatMap(r => r.bitwy), wyg = all.filter(r => r.win).length;
  log(`BOT ${BOT} · ${E.ROZKAZ ? 'ROZKAZ DNIA' : 'korpus ' + (E.KORPUS || 'piechota')} · sława ${E.SLAWA || 0} · ${N} wypraw · ${((Date.now() - T0)/1000).toFixed(0)} s liczenia`);
  log(`wygrane wyprawy ${wyg}/${N} (${pr(wyg/N)}) · bitew na wyprawę ${sr(all.map(r => r.bitwy.length)).toFixed(1)} · walki na wyprawę ${mm(sr(all.map(r => sr(r.bitwy.map(b => b.t))*r.bitwy.length)))}`);
  const mn = bs.reduce((a, b) => a + b.t, 0)/60; log(`tempo: ${(bs.reduce((a, b) => a + b.sent, 0)/mn).toFixed(1)} kart na minutę · do wyboru przy wysyłaniu śr. ${(wyb2.s/Math.max(1, wyb2.n)).toFixed(1)} karty · wybór z co najmniej dwóch kart ${pr(sr(bs.map(b => b.wyb)))} czasu · pełny limit wojska ${pr(sr(bs.map(b => b.pel)))} czasu`);
  log(`tłok: średnio ${sr(bs.map(b => b.ludzi)).toFixed(0)} jednostek na polu, po 30 s ${sr(bs.filter(b => b.na30 != null).map(b => b.na30)).toFixed(0)}`);
  { const L = bs.filter(b => b.kind === 'walka' || b.kind === 'elita'); log(`lina (bitwy o bastion): zwrotów frontu ${sr(L.map(b => b.zwr)).toFixed(1)} · najdłuższe cofnięcie ${pr(sr(L.map(b => b.naj)))} drogi · punkty stracone po zdobyciu ${sr(L.map(b => b.odd)).toFixed(2)} · bitew bez żadnego cofnięcia ${pr(sr(L.map(b => +(b.zwr === 0))))} · obrażenia wroga, który stał i nie strzelał ${pr(sr(L.map(b => b.bezO)))}`);
    log(`rozbite grupy na bitwę: nasza ${sr(L.map(b => b.rozP)).toFixed(2)} (choć raz w ${pr(sr(L.map(b => +(b.rozP > 0))))} bitew) · ich ${sr(L.map(b => b.rozE)).toFixed(2)} · kontruderzeń ${sr(L.map(b => b.ku)).toFixed(2)}`); }
  log(' akt/kolumna    bitew  wygrane  czas   sztab−  awanse  rozkazy');
  for (let a = 0; a < 3; a++) for (let c = 0; c < 6; c++){ const L = bs.filter(b => b.act === a && b.c === c); if (!L.length) continue;
    log(`  ${a + 1}.${c === 5 ? 'BOSS' : c + 1 + '   '}         ${String(L.length).padStart(3)}    ${pr(sr(L.map(b => +b.win))).padStart(4)}   ${mm(sr(L.map(b => b.t)))}   ${String(Math.round(sr(L.map(b => b.dhp)))).padStart(4)}    ${sr(L.map(b => b.aw)).toFixed(1)}     ${sr(L.map(b => b.rozk)).toFixed(1)}`); }
  log(`rezerwa pełna średnio w ${pr(sr(bs.map(b => b.rez)))} · odparte szturmy ${sr(bs.map(b => b.odp)).toFixed(2)} na bitwę · boss odsłonięty ${sr(bs.filter(b => b.kind === 'boss').map(b => b.ods)).toFixed(1)}×`);
  { const G = {}; for (const b of bs) if (b.cel) (G[b.cel] ||= []).push(b.celOk); log('cele dodatkowe: ' + Object.entries(G).map(([k, L]) => `${k} ${pr(sr(L))} z ${L.length}`).join(' · ')); }
  if (bs.some(b => b.cap)) for (let a = 0; a < 3; a++){ const L = bs.filter(b => b.act === a); if (L.length) log(`baza, front ${a + 1}: budynków ${sr(L.map(b => b.bud)).toFixed(1)} (poziomów ${sr(L.map(b => b.pw)).toFixed(1)}) · zburzonych na bitwę ${sr(L.map(b => b.zb)).toFixed(2)} · limit pola ${sr(L.map(b => b.cap)).toFixed(1)} · budynków wroga ${sr(L.map(b => b.wr)).toFixed(1)} · żołd przed bitwą ${sr(L.map(b => b.zl)).toFixed(0)} · tłok ${sr(L.map(b => b.ludzi)).toFixed(0)}`); }
  const gr = (tyt, k) => { const G = {}; for (const b of bs){ const x = k(b); (G[x] ||= []).push(b); } log(tyt + ': ' + Object.entries(G).map(([x, L]) => `${x} ${pr(sr(L.map(b => +b.win)))} z ${L.length} (−${Math.round(sr(L.map(b => b.dhp)))})`).join(' · ')); };
  gr('rodzaj', b => b.kind); gr('styl', b => b.doc);
  const uz = {}; for (const b of bs) for (const t in b.uz) uz[t] = (uz[t] || 0) + b.uz[t]; const s = Object.values(uz).reduce((a, b) => a + b, 0); log('użycie kart: ' + Object.entries(uz).sort((a, b) => b[1] - a[1]).map(([t, n]) => t + ' ' + pr(n/s)).join(' · '));
  if (E.JSON) log(JSON.stringify(all));
}
