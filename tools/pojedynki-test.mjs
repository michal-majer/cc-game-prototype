/* =========================================================================
   FRONT — pojedynki 1 na 1: czy między jednostkami jest uczciwy papier, kamień, nożyce.

   Każda jednostka z każdą, na prawdziwej symulacji (sim.js), po obu stronach pola.
   Nie ma punktów, dział, wsparcia ani rozkazów: dwóch przeciwników rusza na siebie
   z drogi i walczy do końca. Wynik pary to średnia z obu ustawień (A nasze, B wroga
   i odwrotnie), a obok widać, ile te dwa ustawienia się różnią.

     node tools/pojedynki-test.mjs                 # wyprawa, 40 starć na ustawienie
     N=100 node tools/pojedynki-test.mjs
     TRYB=wojna node tools/pojedynki-test.mjs      # gra dowolna: sześć jednostek bez mnożników wyprawy
     PARA="tank rkt" node tools/pojedynki-test.mjs # jedna para, z czasem i stratami
     SCISLE=1 …                                    # kod wyjścia 1, gdy zasady niżej są złamane
     POZIOM=2.5 …                                  # obie strony tyle razy mocniejsze (karty na III, wróg w głębi): układ ma być ten sam, co na I
     POPRAWKI="BIJE.inf.p=0.6;BAZA.hp:tank=1.1"    # pokrętła w locie (BIJE, BAZA, BRON, KREPA)

   ========================================================================= */
const E = process.env, log = console.log, WOJNA = E.TRYB === 'wojna', POPR = E.POPRAWKI || ''; delete process.env.POPRAWKI;
const { zasiej, W, B, C } = await import('./wyprawa-test.mjs');
const F = globalThis.__front, { S, SECT } = F, N = +(E.N || 40), DT = 0.05, MAX = 120, START = +(E.START || 420), POZ = +(E.POZIOM || 1);
for (const p of POPR.split(';').filter(Boolean)){ const [w, v] = p.split('='), k = w.split('.'), R = { BIJE:B.BIJE, KREPA:B.KREPA, BAZA:B.RB.BAZA, BRON:B.RB.BRON, U:C.U }; let o = k[0] in R ? R : B.RB; while (k.length > 1) o = o[k.shift()]; o[k[0]] = JSON.parse(v); }

export const WALCZY = WOJNA ? ['inf', 'rkt', 'lazik', 'tank', 'arty', 'kolos'] : ['inf', 'rkt', 'ogn', 'snip', 'lazik', 'tank', 'arty', 'kolos', 'heli'];
export const CENA = WOJNA ? null : Object.fromEntries(WALCZY.map(t => [t, W.CARDS[t].cost]));

