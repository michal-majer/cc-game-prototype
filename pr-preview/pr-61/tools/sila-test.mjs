/* =========================================================================
   FRONT — ile warta jest karta, trofeum i awans (laboratorium wyprawy).

   Losuje skład, wsparcie i trofea, rozgrywa jedną bitwę na zadanej głębokości
   i liczy, o ile mniej wytrzymałości traci sztab, gdy dana rzecz JEST w grze,
   niż gdy jej nie ma. Przegrana to strata całego sztabu (1000), więc jedna liczba
   mówi o wygranych i o ranach naraz.

     node tools/sila-test.mjs                          # 300 bitew, głębokość 9
     N=600 GLEB=14 BOT=kolej node tools/sila-test.mjs
     JSON=1 …                                          # surowe wiersze, do złożenia kilku procesów

   PLUS = pomaga. Rozrzut podany jest jako ± (błąd średniej): różnice mniejsze od
   dwóch błędów to szum. BOT=kolej używa każdej karty tyle samo razy, więc mierzy
   kartę; BOT=gracz mierzy kartę w rękach kogoś, kto dobiera kontry.
   Kilka procesów naraz: ZIARNO=1, 2, 3… i JSON=1, potem PLIKI="a.json b.json".
   ========================================================================= */
import { readFileSync } from 'node:fs';
const E = process.env, N = +(E.N || 300), GL = +(E.GLEB || 9), LVL = +(E.POZIOM || (GL < 5 ? 1 : 2)), log = console.log;
let rows = [];
if (E.PLIKI) for (const f of E.PLIKI.split(' ').filter(Boolean)) rows.push(...JSON.parse(readFileSync(f, 'utf8')));
else {
  process.env.BOT ||= 'kolej';
  const { bitwa, zasiej, W, B } = await import('./wyprawa-test.mjs');
  const UN = Object.keys(W.CARDS).filter(k => W.CARDS[k].kind === 'unit'), SU = Object.keys(W.CARDS).filter(k => W.CARDS[k].kind === 'sup'), TR = Object.keys(W.TROF), DOC = Object.keys(W.STYLE);
  for (let i = 0; i < N; i++){
    zasiej((+(E.ZIARNO || 1))*100003 + i*7919); W.newWyprawa('piechota'); const R = W.R;
    R.act = Math.min(2, (GL/6) | 0); R.u = W.shuffle(UN).slice(0, R.act ? 5 : 4); R.s = W.shuffle(SU).slice(0, 1); R.cards = [...R.u, ...R.s].map(id => ({ id, lvl:LVL, sp:LVL > 1 && W.SPEC[id] ? 1 + (Math.random()*2 | 0) : 0 })); R.trof = W.shuffle(TR).slice(0, Math.round(GL*0.4));
    const doc = DOC[i % DOC.length], n = { kind:E.RODZAJ || 'walka', c:GL % 6, r:0, to:[], depth:GL, doc, T:125, flags:W.shuffle(['sztab','sklad','wieza','bateria','most']).slice(0, R.act ? 4 : 3) };
    R.map = [[n]]; R.at = [0, 0]; const b = bitwa(n);
    rows.push({ s:b.win ? Math.min(1000, b.dhp) : 1000, w:+b.win, t:b.t, doc, u:R.u, p:R.s, tr:R.trof, aw:[...(b.K.taken || [])], uz:b.uz, dr:R.cards.filter(c => c.sp).map(c => c.id + ' ' + c.sp + ' ' + W.droga(c).n) });
  }
}
if (E.JSON) log(JSON.stringify(rows));
else {
  const sr = L => L.reduce((a, b) => a + b, 0)/(L.length || 1), va = L => { const m = sr(L); return sr(L.map(x => (x - m)**2)); };
  log(`${rows.length} bitew · głębokość ${GL} · wygrane ${Math.round(100*sr(rows.map(r => r.w)))}% · strata sztabu śr. ${Math.round(sr(rows.map(r => r.s)))} · czas ${Math.round(sr(rows.map(r => r.t)))} s`);
  const tab = (tyt, get, styl) => { const ids = [...new Set(rows.flatMap(get))], L = ids.map(id => { const a = rows.filter(r => get(r).includes(id)), b = rows.filter(r => !get(r).includes(id)), A = a.map(r => r.s), Z = b.map(r => r.s);
      return { id, n:a.length, d:sr(Z) - sr(A), e:Math.sqrt(va(A)/(A.length || 1) + va(Z)/(Z.length || 1)), w:sr(a.map(r => r.w)), st:styl ? ['fala','pancer','ogien','lot'].map(k => { const q = a.filter(r => r.doc === k), z = b.filter(r => r.doc === k); return Math.round(sr(z.map(r => r.s)) - sr(q.map(r => r.s))); }) : null }; }).sort((a, b) => b.d - a.d);
    log('\n' + tyt + (styl ? '                       fala pancer ogien lot' : '')); for (const x of L) log(`  ${x.id.padEnd(28)} ${(x.d > 0 ? '+' : '') + Math.round(x.d)}`.padEnd(37) + `± ${Math.round(x.e)}`.padEnd(7) + ` wygrane ${Math.round(100*x.w)}% z ${x.n}` + (x.st ? '   ' + x.st.map(v => String(v).padStart(5)).join('') : '')); };
  tab('KARTY ODDZIAŁÓW', r => r.u, true); tab('WSPARCIE', r => r.p, true); if (rows.some(r => r.tr.length)) tab('TROFEA', r => r.tr); tab('AWANSE', r => r.aw); if (rows.some(r => r.dr && r.dr.length)) tab('SPECJALIZACJE', r => r.dr || []);
}
