/* =========================================================================
   FRONT — ile daje ZGRANIE talii (laboratorium wyprawy).

   Te same karty na tych samych poziomach, tyle samo trofeów i te same bitwy. Raz drogi
   i trofea pasują do siebie, raz są wylosowane. Różnica to wartość samego pomysłu, bez
   siły kart, która w całych wyprawach (wyprawa-test, PLAN=…) wszystko zasłania.

     node tools/zgranie-test.mjs                       # wszystkie talie po 24 bitwy, głębokość 15
     TALIA=stany N=48 GLEB=17 node tools/zgranie-test.mjs
     POPRAWKI="KOMBO.2=2.5" …                          # jak w wyprawa-test
     BEZ=trof (nikt nie ma trofeów: liczą się same drogi) · BEZ=drogi (te same losowe drogi: liczą się same trofea)
   Gra tych nazw nie zna i graczowi ich nie pokazuje.
   ========================================================================= */
const E = process.env, N = +(E.N || 24), GL = +(E.GLEB || 15); E.BOT ||= 'gracz';
const { bitwa, zasiej, W } = await import('./wyprawa-test.mjs');
const TALIE = {
  stany:    { k:{ tank:2, ogn:3, rkt:3, snip:2, inf:2, napalm:2 },   s:{ tank:1, ogn:1, rkt:1, snip:1, inf:1 },  t:['termit', 'odlamki', 'zarzewie', 'lancuch'] },
  ogien:    { k:{ lazik:3, ogn:3, arty:2, tank:2, inf:2, napalm:2 }, s:{ lazik:2, ogn:1, arty:1, tank:1, inf:1 }, t:['termit', 'zarzewie', 'amunicja', 'lancuch'] },
  cel:      { k:{ arty:3, snip:3, heli:2, tank:2, inf:2, nalot:2 },  s:{ arty:2, snip:1, heli:1, tank:1, inf:1 }, t:['odlamki', 'mapy', 'lowca', 'amunicja'] },
  polegli:  { k:{ inf:3, ogn:3, med:2, tank:2, rkt:2, desant:2 },    s:{ inf:2, ogn:2, med:2, tank:2, rkt:1 },    t:['krew', 'ostatni', 'powrot', 'gwardia'] },
  okop:     { k:{ tank:3, med:3, kolos:2, snip:2, rkt:2, oslona:2 }, s:{ tank:1, med:1, kolos:1, snip:1, rkt:1 }, t:['okop', 'plyty', 'musztra', 'rozpacz'] },
  wsparcie: { k:{ snip:3, rkt:3, tank:2, inf:2, ogn:2, nalot:3 },    s:{ snip:2, rkt:2, tank:1, inf:1, ogn:1 },   t:['echo', 'radio', 'mapy', 'przewod'] },
  kasa:     { k:{ lazik:3, snip:2, tank:3, rkt:2, inf:2, zrzut:2 },  s:{ lazik:1, snip:2, tank:1, rkt:1, inf:1 }, t:['kapital', 'skarbiec', 'bank', 'lupy'] },
};
const DOC = Object.keys(W.STYLE), TR = Object.keys(W.TROF), sr = L => L.reduce((a, b) => a + b, 0)/(L.length || 1);
const graj = (T, i, zgrana) => { const dr = zgrana && E.BEZ !== 'drogi', tr = E.BEZ !== 'trof';
  zasiej(+(E.ZIARNO || 1)*100003 + i*7919); W.newWyprawa('piechota'); const R = W.R, id = Object.keys(T.k); R.act = Math.min(2, (GL/6) | 0);
  R.u = id.filter(k => W.CARDS[k].kind === 'unit'); R.s = id.filter(k => W.CARDS[k].kind === 'sup');
  R.cards = id.map(k => ({ id:k, lvl:T.k[k], sp:W.SPEC[k] ? dr ? T.s[k] : 1 + (Math.random()*2 | 0) : 0 })); R.trof = !tr ? [] : zgrana ? [...T.t] : W.shuffle(TR).slice(0, T.t.length);
  const n = { kind:E.RODZAJ || 'walka', c:GL % 6, r:0, to:[], depth:GL, doc:DOC[i % DOC.length], T:125, flags:W.shuffle(['sztab', 'sklad', 'wieza', 'bateria', 'most']).slice(0, 4) };
  R.map = [[n]]; R.at = [0, 0]; zasiej(+(E.ZIARNO || 1)*77003 + i*104729); const b = bitwa(n); return { w:+b.win, s:b.win ? Math.min(1000, b.dhp) : 1000 };
};
for (const t of E.TALIA ? E.TALIA.split(' ') : Object.keys(TALIE)){
  const A = [], B = []; for (let i = 0; i < N; i++){ A.push(graj(TALIE[t], i, true)); B.push(graj(TALIE[t], i, false)); }
  const d = A.map((a, i) => B[i].s - a.s), m = sr(d), e = Math.sqrt(sr(d.map(x => (x - m)**2))/N);
  console.log(t.padEnd(9), 'zgrana: wygrane', Math.round(100*sr(A.map(x => x.w))) + '%, strata', String(Math.round(sr(A.map(x => x.s)))).padStart(4), '| przypadkowa:', Math.round(100*sr(B.map(x => x.w))) + '%, strata', String(Math.round(sr(B.map(x => x.s)))).padStart(4), '| zgranie warte', Math.round(m), '±', Math.round(e));
}