let mis = null, spec = null;
function arena(){
  if (!mis){ zasiej(1); W.newWyprawa('piechota'); const n = W.R.map[0].find(q => W.isFight(q.kind)); n.ter = 'trakt'; mis = W.mission(n); spec = { ...W.spec(n), depth:0, cel:null, affix:null }; }
  const K = F.startRunBattle(mis, spec, { u:[], s:[] }, {}, {}, 1000, 1000);
  if (WOJNA) C.resetTables();                                                      // battle.uzbroj zmienia zasięgi; tu mają być zwykłe
  S.units.length = 0; S.projs.length = 0; for (const q of SECT){ q.spal = 1; q.own = 0; }
  S.bastion.target = false; K.eHp = K.eDmg = 1; K.nauka = true;         // nauka bez wysłanej karty: dowódca, działa i punkty śpią
  if (WOJNA) S.kr = null, S.ready = true;
}
/* nasi, ich — listy typów; zwraca { p, e, t }: ile zdrowia (0..1 na jednostkę) zostało każdej stronie */
export function starcie(nasi, ich, ziarno, moc = 1){                               // moc: o ile silniejszy (zdrowie, a ogień trochę mniej) jest wróg
  zasiej(ziarno); arena(); if (S.kr){ S.kr.eHp = moc*POZ; S.kr.eDmg = moc**0.62*POZ; } const x0 = C.BASE_R + (WOJNA ? 700 : 900), y = x => C.roadY(0, x);
  const kol = (L, side) => L.map((t, i) => { const x = x0 + (side === 'p' ? -1 : 1)*(START/2 + ((i/3) | 0)*30), u = F.spawn(t, side, x, y(x) + ((i % 3) - (Math.min(L.length, 3) - 1)/2)*34, 0, null, side === 'p' ? POZ : 1); u.slot = 0; u.formD = 0; if (side === 'e') u.nat = 1; return u; });      // nat: wróg dostał rozkaz ataku, inaczej stałby na zbiórce (battle.dowodca)
  const P = kol(nasi, 'p'), Q = kol(ich, 'e'); if (Math.random() < 0.5) S.units.reverse();      // kto pierwszy na liście, ten ma o jeden krok więcej; w grze kolejność jest przypadkowa
  const z = L => L.reduce((s, u) => s + Math.max(0, u.hp)/u.maxHp, 0); let t = 0;
  while (t < MAX && z(P) > 0 && z(Q) > 0){ F.update(DT); t += DT; if (S.state !== 'play') S.state = 'play'; }
  return { p:z(P), e:z(Q), t };
}
const bije = t => WOJNA ? null : B.BIJE[t];
/* A kontra B z obu stron pola */
export function para(a, b, n = N, moc = 1){                                       // moc > 1: B jest silniejszy
  const r = { a, b, win:0, zap:0, zdA:0, zdB:0, t:0, jako:[0, 0], rem:0 };
  for (let i = 0; i < n; i++) for (const s of [0, 1]){
    const w = s ? starcie([b], [a], 1000 + i*7919 + 13, 1/moc) : starcie([a], [b], 1000 + i*7919, moc), A = s ? w.e : w.p, Z = s ? w.p : w.e;
    const k = A > 0 && Z > 0 ? 0.5 : A > 0 ? 1 : Z > 0 ? 0 : 0.5; if (A > 0 && Z > 0) r.rem++;
    r.win += k; r.jako[s] += k; r.zap += A - Z; r.zdA += A; r.zdB += Z; r.t += w.t; }
  r.win /= 2*n; r.zap /= 2*n; r.zdA /= 2*n; r.zdB /= 2*n; r.t /= 2*n; r.jako = r.jako.map(x => x/n); r.rem /= 2*n; return r;
}

/* UKŁAD, którego pilnujemy, stoi w grze (battle.KLADZIE): z niego biorą się znaki na kartach i kontry dowódcy wroga. */
export const UKLAD = B.KLADZIE || {};

