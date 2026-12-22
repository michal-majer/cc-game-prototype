/* =========================================================================
   FRONT — WYPRAWA: ekrany i HUD bitwy (DOM)

   Dwie warstwy: #kr to ekrany między bitwami (mapa sztabowa, nagrody, magazyn,
   warsztat, zdarzenia, skład), #krhud to pasek w trakcie walki. Reguły siedzą
   w run.js, walka w battle.js — tu jest tylko to, co gracz widzi i klika.
   ========================================================================= */

import { S, SECT, say } from './state.js';
import { BASE_R, BAS_X, U, pl } from './config.js';
import * as W from './run.js';
import { deploy, useSupport, cardBlock, costOf, incomeK, supplyK, capK, setStanceK, openAwans, STAN, PUNKT, STYLE, AFFIX, BOSS } from './battle.js';
import { ensureIcons, toast, renderCards, setKrHud, setPlainHud } from './hud.js';
import { cam, setFollow, panTo } from './render.js';
import { resumeAudio, boom, siren, isMuted, setMuted } from './audio.js';

const qs = id => document.getElementById(id);
const { CARDS, TROF, NODE, AKT } = W;
let G = {}, scr = '', sel = null, note = '', swapId = null, over = null, seen = false;
const ico = (t, sd = 'p') => `<i class="ui ui-${t}-${sd}"></i>`;
const rom = n => 'I'.repeat(n);
const pips = n => `<span class="pips">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

/* -------------------------------- KARTA ----------------------------------- */
function cardHtml(id, lvl, o = {}){
  const D = CARDS[id], unit = D.kind === 'unit', up = o.up ? lvl : 0, L = up ? lvl + 1 : lvl || 1;
  const st = unit ? `<span>×${D.n[L-1]}</span><span>${D.cost} kr.</span><span>${D.cd} s</span>` : `<span>${Math.round(D.cd*(1 - 0.1*(L-1)))} s</span><span>${D.aim ? 'celowane' : 'od razu'}</span>`;
  const tag = o.tag || (up ? 'poziom ' + rom(up) + ' → ' + rom(L) : lvl ? '' : 'nowa');
  return `<button class="kc r${D.rar} ${unit ? '' : 'sup'} ${o.cls || ''}" data-k="${o.act || ''}" data-a="${o.arg != null ? o.arg : id}" ${o.dis ? 'disabled' : ''}>
    <span class="kc-t">${tag || (unit ? 'oddział' : 'wsparcie')}</span><span class="kc-i">${unit ? ico(id) : `<b>${D.ico}</b>`}</span>
    <b class="kc-n">${D.name}</b>${pips(L || 1)}<span class="kc-s">${st}</span><span class="kc-d">${D.d}</span>${o.price != null ? `<span class="kc-p">${o.price}</span>` : ''}</button>`;
}
const trofHtml = (id, o = {}) => { const T = TROF[id]; return `<button class="kc tr ${T.rar === 2 ? 'r3' : 'r2'} ${o.cls || ''}" data-k="${o.act || ''}" data-a="${o.arg != null ? o.arg : id}" ${o.dis ? 'disabled' : ''}><span class="kc-t">trofeum</span><span class="kc-i"><b>${T.ico}</b></span><b class="kc-n">${T.n}</b><span class="kc-d">${T.d}</span>${o.price != null ? `<span class="kc-p">${o.price}</span>` : ''}</button>`; };

/* ------------------------------- NAGŁÓWEK --------------------------------- */
function head(title, sub){
  const R = W.R, k = R.hp/R.max;
  return `<header class="kh"><button class="kx" data-k="wyjdz" aria-label="menu">☰</button><div class="kh-t"><small>${sub || 'FRONT ' + (R.act + 1) + ' z 3'}</small><h2>${title}</h2></div>
    <div class="kh-s"><div class="kh-hp ${k < 0.35 ? 'low' : ''}"><small>SZTAB</small><b>${R.hp}</b><i><u style="width:${k*100}%"></u></i></div><div class="kh-g"><small>ŻOŁD</small><b>${R.gold}</b></div></div></header>`;
}
const trofRow = () => W.R.trof.length ? `<div class="ktr">${W.R.trof.map(id => `<span class="kt1" data-k="info" data-a="${id}" title="${TROF[id].n} — ${TROF[id].d}">${TROF[id].ico}</span>`).join('')}</div>` : '';

/* ---------------------------------- MAPA ----------------------------------
   Mapa sztabowa: poziomice i cieniowanie z szumu, w barwach frontu. Malowana
   raz na akt; węzły i drogi leżą nad nią jako zwykłe elementy.                */
const PAPER = { dolina:[[92,104,66],[142,142,94]], pustynia:[[146,112,70],[196,164,112]], zima:[[116,132,146],[186,198,206]] };
let papKey = '';
function paper(cv, act, biom){
  const w = cv.clientWidth, h = cv.clientHeight; if (!w) return; const k = act + '|' + w + '|' + h; if (cv._k === k) return; cv._k = k;
  const q = 0.75, X = cv.width = Math.round(w*q), Y = cv.height = Math.round(h*q), g = cv.getContext('2d'), id = g.createImageData(X, Y), d = id.data, [A, Z] = PAPER[biom];
  const hsh = (a, b) => { const v = Math.sin(a*127.1 + b*311.7 + act*74.7)*43758.5453; return v - Math.floor(v); };
  const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, e = y - j, u = f*f*(3 - 2*f), v = e*e*(3 - 2*e); return (hsh(i, j)*(1 - u) + hsh(i+1, j)*u)*(1 - v) + (hsh(i, j+1)*(1 - u) + hsh(i+1, j+1)*u)*v; };
  const H = new Float32Array(X*Y); for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++){ const a = x/q/150, b = y/q/150; H[y*X + x] = vn(a, b)*0.62 + vn(a*2.3 + 9, b*2.3)*0.27 + vn(a*5.1, b*5.1 + 4)*0.11; }
  for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++){ const p = y*X + x, v = H[p], rx = H[p + (x < X-1 ? 1 : 0)] - v, ry = H[p + (y < Y-1 ? X : 0)] - v, sl = Math.hypot(rx, ry) + 1e-5, c = v*22, f = c - Math.floor(c), line = Math.min(f, 1 - f)/(sl*22), major = Math.round(c) % 5 === 0;
    let s = 0.86 + (rx - ry)*13; s = Math.max(0.55, Math.min(1.25, s)); const ink = Math.max(0, 1 - line/(major ? 1.0 : 0.62))*(major ? 0.42 : 0.24), wet = v < 0.31 ? 1 : 0, n = 0.97 + hsh(x, y)*0.06;
    for (let i = 0; i < 3; i++){ let o = (A[i] + (Z[i] - A[i])*Math.min(1, v*1.25))*s*n*0.74; if (wet) o = o*0.45 + [38, 66, 84][i]*0.55; o = o*(1 - ink) + [26, 24, 18][i]*ink; d[p*4 + i] = o; } d[p*4 + 3] = 255; }
  g.putImageData(id, 0, 0); g.strokeStyle = 'rgba(16,18,14,.22)'; g.lineWidth = 1; g.beginPath(); for (let x = 60*q; x < X; x += 90*q){ g.moveTo(x, 0); g.lineTo(x, Y); } for (let y = 50*q; y < Y; y += 90*q){ g.moveTo(0, y); g.lineTo(X, y); } g.stroke();
}
const PX = c => 9 + c*16.4, PY = (r, n) => n === 1 ? 50 : 20 + r*30;
const jig = (c, r) => [((c*37 + r*53) % 7 - 3)*0.55, ((c*29 + r*71) % 9 - 4)*1.1];
const at = (c, r) => { const n = W.R.map[c].length, j = jig(c, r); return [PX(c) + (n > 1 ? j[0] : 0), PY(r, n) + (n > 1 ? j[1] : 0)]; };
function mapScreen(){
  const R = W.R, A = AKT[R.act], done = new Set(R.path.filter(p => R.map[p[0]][p[1]].done).map(p => p.join())), last = R.at;
  let ed = '', nd = '';
  R.map.forEach((col, c) => col.forEach((n, r) => {
    const p = at(c, r), here = last && last[0] === c && last[1] === r, go = W.canGo(c, r), dn = done.has(c + ',' + r);
    for (const t of n.to){ const q = at(c + 1, t), i = R.path.findIndex(x => x[0] === c && x[1] === r), was = i >= 0 && R.path[i + 1] && R.path[i + 1][1] === t, can = here && W.canGo(c + 1, t);
      ed += `<path class="${was ? 'was' : can ? 'can' : ''}" d="M${p[0]} ${p[1]} C${p[0] + 7} ${p[1]} ${q[0] - 7} ${q[1]} ${q[0]} ${q[1]}"/>`; }
    nd += `<button class="kn k-${n.kind} ${go ? 'go' : dn ? 'dn' : 'no'} ${here ? 'here' : ''} ${sel && sel[0] === c && sel[1] === r ? 'on' : ''}" style="left:${p[0]}%;top:${p[1]}%" data-k="wezel" data-a="${c},${r}" title="${NODE[n.kind].n}"><b>${dn ? '✓' : NODE[n.kind].ico}</b></button>`;
  }));
  return head(A.n) + `<div class="kmap"><canvas id="krpap"></canvas><svg viewBox="0 0 100 100" preserveAspectRatio="none">${ed}</svg>${nd}</div>` + trofRow() + `<div class="kdown">${nodeInfo()}${squadStrip()}</div>`;
}
function nodeInfo(){
  if (!sel) return `<section class="kinfo empty"><p>${W.R.at ? 'Wybierz następny cel.' : 'Wybierz, od czego zaczynacie.'}</p><p class="dim">Świecące punkty są w zasięgu. Zaglądać możesz wszędzie.</p></section>`;
  const n = W.R.map[sel[0]][sel[1]], D = NODE[n.kind], go = W.canGo(...sel), f = W.isFight(n.kind), st = f && STYLE[n.doc];
  const boss = n.kind === 'boss' && BOSS[W.R.act];
  return `<section class="kinfo">${go && W.R.at && sel.join() === W.R.at.join() ? '<p class="warn">Przerwana. Zaczyna się od nowa.</p>' : ''}<h3><b class="k-${n.kind}">${D.ico}</b>${boss ? 'BOSS · ' + boss.n : D.n}</h3><p>${boss ? boss.d[0].toUpperCase() + boss.d.slice(1) + '.' : D.d}</p>${f ? `
    <dl><dt>przeciwnik</dt><dd>${st.ico.map(t => ico(t, 'e')).join('')}<b>${st.n}</b> ${st.d}</dd><dt>działa na nich</dt><dd>${st.c}</dd>
    ${n.affix ? `<dt>cecha</dt><dd><b class="warn">${AFFIX[n.affix].n}</b> ${AFFIX[n.affix].d}</dd>` : ''}<dt>punkty</dt><dd class="kpt">${n.flags.map(k => `<span><b>${PUNKT[k].ico}</b>${PUNKT[k].n.toLowerCase()}</span>`).join('')}</dd></dl>` : ''}
    ${go ? `<button class="kgo" data-k="idz">${f ? 'DO BOJU' : 'JEDŹ TAM'}</button>` : `<p class="dim">${W.R.path.some(p => p.join() === sel.join()) ? 'Już za wami.' : 'Jeszcze poza zasięgiem.'}</p>`}</section>`;
}
const slot = (id, o = {}) => { const c = W.cardOf(id), D = CARDS[id]; return `<button class="ks ${D.kind === 'sup' ? 'sup' : ''} ${o.cls || ''}" data-k="${o.act || 'sklad'}" data-a="${id}" title="${D.name} ${rom(c.lvl)} — ${D.d}">${D.kind === 'unit' ? ico(id) : `<b>${D.ico}</b>`}${pips(c.lvl)}<span>${D.name}</span></button>`; };
function squadStrip(){ const R = W.R, res = R.cards.length - R.u.length - R.s.length;
  return `<section class="ksq"><h4>SKŁAD <button data-k="sklad">${res ? 'zmień · ' + res + ' w odwodzie' : 'pokaż karty'}</button></h4><div>${R.u.map(id => slot(id)).join('')}${R.s.map(id => slot(id)).join('')}</div></section>`; }

/* --------------------------------- EKRANY --------------------------------- */
const SCR = {
  start(){
    const m = W.loadMeta(), nx = W.TOR.find(t => t.p > m.fame), pv = [...W.TOR].reverse().find(t => t.p <= m.fame);
    return `<header class="kh"><button class="kx" data-k="menu" aria-label="wróć">←</button><div class="kh-t"><small>TRZY FRONTY · JEDEN SZTAB</small><h2>NOWA WYPRAWA</h2></div></header>
      <div class="kbody st"><p class="lead">Wybierasz oddziały, one walczą same. Między bitwami rośnie talia. Sztab ma jedną wytrzymałość na całą drogę.</p>
      <div class="kcorp">${W.KORPUS.map(k => { const ok = W.korpusOpen(k); return `<button class="kco" data-k="korpus" data-a="${k.id}" ${ok ? '' : 'disabled'}><b>${k.n}</b><span class="d">${k.d}</span><span class="is">${k.u.map(t => ico(t)).join('')}${k.s.map(s => `<b>${CARDS[s].ico}</b>`).join('')}</span><span class="f">${ok ? (k.r ? 'trofeum na start: ' + TROF[k.r].n : 'WYRUSZAJ') : 'sława ' + m.fame + ' / ' + k.need}</span></button>`; }).join('')}</div>
      <div class="kfame"><small>SŁAWA ${m.fame}${m.runs ? ' · wypraw ' + m.runs + ' · wygranych ' + m.wins : ''}</small><i><u style="width:${nx ? 100*(m.fame - (pv ? pv.p : 0))/(nx.p - (pv ? pv.p : 0)) : 100}%"></u></i><span>${nx ? 'przy ' + nx.p + ' odblokujesz: ' + W.torName(nx) : 'wszystko odblokowane'}</span></div></div>`; },
  mapa: mapScreen,
  nagroda(){
    const r = W.R.reward, t = r.trof && r.trof.length;
    const line = [`+${r.gold} żołdu`, r.heal ? `sztab +${r.heal}` : '', r.slot ? 'nowe: ' + r.slot : ''].filter(Boolean).join(' · ');
    return head(t ? 'WYBIERZ TROFEUM' : 'WYBIERZ KARTĘ', r.kind === 'boss' ? 'FRONT PRZEŁAMANY' : 'ZWYCIĘSTWO') + `<div class="kbody mid"><p class="lead">${line}</p><div class="krow">${t ? r.trof.map(id => trofHtml(id, { act:'trofeum' })).join('') : r.cards.map(id => { const c = W.cardOf(id); return cardHtml(id, c ? c.lvl : 0, { act:'karta', up:!!c }); }).join('')}</div>${t ? '' : '<button class="kskip" data-k="pomin">Nie biorę · +12 żołdu</button>'}</div>`; },
  sklep(){
    const s = W.openShop(), R = W.R, pr = it => it.sold ? 'kupione' : it.p + ' żołdu';
    return head('MAGAZYN') + `<div class="kbody mid"><div class="krow">${s.cards.map((it, i) => { const c = W.cardOf(it.id); return cardHtml(it.id, c ? c.lvl : 0, { act:'kup', arg:'cards,' + i, up:!!c && c.lvl < 3 && !it.sold, dis:it.sold || R.gold < it.p, price:pr(it) }); }).join('')}${s.trof.map((it, i) => trofHtml(it.id, { act:'kup', arg:'trof,' + i, dis:it.sold || R.gold < it.p, price:pr(it) })).join('')}</div>
      <div class="kact"><button class="kgo alt" data-k="kup" data-a="fix,0" ${R.gold < s.fix || R.hp >= R.max ? 'disabled' : ''}>Napraw sztab o 20% · ${s.fix} żołdu</button><button class="kgo" data-k="dalej">DALEJ</button></div></div>`; },
  warsztat(){
    const L = W.R.cards.filter(c => c.lvl < 3);
    return head('WARSZTAT') + `<div class="kbody mid"><p class="lead">Jest czas na jedną rzecz.</p><button class="kgo alt big" data-k="napraw">Napraw sztab o 35%</button><p class="or">albo podnieś poziom karty</p><div class="krow sm">${L.map(c => cardHtml(c.id, c.lvl, { act:'podnies', up:true })).join('')}</div></div>`; },
  los(){
    const l = W.losFor(W.node());
    return head(l.n, 'ZDARZENIE') + `<div class="kbody mid"><p class="scene">${note || l.d}</p><div class="kopt">${note ? '<button class="kgo" data-k="dalej">DALEJ</button>' : l.o.map((o, i) => `<button class="kop" data-k="los" data-a="${i}" ${o.c && !o.c() ? 'disabled' : ''}><b>${o.n}</b><span>${o.d}</span></button>`).join('')}</div></div>`; },
  sklad(){
    const R = W.R, res = R.cards.filter(c => !R.u.includes(c.id) && !R.s.includes(c.id)), D = swapId && CARDS[swapId], kind = D && (D.kind === 'unit' ? 'u' : 's');
    const free = (L, n) => Array.from({ length:n - R[L].length }, () => `<span class="ks nil">wolne</span>`).join('');
    const row = (L, n) => R[L].map(id => slot(id, { act:kind === L ? 'wymien' : 'pokaz', cls:kind === L ? 'pick' : '' })).join('') + free(L, n);
    return `<header class="kh"><button class="kx" data-k="mapa" aria-label="wróć">←</button><div class="kh-t"><small>${D ? 'KOGO ZASTĘPUJE ' + D.name + '?' : 'TO IDZIE DO BITWY'}</small><h2>SKŁAD</h2></div></header>
      <div class="kbody mid"><div class="kslots">${row('u', R.slotU)}<em></em>${row('s', R.slotS)}</div><p class="or">${res.length ? 'odwód — dotknij karty, żeby weszła do składu' : 'odwód jest pusty; karty dostajesz za bitwy'}</p><div class="krow sm">${res.map(c => cardHtml(c.id, c.lvl, { act:'wez', cls:swapId === c.id ? 'pick' : '' })).join('')}</div>
      ${R.trof.length ? `<p class="or">trofea</p><div class="krow sm">${R.trof.map(id => trofHtml(id)).join('')}</div>` : ''}</div>`; },
  koniec(){
    const e = over, s = e.stat, min = Math.floor(s.t/60);
    return `<div class="kbody mid end ${e.win ? 'win' : 'lose'}"><small>${e.win ? 'TRZY FRONTY PRZEŁAMANE' : 'FRONT ' + (e.act + 1) + ' · ' + AKT[e.act].n}</small><h2>${e.win ? 'WYPRAWA WYGRANA' : 'SZTAB PADŁ'}</h2>
      <p class="lead">${s.won} ${pl(s.won, 'wygrana bitwa', 'wygrane bitwy', 'wygranych bitew')} · zniszczone wrogie jednostki: ${s.kills} · czas walki: ${min} min</p>
      <div class="ksq in"><div>${e.cards.map(c => `<span class="ks ${CARDS[c.id].kind === 'sup' ? 'sup' : ''}">${CARDS[c.id].kind === 'unit' ? ico(c.id) : `<b>${CARDS[c.id].ico}</b>`}${pips(c.lvl)}</span>`).join('')}</div></div>${e.trof.length ? `<div class="ktr">${e.trof.map(id => `<span class="kt1" title="${TROF[id].n}">${TROF[id].ico}</span>`).join('')}</div>` : ''}
      <div class="kfame big"><b>+${e.fame} sławy</b><i><u style="width:${e.next ? 100*Math.min(1, e.f1/e.next.p) : 100}%"></u></i><span>${e.got.length ? 'Odblokowane: ' + e.got.map(W.torName).join(', ') : e.next ? 'jeszcze ' + (e.next.p - e.f1) + ' do: ' + W.torName(e.next) : 'wszystko odblokowane'}</span></div>
      <div class="kact"><button class="kgo" data-k="nowa">NOWA WYPRAWA</button><button class="kgo alt" data-k="menu">MENU</button></div></div>`; },
  pauza(){ return `<div class="kbody mid pause"><h2>PAUZA</h2><button class="kgo" data-k="wznow">WRACAM DO WALKI</button><button class="kgo alt" data-k="cisza">${isMuted() ? 'WŁĄCZ DŹWIĘK' : 'WYCISZ DŹWIĘK'}</button><button class="kgo alt" data-k="porzuc">WYJDŹ DO MENU</button><p class="dim">Wyprawa jest zapisana. Ta bitwa zacznie się od nowa.</p></div>`; },
};
function show(id){
  scr = id; const el = qs('kr'); el.dataset.scr = id; el.classList.toggle('hidden', !id); document.body.classList.toggle('krs', !!id && id !== 'pauza');
  if (!id){ el.innerHTML = ''; return; }
  el.innerHTML = (id === 'mapa' || id === 'pauza' ? '' : '<canvas id="krpap" class="kbg"></canvas>') + `<div class="kr-in">${SCR[id]()}</div>`; paintMap();
}
function paintMap(){ const c = qs('krpap'); if (c) paper(c, W.R ? W.R.act : 0, AKT[W.R ? W.R.act : 0].biom); }
// po powrocie do gry: dokładnie ten ekran, na którym gracz skończył
function resume(){ const R = W.R, n = W.node();
  if (R.reward) return show('nagroda');
  if (n && !n.done){ if (W.isFight(n.kind)) { sel = null; return fight(n); } return show(n.kind); }
  sel = W.R.at && !W.node().done ? [...W.R.at] : null; show('mapa'); }
export function openWyprawa(){ ensureIcons(); setPlainHud(true); document.body.classList.add('run'); W.load(); sel = W.R && W.R.at && !W.node().done ? [...W.R.at] : null; W.R ? show(W.R.reward ? 'nagroda' : (n => n && !n.done && !W.isFight(n.kind) ? n.kind : 'mapa')(W.node())) : show('start'); }
export const hasRun = () => { W.load(); return W.R; };
export function closeWyprawa(){ show(''); document.body.classList.remove('run', 'krb'); qs('krhud').classList.add('hidden'); setPlainHud(false); }

/* ------------------------------ PRZEBIEG ---------------------------------- */
function fight(n){
  const f = W.trofMods(), sp = W.spec(n); if (W.R.curse){ sp.depth += 2.5; W.R.curse = 0; } W.R.fight = 1; W.save();
  show(''); G.startRunBattle(W.mission(n), sp, W.deck(), f.m, f.f, W.R.hp, W.R.max);
  document.body.classList.add('run', 'krb'); buildHud(); endT = 0;
  if (!W.R.act && !W.R.stat.won && !W.loadMeta().runs) S.kr.tips = TIPS.map(t => [...t]);
}
let endT = 0;
// podpowiedzi tylko w pierwszej bitwie pierwszej wyprawy: jedno zdanie naraz, wtedy, gdy ma sens
const TIPS = [[0.6, 'Dotknij karty na dole, żeby wysłać oddział'], [9, 'Zajęte punkty płacą i dają premie'], [19, 'Posiłki wychodzą spod przedostatniego zdobytego punktu'], [30, 'Wsparcie: wybierz je, a potem wskaż miejsce na polu'], [42, 'TRZYMAJ zatrzymuje wojsko przy ostatnim punkcie'], [56, 'Bastion strzela rakietami w sztab. Nie zwlekaj']];
// woła pętla gry, gdy bitwa się rozstrzygnie; ekran przychodzi po krótkiej chwili
export function runEnded(win){ S.slow = 1; endT = performance.now(); const K = S.kr, n = W.node(); qs('krhud').classList.add('hidden');
  setTimeout(() => { if (!W.R) return;
    if (win){ n.done = true; W.winFight(n, S.hq.hp, K); if (n.kind === 'boss' && W.R.act === 2){ over = W.finish(true); show('koniec'); } else show('nagroda'); }
    else { W.R.stat.kills += K.kills; W.R.stat.t += K.t; over = W.finish(false); show('koniec'); }
    document.body.classList.remove('krb'); }, win ? 700 : 1500); }
function nodeDone(){ const n = W.node(); if (n) n.done = true; W.R.shop = null; note = ''; sel = null; W.save(); show('mapa'); }
function afterReward(){ const r = W.R.reward; if (r.trof && r.trof.length) return;
  W.R.reward = null; if (r.kind === 'boss') W.nextAct(); sel = null; W.save(); show('mapa'); }

const DO = {
  menu(){ closeWyprawa(); G.menu(); },
  wyjdz(){ W.save(); closeWyprawa(); G.menu(); },
  nowa(){ show('start'); },
  korpus(id){ W.newWyprawa(id); sel = null; show('mapa'); },
  mapa(){ swapId = null; show('mapa'); },
  sklad(){ swapId = null; show('sklad'); }, pokaz(){},
  info(id){ toast(TROF[id].n + ': ' + TROF[id].d); },
  wezel(a){ const p = a.split(',').map(Number); if (sel && sel.join() === a && W.canGo(...p) && !S.touch) return DO.idz(); sel = p; show('mapa'); },
  idz(){ if (!sel || !W.canGo(...sel)) return; const n = W.go(...sel); siren(); if (W.isFight(n.kind)) fight(n); else { sel = null; note = ''; show(n.kind); } },
  karta(id){ W.gainCard(id); W.R.reward.cards = []; afterReward(); },
  trofeum(id){ W.gainTrof(id); W.R.reward.trof = null; W.save(); show('nagroda'); },
  pomin(){ W.R.gold += 12; afterReward(); },
  kup(a){ const [k, i] = a.split(','); if (W.buy(k, +i)){ boom(0.15); show('sklep'); } },
  napraw(){ W.heal(0.35); nodeDone(); },
  podnies(id){ W.gainCard(id); nodeDone(); },
  los(i){ note = W.losFor(W.node()).o[+i].f(); W.save(); show('los'); },
  dalej: nodeDone,
  wez(id){ const L = CARDS[id].kind === 'unit' ? 'u' : 's', n = W.R[L === 'u' ? 'slotU' : 'slotS']; if (W.R[L].length < n){ W.swap(id); swapId = null; } else if (n === 1){ W.swap(id, W.R[L][0]); swapId = null; } else swapId = swapId === id ? null : id; show('sklad'); },
  wymien(out){ W.swap(swapId, out); swapId = null; show('sklad'); },
  wznow(){ show(''); S.state = 'play'; },
  cisza(){ setMuted(!isMuted()); show('pauza'); },
  porzuc(){ closeWyprawa(); G.menu(); },
};
export function pauseRun(){ if (S.state === 'pauza') return DO.wznow(); if (S.state !== 'play') return; S.aim = null; S.state = 'pauza'; show('pauza'); }

/* ------------------------------- HUD BITWY -------------------------------- */
let H = null;
function buildHud(){
  const K = S.kr, el = qs('krhud'), touch = matchMedia('(hover: none)').matches; el.classList.remove('hidden');
  el.innerHTML = `<div id="krtop"><div class="kt"><div class="kt-hq"><small>SZTAB</small><b id="kh1"></b><i><u id="kh2"></u></i></div>
      <button class="kt-bar" id="krbar" aria-label="mapa frontu"><span class="tr"><u id="kf"></u></span>${SECT.map((q, i) => `<em id="kq${i}" style="left:${100*(q.x - BASE_R)/(BAS_X - BASE_R)}%"><b>${PUNKT[q.kind].ico}</b></em>`).join('')}<s id="ks"></s></button>
      <div class="kt-hq e"><small id="kb0"></small><b id="kb1"></b><i><u id="kb2"></u></i></div></div>
      <div class="kt2"><span class="kt-lv" id="kxp"><u></u><b></b></span><span class="grow"></span><span id="kt"></span><button id="kspd" data-h="spd"></button><button data-h="pau" aria-label="pauza">❚❚</button></div></div>
    <button id="krcam" class="hidden" data-h="cam">⌖ FRONT</button>
    <div id="krbot"><div class="kb-info"><span class="kb-m"><b id="km"></b><small id="ki"></small></span><span class="kb-c" id="kc"></span></div><div class="kb-cards">${K.cards.map((c, i) => `<button class="kd" data-h="u${i}"><i class="cd"></i>${ico(c.type)}<span class="x">×${c.n}</span>${pips(c.lvl)}<span class="c"></span>${touch ? '' : `<kbd>${i + 1}</kbd>`}</button>`).join('')}</div>
      <div class="kb-ord"><div class="kb-st">${STAN.map((s, i) => `<button data-h="s${i}"><b>${s.ico}</b><span>${s.n}</span></button>`).join('')}</div><div class="kb-sup">${K.sup.map((c, i) => `<button class="kd sup" data-h="w${i}"><i class="cd"></i><b class="ic">${c.ico}</b><span class="c"></span>${touch ? '' : `<kbd>${'QWE'[i]}</kbd>`}</button>`).join('')}</div></div></div>`;
  H = { u:[...el.querySelectorAll('[data-h^=u]')], w:[...el.querySelectorAll('[data-h^=w]')], s:[...el.querySelectorAll('[data-h^=s]')].filter(b => b.dataset.h !== 'spd') };
}
const put = (el, k, v) => { const c = el['_' + k]; if (c === v) return; el['_' + k] = v; if (k === 't') el.textContent = v; else if (k === 'c') el.className = v; else el.style[k] = v; };
export function act(h){
  if (!S.kr || S.kr.endT) return; let why = '';
  if (h[0] === 'u') why = deploy(+h[1]); else if (h[0] === 'w') why = useSupport(+h[1]); else if (h === 'spd') S.speed = S.speed >= 2 ? 1 : 2; else if (h === 'pau') pauseRun(); else if (h === 'cam') setFollow('front'); else if (h[0] === 's') setStanceK(+h[1]);
  if (why){ const b = H[h[0]] && H[h[0]][+h[1]]; if (b){ b.classList.remove('nope'); void b.offsetWidth; b.classList.add('nope'); } if (!why.startsWith('GOTOWE')) toast(why); }
}
function tickHud(){
  const K = S.kr; if (!K || !H || S.demo) return;
  if (K.picks > 0 && S.state === 'play' && !K.endT && S.ready){ openAwans(); renderCards(); }
  const hq = S.hq, b = S.bastion, hk = Math.max(0, hq.hp/hq.maxHp), ob = K.spec.kind === 'obrona', bo = K.spec.kind === 'boss';
  put(qs('kh1'), 't', String(Math.max(0, Math.ceil(hq.hp)))); put(qs('kh2'), 'width', (hk*100).toFixed(1) + '%');
  put(qs('kb0'), 't', ob ? 'WYTRZYMAJ' : bo ? BOSS[K.spec.act].n : 'BASTION');
  const left = Math.max(0, Math.ceil((K.spec.T || 0) - K.t)), bk = ob ? left/K.spec.T : bo ? (K.boss ? Math.max(0, K.boss.u.hp/K.boss.u.maxHp) : 1) : Math.max(0, b.hp/b.maxHp);
  put(qs('kb1'), 't', ob ? Math.floor(left/60) + ':' + String(left % 60).padStart(2, '0') : bo && !K.boss ? '…' : Math.ceil(bk*100) + '%'); put(qs('kb2'), 'width', (bk*100).toFixed(1) + '%');
  const th = qs('krtop').offsetHeight; if (th !== H.th){ H.th = th; document.documentElement.style.setProperty('--krt', th + 'px'); }
  if (K.hqHit){ const e = qs('kh1').parentElement; e.dataset.hit = '−' + K.hqHit; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); K.hqHit = 0; }
  if (K.tips){ const t = K.tips[0]; if (!t) K.tips = null; else if (K.t > t[0]){ say(t[1], 'warn'); K.tips.shift(); } }
  const F = 100*(S.frontX - BASE_R)/(BAS_X - BASE_R); put(qs('kf'), 'width', F.toFixed(1) + '%'); put(qs('ks'), 'left', F.toFixed(1) + '%');
  SECT.forEach((q, i) => put(qs('kq' + i), 'c', q.own === 1 ? 'p' : q.own === -1 ? 'e' : ''));
  const xp = qs('kxp'); put(xp.firstElementChild, 'width', Math.min(100, 100*K.xp/K.need).toFixed(0) + '%'); put(xp.lastElementChild, 't', 'AWANS ' + (K.lvl + 1));
  const T = Math.floor(K.t); put(qs('kt'), 't', Math.floor(T/60) + ':' + String(T % 60).padStart(2, '0')); put(qs('kspd'), 't', S.speed + '×');
  put(qs('km'), 't', String(Math.floor(S.money))); put(qs('ki'), 't', '+' + incomeK().toFixed(0) + '/s'); const n = Math.round(supplyK('p')), cap = capK(); put(qs('kc'), 't', 'wojsko ' + n + '/' + cap); put(qs('kc'), 'color', n >= cap - 1 ? 'var(--warn)' : '');
  const upd = (el, c) => { const why = cardBlock(c), p = c.cd > 0 ? c.cd/c.cdMax : 0; put(el.querySelector('.cd'), 'height', (p*100).toFixed(0) + '%'); put(el.querySelector('.c'), 't', c.kind === 'sup' ? (c.cd > 0 ? Math.ceil(c.cd) + ' s' : c.name) : String(costOf(c)));
    const poor = c.kind === 'unit' && S.money < costOf(c); el.classList.toggle('dis', !!why); el.classList.toggle('poor', poor); el.classList.toggle('aim', S.aim === c.id);
    if (el._w && !why){ el.classList.remove('rdy'); void el.offsetWidth; el.classList.add('rdy'); } el._w = why; };
  K.cards.forEach((c, i) => upd(H.u[i], c)); K.sup.forEach((c, i) => upd(H.w[i], c));
  H.s.forEach((x, i) => x.classList.toggle('on', K.stance === i));
  qs('krcam').classList.toggle('hidden', cam.follow === 'front' || !S.ready);
}

/* klawiatura w wyprawie; zwraca true, gdy klawisz jest obsłużony */
export function runKey(e){
  if (scr){ if (scr === 'pauza' && (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Space')){ e.preventDefault(); DO.wznow(); } return true; }
  if (!S.kr || S.demo || S.state === 'menu') return false;
  if (S.state !== 'play') return true;
  const u = ['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6'].indexOf(e.code), w = ['KeyQ','KeyW','KeyE'].indexOf(e.code), s = ['KeyA','KeyS','KeyD'].indexOf(e.code);
  if (e.code === 'Escape'){ if (S.aim) S.aim = null; else pauseRun(); }
  else if (e.code === 'KeyP') pauseRun();
  else if (e.code === 'Space'){ e.preventDefault(); act('s' + (S.kr.stance === 2 ? 1 : 2)); }
  else if (e.code === 'KeyF') setFollow('front');
  else if (e.code === 'Equal' || e.code === 'Minus' || e.code === 'Tab'){ e.preventDefault(); act('spd'); }
  else if (!e.repeat && !e.ctrlKey && !e.metaKey){ if (u >= 0 && S.kr.cards[u]) act('u' + u); else if (w >= 0 && S.kr.sup[w]) act('w' + w); else if (s >= 0) act('s' + s); }
  return true;
}
export function initWyprawa(hooks){
  G = hooks; setKrHud(tickHud);
  const el = qs('kr'), hd = qs('krhud');
  el.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (!b || b.disabled || !b.dataset.k) return; resumeAudio(); const f = DO[b.dataset.k]; if (f) f(b.dataset.a); });
  // pointerdown, nie click: karta ma reagować w chwili dotknięcia, nie po puszczeniu palca
  hd.addEventListener('pointerdown', e => { const b = e.target.closest('[data-h]'); if (b){ e.preventDefault(); resumeAudio(); act(b.dataset.h); return; }
    const r = e.target.closest('#krbar'); if (r){ const q = r.getBoundingClientRect(); panTo(BASE_R + (BAS_X - BASE_R)*Math.max(0, Math.min(1, (e.clientX - q.left)/q.width)), undefined); } });
  addEventListener('resize', paintMap);
}
export const onRunScreen = () => !!scr && scr !== 'pauza';
export const debugRun = { W, show, fight, DO, resume };