if (process.argv[1] && process.argv[1].endsWith('pojedynki-test.mjs')){
  const pr = x => Math.round(100*x) + '%', pad = (s, n) => String(s).padStart(n), zn = x => (x > 0 ? '+' : '') + Math.round(x);
  if (E.PARA){ const [a, b] = E.PARA.split(' '), r = para(a, b); log(`${a} — ${b}: wygrywa ${pr(r.win)} (nasz ${pr(r.jako[0])}, wrogi ${pr(r.jako[1])}), zapas ${zn(100*r.zap)}, ${r.t.toFixed(1)} s, bez rozstrzygnięcia ${pr(r.rem)}`); process.exit(0); }
  const T = {}, zle = []; for (const a of WALCZY) T[a] = {};
  for (let i = 0; i < WALCZY.length; i++) for (let j = i; j < WALCZY.length; j++){ const a = WALCZY[i], b = WALCZY[j], r = para(a, b); T[a][b] = r; if (i !== j) T[b][a] = { ...r, a:b, b:a, win:1 - r.win, zap:-r.zap, zdA:r.zdB, zdB:r.zdA, jako:[1 - r.jako[1], 1 - r.jako[0]] }; }
  const tab = (tyt, f) => { log('\n' + tyt); log('        ' + WALCZY.map(t => pad(t, 7)).join('')); for (const a of WALCZY) log(pad(a, 7) + ' ' + WALCZY.map(b => pad(f(T[a][b], a, b), 7)).join('')); };
  tab('WYGRANE wiersza (średnia z obu stron pola)', r => pr(r.win)); tab('ZAPAS: ile zdrowia zostaje zwycięzcy', r => zn(100*r.zap)); tab('CZAS w sekundach', r => r.t.toFixed(0)); tab('RÓŻNICA STRON: o ile częściej wygrywa wiersz, gdy jest nasz, a nie wroga', r => zn(100*(r.jako[0] - r.jako[1])));
  log('\nBILANS (w nawiasie cena; kredyty: ile średnio zabiera minus ile traci w jednym starciu, zero to uczciwa cena):');
  for (const a of WALCZY){ const L = WALCZY.filter(b => b !== a), w = L.filter(b => T[a][b].win >= 0.75), p = L.filter(b => T[a][b].win <= 0.25), r = L.filter(b => !w.includes(b) && !p.includes(b));
    const kr = CENA ? L.reduce((s, b) => s + (1 - T[a][b].zdB)*CENA[b] - (1 - T[a][b].zdA)*CENA[a], 0)/L.length : 0;
    log(`${pad(a, 7)}${CENA ? ' (' + CENA[a] + ') ' + pad(zn(kr), 4) + ' kr.' : ''}  bije ${w.length}: ${w.join(' ') || '—'} · ginie od ${p.length}: ${p.join(' ') || '—'}${r.length ? ' · na styk: ' + r.join(' ') : ''}`); }
  if (!WOJNA){
    /* W GRUPIE: trzech na trzech i trzech na trzech lepszych o ćwierć */
    const n = Math.max(4, N >> 2), G = []; for (const a in UKLAD) for (const b of UKLAD[a]){ let g = 0, m = 0; for (let i = 0; i < n; i++){ const r = i % 2 ? starcie([b, b, b], [a, a, a], 500 + i*331) : starcie([a, a, a], [b, b, b], 500 + i*331), z = i % 2 ? r.e - r.p : r.p - r.e; g += z > 0; } m = para(a, b, n, 1.15).win; G.push({ a, b, g:g/n, m }); }
    log('\nW GRUPIE 3 na 3 kontra zawodzi (poniżej 75%): ' + (G.filter(x => x.g < 0.75).map(x => `${x.a}>${x.b} ${pr(x.g)}`).join(' · ') || 'nigdzie')); log('Gdy rywal jest o 15% silniejszy, kontra zawodzi: ' + (G.filter(x => x.m < 0.75).map(x => `${x.a}>${x.b} ${pr(x.m)}`).join(' · ') || 'nigdzie'));
    /* MEDYK sam nie strzela, więc mierzy się go w parze: dwóch i medyk przeciw trzem takim samym, z obu stron */
    log('\nMEDYK: dwóch strzelców i medyk przeciw trzem strzelcom: ' + ['inf', 'rkt', 'ogn', 'snip'].map(t => { let w = 0; for (let i = 0; i < n; i++){ const r = i % 2 ? starcie([t, t, t], [t, t, 'med'], 900 + i*331) : starcie([t, t, 'med'], [t, t, t], 900 + i*331); w += (i % 2 ? r.e - r.p : r.p - r.e) > 0; } return `${t} ${pr(w/n)}`; }).join(' · '));
    for (const a in UKLAD) for (const b of UKLAD[a]){ const r = T[a][b]; if (Math.min(...r.jako) < 0.75) zle.push(`${a} ma bić ${b}, a wygrywa ${pr(r.win)}`); }
    for (const a of WALCZY){ const r = T[a][a]; if (Math.abs(r.win - 0.5) > 0.25) zle.push(`${a} przeciw takiemu samemu: ${pr(r.win)} zamiast połowy`); }
    log('\n' + (zle.length ? 'ZŁAMANY UKŁAD:\n  ' + zle.join('\n  ') : 'UKŁAD CAŁY: każda z 36 par rozstrzyga się tak, jak ma, po obu stronach pola.')); if (E.SCISLE && zle.length) process.exit(1);
  }
}
